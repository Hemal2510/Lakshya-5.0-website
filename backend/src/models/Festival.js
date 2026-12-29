const mongoose = require("mongoose");
const { Schema } = mongoose;

const settings = new Schema({
    _id: { type: String, default: "current" },
    name: { type: String, default: "Lakshya", maxlength: 100 },
    edition: { type: String, default: "5.0", maxlength: 32 },
    days: { type: [String], default: [] },
    venues: { type: [String], default: [] },
    categories: { type: [String], default: [] },
    defaults: { type: [Schema.Types.Mixed], default: [] },
    finalized: { type: Boolean, default: false },
    tieRules: { type: Schema.Types.ObjectId, ref: "ChampionshipRules" },
}, { timestamps: true });
const audit = new Schema({
    actor: { type: Schema.Types.ObjectId, required: true },
    action: { type: String, required: true },
    target: String,
    status: { type: String, enum: ["pending", "complete", "failed"], default: "pending" },
    details: Schema.Types.Mixed,
}, { timestamps: true });
audit.index({ createdAt: -1 });
module.exports = {
    FestivalSettings: mongoose.model("FestivalSettings", settings),
    FestivalAudit: mongoose.model("FestivalAudit", audit),
};
