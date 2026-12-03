const Match = require("../models/Match");
const { SPORTS } = require("../config/config");
const { canAccessSport, socketAuthMiddleware } = require("../middleware/authMiddleware");
const { applyCounterAction } = require("../utils/scoreFormatter");

function broadcastMatchEvent(io, eventName, matchDoc) {
    if (!io || !matchDoc) return;
    const payload = typeof matchDoc.toJSON === "function" ? matchDoc.toJSON() : matchDoc;
    io.to("all-matches").emit(eventName, payload);
    io.to(`sport:${payload.sport}`).emit(eventName, payload);
    io.to(`match:${payload.id}`).emit(eventName, payload);
}

function initSocket(io) {
    io.use(socketAuthMiddleware);

    io.on("connection", (socket) => {
        /* ----------- PUBLIC VIEWER ROOMS ----------- */
        socket.on("join:all", () => {
            socket.join("all-matches");
        });

        socket.on("leave:all", () => {
            socket.leave("all-matches");
        });

        socket.on("join:sport", (sport) => {
            if (SPORTS.includes(sport)) {
                socket.join(`sport:${sport}`);
            }
        });

        socket.on("leave:sport", (sport) => {
            if (SPORTS.includes(sport)) {
                socket.leave(`sport:${sport}`);
            }
        });

        socket.on("join:match", (matchId) => {
            if (typeof matchId === "string" && matchId.trim()) {
                socket.join(`match:${matchId.trim()}`);
            }
        });

        socket.on("leave:match", (matchId) => {
            if (typeof matchId === "string" && matchId.trim()) {
                socket.leave(`match:${matchId.trim()}`);
            }
        });

        /* ----------- AUTHENTICATED SCORER COUNTER ----------- */
        socket.on("scorer:counter", async (payload, ack) => {
            const reply = (res) => typeof ack === "function" && ack(res);
            try {
                if (!socket.user) {
                    return reply({ ok: false, message: "Unauthorized scorer socket" });
                }

                const { matchId, ...actionPayload } = payload || {};
                const match = await Match.findOne({ matchId });
                if (!match) {
                    return reply({ ok: false, message: "Match not found" });
                }

                if (!canAccessSport(socket.user, match.sport)) {
                    return reply({ ok: false, message: `No permission for ${match.sport}` });
                }

                applyCounterAction(match, actionPayload);
                match.updatedBy = socket.user._id;
                await match.save();

                broadcastMatchEvent(io, "match:updated", match);
                return reply({ ok: true, match: match.toJSON() });
            } catch (err) {
                return reply({ ok: false, message: err.message });
            }
        });
    });
}

module.exports = {
    initSocket,
    broadcastMatchEvent,
};