const express = require("express");
const Match = require("../models/Match");
const { SPORTS } = require("../config/config");
const { protect, requireSuperAdmin, canAccessSport } = require("../middleware/authMiddleware");
const { createInitialSportState, applyCounterAction } = require("../utils/scoreFormatter");
const { broadcastMatchEvent } = require("../socket/socketHandler");

const router = express.Router();

// GET /api/matches (public)
router.get("/", async (req, res) => {
    try {
        const filter = {};
        if (req.query.sport && SPORTS.includes(req.query.sport)) {
            filter.sport = req.query.sport;
        }
        if (req.query.status) {
            filter.status = req.query.status;
        }
        if (req.query.day !== undefined && req.query.day !== "event") {
            filter.day = Number(req.query.day);
        }

        const matches = await Match.find(filter).sort({ startsAt: 1 });
        res.json(matches.map((m) => m.toJSON()));
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// GET /api/matches/sport/:sport (dedicated sport endpoint)
router.get("/sport/:sport", async (req, res) => {
    try {
        const sportParam = SPORTS.find(
            (s) => s.toLowerCase() === String(req.params.sport).toLowerCase()
        );
        if (!sportParam) {
            return res.status(404).json({ message: "Sport not found" });
        }
        const matches = await Match.find({ sport: sportParam }).sort({ startsAt: 1 });
        res.json(matches.map((m) => m.toJSON()));
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// GET /api/matches/:id (public)
router.get("/:id", async (req, res) => {
    try {
        const match = await Match.findOne({ matchId: req.params.id });
        if (!match) {
            return res.status(404).json({ message: "Match not found" });
        }
        res.json(match.toJSON());
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// POST /api/matches (protected scorer/superadmin)
router.post("/", protect, async (req, res) => {
    try {
        const { matchId, sport, title, teamA, teamB, venue, mapUrl, startsAt, day, status } =
            req.body || {};

        if (!SPORTS.includes(sport)) {
            return res.status(400).json({ message: "Invalid sport" });
        }
        if (!canAccessSport(req.user, sport)) {
            return res.status(403).json({ message: `You are not authorized to manage ${sport}` });
        }

        const generatedId =
            matchId?.trim() || `${sport.slice(0, 2).toLowerCase()}-${Date.now().toString().slice(-6)}`;

        const match = await Match.create({
            matchId: generatedId,
            sport,
            title,
            teamA,
            teamB,
            venue,
            mapUrl: mapUrl || "https://maps.google.com",
            startsAt,
            day: Number(day),
            status: status || "scheduled",
            sportState: createInitialSportState(sport),
            scoreA: "0",
            scoreB: "0",
            updatedBy: req.user._id,
        });

        broadcastMatchEvent(req.app.get("io"), "match:created", match);
        res.status(201).json(match.toJSON());
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// PATCH /api/matches/:id/counter (protected sport counter endpoint)
router.patch("/:id/counter", protect, async (req, res) => {
    try {
        const match = await Match.findOne({ matchId: req.params.id });
        if (!match) {
            return res.status(404).json({ message: "Match not found" });
        }
        if (!canAccessSport(req.user, match.sport)) {
            return res.status(403).json({ message: `No permission to score ${match.sport}` });
        }

        applyCounterAction(match, req.body);
        match.updatedBy = req.user._id;
        await match.save();

        broadcastMatchEvent(req.app.get("io"), "match:updated", match);
        res.json(match.toJSON());
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// PATCH /api/matches/:id (protected metadata/score edit)
router.patch("/:id", protect, async (req, res) => {
    try {
        const match = await Match.findOne({ matchId: req.params.id });
        if (!match) {
            return res.status(404).json({ message: "Match not found" });
        }
        if (!canAccessSport(req.user, match.sport)) {
            return res.status(403).json({ message: `No permission to edit ${match.sport}` });
        }

        const allowedFields = [
            "title",
            "teamA",
            "teamB",
            "venue",
            "mapUrl",
            "startsAt",
            "day",
            "status",
            "scoreA",
            "scoreB",
            "liveNote",
        ];
        for (const key of allowedFields) {
            if (req.body[key] !== undefined) {
                match[key] = req.body[key];
            }
        }
        match.updatedBy = req.user._id;
        await match.save();

        broadcastMatchEvent(req.app.get("io"), "match:updated", match);
        res.json(match.toJSON());
    } catch (err) {
        res.status(400).json({ message: err.message });
    }
});

// DELETE /api/matches/:id (superadmin only)
router.delete("/:id", protect, requireSuperAdmin, async (req, res) => {
    try {
        const match = await Match.findOneAndDelete({ matchId: req.params.id });
        if (!match) {
            return res.status(404).json({ message: "Match not found" });
        }

        const io = req.app.get("io");
        const payload = { id: match.matchId, sport: match.sport };
        io.to("all-matches").emit("match:deleted", payload);
        io.to(`sport:${match.sport}`).emit("match:deleted", payload);
        io.to(`match:${match.matchId}`).emit("match:deleted", payload);

        res.json({ deleted: true, id: match.matchId });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

module.exports = router;