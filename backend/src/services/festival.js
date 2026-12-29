const Institution = require("../models/Institution");
const Match = require("../models/Match");
const User = require("../models/user");
const { FestivalSettings, FestivalAudit } = require("../models/Festival");
const { allowedId, checkVersion } = require("./championship");
const scoring = require("../scoring");
const { assert, integer } = require("../scoring/common");
const normalize = value => String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
const strings = (value, count = 100) => Array.isArray(value) && value.length <= count &&
    value.every(item => typeof item === "string" && item.trim() && item.length <= 100);
const isoDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const same = (a,b) => normalize(a) === normalize(b);
const sortKeys = value => [value.name, value.shortName, ...(value.aliases || [])].map(normalize).filter(Boolean);

async function settings() {
    return await FestivalSettings.findById("current").lean() || new FestivalSettings().toObject();
}
async function audited(user, action, target, details, operation) {
    const record = await FestivalAudit.create({ actor: user.id, action, target, details });
    let output;
    try { output = await operation(); }
    catch (err) {
        await FestivalAudit.updateOne({ _id: record._id }, { $set: { status: "failed" } });
        throw err;
    }
    await FestivalAudit.updateOne({ _id: record._id }, { $set: { status: "complete" } });
    return output;
}
async function configure(body, user) {
    const { name, edition, days, venues, categories, defaults, finalized, tieRules } = body || {};
    assert(typeof name === "string" && name.trim() && name.length <= 100 && typeof edition === "string" &&
        edition.trim() && edition.length <= 32 && Array.isArray(days) && days.length === 3 && days.every(isoDay) &&
        days[1] > days[0] && days[2] > days[1] && strings(venues) && strings(categories) &&
        typeof finalized === "boolean" && Array.isArray(defaults) && defaults.length <= 100,
        "Enter a festival name, edition, three increasing dates, and valid venues and categories");
    assert(new Set(venues.map(normalize)).size === venues.length && new Set(categories.map(normalize)).size === categories.length,
        "Venues and categories must be distinct");
    await checkVersion(tieRules);
    const keys = new Set();
    const validated = defaults.map(row => {
        assert(row && scoring.SPORTS.includes(row.sport) && typeof row.category === "string" &&
            (!row.category || categories.some(category => same(category, row.category))), "Invalid default rule category");
        const key = row.sport + ":" + normalize(row.category);
        assert(!keys.has(key), "Only one default per sport and category");
        keys.add(key);
        return { sport: row.sport, category: row.category, rules: scoring.rules(row.sport, row.rules) };
    });
    const data = { name: name.trim(), edition: edition.trim(), days, venues, categories, defaults: validated, finalized, tieRules: tieRules || null };
    const before = await settings();
    return audited(user, "festival-settings", "current", { before, after: data }, () =>
        FestivalSettings.findByIdAndUpdate("current", { $set: data }, { upsert: true, returnDocument: "after", runValidators: true }));
}

