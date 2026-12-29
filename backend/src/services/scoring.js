const Match = require("../models/Match");
const { canScore } = require("../middleware/authMiddleware");
const scoring = require("../scoring");
const { elapsed } = require("../scoring/periods");
const { allocations, fixturePlacements } = require("./championship");
const { assert, integer, sides, error } = require("../scoring/common");

const stateFields = ["status", "scoreA", "scoreB", "sportState", "liveNote", "result", "clock", "rules", "resultStatus", "official"];
const publicFields = ["sport", "title", "category", "stage", "participants", "teamA", "teamB", "venue",
    "mapUrl", "startsAt", "day", "durationMinutes", "status", "scoreA", "scoreB", "liveNote", "result", "clock", "rules",
    "resultStatus", "revision", "updatedAt", "engineVersion"];
const pick = (doc, keys) => Object.fromEntries(keys.map(key => [key, doc[key]]));
function snapshot(match) {
    return { id: match.matchId, ...pick(match, publicFields), serverTime: new Date().toISOString(),
        sportState: match.engineVersion === 2 ? scoring.view(match) : match.sportState };
}
const fail = (status, message, match) => Object.assign(error(message, status), { ...(match && { match: snapshot(match) }) });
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
function pauseClock(clock, at) {
    return !clock.startedAt ? clock : { ...clock, elapsedMs: elapsed(clock, at), startedAt: null };
}
function headReason(user, data) {
    assert(user.role === "head", "Head access required", 403);
    assert(data.reason?.trim(), "An official reason is required");
}
function adjustedResult(match, input) {
    if (!scoring.isEvent(match.sport)) {
        assert(input?.kind === "draw" || (input?.kind === "winner" && sides.includes(input.winner)), "Invalid official result");
        return input.kind === "draw" ? { kind: "draw" } : { kind: "winner", winner: input.winner };
    }
    assert(input?.kind === "event" && Array.isArray(input.rankings) && input.rankings.length === match.participants.length,
        "An official result is required for every entrant");
    const seen = new Set();
    const rankings = input.rankings.map(row => {
        assert(row && integer(row.entrant, 0, match.participants.length - 1) && !seen.has(row.entrant) &&
            ["OK", "DNS", "DNF", "DSQ"].includes(row.status) &&
            (row.status !== "OK" || integer(row.rank, 1, match.participants.length)), "Invalid official ranking");
        seen.add(row.entrant);
        const rank = row.status === "OK" ? row.rank : null;
        const value = row.status === "OK" && typeof row.value === "number" && Number.isFinite(row.value) && row.value > 0 ? row.value : null;
        return { entrant: row.entrant, status: row.status, rank, value,
            medal: rank && rank <= match.rules.medals ? ["gold", "silver", "bronze"][rank - 1] : null,
            qualified: Boolean(rank && rank <= match.rules.qualifiers) };
    });
    return { kind: "event", rankings };
}
function evolve(match, user, action, data, at) {
    const before = pick(match, stateFields);
    const { status } = before;
    assert(match.engineVersion === 2, "Create a Phase 2 fixture before scoring", 409);
    if (action === "CHANGE_RULES") {
        headReason(user, data);
        const scored = match.history.some(e => e.action.startsWith("SCORE:"));
        assert(status === "scheduled" || status === "paused", "Pause the fixture before changing its rules", 409);
        assert(data.rules && typeof data.rules === "object" && !Array.isArray(data.rules), "Supply fixture rules");
        const rules = scoring.rules(match.sport, { ...before.rules, ...data.rules });
        if (!scored) return { ...before, rules, ...scoring.initial(match.sport, rules) };
        const changes = Object.keys(rules).filter(key => rules[key] !== before.rules[key]);
        const module = scoring.engine(match.sport);
        assert(module.clock && changes.length && changes.every(key => ["clock", "duration", "extraDuration"].includes(key)),
            "Only clock options can change after scoring begins. Use an official override for other disputes.", 409);
        const nextClock = module.clock(before.sportState, rules);
        return { ...before, rules, clock: { ...nextClock, elapsedMs: Math.min(before.clock.elapsedMs, nextClock.durationMs) } };
    }
    if (action === "UNDO") {
        assert(["live", "paused"].includes(status), "Open this match before undoing", 409);
        const target = match.history.at(-1);
        assert(target?.commandId === data.targetCommandId && target.action.startsWith("SCORE:") &&
            (user.role === "head" || String(target.actor) === user.id), "Only the most recent eligible action can be undone", 409);
        const restored = pick(target.before, ["scoreA", "scoreB", "sportState", "clock"]);
        if (restored.clock.startedAt && status === "paused") restored.clock = pauseClock(restored.clock, at);
        return { ...before, ...restored };
    }
    if (action === "AMEND") {
        headReason(user, data);
        assert(["live", "paused"].includes(status), "Reopen the match before amending a score", 409);
        const index = match.history.findIndex(e => e.commandId === data.targetCommandId);
        const original = match.history[index];
        assert(index >= 0 && original.action.startsWith("SCORE:") && data.replacement &&
            typeof data.replacement === "object" && !Array.isArray(data.replacement), "Select a score event and its replacement");
        const resultActions = ["COMPLETE", "APPROVE", "OFFICIAL_RESULT", "DISPUTE", "REOPEN"];
        const suffix = match.history.slice(index + 1).filter(e => !resultActions.includes(e.action));
        assert(suffix.every(e => e.action.startsWith("SCORE:") || ["PAUSE", "RESUME"].includes(e.action)),
            "This action has later corrections or rule changes. Use the official result override.", 409);
        let replay = { ...match.toObject?.(), ...before, sport: match.sport, engineVersion: 2, participants: match.participants,
            ...original.before, history: [] };
        replay = { ...replay, ...evolve(replay, user, original.action, data.replacement, original.at) };
        for (const entry of suffix) replay = { ...replay, ...evolve(replay, user, entry.action, entry.data || {}, entry.at) };
        return { ...before, ...pick(replay, ["scoreA", "scoreB", "sportState"]),
            clock: status === "paused" ? pauseClock(replay.clock, at) : replay.clock };
    }
    if (action === "REOPEN") {
        headReason(user, data);
        assert(status === "completed", "Only completed fixtures can be reopened", 409);
        return { ...before, status: "paused", resultStatus: "live", result: null, official: null };
    }
    if (["APPROVE", "DISPUTE", "OFFICIAL_RESULT"].includes(action)) {
        assert(user.role === "head", "Head access required", 403);
        assert(status === "completed", "Submit the match result first", 409);
        if (action !== "APPROVE") headReason(user, data);
        if (action === "DISPUTE") {
            assert(before.resultStatus !== "disputed", "Result already disputed", 409);
            return { ...before, resultStatus: "disputed", official: null };
        }
        if (action === "APPROVE") assert(before.resultStatus === "submitted", "Only submitted results can be approved", 409);
        const result = action === "APPROVE" ? before.result : adjustedResult(match, data.result);
        return { ...before, result, resultStatus: "official", official: null };
    }
    if (action === "COMPLETE") {
        assert(["live", "paused"].includes(status), "Match cannot be completed from its current state", 409);
        if (data.result !== undefined) headReason(user, data);
        const result = data.result === undefined ? scoring.engine(match.sport).result(before.sportState, before.rules, match)
            : adjustedResult(match, data.result);
        assert(result, "Finish the scoring or enter all event results before submitting", 409);
        return { ...before, status: "completed", result, resultStatus: "submitted", clock: pauseClock(before.clock, at) };
    }
    if (["CANCEL", "POSTPONE"].includes(action)) {
        assert(user.role === "head", "Head access required", 403);
        assert(["scheduled", "live", "paused", "postponed"].includes(status), "Match is closed", 409);
        return { ...before, status: action === "CANCEL" ? "cancelled" : "postponed", clock: pauseClock(before.clock, at) };
    }
    if (Object.hasOwn(transitions, action)) {
        const [from, to] = transitions[action];
        assert(status === from, "Invalid match transition", 409);
        return { ...before, status: to, clock: to === "live" ? before.clock : pauseClock(before.clock, at) };
    }
    assert(action.startsWith("SCORE:"), "Unknown command");
    assert(status === "live" || (status === "paused" && (action === "SCORE:RANK_OVERRIDE" ||
        action === "SCORE:REVISE_TARGET" || action === "SCORE:CLOCK_SET")), "Match must be live to score", 409);
    const sportState = structuredClone(before.sportState);
    const module = scoring.engine(match.sport);
    const context = { user, sport: match.sport, participants: match.participants, clock: before.clock, at };
    assert(module.apply(sportState, before.rules, action.slice(6), data, context), "Invalid action for this sport");
    const [scoreA, scoreB] = module.display(sportState);
    return { ...before, sportState, scoreA, scoreB, clock: context.clock };
}

