const express = require("express");
const Match = require("../models/Match");
const { SPORTS, STATUSES } = require("../config/config");
const { protect, csrf, requireHead, canScore } = require("../middleware/authMiddleware");
const scoring = require("../scoring");
const { allowedId } = require("../services/championship");
const { assert } = require("../scoring/common");
const { execute, snapshot } = require("../services/scoring");

const { fixtureInput, validateAssignment, prepareFixture, validateCalendar, settings, findConflicts, canonicalSnapshots, audited } = require("../services/festival");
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
    res.json(await canonicalSnapshots(matches, snapshot));
};
router.get("/", publicList);
router.get("/sport/:sport", publicList);
router.get("/rules/:sport", (req, res) => res.json({ sport: req.params.sport, rules: scoring.rules(req.params.sport) }));
router.get("/assigned", protect, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const filter = req.user.role === "head" ? {} : { sport: { $in: req.user.allowedSports },
        $or: [{ assignedScorer: null }, { assignedScorer: req.user.id }] };
    const matches = await Match.find(filter).sort({ startsAt: 1 });
    const cards = await canonicalSnapshots(matches, snapshot);
    res.json(cards.map((card, i) => ({ ...card, ...(req.user.role === "head" && {
        assignedScorer: matches[i].assignedScorer, ruleVersion: matches[i].ruleVersion, externalId: matches[i].externalId,
    }) })));
});
router.get("/:id", async (req, res) => {
    const match = await Match.findOne({ matchId: req.params.id });
    if (!match) return res.status(404).json({ message: "Match not found" });
    res.json((await canonicalSnapshots([match], snapshot))[0]);
});
router.get("/:id/history", protect, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const match = await Match.findOne({ matchId: req.params.id }).select("+history").slice("history", -50);
    if (!match) return res.status(404).json({ message: "Match not found" });
    if (!canScore(req.user, match)) return res.status(403).json({ message: "This fixture is outside your assignment" });
    res.json(match.history.slice(-50).map(event => { const entry = event.toObject(); delete entry.fingerprint; return entry; }));
});
router.post("/", protect, requireHead, csrf, async (req, res) => {
    const input = await prepareFixture(req.body || {});
    const warnings = await findConflicts(input);
    assert(!warnings.length || req.body.acceptConflicts === true, warnings.join("; "), 409);
    const match = await audited(req.user, "create-fixture", input.externalId || input.title, { warnings },
        () => Match.create(input));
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
    await validateAssignment(input.assignedScorer, match.sport);
    const candidate = { ...match.toObject(), ...input };
    if (input.startsAt || input.day !== undefined || input.venue || input.category) {
        validateCalendar(candidate, await settings());
        input.day = candidate.day;
    }
    const checks = Object.keys(input).some(key => ["startsAt", "durationMinutes", "venue", "assignedScorer"].includes(key));
    const warnings = checks ? await findConflicts(candidate) : [];
    assert(!warnings.length || body.acceptConflicts === true, warnings.join("; "), 409);
    const updated = await audited(req.user, "edit-fixture", match.matchId, { changes: input, warnings }, async () => {
        const result = await Match.findOneAndUpdate({ _id: match._id, revision: body.expectedRevision },
            { $set: input, $inc: { revision: 1 } }, { returnDocument: "after", runValidators: true });
        assert(result, "Fixture changed. Refresh and review it.", 409);
        return result;
    });
    const result = snapshot(updated);
    req.app.get("publish")("match:updated", result);
    res.json(result);
});
router.patch("/:id/counter", protect, csrf, async (req, res) => {
    res.json(await execute(req.user, req.params.id, req.body, req.app.get("publish")));
});
module.exports = router;
