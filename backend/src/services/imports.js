const Match = require("../models/Match");
const Institution = require("../models/Institution");
const User = require("../models/user");
const { FestivalAudit } = require("../models/Festival");
const { assert } = require("../scoring/common");
const { isEvent, SPORTS } = require("../scoring");
const { csv, parseFile } = require("./spreadsheets");
const service = require("./festival");

const templates = {
    institutions: [["Institution name", "Short name", "Aliases", "Logo URL"], ["Aster Institute", "ASTER", "Aster College;Aster University", ""]],
    teams: [["Institution", "Name", "Sport", "Category", "Format"], ["ASTER", "Aster Football A", "Football", "Men", "team"]],
    participants: [["Institution", "Name", "Sport", "Category", "Format"], ["ASTER", "Fictional Entrant", "Athletics", "Women", "individual"]],
    fixtures: [["Fixture code","Title","Sport","Day","Start (ISO with timezone)","Venue","Category","Stage","Duration (minutes)","Institution A","Team A","Institution B","Team B","Scorekeeper username"],
        ["football-001","Aster vs Cedar","Football","1","2030-02-10T09:00:00+05:30","Main field","Men","Pool","60","ASTER","Aster Football A","CEDAR","Cedar Football A",""]],
    events: [["Fixture code","Title","Sport","Day","Start (ISO with timezone)","Venue","Category","Stage","Duration (minutes)","Entrants (Institution:Name;...)","Scorekeeper username"],
        ["athletics-001","100 m final","Athletics","1","2030-02-10T10:00:00+05:30","Track","Women","Final","30","ASTER:Fictional Entrant;CEDAR:Fictional Runner",""]],
};
const required = {
    institutions: ["institution name","short name"],
    teams: ["institution","name","sport"], participants: ["institution","name","sport"],
    fixtures: ["fixture code","title","sport","day","start (iso with timezone)","venue","institution a","team a","institution b","team b"],
    events: ["fixture code","title","sport","day","start (iso with timezone)","venue","entrants (institution:name;...)"],
};
const sportOf = input => SPORTS.find(sport => service.same(sport, input));
async function preview(type, file, voice = {}) {
    assert(Object.hasOwn(templates,type), "Unknown import template");
    const parsed = await parseFile(file.filename, file.data);
    assert(required[type].every(header => parsed.headers.includes(header)), "Required columns are missing. Download the correct template.");
    const [institutions, matches, users, festival] = await Promise.all([
        Institution.find().lean(), Match.find().select("externalId matchId title venue startsAt durationMinutes assignedScorer participants status sport category").lean(),
        User.find({ role: "scorer", isActive: true }).select("username allowedSports").lean(), service.settings(),
    ]);
    const imported = [], keys = new Set();
    const results = [];
    function member(inst, name, sport, category) {
        const eligible = inst.members.filter(row => service.same(row.name, name) && row.sport === sport &&
            (!row.category || service.same(row.category, category)));
        assert(inst.active !== false && eligible.length === 1, "Entrant not found or ambiguous: " + name + " (" + inst.shortName + ")");
        return { institutionId: String(inst._id), memberId: String(eligible[0]._id) };
    }
    for (const row of parsed.rows) {
        const v = row.values;
        const warnings = [];
        let plan, label = v.title || v.name || v["institution name"] || "Row " + row.line;
        try {
            assert(!row.error, row.error);
            assert(required[type].every(key => Boolean(v[key])), "Complete the required columns");
            if (type === "institutions") {
                const data = service.institutionInput({ name: v["institution name"], shortName: v["short name"],
                    aliases: (v.aliases || "").split(";").map(value => value.trim()).filter(Boolean), logo: v["logo url"] || "" });
                service.assertUniqueInstitution(data, [...institutions, ...imported]);
                imported.push({ ...data, _id: "row-" + row.line });
                plan = { data };
            } else if (["teams","participants"].includes(type)) {
                const inst = service.resolveInstitution(institutions, v.institution);
                const data = service.memberInput({ name: v.name, sport: sportOf(v.sport), kind: type === "teams" ? "team" : "participant",
                    category: v.category || "", format: v.format || (type === "teams" ? "team" : "individual") });
                const key = String(inst._id) + "/" + data.identity;
                assert(inst.active !== false, "Institution is inactive");
                assert(!festival.categories.length || !data.category || festival.categories.some(category => service.same(category, data.category)), "Invalid category");
                assert(!keys.has(key) && !inst.members.some(item => service.memberInput(item).identity === data.identity), "Duplicate roster entry");
                keys.add(key);
                plan = { id: String(inst._id), data };
            } else {
                const sport = sportOf(v.sport);
                assert(sport && isEvent(sport) === (type === "events"), "Choose a supported sport for this template");
                assert(["1","2","3"].includes(v.day), "Use festival day 1, 2 or 3");
                const names = type === "events" ? v["entrants (institution:name;...)"].split(";").map(entry => {
                    const separator = entry.indexOf(":");
                    assert(separator > 0, "Enter each event entrant as Institution:Name");
                    return [entry.slice(0, separator), entry.slice(separator + 1)];
                }) : [[v["institution a"],v["team a"]],[v["institution b"],v["team b"]]];
                const participants = names.map(([inst, name]) => member(service.resolveInstitution(institutions, inst), name, sport, v.category));
                const code = service.normalize(v["fixture code"]);
                assert(!keys.has(code), "Duplicate fixture code in this file");
                keys.add(code);
                if (matches.some(m => service.same(m.externalId, code))) {
                    results.push({ line: row.line, label, warnings: ["Fixture code already exists. No records will be overwritten."], skip: true });
                    continue;
                }
                const assigned = v["scorekeeper username"] && users.find(user => service.same(user.username,v["scorekeeper username"]));
                assert(!v["scorekeeper username"] || assigned?.allowedSports.includes(sport), "Scorekeeper is unavailable for this sport");
                const data = await service.prepareFixture({ externalId: code, sport, title: v.title, participants,
                    startsAt: v["start (iso with timezone)"], day: Number(v.day) - 1, venue: v.venue,
                    category: v.category || "", stage: v.stage || "", durationMinutes: v["duration (minutes)"] ? Number(v["duration (minutes)"]) : 60,
                    assignedScorer: assigned ? String(assigned._id) : null, ruleVersion: voice.ruleVersion }, festival);
                const key = [data.sport, new Date(data.startsAt).toISOString(), service.normalize(data.venue),
                    data.participants.map(p => String(p.memberId)).sort().join("|")].join("/");
                assert(![...matches, ...imported].some(m => m.sport === data.sport &&
                    [m.sport,new Date(m.startsAt).toISOString(),service.normalize(m.venue),m.participants.map(p => String(p.memberId)).sort().join("|")].join("/") === key),
                "A fixture with these entrants, venue and time already exists");
                warnings.push(...[...matches, ...imported].flatMap(other => service.conflicts(data, other)).slice(0, 10));
                imported.push(data);
                plan = { data };
            }
            results.push({ line: row.line, label, warnings, plan });
        } catch (err) {
            if (!err.status && err.name !== "ValidationError") throw err;
            results.push({ line: row.line, label, error: err.message, warnings });
        }
    }
    return results.map((row, index) => ({ ...row, source: parsed.rows[index].values }));
}
async function commit(type, file, user, publish) {
    const rows = await preview(type, file, file);
    assert(!rows.some(row => row.error), "Fix invalid rows and preview again before importing", 409);
    assert(file.acceptWarnings === true || !rows.some(row => !row.skip && row.warnings.length), "Confirm scheduling warnings first", 409);
    const journal = await FestivalAudit.create({ actor: user.id, action: "bulk-import", target: type,
        details: { filename: file.filename, rows: rows.map(({ line, label, warnings, skip }) =>
            ({ line, label, warnings, status: skip ? "skipped" : "pending" })) } });
    let created = 0, failed = 0;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (row.skip) continue;
        let status, message;
        try {
            const { id, data } = row.plan;
            if (type === "institutions") await service.saveInstitution(data);
            else if (type === "teams" || type === "participants") await service.saveMember(id, data);
            else await publish(await Match.create(data));
            created++;
            status = "created";
        } catch (err) {
            failed++;
            status = "failed";
            message = err.code === 11000 ? "A matching record was created concurrently" : err.status ? err.message : "Could not save this row";
        }
        await FestivalAudit.updateOne({ _id: journal._id }, { $set: {
            ["details.rows." + i + ".status"]: status, ...(message && { ["details.rows." + i + ".error"]: message }),
        } });
    }
    const summary = await FestivalAudit.findByIdAndUpdate(journal._id, { $set: { status: "complete" } }, { returnDocument: "after" });
    return { auditId: journal.id, created, failed, rows: summary.details.rows };
}
module.exports = { templates, preview, commit, csv };
