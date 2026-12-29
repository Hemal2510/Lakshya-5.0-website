const { assert, integer, side, other, won, draw, config, number, oneOf } = require("./common");
function rules(input) {
    const r = config({ overs: 20, teamSize: 11, wickets: 10, tiebreak: "draw", superOvers: 1,
        widePenalty: 1, noBallPenalty: 1 }, {
        overs: number(1, 50), teamSize: number(2, 15), wickets: number(1, 14), tiebreak: oneOf("draw", "super-over"),
        superOvers: number(1, 5), widePenalty: number(1, 5), noBallPenalty: number(1, 5),
    }, input);
    assert(r.wickets < r.teamSize, "Wicket limit must be below team size");
    return r;
}
const innings = (team, ballLimit, wicketLimit, target = null) => ({
    team, ballLimit, wicketLimit, target, runs: 0, wickets: 0, balls: 0, deliveryCount: 0,
    extras: { wide: 0, "no-ball": 0, bye: 0, "leg-bye": 0, penalty: 0 },
    overs: [], recent: [], closed: null,
});
const start = r => ({ innings: [innings("A", r.overs * 6, r.wickets)], outcome: null });
const active = s => s.innings.at(-1);
const allowed = {
    legal: ["bowled", "caught", "lbw", "stumped", "hit-wicket", "run-out", "obstructing", "hit-ball-twice"],
    wide: ["stumped", "hit-wicket", "run-out", "obstructing"],
    "no-ball": ["run-out", "obstructing", "hit-ball-twice"],
    penalty: [],
};
function delivery(i, r, d) {
    const { kind = "legal", bat = 0, extras = 0, extraType, dismissal, penalty = 0 } = d;
    assert(Object.hasOwn(allowed, kind) && [bat, extras, penalty].every(n => integer(n, 0, 20)), "Invalid delivery");
    assert(!dismissal || allowed[kind].includes(dismissal), "Dismissal is invalid for this delivery");
    assert(!["bowled", "caught", "lbw", "stumped", "hit-wicket"].includes(dismissal) || (!bat && !extras),
        "Completed runs are invalid for this dismissal");
    if (kind === "penalty") assert(penalty > 0 && !bat && !extras && !extraType, "Enter a standalone penalty");
    if (kind === "wide") assert(!bat && !extraType, "Wides cannot include bat runs, byes or leg byes");
    if (kind === "legal" || kind === "no-ball") {
        assert((!extraType && !extras) || (extras > 0 && !bat && ["bye", "leg-bye"].includes(extraType)),
            "Use either bat runs or a valid bye type");
    }
    const mandatory = kind === "wide" ? r.widePenalty + extras : kind === "no-ball" ? r.noBallPenalty : 0;
    if (mandatory) i.extras[kind] += mandatory;
    if (extraType) i.extras[extraType] += extras;
    i.extras.penalty += penalty;
    const runs = bat + mandatory + (extraType ? extras : 0) + penalty;
    const over = Math.min(i.ballLimit / 6 - 1, Math.floor(i.balls / 6));
    i.overs[over] ||= { runs: 0, wickets: 0, balls: 0 };
    const row = i.overs[over];
    row.runs += runs;
    i.runs += runs;
    if (kind === "legal") { i.balls++; row.balls++; }
    if (dismissal) { i.wickets++; row.wickets++; }
    i.deliveryCount++;
    i.recent.push({ kind, runs, dismissal, bat, extras, extraType, penalty, legalBall: i.balls });
    if (i.recent.length > 12) i.recent.shift();
}
function boundary(i) {
    return i.target !== null && i.runs >= i.target ? "chased" : i.wickets >= i.wicketLimit ? "all-out" :
        i.balls >= i.ballLimit ? "overs" : null;
}
function apply(s, r, action, d, ctx) {
    assert(!s.outcome, "Cricket match has ended", 409);
    const i = active(s);
    if (action === "BATTING_FIRST") {
        assert(s.innings.length === 1 && !i.deliveryCount, "Batting order is locked", 409);
        i.team = side(d.team);
    } else if (action === "DELIVERY") {
        assert(!i.closed && !boundary(i), "Confirm the completed innings", 409);
        delivery(i, r, d);
    } else if (action === "REVISE_TARGET") {
        assert(ctx.user.role === "head" && d.reason?.trim() && i.target !== null && !i.closed &&
            integer(d.target, 1, 10000) && (d.overs === undefined || integer(d.overs, Math.max(1, Math.ceil(i.balls / 6)), r.overs)),
            "Head must provide a reason, valid chase target and valid overs");
        i.target = d.target;
        if (d.overs !== undefined) i.ballLimit = d.overs * 6;
    } else if (action === "CONFIRM_INNINGS") {
        assert(!i.closed && (boundary(i) || (ctx.user.role === "head" && d.reason?.trim())), "Innings is still in progress", 409);
        i.closed = boundary(i) || "official";
        const n = s.innings.length;
        if (n % 2) s.innings.push(innings(other(i.team), i.ballLimit, i.wicketLimit, i.runs + 1));
        else if (i.runs >= i.target) s.outcome = { ...won(i.team), margin: i.wicketLimit - i.wickets, unit: "wickets" };
        else if (i.runs < i.target - 1) s.outcome = { ...won(other(i.team)), margin: i.target - 1 - i.runs, unit: "runs" };
        else if (r.tiebreak === "super-over" && n < 2 + r.superOvers * 2) s.innings.push(innings(i.team, 6, Math.min(2, r.wickets)));
        else s.outcome = draw();
    } else return false;
    return true;
}
const overs = balls => Math.floor(balls / 6) + "." + balls % 6;
function view(s) {
    const i = active(s);
    const remaining = i.ballLimit - i.balls;
    const required = i.target === null ? null : Math.max(0, i.target - i.runs);
    return { ...s, innings: s.innings.map(item => ({ ...item, oversDisplay: overs(item.balls) })),
        battingTeam: i.team, inningsNumber: s.innings.length, completion: boundary(i), target: i.target,
        ballsRemaining: remaining, runsRequired: required, wicketsRemaining: i.wicketLimit - i.wickets,
        runRate: i.balls ? i.runs * 6 / i.balls : null,
        requiredRate: required !== null && remaining > 0 ? required * 6 / remaining : null };
}
module.exports = { rules, start, apply, view, result: s => s.outcome,
    display: s => ["A", "B"].map(team => {
        const i = s.innings.slice(0, 2).find(item => item.team === team);
        return i ? i.runs + "/" + i.wickets : "0/0";
    }) };
