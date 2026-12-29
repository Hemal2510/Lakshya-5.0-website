const express = require("express");
const { assert, integer } = require("../scoring/common");
const { SPORTS } = require("../scoring");
const { protect, csrf, requireHead } = require("../middleware/authMiddleware");
const Institution = require("../models/Institution");
const { ChampionshipRules, Competition } = require("../models/Championship");
const { allowedId, medals, validateVersion, checkVersion, allocations, standings } = require("../services/championship");
const router = express.Router();
const head = [protect, requireHead, csrf];
const competitionDTO = item => ({ id: item.id, title: item.title, sport: item.sport, category: item.category,
    revision: item.revision, placements: item.official?.placements || [], ruleVersion: item.ruleVersion });
router.get("/institutions", async (_req, res) => res.json(await Institution.find().sort({ name: 1 })));
const { saveInstitution, saveMember, audited, settings } = require("../services/festival");
router.post("/institutions", ...head, async (req, res) => {
    const item = await audited(req.user, "create-institution", req.body?.name, {}, () => saveInstitution(req.body || {}));
    req.app.get("championshipChanged")();
    res.status(201).json(item);
});
router.patch("/institutions/:id", ...head, async (req, res) => {
    const item = await audited(req.user, "edit-institution", req.params.id, {}, () => saveInstitution(req.body || {}, req.params.id));
    req.app.get("championshipChanged")();
    res.json(item);
});
router.post("/institutions/:id/members", ...head, async (req, res) => {
    const item = await audited(req.user, "register-member", req.params.id, {}, () => saveMember(req.params.id, req.body || {}));
    req.app.get("championshipChanged")();
    res.json(item);
});
router.get("/championship", async (req, res) => {
    const { institutionId, sport, tieRules } = req.query;
    assert((!institutionId || allowedId(institutionId)) && (!sport || SPORTS.includes(sport)) &&
        (!tieRules || allowedId(tieRules)), "Invalid championship filter");
    res.json(await standings({ institutionId, sport, tieRules: tieRules || (await settings()).tieRules }));
});
router.get("/championship/medals", async (_req, res) => {
    const rows = await standings();
    rows.sort((a, b) => b.medals.gold - a.medals.gold || b.medals.silver - a.medals.silver ||
        b.medals.bronze - a.medals.bronze || a.name.localeCompare(b.name));
    res.json(rows.map(({ id, name, medals }) => ({ id, name, medals })));
});
router.get("/championship/rules", protect, requireHead, async (_req, res) => res.json(await ChampionshipRules.find()));
router.post("/championship/rules", ...head, async (req, res) => {
    res.status(201).json(await ChampionshipRules.create(validateVersion(req.body)));
});
router.get("/competitions", async (_req, res) => res.json((await Competition.find()).map(competitionDTO)));
router.post("/competitions", ...head, async (req, res) => {
    const { title, sport, category, ruleVersion } = req.body || {};
    await checkVersion(ruleVersion);
    res.status(201).json(competitionDTO(await Competition.create({ title, sport, category, ruleVersion })));
});
router.get("/competitions/:id/ledger", protect, requireHead, async (req, res) => {
    const item = await Competition.findById(req.params.id).select("+ledger");
    assert(item, "Competition not found", 404);
    res.json(item.ledger);
});
router.put("/competitions/:id/placements", ...head, async (req, res) => {
    const { placements, commandId, expectedRevision, reason } = req.body || {};
    assert(typeof commandId === "string" && /^[\w-]{16,80}$/.test(commandId) && integer(expectedRevision, 0, 10000) &&
        typeof reason === "string" && reason.trim() && reason.length <= 240 && Array.isArray(placements) &&
        placements.length <= 100 && placements.every(row => row && allowedId(row.institutionId) && integer(row.rank, 1, 100)),
    "Invalid or unaudited placements");
    const cleaned = placements.map(p => ({ institutionId: p.institutionId, rank: p.rank, medal: medals[p.rank - 1] || null }));
    const ids = [...new Set(cleaned.map(row => row.institutionId))];
    assert(ids.length === cleaned.length && await Institution.countDocuments({ _id: { $in: ids } }) === ids.length,
        "Duplicate or unknown institutions");
    const item = await Competition.findById(req.params.id).select("+ledger");
    assert(item, "Competition not found", 404);
    const prior = item.ledger.find(entry => entry.commandId === commandId);
    if (prior) {
        assert(JSON.stringify(prior.placements) === JSON.stringify(cleaned) && prior.reason === reason,
            "Placement command ID already used", 409);
        return res.json(competitionDTO(item));
    }
    assert(item.revision === expectedRevision && item.ledger.length < 500, "Competition revision conflict or ledger full", 409);
    const awards = await allocations({ type: "placement", id: item.id, ...item.toObject() }, cleaned);
    const official = { placements: cleaned, awards, ruleVersion: item.ruleVersion, revision: expectedRevision + 1 };
    const changed = await Competition.findOneAndUpdate({ _id: item._id, revision: expectedRevision },
        { $set: { official }, $inc: { revision: 1 }, $push: { ledger: { ...official,
            previousAwards: item.official?.awards || [], at: new Date(), commandId, reason, actor: req.user.id } } },
        { returnDocument: "after" });
    if (!changed) {
        const latest = await Competition.findById(item._id).select("+ledger");
        const repeated = latest?.ledger.find(entry => entry.commandId === commandId);
        assert(repeated && JSON.stringify(repeated.placements) === JSON.stringify(cleaned) && repeated.reason === reason,
            "Competition revision conflict", 409);
        return res.json(competitionDTO(latest));
    }
    req.app.get("championshipChanged")();
    res.json(competitionDTO(changed));
});
module.exports = router;
