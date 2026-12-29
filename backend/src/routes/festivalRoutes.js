const express = require("express");
const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const Match = require("../models/Match");
const User = require("../models/user");
const Institution = require("../models/Institution");
const { FestivalAudit } = require("../models/Festival");
const { Competition } = require("../models/Championship");
const { protect, csrf, requireHead } = require("../middleware/authMiddleware");
const { standings, validateVersion, allocations } = require("../services/championship");
const { assert, integer } = require("../scoring/common");
const service = require("../services/festival");
const imports = require("../services/imports");
const config = require("../config/config");
const { execute, snapshot } = require("../services/scoring");
const { next, frequencies } = require("../../scripts/sport-simulation");

const router = express.Router();
const head = [protect, requireHead, csrf];
const uploads = express.json({ limit: "1500kb" });
router.get("/institutions/:id/logo", async (req, res) => {
    const item = await Institution.findById(req.params.id).select("+logoData +logoType");
    assert(item?.logoData, "Logo not found", 404);
    res.type(item.logoType).set("Cache-Control", "public,max-age=300").send(item.logoData);
});
router.put("/festival/admin/institutions/:id/logo", ...head, uploads, async (req, res) => {
    const { data } = req.body || {};
    assert(typeof data === "string" && data.length <= 700000 && /^[A-Za-z0-9+/]+={0,2}$/.test(data),
        "Upload a PNG, JPEG or WebP logo no larger than 500 KB");
    const image = Buffer.from(data,"base64");
    assert(image.length >= 12 && image.length <= 512000, "Invalid logo size");
    const type = image.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? "image/png" :
        image.subarray(0,3).equals(Buffer.from([255,216,255])) ? "image/jpeg" :
        image.toString("ascii",0,4) === "RIFF" && image.toString("ascii",8,12) === "WEBP" ? "image/webp" : null;
    assert(type, "Choose a PNG, JPEG or WebP image");
    const result = await service.audited(req.user,"upload-institution-logo",req.params.id,{},() =>
        Institution.findByIdAndUpdate(req.params.id,{ $set:{ logoData:image,logoType:type,
            logo:"/api/institutions/"+req.params.id+"/logo?v="+Date.now() } },{ returnDocument:"after" }));
    assert(result, "Institution not found", 404);
    req.app.get("championshipChanged")();
    res.json({ logo:result.logo });
});
router.get("/festival", async (_req, res) => {
    const { name, edition, days, venues, categories, finalized } = await service.settings();
    res.set("Cache-Control", "no-store").json({ name, edition, days, venues, categories, finalized, synthetic: config.synthetic });
});
router.get("/festival/awards", async (_req, res) => {
    const docs = await Promise.all([
        Match.find({ "official.awards.0": { $exists: true } }).select("title sport category official").lean(),
        Competition.find({ "official.awards.0": { $exists: true } }).select("title sport category official").lean(),
    ]);
    res.json(docs.flat().flatMap(item => item.official.awards.map(award => ({
        institutionId: award.institutionId, title: item.title, sport: item.sport, category: item.category,
        rank: award.rank, points: award.points, medal: award.medal,
    }))));
});
router.use("/festival/admin", (_req,res,next) => { res.set("Cache-Control","no-store"); next(); });
router.get("/festival/admin/settings", protect, requireHead, async (_req, res) => res.json(await service.settings()));
router.put("/festival/admin/settings", ...head, async (req, res) => {
    const result = await service.configure(req.body, req.user);
    req.app.get("championshipChanged")();
    res.json(result);
});
router.get("/festival/admin/audit", protect, requireHead, async (_req, res) => {
    res.json(await FestivalAudit.find().sort({ createdAt: -1 }).limit(60).lean());
});
router.get("/festival/admin/template/:type", protect, requireHead, (req, res) => {
    assert(Object.hasOwn(imports.templates, req.params.type), "Template not found", 404);
    res.attachment(req.params.type + "-template.csv").type("text/csv").send(imports.csv(imports.templates[req.params.type]));
});
router.post("/festival/admin/import/:type/preview", ...head, uploads, async (req, res) => {
    const rows = await imports.preview(req.params.type, req.body || {}, req.body);
    res.json(rows.map(({ plan, ...row }) => row));
});
router.post("/festival/admin/import/:type/commit", ...head, uploads, async (req, res) => {
    const result = await imports.commit(req.params.type, req.body || {}, req.user,
        m => req.app.get("publish")("match:created", snapshot(m)));
    req.app.get("championshipChanged")();
    res.json(result);
});
router.get("/festival/admin/export/:type", protect, requireHead, async (req, res) => {
    const type = req.params.type;
    let rows;
    if (type === "institutions") {
        rows = [["Institution name","Short name","Aliases","Logo URL","Active"],
            ...(await Institution.find()).map(i => [i.name,i.shortName,i.aliases.join(";"),i.logo,i.active])];
    } else if (["teams","participants","roster"].includes(type)) {
        rows = [["Institution","Name","Sport","Category","Format","Kind"], ...(await Institution.find()).flatMap(i => i.members
            .filter(m => type === "roster" || m.kind === (type === "teams" ? "team" : "participant"))
            .map(m => [i.shortName,m.name,m.sport,m.category,m.format,m.kind]))];
    } else if (["schedule","results"].includes(type)) {
        const [matches, institutions] = await Promise.all([
            Match.find(type === "schedule" ? {} : { resultStatus: "official" }).sort({ startsAt: 1 }),
            Institution.find().select("name").lean(),
        ]);
        const names = new Map(institutions.map(i => [String(i._id), i.name]));
        rows = [["Fixture code","Title","Sport","Category","Stage","Day","Starts UTC","Venue","Entrants","Status","Result approval","Result","Side A score","Side B score"],
            ...matches.map(m => [m.externalId || m.matchId,m.title,m.sport,m.category,m.stage,(m.day ?? 0)+1,m.startsAt.toISOString(),
                m.venue,m.participants.map(p => [names.get(String(p.institutionId)) || p.institution,p.name].join(": ")).join("; "),
                m.status,m.resultStatus,m.result?.winner ? m["team" + m.result.winner] + " won" : m.result?.kind === "event" ?
                    m.result.rankings.map(row => [m.participants[row.entrant]?.name,row.status,row.value,row.rank,row.medal].filter(x => x != null).join(" ")).join("; ") :
                    m.result?.kind === "draw" ? "Draw" : "",m.scoreA,m.scoreB])];
    } else if (["standings","sport-points"].includes(type)) {
        const table = await standings({ tieRules: (await service.settings()).tieRules });
        rows = type === "standings" ? [["Rank","Institution","Points","Gold","Silver","Bronze"],
            ...table.map(i => [i.rank,i.name,i.points,i.medals.gold,i.medals.silver,i.medals.bronze])] :
            [["Institution","Sport","Points","Gold","Silver","Bronze"], ...table.flatMap(i => Object.entries(i.sports)
                .map(([sport,row]) => [i.name,sport,row.points,row.medals.gold,row.medals.silver,row.medals.bronze]))];
    } else assert(false, "Unknown export", 404);
    res.attachment(type + ".csv").type("text/csv").send(imports.csv(rows));
});
router.post("/festival/admin/championship-preview", ...head, async (req, res) => {
    const version = validateVersion(req.body);
    const [docs, institutions] = await Promise.all([
        Promise.all([
            Match.find({ resultStatus: "official" }).select("matchId title sport category result participants"),
            Competition.find({ "official.placements.0": { $exists: true } }).select("title sport category official"),
        ]),
        Institution.find().select("name").lean(),
    ]);
    const { fixturePlacements, calculateAwards } = require("../services/championship");
    const output = docs.flat().flatMap(m => {
        const source = { id: m.matchId || m.id, sport: m.sport, category: m.category,
            type: m.matchId ? m.result?.kind === "event" ? "event" : "fixture" : "placement" };
        const entries = m.matchId ? fixturePlacements(m,m.result) : m.official.placements;
        return calculateAwards(source, entries, version).map(award => ({ ...award, title: m.title,
            institution: institutions.find(i => String(i._id) === award.institutionId)?.name || "Institution" }));
    });
    res.json(output);
});

