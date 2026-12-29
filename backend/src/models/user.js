const mongoose = require("mongoose");
const { SPORTS } = require("../config/config");

const schema = new mongoose.Schema({
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["head", "scorer"], default: "scorer" },
    allowedSports: [{ type: String, enum: SPORTS }],
    isActive: { type: Boolean, default: true },
    sessionVersion: { type: Number, default: 0 },
}, { timestamps: true });

schema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: "head" } });
schema.methods.toSafeJSON = function () {
    return { id: this.id, username: this.username, name: this.name, role: this.role,
        allowedSports: this.allowedSports, isActive: this.isActive };
};
module.exports = mongoose.model("User", schema);
