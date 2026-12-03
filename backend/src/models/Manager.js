import mongoose from "mongoose";

const managerSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
});

export default mongoose.model("Manager", managerSchema);