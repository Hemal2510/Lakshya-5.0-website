const { assert, side, pair, other, race, won, config, number, oneOf, boolean } = require("./common");
const rules = input => config({ bestOf: 3, gamesPerSet: 6, noAd: false, tiebreakAt: 6,
    tiebreakTarget: 7, decidingMode: "tiebreak", decidingTarget: 10, matchTiebreakTarget: 10 },
{ bestOf: oneOf(1, 3, 5), gamesPerSet: number(1, 12), noAd: boolean, tiebreakAt: number(1, 20),
    tiebreakTarget: number(2, 30), decidingMode: oneOf("tiebreak", "advantage", "match-tiebreak"),
    decidingTarget: number(2, 30), matchTiebreakTarget: number(2, 30) }, input);
const start = r => ({ points: pair(), games: pair(), sets: pair(), history: [],
    mode: r.bestOf === 1 && r.decidingMode === "match-tiebreak" ? "match-tiebreak" : "game",
    pending: null, winner: null });
const deciding = (s, r) => s.history.length === r.bestOf - 1;
function recordSet(s, r, team) {
    s.history.push({ games: s.games, ...(s.mode !== "game" && { tiebreak: s.points, mode: s.mode }), winner: team });
    s.sets[team]++;
    if (s.sets[team] === (r.bestOf + 1) / 2) s.winner = team;
    else {
        s.games = pair();
        s.points = pair();
        s.mode = deciding(s, r) && r.decidingMode === "match-tiebreak" ? "match-tiebreak" : "game";
    }
}
function apply(s, r, action, data) {
    assert(!s.winner, "The tennis match has a winner", 409);
    if (action === "POINT") {
        assert(!s.pending, "Confirm the game or tiebreak first", 409);
        const team = side(data.team);
        s.points[team]++;
        const target = s.mode === "match-tiebreak" ? r.matchTiebreakTarget : s.mode === "tiebreak"
            ? (deciding(s, r) ? r.decidingTarget : r.tiebreakTarget) : 4;
        s.pending = race(s.points, target, s.mode === "game" && r.noAd ? 1 : 2);
        if (!s.pending && s.mode === "game" && s.points.A > 3 && s.points.B > 3) {
            const floor = Math.min(s.points.A, s.points.B) - 3;
            s.points.A -= floor;
            s.points.B -= floor;
        }
    } else if (action === "CONFIRM_GAME") {
        const team = s.pending;
        assert(team, "No game winner to confirm", 409);
        s.pending = null;
        if (s.mode === "match-tiebreak") recordSet(s, r, team);
        else {
            s.games[team]++;
            if (s.mode === "tiebreak" || race(s.games, r.gamesPerSet, 2)) recordSet(s, r, team);
            else {
                s.points = pair();
                if (!(deciding(s, r) && r.decidingMode === "advantage") &&
                    s.games.A === r.tiebreakAt && s.games.B === r.tiebreakAt) s.mode = "tiebreak";
            }
        }
    } else return false;
    return true;
}
function view(s) {
    const labels = ["Love", "15", "30", "40"];
    const pointDisplay = Object.fromEntries(["A", "B"].map(team => [team, s.mode !== "game" ? String(s.points[team]) :
        s.pending === team ? "Game" : s.points[team] >= 3 && s.points[team] > s.points[other(team)] && s.points[other(team)] >= 3
            ? "Ad" : labels[Math.min(s.points[team], 3)]]));
    return { ...s, pointDisplay, setNumber: s.history.length + (s.winner ? 0 : 1) };
}
module.exports = { rules, start, apply, view, result: s => s.winner ? won(s.winner) : null,
    display: s => [String(s.sets.A), String(s.sets.B)] };
