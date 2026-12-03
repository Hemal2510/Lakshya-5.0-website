const jwt = require("jsonwebtoken");
const User = require("../models/user");
const config = require("../config/config");

function canAccessSport(user, sport) {
    if (!user) return false;
    if (user.role === "superadmin") return true;
    if (user.allowedSports.includes("*")) return true;
    return user.allowedSports.includes(sport);
}

async function protect(req, res, next) {
    try {
        const authHeader = req.headers.authorization || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
        if (!token) {
            return res.status(401).json({ message: "Authorization token required" });
        }

        const decoded = jwt.verify(token, config.jwtSecret);
        const user = await User.findById(decoded.id);
        if (!user || !user.isActive) {
            return res.status(401).json({ message: "Invalid or inactive scorer account" });
        }

        req.user = user;
        next();
    } catch (err) {
        return res.status(401).json({ message: "Invalid or expired token" });
    }
}

function requireSuperAdmin(req, res, next) {
    if (!req.user || req.user.role !== "superadmin") {
        return res.status(403).json({ message: "Superadmin access required" });
    }
    next();
}

// Optional auth for Socket.IO: public viewers connect without a token,
// while scorers pass { auth: { token } } to gain write privileges.
async function socketAuthMiddleware(socket, next) {
    try {
        const token = socket.handshake.auth?.token;
        if (!token) {
            socket.user = null;
            return next();
        }
        const decoded = jwt.verify(token, config.jwtSecret);
        const user = await User.findById(decoded.id);
        socket.user = user && user.isActive ? user : null;
        next();
    } catch (_err) {
        socket.user = null;
        next();
    }
}

module.exports = {
    protect,
    requireSuperAdmin,
    canAccessSport,
    socketAuthMiddleware,
};