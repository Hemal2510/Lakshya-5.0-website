const assert = require("node:assert/strict");
const test = require("node:test");
const { evolve } = require("../src/services/scoring");
const { createInitialSportState } = require("../src/scoring/provisional");

const scorer = { id: "scorer", role: "scorer" };
const head = { id: "head", role: "head" };
const date = new Date("2030-01-01T10:00:00Z");
function fixture(sport = "Football", status = "live") {
    return { sport, status, sportState: createInitialSportState(sport), scoreA: "0", scoreB: "0",
        clock: { elapsedMs: 0, startedAt: null }, history: [], result: null, liveNote: "" };
}

test("dedicated adapters reject foreign actions, fractional input and invalid sides", () => {
    const match = fixture();
    for (const [action, data] of [["SCORE:CRICKET_RUN", { team: "A", delta: 1 }],
        ["SCORE:FOOTBALL_GOAL", { team: "A", delta: 1.5 }], ["SCORE:FOOTBALL_GOAL", { team: "C", delta: 1 }]]) {
        assert.throws(() => evolve(match, scorer, action, data, date), { status: 400 });
    }
    assert.equal(evolve(match, scorer, "SCORE:FOOTBALL_GOAL", { team: "A", delta: 1 }, date).scoreA, "1");
    assert.equal(match.sportState.goalsA, 0);
});

test("clock accrues only while live, and completion locks scoring", () => {
    const match = fixture("Football", "scheduled");
    Object.assign(match, evolve(match, scorer, "START", {}, date));
    Object.assign(match, evolve(match, scorer, "PAUSE", {}, new Date(+date + 1000)));
    assert.deepEqual(match.clock, { elapsedMs: 1000, startedAt: null });
    Object.assign(match, evolve(match, scorer, "RESUME", {}, new Date(+date + 5000)));
    Object.assign(match, evolve(match, scorer, "COMPLETE", { result: { kind: "draw" } }, new Date(+date + 7000)));
    assert.deepEqual(match.clock, { elapsedMs: 3000, startedAt: null });
    assert.throws(() => evolve(match, scorer, "SCORE:FOOTBALL_GOAL", { team: "A", delta: 1 }, date), { status: 409 });
    assert.throws(() => evolve(match, scorer, "REOPEN", { reason: "Review" }, date), { status: 403 });
    assert.equal(evolve(match, head, "REOPEN", { reason: "Review" }, date).status, "paused");
});

test("undo restores only the last eligible score and Head correction derives the display", () => {
    const match = fixture();
    const before = { scoreA: "0", scoreB: "0", sportState: match.sportState };
    Object.assign(match, evolve(match, scorer, "SCORE:FOOTBALL_GOAL", { team: "A", delta: 1 }, date));
    match.history.push({ action: "SCORE:FOOTBALL_GOAL", actor: scorer.id, commandId: "last", before });
    assert.equal(evolve(match, scorer, "UNDO", { targetCommandId: "last" }, date).scoreA, "0");
    assert.throws(() => evolve(match, scorer, "UNDO", { targetCommandId: "different" }, date), { status: 409 });
    assert.equal(evolve(match, head, "CORRECT", { field: "goalsA", value: 4, reason: "Official correction" }, date).scoreA, "4");
    assert.throws(() => evolve(fixture("Cricket"), head, "CORRECT",
        { field: "wicketsA", value: 11, reason: "Invalid" }, date), { status: 400 });
});
