require("dotenv").config({ quiet: true });

const SPORTS = ["Aquatics", "Athletics", "Basketball", "Cricket", "Football", "Volleyball"];
const STATUSES = ["scheduled", "live", "paused", "completed", "cancelled", "postponed"];
const production = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 5000);
const portalOrigin = new URL(process.env.PORTAL_ORIGIN || `http://localhost:${port}`).origin;
const sessionHours = Number(process.env.SESSION_HOURS || 16);
if (!Number.isFinite(sessionHours) || sessionHours <= 0 || sessionHours > 48) {
    throw new Error("SESSION_HOURS must be greater than zero and at most 48");
}
if (production && (!process.env.MONGO_URI || !portalOrigin.startsWith("https://"))) {
    throw new Error("Production requires MONGO_URI and an HTTPS PORTAL_ORIGIN");
}
module.exports = {
    SPORTS, STATUSES, port, portalOrigin, production,
    synthetic: !production && /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/lakshya_live_synthetic$/.test(process.env.MONGO_URI || ""),
    host: process.env.HOST || "127.0.0.1",
    mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/lakshya_live",
    clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",").map(s => s.trim()),
    sessionMs: sessionHours * 3600000,
    secureCookie: portalOrigin.startsWith("https://"),
    trustProxy: Number(process.env.TRUST_PROXY_HOPS || 0),
};
