const express = require("express");
const Match = require("../models/Match");
const User = require("../models/user");
const { SPORTS, STATUSES } = require("../config/config");
const { protect, csrf, requireHead, canScore } = require("../middleware/authMiddleware");
const scoring = require("../scoring");
const Institution = require("../models/Institution");
const { allowedId, checkVersion } = require("../services/championship");
const { assert } = require("../scoring/common");
const { execute, snapshot } = require("../services/scoring");

const router = express.Router();
const publicList = async (req, res) => {
    const filter = {};
    const sport = req.params.sport
        ? SPORTS.find(s => s.toLowerCase() === req.params.sport.toLowerCase()) : req.query.sport;
    const { status, day, institutionId, limit = "200", offset = "0" } = req.query;
    if ((req.params.sport && !sport) || (sport && !SPORTS.includes(sport)) ||
        (status && !STATUSES.includes(status)) || !/^\d+$/.test(limit) || !/^\d+$/.test(offset) ||
        Number(limit) < 1 || Number(limit) > 200 || Number(offset) > 100000 ||
        (day !== undefined && day !== "event" && (!/^\d+$/.test(day) || Number(day) > 365))) {
        return res.status(400).json({ message: "Invalid fixture filters" });
    }
    if (institutionId !== undefined) {
        assert(allowedId(institutionId), "Invalid institution filter");
        filter["participants.institutionId"] = institutionId;
    }
    if (sport) filter.sport = sport;
    if (status) filter.status = status;
    if (day !== undefined && day !== "event") filter.day = Number(day);
    const matches = await Match.find(filter).sort({ startsAt: 1, matchId: 1 }).skip(Number(offset)).limit(Number(limit));
    res.json(matches.map(snapshot));
};
router.get("/", publicList);
router.get("/sport/:sport", publicList);
router.get("/rules/:sport", (req, res) => res.json({ sport: req.params.sport, rules: scoring.rules(req.params.sport) }));
router.get("/assigned", protect, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const filter = req.user.role === "head" ? {} : { sport: { $in: req.user.allowedSports },
        $or: [{ assignedScorer: null }, { assignedScorer: req.user.id }] };
    res.json((await Match.find(filter).sort({ startsAt: 1 })).map(match => ({ ...snapshot(match),
        ...(req.user.role === "head" && { assignedScorer: match.assignedScorer, ruleVersion: match.ruleVersion }) })));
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
    const fields = ["title", "startsAt", "category", "stage", "venue", "day",
        "assignedScorer"];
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
    const entries = body.participants;
    assert(Array.isArray(entries) && entries.length >= 2 && entries.length <= (scoring.isEvent(body.sport) ? 100 : 2) &&
        entries.every(row => row && allowedId(row.institutionId) && allowedId(row.memberId)),
        "Select registered institution members for each side or entrant");
    assert(new Set(entries.map(row => row.memberId)).size === entries.length, "Select distinct entrants");
    const institutions = await Institution.find({ _id: { $in: entries.map(row => row.institutionId) } });
    input.participants = entries.map(row => {
        const institution = institutions.find(item => item.id === row.institutionId);
        const member = institution?.members.id(row.memberId);
        assert(member && member.sport === body.sport, "Entrant is not registered for this sport");
        return { institutionId: institution.id, memberId: member.id, name: member.name,
            institution: institution.name, logo: institution.logo };
    });
    if (!scoring.isEvent(body.sport)) {
        input.teamA = input.participants[0].name;
        input.teamB = input.participants[1].name;
    }
    await checkVersion(body.ruleVersion);
    await validateAssignment(input, body.sport);
    assert(body.rules === undefined || body.rules && typeof body.rules === "object" && !Array.isArray(body.rules),
        "Rules must be an object");
    const defaults = scoring.isEvent(body.sport) && input.stage && input.stage.trim().toLowerCase() !== "final"
        ? { medals: 0 } : {};
    const rules = scoring.rules(body.sport, { ...defaults, ...body.rules });
    const match = await Match.create({ ...input, sport: body.sport, rules, ruleVersion: body.ruleVersion,
        engineVersion: 2, ...scoring.initial(body.sport, rules) });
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
    assert(body.rules === undefined && body.ruleVersion === undefined && body.participants === undefined,
        "Use an audited rules command. Entrants and championship rules are fixed on creation.");
    if (match.status !== "scheduled") {
        delete input.category;
        delete input.stage;
    }
    assert(Object.keys(input).length, "No editable fixture fields provided");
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
