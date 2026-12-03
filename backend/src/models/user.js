const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { SPORTS } = require("../config/config");

const UserSchema = new mongoose.Schema(
    {
        username: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        passwordHash: {
            type: String,
            required: true,
        },
        role: {
            type: String,
            enum: ["superadmin", "scorer"],
            default: "scorer",
        },
        // Use ["*"] for all sports or subset like ["Cricket", "Football"]
        allowedSports: {
            type: [String],
            default: [],
            validate: {
                validator: (arr) => arr.every((s) => s === "*" || SPORTS.includes(s)),
                message: "Invalid sport in allowedSports",
            },
        },
        isActive: {
            type: Boolean,
            default: true,
        },
    },
    { timestamps: true }
);

UserSchema.methods.comparePassword = function (plainPassword) {
    return bcrypt.compare(plainPassword, this.passwordHash);
};

UserSchema.methods.toSafeJSON = function () {
    return {
        id: this._id.toString(),
        username: this.username,
        name: this.name,
        role: this.role,
        allowedSports: this.allowedSports,
        isActive: this.isActive,
    };
};

module.exports = mongoose.model("User", UserSchema);