const { assert, integer } = require("../scoring/common");
const Institution = require("../models/Institution");
const Match = require("../models/Match");
const { ChampionshipRules, Competition } = require("../models/Championship");
const { SPORTS } = require("../scoring");
const medals = ["gold", "silver", "bronze"];
const types = ["fixture", "event", "placement"];
const allowedId = id => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);
const keys = ["type", "sport", "category", "sourceId", "ranks", "medals", "weight", "drawPoints"];
function validateVersion(body) {
    const { label, synthetic = false, allocations, tiebreak = [] } = body || {};
    assert(typeof label === "string" && label.trim() && label.length <= 100 && typeof synthetic === "boolean" &&
        Array.isArray(allocations) && allocations.length <= 100 && Array.isArray(tiebreak) &&
        new Set(tiebreak).size === tiebreak.length && tiebreak.every(item => medals.includes(item) || item === "medals"),
    "Invalid championship rule version");
    for (const row of allocations) {
        assert(row && Object.keys(row).every(k => keys.includes(k)) && types.includes(row.type) &&
            (row.sport === undefined || SPORTS.includes(row.sport)) &&
            (row.category === undefined || typeof row.category === "string" && row.category.length <= 80) &&
            (row.sourceId === undefined || typeof row.sourceId === "string" && row.sourceId.length <= 80) &&
            (row.ranks === undefined || Array.isArray(row.ranks) && row.ranks.length <= 100 &&
                row.ranks.every(n => integer(n, 0, 100000))) &&
            (row.medals === undefined || row.medals && typeof row.medals === "object" && !Array.isArray(row.medals) &&
                Object.entries(row.medals).every(([key, count]) => medals.includes(key) && integer(count, 0, 100000))) &&
            (row.drawPoints === undefined || (row.type === "fixture" && integer(row.drawPoints, 0, 100000))) &&
            (row.weight === undefined || typeof row.weight === "number" && row.weight >= 0 && row.weight <= 100),
        "Invalid championship allocation");
    }
    return { label, synthetic, allocations, tiebreak };
}
async function checkVersion(id) {
    assert(!id || (allowedId(String(id)) && await ChampionshipRules.exists({ _id: id })), "Unknown championship rule version");
}
async function allocations(source, placements) {
    const version = source.ruleVersion ? await ChampionshipRules.findById(source.ruleVersion).lean() : null;
    assert(!source.ruleVersion || version, "Championship rule version is missing");
    return calculateAwards(source, placements, version);
}
function calculateAwards(source, placements, version) {
    const matches = (version && (!version.synthetic || require("../config/config").synthetic) ? version.allocations : []).filter(row => row.type === source.type &&
        (!row.sport || row.sport === source.sport) && (!row.category || row.category === source.category) &&
        (!row.sourceId || row.sourceId === source.id));
    const specificity = row => Number(Boolean(row.sourceId)) * 4 + Number(Boolean(row.sport)) * 2 + Number(Boolean(row.category));
    matches.sort((a, b) => specificity(b) - specificity(a));
    assert(matches.length <= 1 || specificity(matches[0]) > specificity(matches[1]), "Ambiguous championship allocations");
    const row = matches[0];
    return placements.flatMap(entry => {
        const medal = source.type === "fixture" ? null : entry.medal ?? null;
        const amount = (entry.rank === null ? row?.drawPoints || 0 : row?.ranks?.[entry.rank - 1] || 0) +
            (medal ? row?.medals?.[medal] || 0 : 0);
        if (!medal && !amount) return [];
        return [{ institutionId: String(entry.institutionId), rank: entry.rank, medal,
            points: Math.round(amount * (row?.weight ?? 1) * 1000) / 1000 }];
    });
}
function fixturePlacements(match, result) {
    if (result.kind === "event") return result.rankings.filter(row => row.rank).map(row => ({
        institutionId: match.participants[row.entrant].institutionId, rank: row.rank, medal: row.medal,
    }));
    if (result.kind === "winner") return ["A", "B"].map((team, index) => ({
        institutionId: match.participants[index].institutionId, rank: team === result.winner ? 1 : 2,
    }));
    if (result.kind === "draw") return match.participants.slice(0, 2).map(person => ({
        institutionId: person.institutionId, rank: null,
    }));
    return [];
}
async function standings(filter = {}) {
    const [matches, competitions, institutions, version] = await Promise.all([
        Match.find({ "official.awards.0": { $exists: true } }).select("sport official").lean(),
        Competition.find({ "official.awards.0": { $exists: true } }).select("sport official").lean(),
        Institution.find().select("name shortName logo").lean(),
        filter.tieRules ? ChampionshipRules.findById(filter.tieRules).lean() : null,
    ]);
    const totals = new Map(institutions.filter(i => !filter.institutionId || String(i._id) === filter.institutionId)
        .map(i => [String(i._id), { id: String(i._id), name: i.name, shortName: i.shortName, logo: i.logo,
            points: 0, medals: { gold: 0, silver: 0, bronze: 0 }, sports: {} }]));
    for (const item of [...matches, ...competitions]) {
        if (filter.sport && filter.sport !== item.sport) continue;
        for (const award of item.official.awards) {
            const total = totals.get(String(award.institutionId));
            if (!total) continue;
            const bySport = total.sports[item.sport] ||= { points: 0, medals: { gold: 0, silver: 0, bronze: 0 } };
            total.points += award.points;
            bySport.points += award.points;
            if (award.medal) { total.medals[award.medal]++; bySport.medals[award.medal]++; }
        }
    }
    const count = (row, kind) => kind === "medals" ? Object.values(row.medals).reduce((a, b) => a + b, 0) : row.medals[kind];
    const tiebreak = version?.tiebreak || [];
    const metric = (a, b) => b.points - a.points || tiebreak.map(k => count(b, k) - count(a, k)).find(Boolean) || 0;
    const rows = [...totals.values()];
    for (const row of rows) {
        row.points = Math.round(row.points * 1000) / 1000;
        for (const sport of Object.values(row.sports)) sport.points = Math.round(sport.points * 1000) / 1000;
    }
    rows.sort((a, b) => metric(a, b) || a.name.localeCompare(b.name));
    return rows.map((row, index) => ({ ...row, rank: index && metric(rows[index - 1], row) === 0
        ? rows.findIndex(item => metric(item, row) === 0) + 1 : index + 1 }));
}
module.exports = { allowedId, medals, validateVersion, checkVersion, allocations, calculateAwards, fixturePlacements, standings };
