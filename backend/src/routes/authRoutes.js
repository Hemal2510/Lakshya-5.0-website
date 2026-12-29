const express = require("express");
const bcrypt = require("bcryptjs");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const User = require("../models/user");
const Session = require("../models/Session");
const { protect, csrf, requireHead, requireOrigin, openSession, cookieName, cookieOptions } =
    require("../middleware/authMiddleware");

const router = express.Router();
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 80, standardHeaders: "draft-8",
    legacyHeaders: false, message: { message: "Too many sign-in attempts. Try again later." } });
const normalize = value => typeof value === "string" ? value.trim().toLowerCase() : "";
const accountLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: "draft-8",
    legacyHeaders: false, skipSuccessfulRequests: true,
    keyGenerator: req => ipKeyGenerator(req.ip) + ":" + normalize(req.body?.username),
    message: { message: "Too many attempts for this account. Try again later." } });
const validPassword = password => typeof password === "string" && password.length >= 12 &&
    Buffer.byteLength(password) <= 72;
const dummyHash = bcrypt.hashSync(require("node:crypto").randomBytes(24).toString("hex"), 12);
router.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

router.post("/login", requireOrigin, loginLimit, accountLimit, async (req, res) => {
    const { username, password } = req.body || {};
    if (!validPassword(password)) return res.status(401).json({ message: "Invalid credentials" });
    const user = await User.findOne({ username: normalize(username), isActive: true }).select("+passwordHash");
    const valid = await bcrypt.compare(password, user?.passwordHash || dummyHash);
    if (!user || !valid) return res.status(401).json({ message: "Invalid credentials" });
    res.json({ user: user.toSafeJSON(), csrf: await openSession(res, user) });
});
router.get("/me", protect, (req, res) => res.json({ user: req.user.toSafeJSON(), csrf: req.session.csrf }));
router.post("/logout", protect, csrf, async (req, res) => {
    await Session.deleteOne({ _id: req.session._id });
    res.clearCookie(cookieName, cookieOptions).sendStatus(204);
});
const passwordLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: "draft-8",
    legacyHeaders: false, skipSuccessfulRequests: true, keyGenerator: req => req.user.id,
    message: { message: "Too many password change attempts. Try again later." } });
router.post("/password", protect, csrf, passwordLimit, async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!validPassword(currentPassword) || !validPassword(newPassword) || currentPassword === newPassword) {
        return res.status(400).json({ message: "Enter your current password and a different password of at least 12 characters and at most 72 bytes." });
    }
    const user = await User.findOne({ _id: req.user._id, isActive: true,
        sessionVersion: req.session.version }).select("+passwordHash");
    if (!user || !await bcrypt.compare(currentPassword, user.passwordHash)) {
        return res.status(401).json({ message: "Current password is incorrect or your session has expired." });
    }
    const changed = await User.updateOne({ _id: user._id, isActive: true, sessionVersion: req.session.version }, {
        $set: { passwordHash: await bcrypt.hash(newPassword, 12) }, $inc: { sessionVersion: 1 },
    });
    if (!changed.modifiedCount) return res.status(409).json({ message: "Your account changed. Sign in again." });
    res.clearCookie(cookieName, cookieOptions).sendStatus(204);
});
router.get("/users", protect, requireHead, async (_req, res) => {
    res.json((await User.find({ role: "scorer" }).sort({ username: 1 })).map(u => u.toSafeJSON()));
});
router.post("/users", protect, requireHead, csrf, async (req, res) => {
    const { username, name, password, allowedSports } = req.body || {};
    if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(normalize(username)) || typeof name !== "string" ||
        !name.trim() || !validPassword(password) || !Array.isArray(allowedSports)) {
        return res.status(400).json({ message: "Enter a name, valid username, sports, and a password of at least 12 characters." });
    }
    const user = await User.create({ username: normalize(username), name, allowedSports,
        passwordHash: await bcrypt.hash(password, 12), role: "scorer" });
    res.status(201).json({ user: user.toSafeJSON() });
});
router.patch("/users/:id", protect, requireHead, csrf, async (req, res) => {
    const { allowedSports, password, isActive } = req.body || {};
    const change = {};
    if (Array.isArray(allowedSports)) change.allowedSports = allowedSports;
    if (typeof isActive === "boolean") change.isActive = isActive;
    if (password !== undefined) {
        if (!validPassword(password)) return res.status(400).json({ message: "Use a password of at least 12 characters and at most 72 bytes." });
        change.passwordHash = await bcrypt.hash(password, 12);
    }
    if (!Object.keys(change).length) return res.status(400).json({ message: "No account changes supplied" });
    const update = { $set: change };
    if (password !== undefined || isActive !== undefined) update.$inc = { sessionVersion: 1 };
    const user = await User.findOneAndUpdate({ _id: req.params.id, role: "scorer" }, update,
        { returnDocument: "after", runValidators: true });
    if (!user) return res.status(404).json({ message: "Scorekeeper not found" });
    res.json({ user: user.toSafeJSON() });
});
module.exports = router;
