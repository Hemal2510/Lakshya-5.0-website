const assert = require("node:assert/strict");
const test = require("node:test");
const scoring = require("../src/scoring");
const { evolve, snapshot } = require("../src/services/scoring");

const users = { scorer: { id: "scorer", role: "scorer" }, head: { id: "head", role: "head" } };
function fixture(sport, options) {
    const rules = scoring.rules(sport, options);
    const match = { sport, engineVersion: 2, participants: [{ name: "A" }, { name: "B" }, { name: "C" }],
        rules, ...scoring.initial(sport, rules), status: "live", resultStatus: "live", history: [], revision: 0 };
    const at = new Date("2030-01-01T10:00:00Z");
    function run(action, data = {}, role = "scorer", offset = 0) {
        const before = { ...match, history: undefined };
        const time = new Date(+at + offset);
        Object.assign(match, evolve(match, users[role], action, data, time));
        match.history.push({ before, action, data, commandId: "unit-" + match.revision++, actor: users[role].id, at: time });
        return match;
    }
    const points = (team, count, delta) => { for (let n = 0; n < count; n++) run("SCORE:POINT", { team, delta }); };
    return { match, run, points, view: () => snapshot(match).sportState };
}
test("basketball scoring, period clock recovery, overtime, undo, approved outcome", () => {
    const { match, run, points, view } = fixture("Basketball", { periods: 1, duration: 10, extraDuration: 5 });
    run("SCORE:CLOCK_START");
    run("SCORE:CLOCK_PAUSE", {}, "scorer", 4000);
    assert.equal(match.clock.elapsedMs, 4000);
    run("SCORE:CLOCK_START", {}, "scorer", 8000);
    const recovered = JSON.parse(JSON.stringify(match.clock));
    assert.equal(require("../src/scoring/periods").elapsed(recovered, new Date("2030-01-01T10:00:09Z")), 5000);
    points("A", 1, 3); points("B", 1, 3);
    assert.throws(() => points("A", 1, 4), { status: 400 });
    run("SCORE:END_PERIOD");
    assert.equal(view().phase, "extra");
    assert.equal(match.clock.durationMs, 5000);
    points("A", 1, 2);
    run("UNDO", { targetCommandId: match.history.at(-1).commandId });
    assert.equal(view().totals.A, 3);
    points("A", 1, 1); run("SCORE:END_PERIOD");
    run("COMPLETE");
    assert.deepEqual(match.result, { kind: "winner", winner: "A" });
    assert.equal(match.resultStatus, "submitted");
    assert.throws(() => run("APPROVE"), { status: 403 });
    run("APPROVE", {}, "head");
    assert.equal(match.resultStatus, "official");
});
for (const sport of ["Football", "Hockey", "Water Polo"]) {
    test(sport + ": period progression, shootout order and sudden death", () => {
        const { run, points, view, match } = fixture(sport, { periods: 2, ties: "shootout", shootoutKicks: 1 });
        points("A", 1); run("SCORE:END_PERIOD");
        assert.equal(view().periodNumber, 2);
        points("B", 1); run("SCORE:END_PERIOD");
        assert.throws(() => run("SCORE:KICK", { team: "B", scored: true }), { status: 400 });
        run("SCORE:KICK", { team: "A", scored: true });
        run("SCORE:KICK", { team: "B", scored: true });
        assert.equal(view().winner, null);
        run("SCORE:KICK", { team: "A", scored: false });
        run("SCORE:KICK", { team: "B", scored: true });
        run("COMPLETE");
        assert.equal(match.result.winner, "B");
        assert.deepEqual(view().regulation, { A: 1, B: 1 });
    });
}
test("football can use a count-up clock and extra time without conflating its scores", () => {
    const { run, points, view, match } = fixture("Football", { periods: 1, extraPeriods: 1, ties: "extra-shootout" });
    run("SCORE:STOPPAGE", { seconds: 30 });
    assert.equal(match.clock.durationMs, 2730000);
    run("SCORE:END_PERIOD"); points("B", 1); run("SCORE:END_PERIOD");
    assert.deepEqual(view().extra, { A: 0, B: 1 });
    run("COMPLETE");
    assert.equal(match.result.winner, "B");
});
test("volleyball uses its deciding-set target, extended deuce and separate confirmation", () => {
    const { run, points, view, match } = fixture("Volleyball", { bestOf: 3, target: 3, decidingTarget: 2 });
    for (const team of ["A", "B"]) { points(team, 3); run("SCORE:CONFIRM_GAME"); run("SCORE:NEXT_GAME"); }
    points("A", 1); points("B", 1); points("A", 1);
    assert.equal(view().pending, null);
    assert.equal(view().pointFor.A, "match");
    points("A", 1);
    assert.throws(() => points("A", 1), { status: 409 });
    run("SCORE:CONFIRM_GAME"); run("COMPLETE");
    assert.equal(match.result.winner, "A");
    assert.equal(view().history.length, 3);
});
test("badminton wins at 3029", () => {
    const { points, view } = fixture("Badminton");
    for (let i = 0; i < 29; i++) { points("A", 1); points("B", 1); }
    points("A", 1);
    assert.equal(view().pending, "A");
});
for (const sport of ["Table Tennis", "Squash"]) test(sport + " wins only by two after extended deuce", () => {
    const { run, points, view } = fixture(sport, { bestOf: 1 });
    for (let i = 0; i < 15; i++) { points("A", 1); points("B", 1); }
    points("A", 1); assert.equal(view().pending, null);
    points("A", 1); run("SCORE:CONFIRM_GAME");
    assert.equal(view().detectedResult.winner, "A");
});
test("tennis deuce, advantage, no-ad, set tiebreak and deciding match tiebreak", () => {
    for (const noAd of [false, true]) {
        const { points, view, run } = fixture("Tennis", { noAd });
        points("A", 3); points("B", 3); points("A", 1);
        assert.equal(view().pointDisplay.A, noAd ? "Game" : "Ad");
        if (!noAd) { points("B", 1); assert.equal(view().pointDisplay.A, "40"); points("A", 2); }
        run("SCORE:CONFIRM_GAME"); assert.equal(view().games.A, 1);
    }
    const { points, view, run } = fixture("Tennis", {
        bestOf: 3, gamesPerSet: 2, tiebreakAt: 2, tiebreakTarget: 3, decidingMode: "match-tiebreak", matchTiebreakTarget: 4,
    });
    for (const team of ["A", "B", "A", "B"]) { points(team, 4); run("SCORE:CONFIRM_GAME"); }
    points("A", 3); run("SCORE:CONFIRM_GAME");
    assert.deepEqual(view().history[0].tiebreak, { A: 3, B: 0 });
    for (let n = 0; n < 2; n++) { points("B", 4); run("SCORE:CONFIRM_GAME"); }
    assert.equal(view().mode, "match-tiebreak");
    points("A", 4); run("SCORE:CONFIRM_GAME"); run("COMPLETE");
    assert.equal(view().detectedResult.winner, "A");
});
test("cricket validates deliveries, extras, wickets, overs, amendments and successful chase", () => {
    const { run, view, match } = fixture("Cricket", { overs: 1 });
    run("SCORE:DELIVERY", { kind: "wide", extras: 2 });
    run("SCORE:DELIVERY", { kind: "no-ball", bat: 2 });
    assert.throws(() => run("SCORE:DELIVERY", { kind: "no-ball", dismissal: "caught" }), { status: 400 });
    run("SCORE:DELIVERY", { kind: "wide", dismissal: "stumped" });
    run("SCORE:DELIVERY", { extraType: "leg-bye", extras: 1 });
    run("SCORE:DELIVERY", { extraType: "bye", extras: 1, dismissal: "run-out" });
    assert.equal(view().innings[0].balls, 2);
    assert.equal(view().innings[0].wickets, 2);
    const amend = match.history[0].commandId;
    run("AMEND", { targetCommandId: amend, replacement: { kind: "wide", extras: 1 }, reason: "Official count" }, "head");
    assert.equal(view().innings[0].extras.wide, 3);
    for (let n = 0; n < 4; n++) run("SCORE:DELIVERY");
    assert.equal(view().innings[0].oversDisplay, "1.0");
    run("SCORE:CONFIRM_INNINGS");
    run("SCORE:REVISE_TARGET", { target: 3, reason: "Interrupted match" }, "head");
    run("SCORE:DELIVERY", { bat: 4 }); run("SCORE:CONFIRM_INNINGS"); run("COMPLETE");
    assert.equal(match.result.winner, "B");
    assert.equal(match.result.unit, "wickets");
});
test("cricket tied innings trigger the configured super over and can finish tied", () => {
    const { run, view, match } = fixture("Cricket", { overs: 1, teamSize: 2, wickets: 1, tiebreak: "super-over" });
    for (let n = 0; n < 4; n++) {
        run("SCORE:DELIVERY", { dismissal: "bowled" });
        run("SCORE:CONFIRM_INNINGS");
    }
    assert.equal(view().innings.length, 4);
    run("COMPLETE"); assert.equal(match.result.kind, "draw");
});
for (const sport of ["Athletics", "Aquatics"]) test(sport + " handles measurement order, ties, disqualification and official overrides", () => {
    const { run, match, view } = fixture(sport, { ties: "official", qualifiers: 1,
        ...(sport === "Athletics" && { measure: "distance", unit: "m" }) });
    run("SCORE:MARK", { entrant: 0, status: "OK", value: 5.1 });
    run("SCORE:MARK", { entrant: 1, status: "OK", value: 5.1 });
    run("SCORE:MARK", { entrant: 2, status: "DSQ" });
    assert.equal(view().detectedResult, null);
    run("SCORE:RANK_OVERRIDE", { entrant: 0, position: 2, reason: "Referee review" }, "head");
    run("SCORE:RANK_OVERRIDE", { entrant: 1, position: 1, reason: "Referee review" }, "head");
    run("COMPLETE");
    assert.equal(match.result.rankings[0].medal, "gold");
    assert.equal(match.result.rankings[0].qualified, true);
    assert.equal(match.result.rankings[2].status, "DSQ");
});
test("rules validation and scoring stay isolated across independent fixtures", () => {
    assert.throws(() => fixture("Badminton", { cap: 10 }), { status: 400 });
    assert.throws(() => fixture("Basketball", { unknown: 10 }), { status: 400 });
    const a = fixture("Table Tennis"), b = fixture("Table Tennis");
    a.points("A", 3); assert.equal(b.view().points.A, 0);
    assert.throws(() => a.run("SCORE:DELIVERY", { bat: 1 }), { status: 400 });
    assert.throws(() => a.run("CHANGE_RULES", { rules: {}, reason: "Invalid timing" }, "head"), { status: 409 });
});
