const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/user");
const config = require("../config/config");
const { protect, requireSuperAdmin } = require("../middleware/authMiddleware");

const router = express.Router();

// POST /api/auth/login
router.post("/login", async (req, res) => {
    try {
        const { username, password } = req.body || {};
        if (!username || !password) {
            return res.status(400).json({ message: "Username and password are required" });
        }

        const user = await User.findOne({ username: String(username).trim().toLowerCase() });
        if (!user || !user.isActive) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        const isValid = await user.comparePassword(String(password));
        if (!isValid) {
            return res.status(401).json({ message: "Invalid credentials" });
        }

        const token = jwt.sign({ id: user._id.toString(), role: user.role }, config.jwtSecret, {
            expiresIn: config.jwtExpiresIn,
        });

        res.json({ token, user: user.toSafeJSON() });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// GET /api/auth/me
router.get("/me", protect, (req, res) => {
    res.json({ user: req.user.toSafeJSON() });
});

// GET /api/auth/users (superadmin only)
router.get("/users", protect, requireSuperAdmin, async (_req, res) => {
    try {
        const users = await User.find().sort({ createdAt: -1 });
        res.json(users.map((u) => u.toSafeJSON()));
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// POST /api/auth/users (superadmin creates sport-specific scorers)
router.post("/users", protect, requireSuperAdmin, async (req, res) => {
    try {
        const { username, name, password, role = "scorer", allowedSports = [] } = req.body || {};
        if (!username || !name || !password) {
            return res.status(400).json({ message: "username, name, and password are required" });
        }

        const exists = await User.findOne({ username: String(username).trim().toLowerCase() });
        if (exists) {
            return res.status(409).json({ message: "Username already exists" });
        }

        const passwordHash = await bcrypt.hash(String(password), 10);
        const user = await User.create({
            username: String(username).trim().toLowerCase(),
            name: String(name).trim(),
            passwordHash,
            role: role === "superadmin" ? "superadmin" : "scorer",
            allowedSports: role === "superadmin" ? ["*"] : allowedSports,
        });

        res.status(201).json({ user: user.toSafeJSON() });
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

module.exports = router;