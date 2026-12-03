require("dotenv").config();

const SPORTS = [
    "Aquatics",
    "Athletics",
    "Basketball",
    "Cricket",
    "Football",
    "Volleyball",
];

const STATUSES = ["scheduled", "live", "completed"];

const clientOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

module.exports = {
    port: Number(process.env.PORT) || 5000,
    mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/lakshya_live",
    clientOrigins,
    jwtSecret: process.env.JWT_SECRET || "dev_insecure_secret_change_in_prod",
    jwtExpiresIn: "7d",
    defaultAdmin: {
        username: process.env.ADMIN_USERNAME || "lakshya_admin",
        password: process.env.ADMIN_PASSWORD || "ChangeMe123!",
    },
    SPORTS,
    STATUSES,
};