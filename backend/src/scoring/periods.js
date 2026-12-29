const { assert, side, other, pair, leader, won, draw, config, number, oneOf, boolean } = require("./common");
const defaults = {
    Basketball: [4, 600, 1, 300, "overtime", "down"],
    Football: [2, 2700, 2, 900, "draw", "up"],
    Hockey: [4, 900, 0, 300, "shootout", "down"],
    "Water Polo": [4, 480, 0, 180, "shootout", "down"],
};
function rules(sport, input) {
    const [periods, duration, extraPeriods, extraDuration, ties, clock] = defaults[sport];
    const r = config({ periods, duration, extraPeriods, extraDuration, ties, clock, shootoutKicks: 5 },
        { periods: number(1, 12), duration: number(1, 7200), extraPeriods: number(0, 12),
            extraDuration: number(1, 3600), ties: oneOf("draw", "overtime", "shootout", "extra-shootout"),
            clock: oneOf("off", "up", "down"), shootoutKicks: number(1, 20) }, input);
    assert(!["overtime", "extra-shootout"].includes(r.ties) || r.extraPeriods > 0, "Configure extra periods");
    assert(sport !== "Basketball" || !r.ties.includes("shootout"), "Basketball does not use shootouts");
    return r;
}
const period = phase => ({ phase, score: pair(), stoppage: 0 });
const start = () => ({ phase: "regulation", interval: false, periods: [period("regulation")], shootout: null, winner: null, ended: false });
const current = s => s.periods.at(-1);
const total = (s, phase) => s.periods.reduce((sum, p) => {
    if (!phase || p.phase === phase) for (const team of ["A", "B"]) sum[team] += p.score[team];
    return sum;
}, pair());
function freshClock(s, r) {
    const p = current(s);
    return { mode: s.phase === "shootout" || s.ended ? "off" : r.clock,
        durationMs: ((p.phase === "regulation" ? r.duration : r.extraDuration) + p.stoppage) * 1000,
        elapsedMs: 0, startedAt: null };
}
function elapsed(clock, now) {
    return Math.min(clock.durationMs, clock.elapsedMs + (clock.startedAt
        ? Math.max(0, now - Date.parse(clock.startedAt)) : 0));
}
function clockAction(clock, action, data, now) {
    assert(clock.mode !== "off", "Match clock is disabled", 409);
    if (action === "CLOCK_START") {
        assert(!clock.startedAt && clock.elapsedMs < clock.durationMs, "Clock is running or expired", 409);
        return { ...clock, startedAt: now.toISOString() };
    }
    if (action === "CLOCK_PAUSE") return { ...clock, elapsedMs: elapsed(clock, now), startedAt: null };
    if (action === "CLOCK_RESET") return { ...clock, elapsedMs: 0, startedAt: null };
    assert(action === "CLOCK_SET" && Number.isSafeInteger(data.seconds) && data.seconds >= 0 &&
        data.seconds * 1000 <= clock.durationMs, "Enter elapsed seconds within the period");
    return { ...clock, elapsedMs: data.seconds * 1000, startedAt: null };
}
function endPeriod(s, r, first) {
    const count = s.periods.filter(p => p.phase === s.phase).length;
    const regulation = s.phase === "regulation";
    const limit = regulation ? r.periods : r.extraPeriods;
    const winner = leader(total(s));
    if (count < limit || (!regulation && r.ties === "overtime" && !winner)) {
        assert(s.periods.length < 60, "Period limit reached", 409);
        s.periods.push(period(s.phase));
        s.interval = true;
    } else if (!winner && regulation && ["overtime", "extra-shootout"].includes(r.ties)) {
        s.phase = "extra";
        s.periods.push(period("extra"));
        s.interval = true;
    } else if (!winner && r.ties.includes("shootout")) {
        s.phase = "shootout";
        s.interval = false;
        s.shootout = { next: side(first || "A"), attempts: [] };
    } else {
        s.winner = winner;
        s.interval = false;
        s.ended = true;
    }
}
function apply(s, r, action, data, ctx) {
    if (action.startsWith("CLOCK_")) {
        assert(!s.ended, "Match play has ended", 409);
        ctx.clock = clockAction(ctx.clock, action, data, ctx.at);
        if (action === "CLOCK_START") s.interval = false;
    } else if (action === "POINT") {
        assert(!s.ended && s.phase !== "shootout", "Normal scoring is closed", 409);
        const delta = data.delta ?? 1;
        assert(ctx.sport === "Basketball" ? [1, 2, 3].includes(delta) : delta === 1, "Invalid scoring increment");
        current(s).score[side(data.team)] += delta;
        s.interval = false;
    } else if (action === "END_PERIOD") {
        assert(!s.ended && s.phase !== "shootout", "No active period", 409);
        endPeriod(s, r, data.first);
        ctx.clock = freshClock(s, r);
    } else if (action === "STOPPAGE") {
        assert(ctx.sport === "Football" && s.phase !== "shootout" && !s.ended &&
            Number.isInteger(data.seconds) && data.seconds >= 0 && data.seconds <= 1800, "Invalid stoppage time");
        current(s).stoppage = data.seconds;
        ctx.clock = { ...ctx.clock, durationMs: freshClock(s, r).durationMs };
    } else if (action === "KICK") {
        assert(!s.ended && s.phase === "shootout" && s.shootout.next === data.team &&
            typeof data.scored === "boolean" && s.shootout.attempts.length < 100, "Invalid shootout attempt");
        s.shootout.attempts.push({ team: data.team, scored: data.scored });
        s.shootout.next = other(data.team);
        const attempts = pair(), goals = pair();
        for (const kick of s.shootout.attempts) {
            attempts[kick.team]++;
            if (kick.scored) goals[kick.team]++;
        }
        const best = leader(goals);
        if (best && ((attempts.A >= r.shootoutKicks && attempts.A === attempts.B) ||
            (Math.max(attempts.A, attempts.B) <= r.shootoutKicks &&
                goals[best] - goals[other(best)] > r.shootoutKicks - attempts[other(best)]))) {
            s.winner = best;
            s.ended = true;
        }
    } else return false;
    return true;
}
function view(s) {
    const goals = pair();
    for (const kick of s.shootout?.attempts || []) if (kick.scored) goals[kick.team]++;
    return { ...s, totals: total(s), regulation: total(s, "regulation"), extra: total(s, "extra"),
        periodNumber: s.periods.filter(p => p.phase === s.phase).length,
        shootout: s.shootout ? { ...s.shootout, goals } : null };
}
module.exports = { rules, start, apply, view, clock: freshClock, elapsed,
    result: s => s.ended ? s.winner ? won(s.winner) : draw() : null,
    display: s => Object.values(total(s)).map(String) };
