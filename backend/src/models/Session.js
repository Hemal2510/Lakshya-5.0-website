const mongoose = require("mongoose");
const schema = new mongoose.Schema({
    digest: { type: String, required: true, unique: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    version: { type: Number, required: true },
    csrf: { type: String, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
});
module.exports = mongoose.model("Session", schema);
