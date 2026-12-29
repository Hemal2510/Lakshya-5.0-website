const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { guard, base, database, request } = require("./synthetic");
guard();
async function waitReady() {
    for (let attempt = 0; attempt < 100; attempt++) {
        try { await request("/api/health"); return; } catch {
            await new Promise(r => setTimeout(r, 300));
        }
    }
    throw new Error("Synthetic server never became ready");
}
function launch() {
    const origin = new URL(base);
    return spawn(process.execPath, ["src/server.js"], { stdio: "inherit",
        env: { ...process.env, FESTIVAL_MODE: "synthetic", MONGO_URI: database, PORTAL_ORIGIN: base,
            PORT: origin.port || "80", HOST: "127.0.0.1" } });
}
async function stop(child) {
    if (child.exitCode !== null || child.signalCode) return;
    const exited = once(child, "exit");
    child.kill();
    await exited;
}
module.exports = { launch, waitReady, stop };
if (require.main === module) {
    const child = launch();
    process.on("SIGINT", () => child.kill());
    process.on("SIGTERM", () => child.kill());
    child.on("exit", code => { process.exitCode = code || 0; });
}
