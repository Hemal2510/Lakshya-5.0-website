const { createInitialSportState, applyCounterAction } = require("../utils/scoreFormatter");

// Provisional festival counters. These validate input, not tournament outcomes.
const cricket = { CRICKET_RUN: [0, 1, 2, 3, 4, 5, 6], CRICKET_WICKET: [1], CRICKET_BALL: [1] };
const football = { FOOTBALL_GOAL: [1] };
const basketball = { BASKETBALL_PTS: [1, 2, 3] };
const volleyball = { VOLLEYBALL_PT: [1], VOLLEYBALL_SET: [1] };
const race = { RACE_POINT: [1] };
const counters = { Cricket: cricket, Football: football, Basketball: basketball,
    Volleyball: volleyball, Aquatics: race, Athletics: race };
const labels = {
    Cricket: { CRICKET_BATTING: ["A", "B"] },
    Football: { FOOTBALL_HALF: ["1st Half", "2nd Half", "Extra Time", "Penalties"] },
    Basketball: { BASKETBALL_QUARTER: ["Q1", "Q2", "Q3", "Q4", "OT"] },
    Volleyball: { VOLLEYBALL_CURRENT_SET: [1, 2, 3, 4, 5] },
};

function score(sport, state, action, data) {
    const delta = Object.hasOwn(counters[sport], action) ? counters[sport][action] : null;
    const choices = labels[sport] && Object.hasOwn(labels[sport], action) ? labels[sport][action] : null;
    let payload;
    if (delta && ["A", "B"].includes(data.team) && delta.includes(data.delta)) {
        payload = { action, team: data.team, delta: data.delta };
    } else if (choices?.includes(data.value)) {
        payload = { action, team: data.value, value: data.value };
    } else if (sport === "Volleyball" && action === "VOLLEYBALL_RESET_SET") {
        payload = { action };
    } else if ((sport === "Aquatics" || sport === "Athletics") && action === "RACE_INFO" &&
        data.value && typeof data.value === "object" && !Array.isArray(data.value) &&
        Object.keys(data.value).length && Object.entries(data.value).every(([key, value]) =>
            ["metricA", "metricB", "round"].includes(key) && typeof value === "string" && value.length <= 24)) {
        payload = { action, value: data.value };
    } else {
        throw Object.assign(new Error("Invalid action for this sport"), { status: 400 });
    }
    const draft = { ...state, sport, markModified() {} };
    applyCounterAction(draft, payload);
    return { ...state, sportState: draft.sportState, scoreA: draft.scoreA, scoreB: draft.scoreB };
}

module.exports = { score, createInitialSportState };
