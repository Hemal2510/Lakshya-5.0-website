function clampNonNegative(num) {
    return Math.max(0, Number(num) || 0);
}

function formatOvers(balls) {
    const safeBalls = clampNonNegative(balls);
    return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

function createInitialSportState(sport) {
    switch (sport) {
        case "Cricket":
            return {
                runsA: 0,
                wicketsA: 0,
                ballsA: 0,
                runsB: 0,
                wicketsB: 0,
                ballsB: 0,
                battingTeam: "A",
            };
        case "Football":
            return { goalsA: 0, goalsB: 0, half: "1st Half" };
        case "Basketball":
            return { pointsA: 0, pointsB: 0, quarter: "Q1" };
        case "Volleyball":
            return {
                setsA: 0,
                setsB: 0,
                currentSetPtsA: 0,
                currentSetPtsB: 0,
                currentSet: 1,
            };
        case "Aquatics":
        case "Athletics":
        default:
            return {
                pointsA: 0,
                pointsB: 0,
                metricA: "",
                metricB: "",
                round: "Final",
            };
    }
}

function syncDisplayScoresFromState(match) {
    const s = match.sportState || {};
    switch (match.sport) {
        case "Cricket": {
            match.scoreA = `${clampNonNegative(s.runsA)}/${Math.min(10, clampNonNegative(s.wicketsA))}`;
            match.scoreB = `${clampNonNegative(s.runsB)}/${Math.min(10, clampNonNegative(s.wicketsB))}`;
            break;
        }
        case "Football": {
            match.scoreA = String(clampNonNegative(s.goalsA));
            match.scoreB = String(clampNonNegative(s.goalsB));
            break;
        }
        case "Basketball": {
            match.scoreA = String(clampNonNegative(s.pointsA));
            match.scoreB = String(clampNonNegative(s.pointsB));
            break;
        }
        case "Volleyball": {
            match.scoreA = `${clampNonNegative(s.setsA)} (${clampNonNegative(s.currentSetPtsA)})`;
            match.scoreB = `${clampNonNegative(s.setsB)} (${clampNonNegative(s.currentSetPtsB)})`;
            break;
        }
        case "Aquatics":
        case "Athletics": {
            match.scoreA = s.metricA ? String(s.metricA) : String(clampNonNegative(s.pointsA));
            match.scoreB = s.metricB ? String(s.metricB) : String(clampNonNegative(s.pointsB));
            break;
        }
    }
}

function applyCounterAction(match, payload) {
    const { action, team, delta = 0, value } = payload || {};
    if (!match.sportState || Object.keys(match.sportState).length === 0) {
        match.sportState = createInitialSportState(match.sport);
    }
    const s = { ...match.sportState };

    switch (action) {
        case "SET_STATUS":
            if (["scheduled", "live", "completed"].includes(value)) {
                match.status = value;
            }
            break;

        case "SET_NOTE":
            match.liveNote = String(value ?? "").slice(0, 140);
            break;

        case "SET_MANUAL_SCORE":
            if (team === "A") match.scoreA = String(value ?? "0").slice(0, 30);
            if (team === "B") match.scoreB = String(value ?? "0").slice(0, 30);
            match.markModified("sportState");
            return match;

        /* ---------------- CRICKET ---------------- */
        case "CRICKET_RUN":
            if (team === "A") s.runsA = clampNonNegative((s.runsA || 0) + Number(delta));
            if (team === "B") s.runsB = clampNonNegative((s.runsB || 0) + Number(delta));
            break;

        case "CRICKET_WICKET":
            if (team === "A") s.wicketsA = Math.min(10, clampNonNegative((s.wicketsA || 0) + Number(delta)));
            if (team === "B") s.wicketsB = Math.min(10, clampNonNegative((s.wicketsB || 0) + Number(delta)));
            break;

        case "CRICKET_BALL":
            if (team === "A") s.ballsA = clampNonNegative((s.ballsA || 0) + Number(delta));
            if (team === "B") s.ballsB = clampNonNegative((s.ballsB || 0) + Number(delta));
            break;

        case "CRICKET_BATTING":
            if (team === "A" || team === "B") s.battingTeam = team;
            break;

        /* ---------------- FOOTBALL ---------------- */
        case "FOOTBALL_GOAL":
            if (team === "A") s.goalsA = clampNonNegative((s.goalsA || 0) + Number(delta));
            if (team === "B") s.goalsB = clampNonNegative((s.goalsB || 0) + Number(delta));
            break;

        case "FOOTBALL_HALF":
            s.half = String(value || "1st Half");
            break;

        /* ---------------- BASKETBALL ---------------- */
        case "BASKETBALL_PTS":
            if (team === "A") s.pointsA = clampNonNegative((s.pointsA || 0) + Number(delta));
            if (team === "B") s.pointsB = clampNonNegative((s.pointsB || 0) + Number(delta));
            break;

        case "BASKETBALL_QUARTER":
            s.quarter = String(value || "Q1");
            break;

        /* ---------------- VOLLEYBALL ---------------- */
        case "VOLLEYBALL_PT":
            if (team === "A") s.currentSetPtsA = clampNonNegative((s.currentSetPtsA || 0) + Number(delta));
            if (team === "B") s.currentSetPtsB = clampNonNegative((s.currentSetPtsB || 0) + Number(delta));
            break;

        case "VOLLEYBALL_SET":
            if (team === "A") s.setsA = clampNonNegative((s.setsA || 0) + Number(delta));
            if (team === "B") s.setsB = clampNonNegative((s.setsB || 0) + Number(delta));
            break;

        case "VOLLEYBALL_CURRENT_SET":
            s.currentSet = Math.max(1, Math.min(5, Number(value) || 1));
            break;

        case "VOLLEYBALL_RESET_SET":
            s.currentSetPtsA = 0;
            s.currentSetPtsB = 0;
            break;

        /* ---------------- AQUATICS / ATHLETICS ---------------- */
        case "RACE_POINT":
            if (team === "A") s.pointsA = clampNonNegative((s.pointsA || 0) + Number(delta));
            if (team === "B") s.pointsB = clampNonNegative((s.pointsB || 0) + Number(delta));
            break;

        case "RACE_INFO":
            if (value && typeof value === "object") {
                if (value.metricA !== undefined) s.metricA = String(value.metricA).slice(0, 24);
                if (value.metricB !== undefined) s.metricB = String(value.metricB).slice(0, 24);
                if (value.round !== undefined) s.round = String(value.round).slice(0, 32);
            }
            break;

        default:
            throw new Error(`Unsupported counter action: ${action}`);
    }

    match.sportState = s;
    match.markModified("sportState");
    if (!["SET_STATUS", "SET_NOTE"].includes(action)) {
        syncDisplayScoresFromState(match);
    }
    return match;
}

module.exports = {
    createInitialSportState,
    applyCounterAction,
    formatOvers,
    syncDisplayScoresFromState,
};
