const { randomUUID } = require("node:crypto");
const base = new URL(process.env.TEST_PORTAL_ORIGIN || "http://localhost:5000").origin;
const database = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017/lakshya_live_synthetic";
const sports = ["Aquatics", "Athletics", "Basketball", "Cricket", "Football", "Volleyball"];
const head = { username: "synthetic-head", password: "SyntheticHeadOnly-2026" };
const volunteer = i => ({ username: "synthetic-scorer-" + i, password: "SyntheticScorerOnly-" + i + "-2026" });
const scoring = ["RACE_POINT", "RACE_POINT", "BASKETBALL_PTS", "CRICKET_RUN", "FOOTBALL_GOAL", "VOLLEYBALL_PT"];
function guard() {
    if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base) ||
        !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/lakshya_live_synthetic$/.test(database) ||
        process.env.NODE_ENV === "production") throw new Error("Synthetic tools require loopback and lakshya_live_synthetic");
}
async function request(path, method = "GET", body, auth) {
    const response = await fetch(base + path, { method, signal: AbortSignal.timeout(15000),
        headers: { Origin: base, ...(body && { "Content-Type": "application/json" }),
            ...(auth && { Cookie: auth.cookie, "X-CSRF-Token": auth.csrf }) },
        body: body && JSON.stringify(body) });
    const data = response.status === 204 ? {} : await response.json();
    if (!response.ok) throw Object.assign(new Error(data.message), { status: response.status, data });
    return { data, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}
async function assertSyntheticServer() {
    const { data } = await request("/api/health");
    if (data.synthetic !== true) throw new Error("Start the dedicated synthetic server before running this command");
}
async function login(credentials) {
    const { data, cookie } = await request("/api/auth/login", "POST", credentials);
    return { ...data, cookie };
}
function send(match, auth, action, data, commandId = randomUUID()) {
    return request("/api/matches/" + match.id + "/counter", "PATCH",
        { commandId, expectedRevision: match.revision, action, data }, auth).then(response => response.data);
}
function rng(seed) {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}
module.exports = { guard, assertSyntheticServer, base, database, sports, head, volunteer, scoring, request, login, send, rng };
