const { assert, side, other, pair, race, won, config, number, oneOf } = require("./common");

const defaults = {
    Volleyball: { bestOf: 5, target: 25, decidingTarget: 15, margin: 2, cap: 0 },
    Badminton: { bestOf: 3, target: 21, decidingTarget: 21, margin: 2, cap: 30 },
    "Table Tennis": { bestOf: 5, target: 11, decidingTarget: 11, margin: 2, cap: 0 },
    Squash: { bestOf: 5, target: 11, decidingTarget: 11, margin: 2, cap: 0 },
};
const checks = { bestOf: oneOf(1, 3, 5, 7, 9), target: number(1, 100), decidingTarget: number(1, 100),
    margin: number(1, 10), cap: number(0, 200) };
function rules(sport, input) {
    const result = config(defaults[sport], checks, input);
    assert(!result.cap || result.cap >= Math.max(result.target, result.decidingTarget), "Cap cannot be below a target");
    return result;
}
const start = () => ({ points: pair(), games: pair(), history: [], pending: null, between: false });
const need = r => (r.bestOf + 1) / 2;
const target = (s, r) => s.history.length + 1 === r.bestOf ? r.decidingTarget : r.target;
const result = (s, r) => Object.keys(s.games).find(team => s.games[team] >= need(r)) || null;
function apply(s, r, action, data) {
    assert(!result(s, r), "The match has a winner", 409);
    if (action === "POINT") {
        assert(!s.pending && !s.between, "Confirm the game or start the next one", 409);
        s.points[side(data.team)]++;
        s.pending = race(s.points, target(s, r), r.margin, r.cap || Infinity);
    } else if (action === "CONFIRM_GAME") {
        assert(s.pending, "No game winner to confirm", 409);
        s.history.push({ points: s.points, winner: s.pending });
        s.games[s.pending]++;
        s.pending = null;
        s.between = true;
    } else if (action === "NEXT_GAME") {
        assert(s.between, "The current game is still open", 409);
        s.points = pair();
        s.between = false;
    } else return false;
    return true;
}
function view(s, r) {
    const points = {};
    if (!s.between && !s.pending) for (const team of ["A", "B"]) {
        const next = { ...s.points, [team]: s.points[team] + 1 };
        if (race(next, target(s, r), r.margin, r.cap || Infinity) === team) {
            points[team] = s.games[team] + 1 === need(r) ? "match" : "game";
        }
    }
    return { ...s, gameNumber: s.between ? s.history.length : s.history.length + 1, target: target(s, r),
        pointFor: points, winner: result(s, r) };
}
module.exports = { rules, start, apply, view, result: (s, r) => result(s, r) ? won(result(s, r)) : null,
    display: s => ["A", "B"].map(team => s.games[team] + " (" + s.points[team] + ")") };
