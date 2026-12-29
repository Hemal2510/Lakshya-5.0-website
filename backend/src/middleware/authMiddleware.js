const { createHash, randomBytes } = require("node:crypto");
const User = require("../models/user");
const Session = require("../models/Session");
const config = require("../config/config");

const cookieName = config.secureCookie ? "__Host-lakshya_session" : "lakshya_session";
const cookieOptions = { httpOnly: true, secure: config.secureCookie, sameSite: "strict", path: "/" };
const digest = token => createHash("sha256").update(token).digest("hex");
const randomToken = () => randomBytes(32).toString("hex");

async function openSession(res, user) {
    const token = randomToken();
    const csrf = randomToken();
    await Session.create({ digest: digest(token), csrf, userId: user.id,
        version: user.sessionVersion, expiresAt: new Date(Date.now() + config.sessionMs) });
    res.cookie(cookieName, token, { ...cookieOptions, maxAge: config.sessionMs });
    return csrf;
}

async function authenticate(cookieHeader = "") {
    const prefix = cookieName + "=";
    const token = cookieHeader.split(";").map(p => p.trim()).find(p => p.startsWith(prefix))?.slice(prefix.length);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const session = await Session.findOne({ digest: digest(token), expiresAt: { $gt: new Date() } });
    if (!session) return null;
    const user = await User.findOne({ _id: session.userId, isActive: true, sessionVersion: session.version });
    return user ? { user, session } : null;
}

async function protect(req, res, next) {
    const auth = await authenticate(req.headers.cookie);
    if (!auth) return res.status(401).json({ message: "Sign in to continue" });
    Object.assign(req, auth);
    next();
}

function requireHead(req, res, next) {
    if (req.user.role !== "head") return res.status(403).json({ message: "Head access required" });
    next();
}

function requireOrigin(req, res, next) {
    if (req.get("origin") !== config.portalOrigin) return res.status(403).json({ message: "Invalid request origin" });
    next();
}

function csrf(req, res, next) {
    if (req.get("x-csrf-token") !== req.session.csrf) return res.status(403).json({ message: "Invalid request token" });
    requireOrigin(req, res, next);
}

function canScore(user, match) {
    return user.role === "head" || (user.allowedSports.includes(match.sport) &&
        (!match.assignedScorer || String(match.assignedScorer) === user.id));
}
module.exports = { authenticate, protect, requireHead, requireOrigin, csrf, openSession, canScore,
    cookieName, cookieOptions };
