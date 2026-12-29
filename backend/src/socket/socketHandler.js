const { SPORTS, portalOrigin } = require("../config/config");
const { authenticate } = require("../middleware/authMiddleware");
const { execute } = require("../services/scoring");

function initSocket(io) {
    const publish = (event, match, standingsChanged) => {
        io.to(["all-matches", "sport:" + match.sport, "match:" + match.id]).emit(event, match);
        if (standingsChanged) championshipChanged();
    };
    const championshipChanged = () => io.to("championship").emit("championship:updated", { at: new Date().toISOString() });
    io.on("connection", socket => {
        socket.on("join:all", () => socket.join("all-matches"));
        socket.on("leave:all", () => socket.leave("all-matches"));
        for (const operation of ["join", "leave"]) {
            socket.on(`${operation}:sport`, sport => {
                if (SPORTS.includes(sport)) socket[operation](`sport:${sport}`);
            });
            socket.on(`${operation}:match`, (id, ack) => {
                if (typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id)) {
                    socket[operation](`match:${id}`);
                    if (typeof ack === "function") ack({ ok: true });
                }
            });
        }
        socket.on("scorer:counter", async (payload, ack) => {
            if (typeof ack !== "function") return;
            try {
                const auth = await authenticate(socket.request.headers.cookie);
                if (!auth) return ack({ ok: false, status: 401, message: "Sign in to continue" });
                if (socket.request.headers.origin !== portalOrigin || socket.handshake.auth.csrf !== auth.session.csrf) {
                    return ack({ ok: false, status: 403, message: "Invalid request token or origin" });
                }
                const { matchId, ...command } = payload || {};
                if (typeof matchId !== "string" || matchId.length > 80) {
                    return ack({ ok: false, status: 400, message: "Invalid match ID" });
                }
                ack({ ok: true, ...await execute(auth.user, matchId, command, publish) });
            } catch (err) {
                if (!err.status) console.error("Socket scoring failed", err);
                ack({ ok: false, status: err.status || 500, message: err.status ? err.message : "Scoring unavailable",
                    match: err.match });
            }
        });
    });
    return publish;
}
module.exports = { initSocket };
