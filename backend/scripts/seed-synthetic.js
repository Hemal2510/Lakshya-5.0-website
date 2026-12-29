const { guard, assertSyntheticServer, database, base, sports, head, volunteer, login, request, send, scoring } = require("./synthetic");
guard();
process.env.MONGO_URI = database;
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../src/models/user");
const Match = require("../src/models/Match");
const Session = require("../src/models/Session");
const count = Number(process.env.MATCHES || 20);

async function main() {
    await assertSyntheticServer();
    if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error("MATCHES must be between 1 and 100");
    await mongoose.connect(database);
    if (process.argv.includes("--reset")) {
        // Deliberately limited to the exact loopback synthetic database in guard().
        await Promise.all([Match.deleteMany({}), Session.deleteMany({}), User.deleteMany({})]);
    }
    if (await Match.exists({})) throw new Error("Synthetic fixtures already exist. Use --reset to replace them.");
    await User.create({ username: head.username, name: "Synthetic Head", role: "head",
        passwordHash: await bcrypt.hash(head.password, 12) });
    const auth = await login(head);
    for (let i = 0; i < count; i++) {
        const sport = sports[i % sports.length];
        const { data: { user } } = await request("/api/auth/users", "POST",
            { ...volunteer(i), name: "Synthetic volunteer " + i, allowedSports: [sport] }, auth);
        const participants = i % 6 < 2
            ? ["Aster", "Cedar", "Juniper", "Willow"].map((name, index) =>
                ({ name: "Fictional " + name + " athlete " + i, institution: "Synthetic Institute " + (index + 1) }))
            : undefined;
        let { data: match } = await request("/api/matches", "POST", {
            sport, title: "Synthetic fixture " + String(i).padStart(3, "0"), assignedScorer: user.id,
            teamA: "Fictional Aster College", teamB: "Fictional Cedar Institute", participants,
            startsAt: new Date(Date.UTC(2030, 1, 10, 9, i * 5)).toISOString(),
            day: 0, venue: "Synthetic arena " + (1 + i % 4), stage: "Pool",
            category: "Synthetic", rules: { adapter: "provisional" },
        }, auth);
        if (i % 5 !== 0) {
            match = (await send(match, auth, "START", {})).match;
            match = (await send(match, auth, "SCORE:" + scoring[i % 6], { team: "A", delta: 1 })).match;
            if (i % 5 === 3) await send(match, auth, "PAUSE", {});
            if (i % 5 === 4) await send(match, auth, "COMPLETE", { result: { kind: "winner", winner: "A" } });
        }
    }
    console.log(`Created ${count} synthetic fixtures through ${base} and their individually assigned scorers.`);
}
main().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => mongoose.disconnect());
