const http = require("http");
const express = require("express");
const cors = require("cors");
const { Server } = require("socket.io");

const config = require("./config/config");
const connectDB = require("./config/db");
const seedInitialData = require("./utils/seed");
const { initSocket } = require("./socket/socketHandler");
const authRoutes = require("./routes/authRoutes");
const matchRoutes = require("./routes/matchRoutes");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: config.clientOrigins,
        methods: ["GET", "POST", "PATCH", "DELETE"],
        credentials: true,
    },
});

app.set("io", io);
initSocket(io);

app.use(
    cors({
        origin: config.clientOrigins,
        credentials: true,
    })
);
app.use(express.json());

app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "lakshya-live-backend" });
});

app.use("/api/auth", authRoutes);
app.use("/api/matches", matchRoutes);

async function start() {
    await connectDB();
    await seedInitialData();
    server.listen(config.port, () => {
        console.log(`[Server] Listening on http://localhost:${config.port}`);
    });
}

start();