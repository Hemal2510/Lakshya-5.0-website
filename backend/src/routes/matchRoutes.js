const express = require("express");
const Match = require("../models/Match");
const User = require("../models/user");
const { SPORTS, STATUSES } = require("../config/config");
const { protect, csrf, requireHead, canScore } = require("../middleware/authMiddleware");
const { createInitialSportState } = require("../scoring/provisional");
const { execute, snapshot } = require("../services/scoring");

const router = express.Router();
const publicList = async (req, res) => {
    const filter = {};
    const sport = req.params.sport
        ? SPORTS.find(s => s.toLowerCase() === req.params.sport.toLowerCase()) : req.query.sport;
    const { status, day, limit = "200", offset = "0" } = req.query;
    if ((req.params.sport && !sport) || (sport && !SPORTS.includes(sport)) ||
        (status && !STATUSES.includes(status)) || !/^\d+$/.test(limit) || !/^\d+$/.test(offset) ||
        Number(limit) < 1 || Number(limit) > 200 || Number(offset) > 100000 ||
        (day !== undefined && day !== "event" && (!/^\d+$/.test(day) || Number(day) > 365))) {
        return res.status(400).json({ message: "Invalid fixture filters" });
    }
    if (sport) filter.sport = sport;
    if (status) filter.status = status;
    if (day !== undefined && day !== "event") filter.day = Number(day);
    const matches = await Match.find(filter).sort({ startsAt: 1, matchId: 1 }).skip(Number(offset)).limit(Number(limit));
    res.json(matches.map(snapshot));
};
router.get("/", publicList);
router.get("/sport/:sport", publicList);
router.get("/assigned", protect, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const filter = req.user.role === "head" ? {} : { sport: { $in: req.user.allowedSports },
        $or: [{ assignedScorer: null }, { assignedScorer: req.user.id }] };
    res.json((await Match.find(filter).sort({ startsAt: 1 })).map(match => ({ ...snapshot(match),
        ...(req.user.role === "head" && { assignedScorer: match.assignedScorer }) })));
});
router.get("/:id", async (req, res) => {
    const match = await Match.findOne({ matchId: req.params.id });
    if (!match) return res.status(404).json({ message: "Match not found" });
    res.json(snapshot(match));
});
router.get("/:id/history", protect, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const match = await Match.findOne({ matchId: req.params.id }).select("+history").slice("history", -50);
    if (!match) return res.status(404).json({ message: "Match not found" });
    if (!canScore(req.user, match)) return res.status(403).json({ message: "This fixture is outside your assignment" });
    res.json(match.history.slice(-50).map(event => { const entry = event.toObject(); delete entry.fingerprint; return entry; }));
});
function fixtureInput(body) {
    const fields = ["title", "startsAt", "category", "stage", "teamA", "teamB", "venue", "day",
        "participants", "rules", "assignedScorer"];
    const input = Object.fromEntries(fields.filter(key => body[key] !== undefined).map(key => [key, body[key]]));
    if ((input.startsAt !== undefined && (typeof input.startsAt !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(input.startsAt))) ||
        (input.participants && (!Array.isArray(input.participants) || input.participants.length > 100)) ||
        (input.rules && (typeof input.rules !== "object" || Array.isArray(input.rules) || JSON.stringify(input.rules).length > 2000))) {
        throw Object.assign(new Error("Invalid fixture configuration"), { status: 400 });
    }
    return input;
}
async function validateAssignment(input, sport) {
    if (input.assignedScorer && !await User.exists({ _id: input.assignedScorer, role: "scorer", isActive: true, allowedSports: sport })) {
        throw Object.assign(new Error("Assignee must be an active scorekeeper for this sport"), { status: 400 });
    }
}
router.post("/", protect, requireHead, csrf, async (req, res) => {
    const body = req.body || {};
    if (!SPORTS.includes(body.sport)) return res.status(400).json({ message: "Invalid sport" });
    const input = fixtureInput(body);
    if (!(input.participants?.length >= 2 || (input.teamA && input.teamB))) {
        return res.status(400).json({ message: "Add two teams or at least two participants" });
    }
    if (!input.participants?.length) input.participants = [{ name: input.teamA }, { name: input.teamB }];
    await validateAssignment(input, body.sport);
    const match = await Match.create({ ...input, sport: body.sport, sportState: createInitialSportState(body.sport) });
    const result = snapshot(match);
    req.app.get("publish")("match:created", result);
    res.status(201).json(result);
});
router.patch("/:id", protect, requireHead, csrf, async (req, res) => {
    const match = await Match.findOne({ matchId: req.params.id });
    if (!match) return res.status(404).json({ message: "Match not found" });
    const body = req.body || {};
    if (!Number.isInteger(body.expectedRevision)) return res.status(400).json({ message: "Expected revision required" });
    const input = fixtureInput(body);
    await validateAssignment(input, match.sport);
    const updated = await Match.findOneAndUpdate({ _id: match._id, revision: body.expectedRevision },
        { $set: input, $inc: { revision: 1 } }, { returnDocument: "after", runValidators: true });
    if (!updated) return res.status(409).json({ message: "Fixture changed. Refresh and review it." });
    const result = snapshot(updated);
    req.app.get("publish")("match:updated", result);
    res.json(result);
});
router.patch("/:id/counter", protect, csrf, async (req, res) => {
    res.json(await execute(req.user, req.params.id, req.body, req.app.get("publish")));
});
module.exports = router;
