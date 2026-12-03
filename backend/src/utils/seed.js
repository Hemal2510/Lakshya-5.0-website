const bcrypt = require("bcryptjs");
const User = require("../models/user");
const Match = require("../models/Match");
const config = require("../config/config");
const { createInitialSportState } = require("./scoreFormatter");

const SAMPLE_MATCHES = [
    {
        matchId: "cr-001",
        sport: "Cricket",
        title: "Pool B - IPS Vs SVVV",
        teamA: "SVVV",
        teamB: "IPS",
        venue: "Cricket Ground",
        mapUrl: "https://maps.google.com",
        startsAt: "2026-02-12T17:00:00",
        day: 0,
        status: "completed",
        scoreA: "142/6",
        scoreB: "143/4",
        liveNote: "IPS won by 6 wickets",
        sportState: {
            runsA: 142,
            wicketsA: 6,
            ballsA: 120,
            runsB: 143,
            wicketsB: 4,
            ballsB: 114,
            battingTeam: "B",
        },
    },
    {
        matchId: "fb-001",
        sport: "Football",
        title: "Quarterfinal 1 - IITI vs MNIT",
        teamA: "IITI",
        teamB: "MNIT",
        venue: "Main Football Turf",
        mapUrl: "https://maps.google.com",
        startsAt: "2026-02-13T16:30:00",
        day: 1,
        status: "live",
        scoreA: "2",
        scoreB: "1",
        liveNote: "2nd Half · 68'",
        sportState: { goalsA: 2, goalsB: 1, half: "2nd Half" },
    },
    {
        matchId: "bb-001",
        sport: "Basketball",
        title: "Pool A - IITI vs SGSITS",
        teamA: "IITI",
        teamB: "SGSITS",
        venue: "Basketball Court 1",
        mapUrl: "https://maps.google.com",
        startsAt: "2026-02-13T18:00:00",
        day: 1,
        status: "live",
        scoreA: "54",
        scoreB: "49",
        liveNote: "Q3 · 03:45 remaining",
        sportState: { pointsA: 54, pointsB: 49, quarter: "Q3" },
    },
    {
        matchId: "vb-001",
        sport: "Volleyball",
        title: "Semifinal - IITI vs DAVV",
        teamA: "IITI",
        teamB: "DAVV",
        venue: "Volleyball Arena",
        mapUrl: "https://maps.google.com",
        startsAt: "2026-02-14T15:00:00",
        day: 2,
        status: "scheduled",
        scoreA: "0 (0)",
        scoreB: "0 (0)",
        liveNote: "",
        sportState: createInitialSportState("Volleyball"),
    },
    {
        matchId: "aq-001",
        sport: "Aquatics",
        title: "100m Freestyle Finals - Lane 3 vs Lane 4",
        teamA: "IITI",
        teamB: "IITB",
        venue: "Olympic Swimming Pool",
        mapUrl: "https://maps.google.com",
        startsAt: "2026-02-14T10:30:00",
        day: 2,
        status: "scheduled",
        scoreA: "0",
        scoreB: "0",
        liveNote: "Final Heat",
        sportState: createInitialSportState("Aquatics"),
    },
    {
        matchId: "at-001",
        sport: "Athletics",
        title: "4x100m Relay Final",
        teamA: "IITI",
        teamB: "NITB",
        venue: "Synthetic Athletics Track",
        mapUrl: "https://maps.google.com",
        startsAt: "2026-02-15T16:00:00",
        day: 3,
        status: "scheduled",
        scoreA: "0",
        scoreB: "0",
        liveNote: "Track Final",
        sportState: createInitialSportState("Athletics"),
    },
];

async function seedInitialData() {
    const userCount = await User.countDocuments();
    if (userCount === 0) {
        const passwordHash = await bcrypt.hash(config.defaultAdmin.password, 10);
        await User.create({
            username: config.defaultAdmin.username,
            name: "Chief Frontier Marshal",
            passwordHash,
            role: "superadmin",
            allowedSports: ["*"],
        });
        console.log(`[Seed] Created default superadmin: ${config.defaultAdmin.username}`);
    }

    const matchCount = await Match.countDocuments();
    if (matchCount === 0) {
        await Match.insertMany(SAMPLE_MATCHES);
        console.log(`[Seed] Inserted ${SAMPLE_MATCHES.length} sample matches`);
    }
}

module.exports = seedInitialData;