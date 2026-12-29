const { createInterface } = require("node:readline");
const { io } = require("socket.io-client");
const { MongoClient } = require(require.resolve("mongodb", { paths: [require.resolve("mongoose")] }));
const { randomUUID } = require("node:crypto");
const { guard, assertSyntheticServer, base, database, head, volunteer, login, request, send, rng } = require("./synthetic");
guard();
const matchCount = Number(process.env.MATCHES || 10);
const spectatorCount = Number(process.env.SPECTATORS || 100);
const speed = Number(process.env.SPEED || 1);
const rounds = Number(process.env.ROUNDS || 5);
const seed = Number(process.env.SEED || 2026);
if (![matchCount, spectatorCount, rounds].every(Number.isSafeInteger) || matchCount < 1 ||
    matchCount > 100 || spectatorCount < 0 || spectatorCount > 1000 || rounds < 1 || !Number.isFinite(speed) || speed <= 0) {
    throw new Error("Invalid MATCHES, SPECTATORS, ROUNDS or SPEED");
}
const random = rng(seed);
const { next, frequencies } = require("./sport-simulation");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let mode = process.argv.includes("--interactive") ? "paused" : "running";
let reset = false;
let failed = false;
const sockets = [];
const fail = err => { failed = true; console.error(err); };
const latencies = [];
const issued = new Map();
const received = new Set();
const signatures = new Map();
const acknowledgements = new Map();
const signature = m => [m.status,m.scoreA,m.scoreB].join("|");
let duplicateDeliveries = 0, staleDeliveries = 0, incorrectDeliveries = 0;
let commands = 0;
let duplicates = 0;
let expected = 0;
const watch = async (i, fixtures) => {
    const socket = io(base, { autoConnect: false, forceNew: true, transports: ["websocket"],
        reconnection: false, timeout: 8000 });
    sockets.push(socket);
    const matchId = i % 3 === 0 ? fixtures[i % fixtures.length].id : null;
    const seenRevisions = new Map();
    socket.on("match:updated", match => {
        if (matchId && matchId !== match.id) return fail(new Error("Fixture leaked into an unrelated room"));
        const key = match.id + ":" + match.revision;
        if (!issued.has(key)) return;
        const delivery = i + "/" + key;
        if (received.has(delivery)) { duplicateDeliveries++; return; }
        if ((seenRevisions.get(match.id) ?? -1) > match.revision) staleDeliveries++;
        seenRevisions.set(match.id, match.revision);
        const variant = signature(match);
        const versions = signatures.get(key) || new Map();
        if (!signatures.has(key)) signatures.set(key, versions);
        versions.set(variant, (versions.get(variant) || 0) + 1);
        received.add(delivery);
        latencies.push(performance.now() - issued.get(key));
    });
    await subscribe(socket, matchId);
    return { socket, matchId };
};
async function subscribe(socket, matchId) {
    if (!socket.connected) {
        await new Promise((resolve, reject) => {
            socket.once("connect", resolve);
            socket.once("connect_error", reject);
            socket.connect();
        });
    }
    if (matchId) await socket.timeout(5000).emitWithAck("join:match", matchId);
    else {
        socket.emit("join:all");
        await socket.timeout(5000).emitWithAck("join:match", "synthetic-barrier");
        socket.emit("leave:match", "synthetic-barrier");
    }
}
async function dbMetrics() {
    const client = new MongoClient(database, { serverSelectionTimeoutMS: 2000 });
    try {
        const status = await client.db("admin").command({ serverStatus: 1 });
        return { inserts: status.opcounters.insert, queries: status.opcounters.query, updates: status.opcounters.update,
            readLatencyUs: status.opLatencies.reads.latency, readOps: status.opLatencies.reads.ops,
            writeLatencyUs: status.opLatencies.writes.latency, writeOps: status.opLatencies.writes.ops,
            residentMiB: status.mem.resident };
    } catch (err) {
        console.warn("MongoDB metrics unavailable:", err.message);
        return null;
    } finally { await client.close(); }
}
async function main() {
    while (mode === "paused") await sleep(50);
    if (mode === "stopped") return;
    await assertSyntheticServer();
    const headAuth = await login(head);
    const result = await request("/api/matches/assigned", "GET", undefined, headAuth);
    let fixtures = result.data.filter(m => ["scheduled", "live", "paused"].includes(m.status)).slice(0, matchCount);
    if (fixtures.length !== matchCount) throw new Error("Seed at least MATCHES fixtures first");
    const auth = [];
    for (let i = 0; i < fixtures.length; i++) {
        const session = await login(volunteer(Number(fixtures[i].title.split(" ").at(-1))));
        auth.push(session);
        const own = await request("/api/matches/assigned", "GET", undefined, session);
        let match = fixtures[i];
        if (!own.data.some(value => value.id === match.id)) throw new Error("Fixture assignment mismatch");
        if (match.status === "completed") match = (await send(match, headAuth, "REOPEN", { reason: "Synthetic simulator" })).match;
        if (match.status === "scheduled") match = (await send(match, session, "START", {})).match;
        if (match.status === "paused") match = (await send(match, session, "RESUME", {})).match;
        fixtures[i] = match;
    }
    const audience = [];
    for (let i = 0; i < spectatorCount; i += 50) {
        audience.push(...await Promise.all(Array.from({ length: Math.min(50, spectatorCount - i) }, (_, j) => watch(i + j, fixtures))));
    }
    const [beforeDb, { data: beforeServer }] = await Promise.all([
        dbMetrics(), request("/api/synthetic/metrics"),
    ]);
    const cpu = process.cpuUsage();
    const start = performance.now();
    const slots = new Map();
    const add = (at, index) => {
        const due = slots.get(at) || [];
        due.push(index);
        slots.set(at, due);
    };
    const burst = process.argv.includes("--burst");
    const periods = fixtures.map(match => frequencies[match.sport]);
    fixtures.forEach((_match, index) => {
        if (burst) {
            for (let round = 0; round < rounds; round++) add(round, index);
        } else {
            for (let time = periods[index]; time <= rounds * Math.max(...periods); time += periods[index]) {
                add(time, index);
            }
        }
    });
    let lastSlot = 0;
    let batch = 0;
    for (const [slot, indices] of [...slots].sort(([a], [b]) => a - b)) {
        while (mode === "paused") await sleep(50);
        if (mode === "stopped") break;
        if (!burst) await sleep((slot - lastSlot) / speed);
        lastSlot = slot;
        while (mode === "paused") await sleep(50);
        if (mode === "stopped") break;
        const disconnected = process.argv.includes("--disconnect") && batch === 1 ? audience[0] : null;
        batch++;
        disconnected?.socket.disconnect();
        const teams = indices.map(() => random() < 0.5 ? "A" : "B");
        await Promise.all(indices.map(async (index, position) => {
            const match = fixtures[index];
            const proposed = next(match, teams[position], batch + index);
            const move = match.sportState.detectedResult && match.sportState.rankings && match.status === "live"
                ? ["COMPLETE", {}] : match.status === "live" ? proposed : null;
            if (!move) return;
            issued.set(match.id + ":" + (match.revision + 1), performance.now());
            expected += audience.filter(viewer => viewer.socket.connected && (!viewer.matchId || viewer.matchId === match.id)).length;
            const commandId = randomUUID();
            const [action, data] = move;
            const updated = await send(match, auth[index], action, data, commandId);
            commands++;
            acknowledgements.set(updated.match.id + ":" + updated.commandRevision, signature(updated.match));
            if (process.argv.includes("--duplicates")) {
                const duplicate = await send(match, auth[index], action, data, commandId);
                if (!duplicate.duplicate || duplicate.commandRevision !== updated.commandRevision) throw new Error("Idempotency check failed");
                duplicates++;
            }
            fixtures[index] = updated.match;
        }));
        if (disconnected) {
            await subscribe(disconnected.socket, disconnected.matchId);
            const match = fixtures.find(m => m.id === disconnected.matchId) || fixtures[0];
            const { data } = await request("/api/matches/" + match.id);
            if (data.revision !== match.revision) throw new Error("Reconnect snapshot mismatch");
        }
    }
    for (let i = 0; received.size < expected && i < 100; i++) await sleep(25);
    for (const [event, variants] of signatures) {
        for (const [value, count] of variants) if (acknowledgements.get(event) !== value) incorrectDeliveries += count;
    }
    const missingDeliveries = Math.max(0, expected - received.size);
    if (received.size !== expected || duplicateDeliveries || staleDeliveries || incorrectDeliveries) {
        fail(new Error("Delivery correctness check failed"));
    }
    const elapsedMs = performance.now() - start;
    const [afterDb, { data: afterServer }] = await Promise.all([
        dbMetrics(), request("/api/synthetic/metrics"),
    ]);
    const dbDelta = beforeDb && afterDb ? Object.fromEntries(Object.keys(beforeDb)
        .filter(key => key !== "residentMiB").map(key => [key, afterDb[key] - beforeDb[key]])) : null;
    latencies.sort((a, b) => a - b);
    const percentile = p => latencies[Math.ceil(latencies.length * p) - 1]?.toFixed(1) ?? null;
    console.log(JSON.stringify({ commands, duplicates, spectatorCount, matchCount, deliveries: received.size,
        expected, missingDeliveries, duplicateDeliveries, staleDeliveries, incorrectDeliveries, p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99), elapsedMs: elapsedMs.toFixed(1),
        commandsPerSecond: (commands * 1000 / elapsedMs).toFixed(2), driverCpuUs: process.cpuUsage(cpu),
        driverRssBytes: process.memoryUsage().rss, serverRssBytes: afterServer.rssBytes,
        serverCpuUs: { user: afterServer.cpuUs.user - beforeServer.cpuUs.user,
            system: afterServer.cpuUs.system - beforeServer.cpuUs.system },
        mongoOperationDelta: dbDelta, mongoResidentMiB: afterDb?.residentMiB }, null, 2));
}
const terminal = process.argv.includes("--interactive") ? createInterface({ input: process.stdin }) : null;
if (terminal) console.log("Commands: start, pause, resume, stop, reset. Reset replaces the synthetic database.");
terminal?.on("line", line => {
    switch (line.trim()) {
        case "start": case "resume": mode = "running"; break;
        case "pause": mode = "paused"; break;
        case "reset": reset = true; mode = "stopped"; break;
        case "stop": mode = "stopped"; break;
    }
});
main().catch(fail).finally(async () => {
    sockets.forEach(socket => socket.close());
    terminal?.close();
    if (reset) {
        const { spawnSync } = require("node:child_process");
        const result = spawnSync(process.execPath, ["scripts/seed-synthetic.js", "--reset"], { stdio: "inherit" });
        if (result.status !== 0) failed = true;
    }
    process.exitCode = failed ? 1 : 0;
});
