const { assert, integer, config, number, oneOf, text } = require("./common");
function rules(sport, input) {
    const r = config({ measure: "time", event: sport === "Aquatics" ? "Freestyle" : "Track",
        unit: "s", distance: 100, qualifiers: 0, medals: 3, ties: "shared" }, {
        measure: oneOf("time", "distance", "height", "position"), event: text(), unit: text(16),
        distance: number(0, 50000), qualifiers: number(0, 100), medals: number(0, 3), ties: oneOf("shared", "official"),
    }, input);
    assert(sport !== "Aquatics" || ["time", "position"].includes(r.measure), "Aquatics requires time or position");
    return r;
}
const start = () => ({ marks: {} });
function apply(s, r, action, d, ctx) {
    if (!["MARK", "RANK_OVERRIDE"].includes(action)) return false;
    s.marks ||= {};
    assert(integer(d.entrant, 0, ctx.participants.length - 1), "Unknown entrant");
    if (action === "RANK_OVERRIDE") {
        assert(ctx.user.role === "head" && d.reason?.trim() && s.marks[d.entrant]?.status === "OK" &&
            (d.position === null || integer(d.position, 1, ctx.participants.length)), "Head reason and valid position required");
        s.marks[d.entrant].override = d.position;
    } else {
        assert(["OK", "DNS", "DNF", "DSQ"].includes(d.status), "Invalid result status");
        assert(d.status !== "OK" || (r.measure === "position" ? integer(d.value, 1, ctx.participants.length) :
            typeof d.value === "number" && Number.isFinite(d.value) && d.value > 0 && d.value <= 100000), "Invalid measurement");
        s.marks[d.entrant] = { status: d.status, value: d.status === "OK" ? d.value : null };
    }
    return true;
}
function view(s, r, ctx) {
    const entries = Object.entries(s.marks || {}).map(([entrant, mark]) => ({ entrant: Number(entrant), ...mark }));
    const descending = ["height", "distance"].includes(r.measure);
    const ranked = entries.filter(item => item.status === "OK")
        .sort((a, b) => (descending ? b.value - a.value : a.value - b.value) || a.entrant - b.entrant);
    const medalNames = ["gold", "silver", "bronze"];
    const provisional = ranked.map((entry, index) => {
        const computed = r.measure === "position" ? entry.value : ranked.findIndex(row => row.value === entry.value) + 1;
        const rank = entry.override ?? computed;
        const unresolved = r.ties === "official" && entry.override == null &&
            ranked.some((row, j) => j !== index && row.value === entry.value);
        return { ...entry, rank: unresolved ? null : rank, medal: !unresolved && rank <= r.medals ? medalNames[rank - 1] : null,
            qualified: !unresolved && rank <= r.qualifiers };
    });
    return { rankings: [...provisional.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity)),
        ...entries.filter(item => item.status !== "OK")], entered: entries.length, participants: ctx.participants.length };
}
function result(s, r, ctx) {
    const v = view(s, r, ctx);
    const ranks = v.rankings.filter(row => row.status === "OK").map(row => row.rank);
    return v.entered === v.participants && (r.ties !== "official" || new Set(ranks).size === ranks.length) && !v.rankings.some(row => row.status === "OK" && row.rank === null)
        ? { kind: "event", rankings: v.rankings } : null;
}
module.exports = { rules, start, apply, view, result, display: () => ["", ""] };
