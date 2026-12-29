const mongoose = require("mongoose");
const { Schema } = mongoose;
const { SPORTS } = require("../scoring");
const member = new Schema({ name: { type: String, required: true, trim: true, maxlength: 100 },
    sport: { type: String, required: true, enum: SPORTS },
    category: { type: String, maxlength: 80 },
    format: { type: String, enum: ["", "team", "individual", "singles", "doubles", "relay"] },
    identity: String,
    kind: { type: String, required: true, enum: ["team", "participant"] } });
const schema = new Schema({
    name: { type: String, required: true, unique: true, trim: true, maxlength: 120 },
    shortName: { type: String, required: true, unique: true, trim: true, maxlength: 24 },
    aliases: { type: [String], default: [] },
    active: { type: Boolean, default: true },
    identities: { type: [String], default: undefined, select: false },
    logo: { type: String, maxlength: 500 },
    logoData: { type: Buffer, select: false },
    logoType: { type: String, select: false },
    members: { type: [member], default: [] },
}, { timestamps: true, collation: { locale: "en", strength: 2 } });
schema.index({ identities: 1 }, { unique: true, sparse: true });
module.exports = mongoose.model("Institution", schema);
