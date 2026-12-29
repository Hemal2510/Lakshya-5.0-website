require("dotenv").config({ quiet: true });

const { SPORTS } = require("../scoring");
const STATUSES = ["scheduled", "live", "paused", "completed", "cancelled", "postponed"];
const production = process.env.NODE_ENV === "production";
const festivalMode = process.env.FESTIVAL_MODE || (production ? "real" : "development");
const mongoUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/lakshya_live";
const database = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/.exec(mongoUri)?.[1];
const syntheticUri = /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/lakshya_live_synthetic$/.test(mongoUri);
if (!["real", "development", "test", "synthetic"].includes(festivalMode)) throw new Error("Invalid FESTIVAL_MODE");
if ((festivalMode === "real" || production) && (!process.env.MONGO_URI || database !== "lakshya_live_real")) {
    throw new Error("Real festival mode requires an explicit MONGO_URI for lakshya_live_real");
}
if (database === "lakshya_live_real" && festivalMode !== "real") {
    throw new Error("The real database is only available in real festival mode");
}
if (festivalMode === "synthetic" && (production || !syntheticUri)) {
    throw new Error("Synthetic mode requires the dedicated loopback synthetic database");
}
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
    festivalMode, synthetic: festivalMode === "synthetic",
    host: process.env.HOST || "127.0.0.1",
    mongoUri,
    clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",").map(s => s.trim()),
    sessionMs: sessionHours * 3600000,
    secureCookie: portalOrigin.startsWith("https://"),
    trustProxy: Number(process.env.TRUST_PROXY_HOPS || 0),
};
