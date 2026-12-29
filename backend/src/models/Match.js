const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const { SPORTS, STATUSES } = require("../config/config");
const { Schema } = mongoose;

const participant = new Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    institutionId: { type: Schema.Types.ObjectId, ref: "Institution" },
    memberId: Schema.Types.ObjectId,
    institution: String,
    logo: String,
}, { _id: false });

const event = new Schema({
    commandId: { type: String, required: true },
    fingerprint: { type: String, required: true },
    revision: { type: Number, required: true },
    actor: { type: Schema.Types.ObjectId, required: true },
    action: { type: String, required: true },
    at: { type: Date, required: true },
    reason: String,
    undoneCommandId: String,
    data: Schema.Types.Mixed,
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
}, { _id: false });

const schema = new Schema({
    matchId: { type: String, required: true, unique: true, default: randomUUID, trim: true },
    sport: { type: String, required: true, enum: SPORTS },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, trim: true, maxlength: 80 },
    stage: { type: String, trim: true, maxlength: 80 },
    participants: { type: [participant], default: [] },
    teamA: { type: String, trim: true, maxlength: 100 },
    teamB: { type: String, trim: true, maxlength: 100 },
    venue: { type: String, required: true, trim: true, maxlength: 120 },
    mapUrl: { type: String, maxlength: 500 },
    startsAt: { type: Date, required: true },
    externalId: { type: String, unique: true, sparse: true },
    durationMinutes: { type: Number, min: 1, max: 720, default: 60 },
    day: { type: Number, min: 0, max: 365 },
    status: { type: String, enum: STATUSES, default: "scheduled" },
    assignedScorer: { type: Schema.Types.ObjectId, ref: "User", default: null },
    engineVersion: { type: Number, default: 1 },
    ruleVersion: { type: Schema.Types.ObjectId, ref: "ChampionshipRules" },
    resultStatus: { type: String, enum: ["live", "submitted", "official", "disputed"], default: "live" },
    official: { type: Schema.Types.Mixed, default: null },
    rules: { type: Schema.Types.Mixed, default: {} },
    scoreA: { type: String, default: "0" },
    scoreB: { type: String, default: "0" },
    liveNote: { type: String, default: "" },
    sportState: { type: Schema.Types.Mixed, default: {} },
    result: { type: Schema.Types.Mixed, default: null },
    clock: { type: Schema.Types.Mixed, default: () => ({ elapsedMs: 0, startedAt: null }) },
    revision: { type: Number, default: 0 },
    eventCount: { type: Number, default: 0 },
    history: { type: [event], default: [], select: false },
}, { timestamps: true, minimize: false });

schema.index({ sport: 1, startsAt: 1 });
schema.index({ status: 1, startsAt: 1 });
schema.index({ day: 1, startsAt: 1 });
schema.index({ "participants.institutionId": 1, startsAt: 1 });
module.exports = mongoose.model("Match", schema);