function institutionInput(body, existing = {}) {
    const candidate = { name: existing.name, shortName: existing.shortName, aliases: existing.aliases || [],
        logo: existing.logo, active: existing.active !== false, ...body };
    const { name, shortName, aliases, logo, active } = candidate;
    assert(typeof name === "string" && name.trim() && name.length <= 120 &&
        typeof shortName === "string" && shortName.trim() && shortName.length <= 24 && strings(aliases, 30) &&
        typeof active === "boolean" && (!logo || typeof logo === "string" && logo.length <= 500 && (/^https:\/\/[^\s]+$/i.test(logo) || logo === existing.logo)),
    "Enter a name, short name, valid aliases and an optional HTTPS logo URL");
    const data = { name: name.trim(), shortName: shortName.trim(), aliases: aliases.map(item => item.trim()), logo: logo || "", active };
    return { ...data, identities: [...new Set(sortKeys(data))] };
}
function resolveInstitution(values, label) {
    const key = normalize(label);
    const found = values.filter(item => sortKeys(item).includes(key));
    assert(found.length === 1, found.length ? "Ambiguous institution: " + label : "Institution not found: " + label);
    return found[0];
}
function assertUniqueInstitution(data, institutions, id) {
    const collision = institutions.find(item => String(item._id) !== id &&
        sortKeys(item).some(key => data.identities.includes(key)));
    assert(!collision, "An institution already owns that name, abbreviation or alias: " + collision?.name, 409);
}
async function saveInstitution(body, id) {
    const original = id ? await Institution.findById(id) : null;
    assert(!id || original, "Institution not found", 404);
    const data = institutionInput(body, original || undefined);
    assertUniqueInstitution(data, await Institution.find().select("name shortName aliases").lean(), id);
    if (original) return Institution.findByIdAndUpdate(id, { $set: data }, { returnDocument: "after", runValidators: true });
    const entries = body.members ?? [];
    assert(Array.isArray(entries) && entries.length <= 150, "Invalid institution roster");
    const members = entries.map(memberInput);
    assert(new Set(members.map(item => item.identity)).size === members.length, "Duplicate roster entry");
    return Institution.create({ ...data, members });
}
function memberInput(body) {
    const { name, sport, kind, category = "", format = "" } = body;
    assert(typeof name === "string" && name.trim() && name.length <= 100 && scoring.SPORTS.includes(sport) &&
        ["team","participant"].includes(kind) && typeof category === "string" && category.length <= 80 &&
        ["", "team", "individual", "singles", "doubles", "relay"].includes(format), "Invalid roster entry");
    return { name: name.trim(), sport, kind, category: category.trim(), format,
        identity: [sport, category, name].map(normalize).join("|") };
}
async function saveMember(id, body) {
    const data = memberInput(body);
    const existing = await Institution.findById(id);
    assert(existing && existing.active !== false, "Institution is unavailable", 404);
    const duplicate = existing.members.some(row => memberInput(row).identity === data.identity);
    assert(!duplicate, "This roster entry already exists", 409);
    const updated = await Institution.findOneAndUpdate({ _id: id, active: { $ne: false },
        "members.149": { $exists: false }, "members.identity": { $ne: data.identity } },
        { $push: { members: data } }, { returnDocument: "after", runValidators: true });
    assert(updated, "Roster is full or the entry already exists", 409);
    return updated;
}

