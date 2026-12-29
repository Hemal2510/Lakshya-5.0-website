const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const test = require("node:test");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { io } = require("socket.io-client");

const enabled = process.env.LIVE_MONGO_TEST === "1";
const port = Number(process.env.TEST_PORT || 5051);
const base = "http://127.0.0.1:" + port;
const mongoPort = Number(process.env.TEST_MONGO_PORT || 27017);
const uri = `mongodb://127.0.0.1:${mongoPort}/lakshya_integration_${randomUUID().replaceAll("-", "")}`;
const password = "Local-Test-Password-05";

test("MongoDB integration: assignment, sessions, atomic scoring, fan-out, reconnect and restart",
    { skip: !enabled, timeout: 90000 }, async () => {
    let child;
    const clients = [];
    function launch() {
        child = spawn(process.execPath, ["src/server.js"], { stdio: "inherit",
            env: { ...process.env, NODE_ENV: "test", PORT: String(port), PORTAL_ORIGIN: base,
                HOST: "127.0.0.1", MONGO_URI: uri } });
    }
    async function stop() {
        if (!child || child.exitCode !== null || child.signalCode !== null) return;
        const exited = once(child, "exit");
        child.kill();
        await exited;
    }
    async function call(path, { method = "GET", body, auth, csrf = true, origin = base } = {}) {
        const response = await fetch(base + path, { method, signal: AbortSignal.timeout(5000),
            headers: { Origin: origin, ...(body !== undefined && { "Content-Type": "application/json" }),
                ...(auth && { Cookie: auth.cookie, ...(csrf && { "X-CSRF-Token": auth.csrf }) }) },
            body: body === undefined ? undefined : JSON.stringify(body) });
        const text = await response.text();
        return { status: response.status, data: text && response.headers.get("content-type")?.includes("json")
            ? JSON.parse(text) : text, header: response.headers.get("set-cookie") };
    }
    async function ready() {
        for (let i = 0; i < 100; i++) {
            try { if ((await call("/api/health")).status === 200) return; } catch {}
            await new Promise(r => setTimeout(r, 200));
        }
        throw new Error("Server failed to become ready");
    }
    async function login(username, pwd = password) {
        const response = await call("/api/auth/login", { method: "POST", body: { username, password: pwd } });
        assert.equal(response.status, 200, JSON.stringify(response.data));
        assert.match(response.header, /HttpOnly/i);
        assert.match(response.header, /SameSite=Strict/i);
        return { cookie: response.header.split(";")[0], csrf: response.data.csrf };
    }
    const command = (match, action, data = {}) => ({ commandId: randomUUID(), expectedRevision: match.revision, action, data });
    const patch = (match, auth, body, csrf = true) => call("/api/matches/" + match.id + "/counter",
        { method: "PATCH", auth, body, csrf });
    async function connect(auth) {
        const socket = io(base, { transports: ["websocket"], forceNew: true, reconnection: false,
            extraHeaders: { Origin: base, ...(auth && { Cookie: auth.cookie }) }, auth: { csrf: auth?.csrf } });
        clients.push(socket);
        await new Promise((r, j) => { socket.once("connect", r); socket.once("connect_error", j); });
        return socket;
    }
    try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
        const User = require("../src/models/user");
        await User.create({ username: "head", name: "Head", role: "head", passwordHash: await bcrypt.hash(password, 12) });
        launch();
        await ready();
        assert.equal((await call("/scorekeeper/")).status, 200);
        assert.equal((await call("/api/auth/me")).status, 401);
        const head = await login("head");
        async function createUser(username) {
            const result = await call("/api/auth/users", { method: "POST", auth: head,
                body: { username, name: username, password, allowedSports: ["Football"] } });
            assert.equal(result.status, 201, JSON.stringify(result.data));
            return result.data.user;
        }
        const a = await createUser("fixture-ref");
        await createUser("other-ref");
        const scorer = await login(a.username);
        const other = await login("other-ref");
        assert.equal((await call("/api/auth/users", { auth: other })).status, 403);
        async function create(title, assignedScorer) {
            const response = await call("/api/matches", { method: "POST", auth: head, body: {
                sport: "Football", title, teamA: "A", teamB: "B", venue: "Synthetic field",
                startsAt: "2030-01-01T10:00:00Z", assignedScorer } });
            assert.equal(response.status, 201, JSON.stringify(response.data));
            return response.data;
        }
        let match = await create("Assigned", a.id);
        const independent = await create("Independent");
        const s = await connect(scorer);
        const viewer = await connect();
        const unrelated = await connect();
        await viewer.timeout(3000).emitWithAck("join:match", match.id);
        await unrelated.timeout(3000).emitWithAck("join:match", independent.id);
        const viewed = [];
        const otherEvents = [];
        viewer.on("match:updated", value => viewed.push(value));
        unrelated.on("match:updated", value => otherEvents.push(value));
        const start = command(match, "START");
        assert.equal((await patch(match, null, start)).status, 401);
        assert.equal((await patch(match, other, start)).status, 403);
        assert.equal((await patch(match, scorer, start, false)).status, 403);
        match = (await patch(match, scorer, start)).data.match;
        const score = command(match, "SCORE:FOOTBALL_GOAL", { team: "A", delta: 1 });
        const competing = command(match, "SCORE:FOOTBALL_GOAL", { team: "B", delta: 1 });
        const [first, duplicateResult, conflict] = await Promise.all([
            patch(match, scorer, score), patch(match, scorer, score),
            patch(match, scorer, competing),
        ]);
        // Either distinct command can win. A duplicate never produces an extra revision.
        const results = [first, duplicateResult, conflict];
        assert.equal(results.filter(r => r.status === 200 && r.data.duplicate === false).length, 1);
        const winner = results.find(r => r.status === 200 && !r.data.duplicate).data;
        match = winner.match;
        assert.equal(match.revision, 2);
        assert.equal(+match.scoreA + +match.scoreB, 1);
        const accepted = [score, competing].find(item => item.data.team === (match.scoreA === "1" ? "A" : "B"));
        assert.equal((await patch(match, scorer, accepted)).data.duplicate, true);
        const undone = await patch(match, scorer, command(match, "UNDO", { targetCommandId: accepted.commandId }));
        assert.equal(undone.status, 200, JSON.stringify(undone.data));
        match = undone.data.match;
        assert.equal(+match.scoreA + +match.scoreB, 0);
        viewer.disconnect();
        const change = command(match, "SCORE:FOOTBALL_GOAL", { team: "B", delta: 1 });
        const socketWrite = await s.timeout(3000).emitWithAck("scorer:counter", { matchId: match.id, ...change });
        assert.equal(socketWrite.ok, true, JSON.stringify(socketWrite));
        match = socketWrite.match;
        await new Promise(resolve => setTimeout(resolve, 50));
        assert.deepEqual(viewed.map(m => m.revision), [1, 2, 3]);
        assert.equal(otherEvents.length, 0);
        const replacement = await connect();
        await replacement.timeout(3000).emitWithAck("join:match", match.id);
        assert.equal((await call("/api/matches/" + match.id)).data.revision, match.revision);
        assert.equal((await call("/api/auth/users/" + a.id, { method: "PATCH", auth: head,
            body: { allowedSports: ["Cricket"] } })).status, 200);
        const denied = await s.timeout(3000).emitWithAck("scorer:counter", { matchId: match.id,
            ...command(match, "PAUSE") });
        assert.equal(denied.status, 403);
        await call("/api/auth/users/" + a.id, { method: "PATCH", auth: head, body: { isActive: false } });
        assert.equal((await s.timeout(3000).emitWithAck("scorer:counter", { matchId: match.id,
            ...command(match, "PAUSE") })).status, 401);
        clients.forEach(client => client.close());
        await stop();
        launch();
        await ready();
        assert.equal((await call("/api/auth/me", { auth: head })).status, 200);
        assert.equal((await call("/api/matches/" + match.id)).data.revision, match.revision);
        const history = await call("/api/matches/" + match.id + "/history", { auth: head });
        assert.deepEqual(history.data.map(event => event.revision), [1, 2, 3, 4]);
    } finally {
        clients.forEach(client => client.close());
        await stop();
        if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
