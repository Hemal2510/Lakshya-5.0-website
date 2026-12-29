const scoring = require("../src/scoring");
function next(match, team, round = 0) {
    const s = match.sportState;
    if (s.detectedResult) return null;
    if (s.rankings) {
        const entrant = match.participants.findIndex((_, index) => !s.rankings.some(row => row.entrant === index));
        return entrant < 0 ? null : ["SCORE:MARK", { entrant, status: "OK",
            value: match.rules.measure === "position" ? entrant + 1 :
                (match.rules.measure === "distance" ? 5.25 : 50.5) + entrant * 0.31 + round * 0.05 }];
    }
    if (s.innings) return s.completion ? ["SCORE:CONFIRM_INNINGS", {}] :
        ["SCORE:DELIVERY", round % 11 === 10 ? { kind: "wide" } : round % 13 === 12 ? { dismissal: "bowled" } :
            { bat: [0, 1, 1, 2, 4, 0, 6][round % 7] }];
    if (s.points) {
        if (s.pending) return ["SCORE:CONFIRM_GAME", {}];
        if (s.between) return ["SCORE:NEXT_GAME", {}];
    }
    if (s.shootout) return ["SCORE:KICK", { team: s.shootout.next, scored: round % 3 !== 1 }];
    return ["SCORE:POINT", { team, ...(match.sport === "Basketball" && { delta: 1 + round % 3 }) }];
}
const frequencies = { Aquatics: 2150, Athletics: 2250, Basketball: 620, Cricket: 800, Football: 3200,
    Volleyball: 760, Hockey: 2900, Badminton: 650, Tennis: 730, "Table Tennis": 500, Squash: 690, "Water Polo": 2700 };
module.exports = { sports: scoring.SPORTS, next, frequencies };
