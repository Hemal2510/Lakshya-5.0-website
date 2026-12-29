const mongoose = require("mongoose");
const { Schema } = mongoose;
const { SPORTS } = require("../scoring");
const member = new Schema({ name: { type: String, required: true, trim: true, maxlength: 100 },
    sport: { type: String, required: true, enum: SPORTS },
    kind: { type: String, required: true, enum: ["team", "participant"] } });
const schema = new Schema({
    name: { type: String, required: true, unique: true, trim: true, maxlength: 120 },
    shortName: { type: String, required: true, unique: true, trim: true, maxlength: 24 },
    logo: { type: String, maxlength: 500 },
    members: { type: [member], default: [] },
}, { timestamps: true, collation: { locale: "en", strength: 2 } });
module.exports = mongoose.model("Institution", schema);