async function bulkPlan(body) {
    assert(Array.isArray(body.fixtures) && body.fixtures.length && body.fixtures.length <= 100 &&
        new Set(body.fixtures.map(row => row.id)).size === body.fixtures.length, "Select up to 100 distinct fixtures");
    assert(body.assignedScorer !== undefined || body.shiftMinutes !== undefined || body.venue, "Choose changes to apply");
    const values = await Match.find({ matchId: { $in: body.fixtures.map(row => row.id) } });
    assert(values.length === body.fixtures.length, "One or more fixtures no longer exist", 409);
    const selected = new Map(body.fixtures.map(row => [row.id,row.revision]));
    const festival = await service.settings();
    const planned = [];
    for (const match of values) {
        assert(["scheduled","postponed","paused"].includes(match.status) && match.revision === selected.get(match.matchId),
            "A fixture has changed or is live or completed. Reload your selection.", 409);
        const change = {};
        if (body.shiftMinutes !== undefined) {
            assert(integer(body.shiftMinutes, -4320, 4320), "Shift must be between -4320 and 4320 minutes");
            change.startsAt = new Date(+match.startsAt + body.shiftMinutes * 60000);
        }
        if (body.venue) change.venue = service.fixtureInput({ venue: body.venue }).venue;
        if (body.assignedScorer !== undefined) {
            await service.validateAssignment(body.assignedScorer, match.sport);
            change.assignedScorer = body.assignedScorer;
        }
        const candidate = { ...match.toObject(), ...change };
        if (change.startsAt) delete candidate.day;
        service.validateCalendar(candidate, festival);
        if (candidate.day !== undefined) change.day = candidate.day;
        planned.push({ match, change, candidate, warnings: [] });
    }
    const other = await Match.find({ matchId: { $nin: [...selected.keys()] } })
        .select("matchId startsAt title status venue participants assignedScorer durationMinutes").lean();
    for (const plan of planned) plan.warnings = [...other, ...planned.map(row => row.candidate)]
        .flatMap(m => service.conflicts(plan.candidate, m)).slice(0, 10);
    return planned;
}
router.post("/festival/admin/bulk/preview", ...head, async (req, res) => {
    const results = await bulkPlan(req.body || {});
    res.json(results.map(({ match, change, warnings }) => ({ id: match.matchId, title: match.title, startsAt: change.startsAt || match.startsAt, warnings })));
});
router.post("/festival/admin/bulk/commit", ...head, async (req, res) => {
    const rows = await bulkPlan(req.body || {});
    assert(req.body.acceptWarnings === true || !rows.some(row => row.warnings.length), "Confirm the reported scheduling warnings", 409);
    const report = await FestivalAudit.create({ actor: req.user.id, action: "bulk-fixture-edit",
        details: { rows: rows.map(row => ({ id: row.match.matchId, status: "pending", changes: row.change, warnings: row.warnings })) } });
    const changes = [];
    for (const [i, row] of rows.entries()) {
        const updated = await Match.findOneAndUpdate({ _id: row.match._id, revision: row.match.revision },
            { $set: row.change, $inc: { revision: 1 } }, { runValidators: true, returnDocument: "after" });
        const status = updated ? "updated" : "conflict";
        await FestivalAudit.updateOne({ _id: report._id }, { $set: { ["details.rows." + i + ".status"]: status } });
        if (updated) req.app.get("publish")("match:updated", snapshot(updated));
        changes.push({ title: row.match.title, status });
    }
    await FestivalAudit.updateOne({ _id: report._id }, { $set: { status: "complete" } });
    res.json({ rows: changes });
});

