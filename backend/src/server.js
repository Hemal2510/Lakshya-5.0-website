const http = require("node:http");
const path = require("node:path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const mongoose = require("mongoose");
const { Server } = require("socket.io");
const config = require("./config/config");
const connectDB = require("./config/db");
const User = require("./models/user");
const Match = require("./models/Match");
const Session = require("./models/Session");
const { initSocket } = require("./socket/socketHandler");

const app = express();
const server = http.createServer(app);
const portalOrigins = [config.portalOrigin, ...config.clientOrigins];
const io = new Server(server, { cors: { origin: portalOrigins }, maxHttpBufferSize: 16 * 1024 });
app.set("publish", initSocket(io));
app.set("championshipChanged", () => io.to("championship").emit("championship:updated", { at: new Date().toISOString() }));
io.on("connection", socket => socket.on("join:championship", () => socket.join("championship")));
app.set("trust proxy", config.trustProxy);
app.use(helmet({ contentSecurityPolicy: { directives: {
    upgradeInsecureRequests: config.secureCookie ? [] : null,
    imgSrc: ["'self'", "data:", "blob:", "https:"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
    connectSrc: ["'self'", config.portalOrigin.replace(/^http/, "ws")],
} } }));
app.use((req, res, next) => {
    if (req.path.startsWith("/api/festival/admin/import/") || /^\/api\/festival\/admin\/institutions\/[^/]+\/logo$/.test(req.path)) return next();
    return express.json({ limit: "32kb" })(req, res, next);
});
app.use("/api", cors({ origin: config.clientOrigins, methods: ["GET"] }), require("./routes/festivalRoutes"));
app.get("/api/health", (_req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ ok: ready, ...(config.synthetic && { synthetic: true }) });
});
if (config.synthetic && ["localhost", "127.0.0.1"].includes(config.host)) {
    app.get("/api/synthetic/metrics", (_req, res) => res.json({
        cpuUs: process.cpuUsage(), rssBytes: process.memoryUsage().rss,
    }));
}
app.use("/api", cors({ origin: config.clientOrigins, methods: ["GET"] }), require("./routes/championshipRoutes"));
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/matches", cors({ origin: config.clientOrigins, methods: ["GET"] }), require("./routes/matchRoutes"));
app.use("/festival-preview", express.static(path.join(__dirname, "../spectator")));
app.get("/festival-admin/", (_req, res) => res.set("X-Robots-Tag", "noindex, nofollow").sendFile("index.html", { root: path.join(__dirname, "../portal") }));
app.use("/scorekeeper", express.static(path.join(__dirname, "../portal"), {
    redirect: true, setHeaders: res => res.setHeader("X-Robots-Tag", "noindex, nofollow"),
}));
const website = path.join(__dirname, "../../frontend/dist");
if (require("node:fs").existsSync(path.join(website, "index.html"))) {
    app.use(express.static(website));
    app.get(/^\/(?!api(?:\/|$)|scorekeeper(?:\/|$)|festival-admin(?:\/|$)|festival-preview(?:\/|$)|socket\.io(?:\/|$))[^.]*$/,
        (_req, res) => res.sendFile("index.html", { root: website }));
}
app.use((err, _req, res, _next) => {
    const status = err.status || (err.code === 11000 ? 409 :
        ["ValidationError", "CastError"].includes(err.name) ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ message: status >= 500 ? "Service unavailable" :
        err.code === 11000 ? "This identifier is already in use" : err.message, match: err.match });
});

async function start() {
    await connectDB();
    const Institution = require("./models/Institution");
    const { ChampionshipRules, Competition } = require("./models/Championship");
    const { FestivalSettings, FestivalAudit } = require("./models/Festival");
    await Promise.all([FestivalSettings.init(), FestivalAudit.init(), User.init(), Session.init(), Match.init(), Institution.init(),
        ChampionshipRules.init(), Competition.init()]);
    server.listen(config.port, config.host, () => console.log(`Scorekeeper portal: ${config.portalOrigin}/scorekeeper/`));
}
if (require.main === module) start().catch(err => { console.error(err); process.exit(1); });
module.exports = { server, start };
