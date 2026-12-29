const { guard, assertSyntheticServer, database, base, sports, head, volunteer, login, request, send } = require("./synthetic");
guard();
process.env.FESTIVAL_MODE = "synthetic";
process.env.MONGO_URI = database;
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../src/models/user");
const Match = require("../src/models/Match");
const Session = require("../src/models/Session");
const Institution = require("../src/models/Institution");
const { FestivalSettings, FestivalAudit } = require("../src/models/Festival");
const { Competition, ChampionshipRules } = require("../src/models/Championship");
const { randomUUID } = require("node:crypto");
const { next } = require("./sport-simulation");
const { isEvent } = require("../src/scoring");
const count = Number(process.env.MATCHES || 28);

async function main() {
    await assertSyntheticServer();
    if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error("MATCHES must be between 1 and 100");
    await mongoose.connect(database);
    if (process.argv.includes("--reset")) {
        await Promise.all([Match, Session, User, Institution, Competition, ChampionshipRules, FestivalSettings, FestivalAudit].map(model => model.deleteMany({})));
    }
    if (await Match.exists({})) throw new Error("Synthetic fixtures already exist. Use --reset to replace them.");
    await User.create({ username: head.username, name: "Synthetic Head", role: "head",
        passwordHash: await bcrypt.hash(head.password, 12) });
    const auth = await login(head);
    const days = ["2030-02-10", "2030-02-11", "2030-02-12"];
    const venues = Array.from({length:8},(_,i)=>"Synthetic court or venue " + (i+1));
    await request("/api/festival/admin/settings", "PUT", { name:"Lakshya",edition:"5.0",days,venues,
        categories:["Men","Women"],defaults:[],finalized:false },auth);
    const institutions = [];
    for (const [index, name] of ["Aster", "Cedar", "Juniper", "Willow"].entries()) {
        const { data } = await request("/api/institutions", "POST", {
            name: "Fictional " + name + " Institute", shortName: name,
            members: sports.flatMap(sport => ["Men","Women"].map(category => ({
                sport, category, kind: isEvent(sport) ? "participant" : "team",
                format: isEvent(sport) ? sport === "Athletics" ? "individual" : "relay" : ["Badminton","Tennis","Table Tennis"].includes(sport) ? "doubles" : "team",
                name: isEvent(sport) ? name + " " + category + " entrant " + (index + 1) : name + " " + category + " " + sport,
            }))),
        }, auth);
        institutions.push(data);
    }
    const { data: version } = await request("/api/championship/rules", "POST", {
        label: "Synthetic demonstration only", synthetic: true,
        allocations: [{ type: "event", medals: { gold: 5, silver: 3, bronze: 1 } },
            { type: "placement", ranks: [12, 8, 4] }], tiebreak: ["gold", "silver", "bronze"],
    }, auth);
    for (let i = 0; i < count; i++) {
        const sport = sports[i % sports.length];
        const event = isEvent(sport);
        const category = (i + Math.floor(i / sports.length)) % 2 ? "Women" : "Men";
        const finished = i >= Math.max(24, count - 4);
        const { data: { user } } = await request("/api/auth/users", "POST",
            { ...volunteer(i), name: "Synthetic volunteer " + i, allowedSports: [sport] }, auth);
        const participants = (event ? institutions : [institutions[i % 4], institutions[(i + 1) % 4]])
            .map(inst => ({ institutionId: inst._id, memberId: inst.members.find(member => member.sport === sport && member.category === category)._id }));
        const rules = sport === "Aquatics" ? { event: "Freestyle", distance: 100 } : sport === "Athletics"
            ? { event: i % 2 ? "Long jump" : "100 m", distance: i % 2 ? 0 : 100,
                ...(i % 2 && { measure: "distance", unit: "m" }) } : {};
        if (finished && sport === "Basketball") Object.assign(rules, { periods: 1 });
        if (finished && sport === "Cricket") Object.assign(rules, { overs: 1 });
        if (finished && sport === "Football") Object.assign(rules, { periods: 1 });
        if (finished && ["Volleyball", "Badminton", "Table Tennis", "Squash"].includes(sport)) Object.assign(rules,
            { bestOf: 1, target: 5, decidingTarget: 5 });
        if (finished && sport === "Tennis") Object.assign(rules, { bestOf: 1, gamesPerSet: 2, tiebreakAt: 2 });
        if (finished && ["Hockey", "Water Polo"].includes(sport)) Object.assign(rules, { periods: 1 });
        let { data: match } = await request("/api/matches", "POST", {
            sport, title: "Synthetic fixture " + String(i).padStart(3, "0"), assignedScorer: user.id,
            participants, startsAt: new Date(Date.UTC(2030, 1, 10 + Math.floor(i / Math.ceil(count / 3)), 4, (i % 10) * 30)).toISOString(),
            day: Math.floor(i / Math.ceil(count / 3)), venue: venues[i % 8], acceptConflicts: true, stage: finished ? "Final" : "Pool",
            category, ruleVersion: version._id, rules,
        }, auth);
        if (i % 5 !== 0 || finished) {
            match = (await send(match, auth, "START", {})).match;
            for (let round = 0; round < (finished ? 35 : event ? 2 : 4) && !match.sportState.detectedResult; round++) {
                const s = match.sportState;
                const command = finished && s.periods && round === 4 ? ["SCORE:END_PERIOD", {}] :
                    next(match, finished ? "A" : round % 3 ? "A" : "B", round);
                if (!command) break;
                match = (await send(match, auth, ...command)).match;
            }
            if (finished && match.sportState.detectedResult) {
                match = (await send(match, auth, "COMPLETE", {})).match;
                if (i % 2 === 0) await send(match, auth, "APPROVE", {});
            } else if (i % 5 === 3) await send(match, auth, "PAUSE", {});
        }
    }
    const { data: competition } = await request("/api/competitions", "POST", {
        title: "Synthetic overall football placements", sport: "Football", category: "Men", ruleVersion: version._id,
    }, auth);
    await request("/api/competitions/" + competition.id + "/placements", "PUT", {
        commandId: randomUUID(), expectedRevision: 0, reason: "Approved fictional tournament result",
        placements: institutions.map((institution, i) => ({ institutionId: institution._id, rank: i + 1 })),
    }, auth);
    console.log("Created " + count + " synthetic fixtures through " + base + " and seeded championship results.");
}
main().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => mongoose.disconnect());
