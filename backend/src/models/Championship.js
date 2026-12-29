const mongoose = require("mongoose");
const { Schema } = mongoose;
const version = new Schema({
    label: { type: String, required: true, maxlength: 100 },
    synthetic: { type: Boolean, default: false },
    allocations: { type: Schema.Types.Mixed, required: true },
    tiebreak: { type: [String], default: [] },
}, { timestamps: true });
const competition = new Schema({
    title: { type: String, required: true, maxlength: 120 },
    sport: { type: String, required: true, enum: require("../scoring").SPORTS },
    category: { type: String, required: true, maxlength: 80 },
    ruleVersion: { type: Schema.Types.ObjectId, ref: "ChampionshipRules" },
    revision: { type: Number, default: 0 },
    official: { type: Schema.Types.Mixed, default: null },
    ledger: { type: [Schema.Types.Mixed], default: [], select: false },
}, { timestamps: true });
competition.index({ sport: 1, category: 1, title: 1 }, { unique: true });
module.exports = {
    ChampionshipRules: mongoose.model("ChampionshipRules", version),
    Competition: mongoose.model("Competition", competition),
};