async function validateAssignment(value, sport) {
    if (value) assert(allowedId(String(value)) && await User.exists({
        _id: value, role: "scorer", isActive: true, allowedSports: sport,
    }), "Assignee must be an active scorekeeper for this sport");
}
function fixtureInput(body) {
    const fields = ["title", "startsAt", "category", "stage", "venue", "day", "assignedScorer", "durationMinutes"];
    const input = Object.fromEntries(fields.filter(key => body[key] !== undefined).map(key => [key, body[key]]));
    for (const [key, max] of [["title", 120], ["category", 80], ["stage", 80], ["venue", 120]]) {
        assert(input[key] === undefined || typeof input[key] === "string" && input[key].length <= max &&
            (!["title", "venue"].includes(key) || input[key].trim()), "Invalid " + key);
        if (typeof input[key] === "string") input[key] = input[key].trim();
    }
    assert(input.startsAt === undefined || typeof input.startsAt === "string" &&
        /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(input.startsAt) &&
        isoDay(input.startsAt.slice(0,10)) && Number.isFinite(Date.parse(input.startsAt)), "Use a valid date and time with a timezone");
    assert(input.day === undefined || integer(input.day, 0, 365), "Invalid festival day");
    assert(input.durationMinutes === undefined || integer(input.durationMinutes, 1, 720), "Duration must be between 1 and 720 minutes");
    return input;
}
function localDate(timestamp) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" })
        .formatToParts(new Date(timestamp));
    const get = type => parts.find(p => p.type === type).value;
    return get("year") + "-" + get("month") + "-" + get("day");
}
function validateCalendar(input, config) {
    if (config.venues.length) assert(config.venues.some(value => same(value, input.venue)), "Select a configured venue");
    if (config.categories.length) assert(config.categories.some(value => same(value, input.category)), "Select a configured category");
    if (config.days.length) {
        const actual = config.days.indexOf(localDate(input.startsAt));
        assert(actual >= 0 && (input.day === undefined || input.day === actual), "The scheduled date does not match the selected festival day");
        input.day = actual;
    }
}
function conflicts(a, b) {
    if (a.matchId && a.matchId === b.matchId || ["cancelled","postponed"].includes(b.status)) return [];
    const start = Date.parse(a.startsAt), other = Date.parse(b.startsAt);
    if (start >= other + (b.durationMinutes || 60) * 60000 || other >= start + (a.durationMinutes || 60) * 60000) return [];
    const issues = [];
    if (same(a.venue, b.venue)) issues.push("Venue overlap with " + b.title);
    if (a.participants?.some(p => b.participants?.some(q => p.memberId && String(p.memberId) === String(q.memberId)))) {
        issues.push("Entrant overlap with " + b.title);
    }
    if (a.assignedScorer && String(a.assignedScorer) === String(b.assignedScorer)) issues.push("Scorekeeper overlap with " + b.title);
    return issues;
}
async function findConflicts(input) {
    const start = Date.parse(input.startsAt);
    return (await Match.find({ startsAt: { $gte: new Date(start - 720 * 60000),
        $lt: new Date(start + (input.durationMinutes || 60) * 60000) }, status: { $nin: ["cancelled", "postponed"] } })
        .select("matchId startsAt durationMinutes title venue participants assignedScorer status").lean())
        .flatMap(fixture => conflicts(input, fixture));
}
async function prepareFixture(body, config) {
    config ||= await settings();
    assert(scoring.SPORTS.includes(body.sport), "Invalid sport");
    const input = fixtureInput(body);
    assert(input.title && input.startsAt && input.venue, "Title, scheduled time and venue are required");
    validateCalendar(input, config);
    const entries = body.participants;
    assert(Array.isArray(entries) && entries.length >= 2 && entries.length <= (scoring.isEvent(body.sport) ? 100 : 2) &&
        entries.every(row => row && allowedId(String(row.institutionId)) && allowedId(String(row.memberId))),
    "Select registered entrants");
    assert(new Set(entries.map(row => String(row.memberId))).size === entries.length, "Select distinct entrants");
    const institutions = await Institution.find({ _id: { $in: entries.map(row => row.institutionId) }, active: { $ne: false } });
    input.participants = entries.map(row => {
        const institution = institutions.find(item => item.id === String(row.institutionId));
        const member = institution?.members.id(row.memberId);
        assert(member && member.sport === body.sport && (!member.category || same(input.category, member.category)),
            "Entrant is not registered for this sport and category");
        return { institutionId: institution.id, memberId: member.id, name: member.name, institution: institution.name, logo: institution.logo };
    });
    if (!scoring.isEvent(body.sport)) {
        input.teamA = input.participants[0].name;
        input.teamB = input.participants[1].name;
    }
    await checkVersion(body.ruleVersion);
    await validateAssignment(input.assignedScorer, body.sport);
    assert(body.rules === undefined || body.rules && typeof body.rules === "object" && !Array.isArray(body.rules), "Invalid sport rules");
    const inherited = config.defaults.find(row => row.sport === body.sport && same(row.category, input.category)) ||
        config.defaults.find(row => row.sport === body.sport && !row.category);
    const rules = scoring.rules(body.sport, { ...inherited?.rules,
        ...(scoring.isEvent(body.sport) && input.stage && !same(input.stage, "final") ? { medals: 0 } : {}), ...body.rules });
    const externalId = body.externalId;
    assert(externalId === undefined || typeof externalId === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(externalId), "Invalid external fixture code");
    return { ...input, sport: body.sport, rules, ruleVersion: body.ruleVersion, externalId,
        engineVersion: 2, ...scoring.initial(body.sport, rules) };
}
async function canonicalSnapshots(matches, snapshot) {
    const ids = [...new Set(matches.flatMap(m => m.participants.map(p => p.institutionId && String(p.institutionId)).filter(Boolean)))];
    const records = new Map((await Institution.find({ _id: { $in: ids } }).select("name logo").lean())
        .map(inst => [String(inst._id), inst]));
    return matches.map(m => ({ ...snapshot(m), participants: m.participants.map(p => {
        const registry = records.get(String(p.institutionId));
        return { ...p.toObject(), ...(registry && { institution: registry.name, logo: registry.logo }) };
    }) }));
}
module.exports = { settings, configure, audited, institutionInput, resolveInstitution, assertUniqueInstitution, saveInstitution,
    memberInput, saveMember, fixtureInput, validateAssignment, validateCalendar, prepareFixture, conflicts, findConflicts,
    canonicalSnapshots, normalize, isoDay, localDate, same };
