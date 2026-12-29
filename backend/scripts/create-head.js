const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const config = require("../src/config/config");
const User = require("../src/models/user");

async function main() {
    const password = process.env.HEAD_PASSWORD || "";
    if (password.length < 12 || Buffer.byteLength(password) > 72 || !process.env.HEAD_USERNAME) {
        throw new Error("Set HEAD_USERNAME and HEAD_PASSWORD (12 characters minimum, no more than 72 bytes)");
    }
    await mongoose.connect(config.mongoUri);
    await User.init();
    if (config.synthetic) throw new Error("Use the synthetic seeder for demo accounts");
    if (config.festivalMode === "real" && await User.exists({})) {
        throw new Error("Initial Head bootstrap requires an empty user collection");
    }
    await User.create({ role: "head", name: "Head of Live Sports", username: process.env.HEAD_USERNAME,
        passwordHash: await bcrypt.hash(password, 12) });
    console.log("Head created. Sign in at " + config.portalOrigin + "/festival-admin/");
}
main().catch(err => { console.error(err.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
