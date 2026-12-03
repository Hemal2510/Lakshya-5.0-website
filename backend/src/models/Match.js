const mongoose = require("mongoose");
const { SPORTS, STATUSES } = require("../config/config");

const MatchSchema = new mongoose.Schema(
    {
        matchId: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            index: true,
        },
        sport: {
            type: String,
            required: true,
            enum: SPORTS,
            index: true,
        },
        title: {
            type: String,
            required: true,
            trim: true,
        },
        teamA: {
            type: String,
            required: true,
            trim: true,
        },
        teamB: {
            type: String,
            required: true,
            trim: true,
        },
        venue: {
            type: String,
            required: true,
            trim: true,
        },
        mapUrl: {
            type: String,
            default: "https://maps.google.com",
            trim: true,
        },
        startsAt: {
            type: String,
            required: true,
        },
        day: {
            type: Number,
            required: true,
            min: 0,
            max: 3,
            index: true,
        },
        status: {
            type: String,
            enum: STATUSES,
            default: "scheduled",
            index: true,
        },
        scoreA: {
            type: String,
            default: "0",
        },
        scoreB: {
            type: String,
            default: "0",
        },
        liveNote: {
            type: String,
            default: "",
            trim: true,
        },
        // Structured counters per sport for synchronized counter pads
        sportState: {
            type: mongoose.Schema.Types.Mixed,
            default: {},
        },
        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
    },
    {
        timestamps: true,
        toJSON: {
            transform(_doc, ret) {
                ret.id = ret.matchId;
                delete ret._id;
                delete ret.__v;
                delete ret.matchId;
                return ret;
            },
        },
    }
);

module.exports = mongoose.model("Match", MatchSchema);