async function execute(user, id, body, publish) {
    const { commandId, expectedRevision, action, data = {} } = body || {};
    if (typeof commandId !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(commandId) ||
        !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
        typeof action !== "string" || action.length > 40 || !data || typeof data !== "object" ||
        Array.isArray(data) || JSON.stringify(data).length > 14000 ||
        (data.reason !== undefined && (typeof data.reason !== "string" || data.reason.length > 240))) {
        throw fail(400, "Invalid scoring command");
    }
    const fingerprint = require("node:crypto").createHash("sha256")
        .update(JSON.stringify([user.id, action, ordered(data)])).digest("hex");
    const read = () => Match.findOne({ matchId: id }).select("+history")
        .slice("history", ["AMEND", "CHANGE_RULES"].includes(action) ? -historyLimit : -1);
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
        throw fail(409, match.eventCount >= historyLimit ? "Match has reached the scoring history limit" :
            "Score changed. Review the latest match state.", match);
    }
    const at = new Date();
    const before = pick(match, stateFields);
    let after;
    try { after = evolve(match, user, action, data, at); }
    catch (err) {
        if (err.status === 409) err.match = snapshot(match);
        throw err;
    }
    if (["APPROVE", "OFFICIAL_RESULT"].includes(action)) {
        const type = scoring.isEvent(match.sport) ? "event" : "fixture";
        const awards = await allocations({ type, id, sport: match.sport, category: match.category, ruleVersion: match.ruleVersion },
            fixturePlacements(match, after.result));
        after.official = { ruleVersion: match.ruleVersion, awards, revision: expectedRevision + 1 };
    }
    const entry = { commandId, fingerprint, action, at, actor: user.id, revision: expectedRevision + 1,
        reason: data.reason, data, undoneCommandId: action === "UNDO" ? data.targetCommandId : undefined,
        before, after: pick(after, ["status", "scoreA", "scoreB", "result", "rules", "resultStatus", "official"]) };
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
    publish("match:updated", result, before.official !== after.official);
    return { duplicate: false, commandRevision: updated.revision, match: result };
}
module.exports = { execute, snapshot, evolve };
