const Match = require("../models/Match");
const { canScore } = require("../middleware/authMiddleware");
const { syncDisplayScoresFromState } = require("../utils/scoreFormatter");
const { score } = require("../scoring/provisional");

const stateFields = ["status", "scoreA", "scoreB", "sportState", "liveNote", "result", "clock"];
const publicFields = ["sport", "title", "category", "stage", "participants", "teamA", "teamB", "venue",
    "mapUrl", "startsAt", "day", ...stateFields, "revision", "updatedAt"];
const pick = (doc, keys) => Object.fromEntries(keys.map(key => [key, doc[key]]));
const snapshot = match => ({ id: match.matchId, ...pick(match, publicFields) });
const fail = (status, message, match) => Object.assign(new Error(message), {
    status, ...(match && { match: snapshot(match) }),
});
const transitions = {
    START: ["scheduled", "live"], PAUSE: ["live", "paused"], RESUME: ["paused", "live"],
    REOPEN: ["completed", "paused"], RESCHEDULE: ["postponed", "scheduled"],
};
const historyLimit = 2500;
function ordered(value) {
    if (Array.isArray(value)) return value.map(ordered);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
}

function updateClock(clock, status, at) {
    const elapsedMs = (clock.elapsedMs || 0) + (clock.startedAt ? Math.max(0, at - Date.parse(clock.startedAt)) : 0);
    return { elapsedMs, startedAt: status === "live" ? at.toISOString() : null };
}

function evolve(match, user, action, data, at) {
    const before = pick(match, stateFields);
    const { status } = before;
    if (action === "UNDO") {
        if (!["live", "paused"].includes(status)) throw fail(409, "Open this match before undoing a score", match);
        const target = match.history.at(-1);
        if (!target || target.commandId !== data.targetCommandId || !target.action.startsWith("SCORE:") ||
            (user.role !== "head" && String(target.actor) !== user.id)) {
            throw fail(409, "Only the most recent eligible score can be undone", match);
        }
        return { ...before, ...pick(target.before, ["scoreA", "scoreB", "sportState"]) };
    }
    if (action === "REOPEN" && (user.role !== "head" || !data.reason?.trim())) {
        throw fail(403, "Reopening requires the Head and a reason");
    }
    if (action === "COMPLETE") {
        if (!["live", "paused"].includes(status)) throw fail(409, "Match cannot be completed from its current state", match);
        const kind = data.result?.kind;
        const winner = data.result?.winner;
        const label = data.result?.label;
        if (!["draw", "winner", "manual"].includes(kind) ||
            (kind === "winner" && !["A", "B"].includes(winner)) ||
            (kind === "manual" && (typeof label !== "string" || !label.trim() || label.length > 120))) {
            throw fail(400, "Supply a valid result");
        }
        const result = kind === "winner" ? { kind, winner } : kind === "manual" ? { kind, label: label.trim() } : { kind };
        return { ...before, status: "completed", result, clock: updateClock(before.clock, "completed", at) };
    }
    if (["CANCEL", "POSTPONE"].includes(action)) {
        if (user.role !== "head") throw fail(403, "Head access required");
        if (!["scheduled", "live", "paused", "postponed"].includes(status)) throw fail(409, "Match is closed", match);
        const next = action === "CANCEL" ? "cancelled" : "postponed";
        return { ...before, status: next, clock: updateClock(before.clock, next, at) };
    }
    if (Object.hasOwn(transitions, action)) {
        const [from, to] = transitions[action];
        if (status !== from) throw fail(409, "Invalid match transition", match);
        return { ...before, status: to, result: action === "REOPEN" ? null : before.result,
            clock: updateClock(before.clock, to, at) };
    }
    if (action === "CORRECT") {
        if (user.role !== "head") throw fail(403, "Head access required");
        if (!data.reason?.trim() || !["live", "paused"].includes(status) ||
            !Object.hasOwn(match.sportState, data.field) || !Number.isSafeInteger(match.sportState[data.field]) ||
            !Number.isSafeInteger(data.value) || data.value < 0 || data.value > 10000 ||
            (data.field.startsWith("wickets") && data.value > 10) ||
            (data.field === "currentSet" && (data.value < 1 || data.value > 5))) {
            throw fail(400, "Supply a valid numeric correction and its reason on an open match");
        }
        const draft = { ...before, sport: match.sport, sportState: { ...before.sportState, [data.field]: data.value } };
        syncDisplayScoresFromState(draft);
        return { ...before, sportState: draft.sportState, scoreA: draft.scoreA, scoreB: draft.scoreB };
    }
    if (!action.startsWith("SCORE:")) throw fail(400, "Unknown command");
    if (status !== "live") throw fail(409, "Match must be live to score", match);
    return score(match.sport, before, action.slice(6), data);
}

async function execute(user, id, body, publish) {
    const { commandId, expectedRevision, action, data = {} } = body || {};
    if (typeof commandId !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(commandId) ||
        !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
        typeof action !== "string" || action.length > 40 || !data || typeof data !== "object" ||
        Array.isArray(data) || JSON.stringify(data).length > 1200 ||
        (data.reason !== undefined && (typeof data.reason !== "string" || data.reason.length > 240))) {
        throw fail(400, "Invalid scoring command");
    }
    const fingerprint = require("node:crypto").createHash("sha256")
        .update(JSON.stringify([user.id, action, ordered(data)])).digest("hex");
    const read = () => Match.findOne({ matchId: id }).select("+history").slice("history", -1);
    function authorize(match) {
        if (!match) throw fail(404, "Match not found");
        if (!canScore(user, match)) throw fail(403, "This fixture is outside your assignment");
    }
    async function duplicate(match) {
        const record = await Match.collection.findOne({ _id: match._id, "history.commandId": commandId },
            { projection: { history: { $elemMatch: { commandId } } } });
        const prior = record?.history?.[0];
        if (!prior) return null;
        if (prior.fingerprint !== fingerprint) throw fail(409, "Command ID already used", match);
        return { duplicate: true, commandRevision: prior.revision, match: snapshot(match) };
    }
    const match = await read();
    authorize(match);
    if (match.revision !== expectedRevision || match.eventCount >= historyLimit) {
        const retry = await duplicate(match);
        if (retry) return retry;
        const message = match.eventCount >= historyLimit ? "Match has reached the scoring history limit" :
            "Score changed. Review the latest match state.";
        throw fail(409, message, match);
    }
    const at = new Date();
    const before = pick(match, stateFields);
    const after = evolve(match, user, action, data, at);
    const entry = { commandId, fingerprint, action, at, actor: user.id, revision: expectedRevision + 1,
        reason: data.reason, undoneCommandId: action === "UNDO" ? data.targetCommandId : undefined, before, after };
    const updated = await Match.findOneAndUpdate({
        _id: match._id, revision: expectedRevision, "history.commandId": { $ne: commandId },
    }, {
        $set: after, $inc: { revision: 1, eventCount: 1 }, $push: { history: entry },
    }, { returnDocument: "after", runValidators: true });
    if (!updated) {
        const current = await read();
        authorize(current);
        const repeated = await duplicate(current);
        if (repeated) return repeated;
        throw fail(409, "Score changed. Review the latest match state.", current);
    }
    const result = snapshot(updated);
    publish("match:updated", result);
    return { duplicate: false, commandRevision: updated.revision, match: result };
}

module.exports = { execute, snapshot, evolve };