if (config.synthetic) {
    let timer, running = false, busy = false, speed = 1, tick = 0, lastError = "";
    const last = new Map();
    const state = () => ({ running, speed, lastError });
    async function step(req) {
        if (!running || busy) return;
        busy = true;
        try {
            const fixtures = await Match.find({ status: "live", assignedScorer: { $ne: null } }).limit(30);
            await Promise.allSettled(fixtures.map(async match => {
                if (Date.now() - (last.get(match.matchId) || 0) < frequencies[match.sport] / speed) return;
                last.set(match.matchId, Date.now());
                const scorer = await User.findOne({ _id: match.assignedScorer, isActive: true, role: "scorer" });
                if (!scorer) return;
                const card = snapshot(match);
                const command = card.sportState.detectedResult ? ["COMPLETE", {}] :
                    next(card, ++tick % 2 ? "A" : "B", tick);
                if (command) await execute(scorer, card.id, { commandId: randomUUID(), action: command[0],
                    expectedRevision: card.revision, data: command[1] }, req.app.get("publish"));
            }));
        } catch (err) { lastError = "Simulation step failed"; console.error(err); }
        finally { busy = false; }
    }
    router.get("/festival/admin/simulator", protect, requireHead, (_req, res) => res.json(state()));
    router.post("/festival/admin/simulator", ...head, (req, res) => {
        const { action } = req.body || {};
        assert(["start","pause","resume","accelerate","reset"].includes(action), "Unknown simulation action");
        if (action === "pause" || action === "reset") { running = false; clearInterval(timer); }
        if (action === "start" || action === "resume") {
            if (!running) { running = true; timer = setInterval(() => { void step(req); }, 200); timer.unref(); }
        }
        if (action === "accelerate") speed = speed >= 8 ? 1 : speed * 2;
        if (action === "reset") {
            assert(!busy, "Wait for the current simulation step to finish", 409);
            const child = spawn(process.execPath, ["scripts/seed-synthetic.js", "--reset"], {
                cwd: require("node:path").resolve(__dirname,"../.."), stdio: "ignore", windowsHide: true,
                env: { ...process.env, TEST_MONGO_URI: config.mongoUri, TEST_PORTAL_ORIGIN: config.portalOrigin, MATCHES: "28" },
            });
            busy = true;
            child.on("error", () => { busy = false; lastError = "Reset failed"; });
            child.on("exit", code => { busy = false; lastError = code ? "Reset failed" : ""; last.clear(); });
        }
        res.json(state());
    });
}
module.exports = router;
