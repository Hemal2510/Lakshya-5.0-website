const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const test = require("node:test");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { io } = require("socket.io-client");

const enabled = process.env.LIVE_MONGO_TEST === "1";
const port = Number(process.env.TEST_PORT || 5051);
const base = "http://127.0.0.1:" + port;
const mongoPort = Number(process.env.TEST_MONGO_PORT || 27017);
const uri = `mongodb://127.0.0.1:${mongoPort}/lakshya_integration_${randomUUID().replaceAll("-", "")}`;
const password = "Local-Test-Password-05";

test("MongoDB integration: assignment, sessions, atomic scoring, fan-out, reconnect and restart",
    { skip: !enabled, timeout: 90000 }, async () => {
    let child;
    const clients = [];
    function launch() {
        child = spawn(process.execPath, ["src/server.js"], { stdio: "inherit",
            env: { ...process.env, NODE_ENV: "test", FESTIVAL_MODE: "test", PORT: String(port), PORTAL_ORIGIN: base,
                HOST: "127.0.0.1", MONGO_URI: uri } });
    }
    async function stop() {
        if (!child || child.exitCode !== null || child.signalCode !== null) return;
        const exited = once(child, "exit");
        child.kill();
        await exited;
    }
    async function call(path, { method = "GET", body, auth, csrf = true, origin = base } = {}) {
        const response = await fetch(base + path, { method, signal: AbortSignal.timeout(5000),
            headers: { Origin: origin, ...(body !== undefined && { "Content-Type": "application/json" }),
                ...(auth && { Cookie: auth.cookie, ...(csrf && { "X-CSRF-Token": auth.csrf }) }) },
            body: body === undefined ? undefined : JSON.stringify(body) });
        const text = await response.text();
        return { status: response.status, data: text && response.headers.get("content-type")?.includes("json")
            ? JSON.parse(text) : text, header: response.headers.get("set-cookie") };
    }
    async function ready() {
        for (let i = 0; i < 100; i++) {
            try { if ((await call("/api/health")).status === 200) return; } catch {}
            await new Promise(r => setTimeout(r, 200));
        }
        throw new Error("Server failed to become ready");
    }
    async function login(username, pwd = password) {
        const response = await call("/api/auth/login", { method: "POST", body: { username, password: pwd } });
        assert.equal(response.status, 200, JSON.stringify(response.data));
        assert.match(response.header, /HttpOnly/i);
        assert.match(response.header, /SameSite=Strict/i);
        return { cookie: response.header.split(";")[0], csrf: response.data.csrf };
    }
    const command = (match, action, data = {}) => ({ commandId: randomUUID(), expectedRevision: match.revision, action, data });
    const patch = (match, auth, body, csrf = true) => call("/api/matches/" + match.id + "/counter",
        { method: "PATCH", auth, body, csrf });
    async function connect(auth) {
        const socket = io(base, { transports: ["websocket"], forceNew: true, reconnection: false,
            extraHeaders: { Origin: base, ...(auth && { Cookie: auth.cookie }) }, auth: { csrf: auth?.csrf } });
        clients.push(socket);
        await new Promise((r, j) => { socket.once("connect", r); socket.once("connect_error", j); });
        return socket;
    }
    try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
        const User = require("../src/models/user");
        await User.create({ username: "head", name: "Head", role: "head", passwordHash: await bcrypt.hash(password, 12) });
        launch();
        await ready();
        assert.equal((await call("/scorekeeper/")).status, 200);
        assert.equal((await call("/api/auth/me")).status, 401);
        const head = await login("head");
        async function createUser(username) {
            const result = await call("/api/auth/users", { method: "POST", auth: head,
                body: { username, name: username, password, allowedSports: ["Football"] } });
            assert.equal(result.status, 201, JSON.stringify(result.data));
            return result.data.user;
        }
        const a = await createUser("fixture-ref");
        await createUser("other-ref");
        const scorer = await login(a.username);
        const other = await login("other-ref");
        assert.equal((await call("/api/auth/users", { auth: other })).status, 403);
        const participants = [];
        for (const name of ["Aster", "Cedar"]) {
            const college = await call("/api/institutions", { method: "POST", auth: head,
                body: { name, shortName: name, members: [{ name: name + " team", sport: "Football", kind: "team" }] } });
            assert.equal(college.status, 201, JSON.stringify(college.data));
            participants.push({ institutionId: college.data._id, memberId: college.data.members[0]._id });
        }
        const rules = await call("/api/championship/rules", { method: "POST", auth: head, body: {
            label: "Integration fixtures and final placements", allocations: [{ type: "fixture", ranks: [5, 0] },
                { type: "placement", ranks: [10, 4] }], tiebreak: ["gold"],
        } });
        assert.equal(rules.status, 201, JSON.stringify(rules.data));
        async function create(title, assignedScorer) {
            const response = await call("/api/matches", { method: "POST", auth: head, body: {
                sport: "Football", title, participants, acceptConflicts: true, ruleVersion: rules.data._id, rules: { periods: 1 }, venue: "Synthetic field",
                startsAt: "2030-01-01T10:00:00Z", assignedScorer } });
            assert.equal(response.status, 201, JSON.stringify(response.data));
            return response.data;
        }
        let match = await create("Assigned", a.id);
        const independent = await create("Independent");
        const s = await connect(scorer);
        const viewer = await connect();
        const unrelated = await connect();
        await viewer.timeout(3000).emitWithAck("join:match", match.id);
        await unrelated.timeout(3000).emitWithAck("join:match", independent.id);
        const viewed = [];
        const otherEvents = [];
        viewer.on("match:updated", value => viewed.push(value));
        unrelated.on("match:updated", value => otherEvents.push(value));
        const start = command(match, "START");
        assert.equal((await patch(match, null, start)).status, 401);
        assert.equal((await patch(match, other, start)).status, 403);
        assert.equal((await patch(match, scorer, start, false)).status, 403);
        match = (await patch(match, scorer, start)).data.match;
        const score = command(match, "SCORE:POINT", { team: "A", delta: 1 });
        const competing = command(match, "SCORE:POINT", { team: "B", delta: 1 });
        const [first, duplicateResult, conflict] = await Promise.all([
            patch(match, scorer, score), patch(match, scorer, score),
            patch(match, scorer, competing),
        ]);
        // Either distinct command can win. A duplicate never produces an extra revision.
        const results = [first, duplicateResult, conflict];
        assert.equal(results.filter(r => r.status === 200 && r.data.duplicate === false).length, 1);
        const winner = results.find(r => r.status === 200 && !r.data.duplicate).data;
        match = winner.match;
        assert.equal(match.revision, 2);
        assert.equal(+match.scoreA + +match.scoreB, 1);
        const accepted = [score, competing].find(item => item.data.team === (match.scoreA === "1" ? "A" : "B"));
        assert.equal((await patch(match, scorer, accepted)).data.duplicate, true);
        const undone = await patch(match, scorer, command(match, "UNDO", { targetCommandId: accepted.commandId }));
        assert.equal(undone.status, 200, JSON.stringify(undone.data));
        match = undone.data.match;
        assert.equal(+match.scoreA + +match.scoreB, 0);
        viewer.disconnect();
        const change = command(match, "SCORE:POINT", { team: "B", delta: 1 });
        const socketWrite = await s.timeout(3000).emitWithAck("scorer:counter", { matchId: match.id, ...change });
        assert.equal(socketWrite.ok, true, JSON.stringify(socketWrite));
        match = socketWrite.match;
        await new Promise(resolve => setTimeout(resolve, 50));
        assert.deepEqual(viewed.map(m => m.revision), [1, 2, 3]);
        assert.equal(otherEvents.length, 0);
        const replacement = await connect();
        await replacement.timeout(3000).emitWithAck("join:match", match.id);
        assert.equal((await call("/api/matches/" + match.id)).data.revision, match.revision);
        assert.equal((await call("/api/auth/users/" + a.id, { method: "PATCH", auth: head,
            body: { allowedSports: ["Cricket"] } })).status, 200);
        const denied = await s.timeout(3000).emitWithAck("scorer:counter", { matchId: match.id,
            ...command(match, "PAUSE") });
        assert.equal(denied.status, 403);
        await call("/api/auth/users/" + a.id, { method: "PATCH", auth: head, body: { isActive: false } });
        assert.equal((await s.timeout(3000).emitWithAck("scorer:counter", { matchId: match.id,
            ...command(match, "PAUSE") })).status, 401);
        const ticking = await patch(match, head, command(match, "SCORE:CLOCK_START"));
        assert.equal(ticking.status, 200);
        match = ticking.data.match;
        const clock = match.clock;
        clients.forEach(client => client.close());
        await stop();
        launch();
        await ready();
        assert.equal((await call("/api/auth/me", { auth: head })).status, 200);
        assert.equal((await call("/api/matches/" + match.id)).data.revision, match.revision);
        const history = await call("/api/matches/" + match.id + "/history", { auth: head });
        assert.deepEqual(history.data.map(event => event.revision), [1, 2, 3, 4, 5]);
        assert.deepEqual((await call("/api/matches/" + match.id)).data.clock, clock);
        const preview = await call("/festival-preview/");
        assert.equal(preview.status, 200);
        assert.match(preview.data, /Festival score preview/);
        const listed = await call("/api/matches?institutionId=" + participants[0].institutionId);
        assert.equal(listed.data.length, 2);
        assert.equal(listed.data[0].assignedScorer, undefined);
        assert.equal(listed.data[0].official, undefined);

        const independentLive = (await patch(independent, head, command(independent, "START"))).data.match;
        const [fixed, second] = await Promise.all([
            patch(match, head, command(match, "SCORE:END_PERIOD")),
            patch(independentLive, head, command(independentLive, "SCORE:POINT", { team: "A" })),
        ]);
        assert.equal(fixed.data.match.scoreA, "0");
        assert.equal(second.data.match.scoreA, "1");
        const standings = async () => (await call("/api/championship")).data;
        async function officialChange(action, data = {}) {
            const response = await patch(match, head, command(match, action, data));
            assert.equal(response.status, 200, JSON.stringify(response.data));
            return match = response.data.match;
        }
        match = fixed.data.match;
        await officialChange("COMPLETE");
        assert((await standings()).every(row => row.points === 0));
        const approval = command(match, "APPROVE");
        const both = await Promise.all([patch(match, head, approval), patch(match, head, approval)]);
        assert(both.every(response => response.status === 200));
        assert.equal(both.filter(response => response.data.duplicate).length, 1);
        match = both[0].data.match;
        assert.equal((await standings())[0].id, participants[1].institutionId);
        assert.equal((await standings())[0].points, 5);
        await officialChange("OFFICIAL_RESULT", { result: { kind: "winner", winner: "A" }, reason: "Referee decision" });
        assert.equal((await standings())[0].id, participants[0].institutionId);
        await officialChange("DISPUTE", { reason: "Formal appeal" });
        assert((await standings()).every(row => row.points === 0));

        const competition = await call("/api/competitions", { method: "POST", auth: head,
            body: { sport: "Football", category: "Open", title: "Championship final", ruleVersion: rules.data._id } });
        assert.equal(competition.status, 201);
        const placementPath = "/api/competitions/" + competition.data.id + "/placements";
        const placement = { commandId: randomUUID(), expectedRevision: 0, reason: "Final standings",
            placements: participants.map((person, index) => ({ institutionId: person.institutionId, rank: index + 1 })) };
        assert.equal((await call(placementPath, { method: "PUT", auth: head, body: placement })).status, 200);
        assert.equal((await call(placementPath, { method: "PUT", auth: head, body: placement })).status, 200);
        assert.equal((await standings())[0].points, 10);
        const correction = { commandId: randomUUID(), expectedRevision: 1, reason: "Placement review",
            placements: placement.placements.map(person => ({ ...person, rank: 3 - person.rank })) };
        assert.equal((await call(placementPath, { method: "PUT", auth: head, body: correction })).status, 200);
        assert.equal((await standings())[0].id, participants[1].institutionId);
        const ledger = await call("/api/competitions/" + competition.data.id + "/ledger", { auth: head });
        assert.equal(ledger.data.length, 2);
        assert.equal(ledger.data[1].previousAwards[0].points, 10);
        const baseAdmin = "/api/festival/admin";
        const csvUpload = (filename, text) => ({ filename, data: Buffer.from(text).toString("base64") });
        const post = (path, body, auth = head) => call(path, { method: "POST", auth, body });
        const upload = csvUpload("institutions.csv", "Institution name\nStarlight Institute");
        assert.equal((await post(baseAdmin + "/import/institutions/preview", upload, scorer)).status, 401);
        assert.equal((await post(baseAdmin + "/import/institutions/preview", upload, other)).status, 403);
        assert.equal((await post(baseAdmin + "/import/institutions/preview", upload)).data[0].label, "Starlight Institute");
        assert.equal((await post(baseAdmin + "/import/institutions/commit", upload)).data.created, 1);
        assert.equal((await post(baseAdmin + "/import/institutions/commit", upload)).status, 409);
        const institutionWorkbook = new (require("exceljs").Workbook)();
        const institutionSheet = institutionWorkbook.addWorksheet("Institutions");
        institutionSheet.addRows([["Institution name"], ["Spreadsheet University"]]);
        const institutionUpload = { filename:"institutions.xlsx",
            data:Buffer.from(await institutionWorkbook.xlsx.writeBuffer()).toString("base64") };
        assert.equal((await post(baseAdmin + "/import/institutions/commit", institutionUpload)).data.created, 1);
        const manual = await post("/api/institutions", { name: "Name Only University" });
        assert.equal(manual.status, 201);
        assert.match(manual.data._id, /^[a-f0-9]{24}$/);
        assert.equal((await post("/api/institutions", { name: " name   only university " })).status, 409);
        const legacy = await require("../src/models/Institution").create({
            name: "Legacy University", shortName: "LU", aliases: ["Legacy College"], logo: "https://example.org/legacy.png",
        });
        assert.equal((await post("/api/institutions", { name: "Legacy College" })).status, 409);
        const edit = await call("/api/institutions/"+legacy.id, {
            method:"PATCH",auth:head,body:{name:"Legacy Institute"},
        });
        assert.equal(edit.status,200);
        assert.equal(edit.data._id,legacy.id);
        const legacyStored = await require("../src/models/Institution").findById(legacy.id);
        assert.deepEqual(legacyStored.aliases, ["Legacy College"]);
        assert.equal(legacyStored.logo,"https://example.org/legacy.png");
        const college = (await call("/api/institutions")).data.find(row => row.name === "Starlight Institute");
        const sports = require("../src/scoring").SPORTS;
        const roster = sports.map(sport => ["Starlight Institute","Starlight " + sport,sport,"Men","team"].join(","));
        roster.push("Starlight Institute,Starlight Football Women,Football,Women,team", "Starlight Institute,Starlight Football B,Football,Men,team",
            "Starlight Institute,Starlight Relay,Athletics,Women,relay");
        const rosterResponse = await post(baseAdmin + "/import/teams/commit",
            csvUpload("teams.csv","Institution,Name,Sport,Category,Format\n" + roster.join("\n")));
        assert.equal(rosterResponse.status, 200, JSON.stringify(rosterResponse.data));
        assert.equal(rosterResponse.data.created, 15);
        const registered = (await call("/api/institutions")).data.find(row => row._id === college._id);
        assert.equal(new Set(registered.members.map(m => m.sport)).size, 12);
        assert.equal(registered.members.filter(m => m.sport === "Football").length, 3);
        const workbook = new (require("exceljs").Workbook)();
        const sheet = workbook.addWorksheet("Participants");
        sheet.addRow(["Institution","Name","Sport","Category","Format"]);
        sheet.addRow(["Starlight Institute","Fictional Swimmer","Aquatics","Women","individual"]);
        const xlsx = { filename:"participants.xlsx",data:Buffer.from(await workbook.xlsx.writeBuffer()).toString("base64") };
        assert.equal((await post(baseAdmin + "/import/participants/commit", xlsx)).data.created, 1);

        const config = await call(baseAdmin + "/settings", { method:"PUT",auth:head,body:{
            name:"Synthetic integration",edition:"5.0",days:["2030-01-01","2030-01-02","2030-01-03"],venues:["Field 9"],
            categories:["Men","Women"],defaults:[{sport:"Football",category:"Men",rules:{duration:900}}],finalized:false,
        } });
        assert.equal(config.status, 200, JSON.stringify(config.data));
        const prefix = "Fixture code,Title,Sport,Day,Start (ISO with timezone),Venue,Category,Stage,Duration (minutes),Institution A,Team A,Institution B,Team B\n";
        const csvRow = "alpha-01,Imported Fixture,Football,1,2030-01-01T08:00:00+05:30,Field 9,Men,Pool,60,Starlight Institute,Starlight Football,Cedar,Cedar team";
        const invalid = await post(baseAdmin + "/import/fixtures/preview", csvUpload("fixtures.csv",prefix + csvRow.replace("01T08","32T08")));
        assert.match(invalid.data[0].error,/valid date/);
        const wrong = await post(baseAdmin + "/import/fixtures/preview", csvUpload("fixtures.csv",prefix + csvRow.replace(",Football,",",Chess,")));
        assert.match(wrong.data[0].error,/supported sport/);
        const fixtureFile = csvUpload("fixtures.csv",prefix + csvRow);
        const created = await post(baseAdmin + "/import/fixtures/commit", fixtureFile);
        assert.equal(created.data.created, 1, JSON.stringify(created.data));
        assert.equal((await post(baseAdmin + "/import/fixtures/commit", fixtureFile)).data.created,0);
        const overlap = csvUpload("fixtures.csv",prefix + csvRow.replace("alpha-01","alpha-02").replace("T08:00","T08:20"));
        const overlapPreview = await post(baseAdmin + "/import/fixtures/preview", overlap);
        assert(overlapPreview.data[0].warnings.some(w=>w.includes("Venue overlap")));
        assert(overlapPreview.data[0].warnings.some(w=>w.includes("Entrant overlap")));
        assert.equal((await post(baseAdmin + "/import/fixtures/commit", overlap)).status,409);
        const imported = (await call("/api/matches?institutionId=" + college._id)).data[0];
        assert.equal(imported.rules.duration,900);
        const reschedule={ fixtures:[{id:imported.id,revision:imported.revision}],shiftMinutes:20 };
        assert.equal((await post(baseAdmin+"/bulk/preview",reschedule)).status,200);
        assert.equal((await post(baseAdmin+"/bulk/commit",reschedule)).data.rows[0].status,"updated");
        assert.equal((await post(baseAdmin+"/bulk/commit",reschedule)).status,409);
        const updatedInstitution=await call("/api/institutions/"+college._id,{method:"PATCH",auth:head,body:{
            name:"Starlight University",
        }});
        assert.equal(updatedInstitution.status,200,JSON.stringify(updatedInstitution.data));
        const canonical=await call("/api/matches/"+imported.id);
        assert.equal(canonical.data.participants[0].institution,"Starlight University");
        assert.equal(canonical.data.participants[0].institutionId,college._id);
        const exported=await call(baseAdmin+"/export/schedule",{auth:head});
        assert.equal(exported.status,200);
        assert.match(exported.data,/Starlight University/);
        assert.match(exported.data,/Imported Fixture/);
        const audit=await call(baseAdmin+"/audit",{auth:head});
        assert(audit.data.some(event=>event.action==="bulk-import"&&event.status==="complete"));
        const oldSession = await login("head");
        const rotated = "Another-Test-Password-16";
        const credentials = { currentPassword: password, newPassword: rotated };
        assert.equal((await post("/api/auth/password",credentials,"")).status,401);
        assert.equal((await call("/api/auth/password",{method:"POST",auth:head,body:credentials,csrf:false})).status,403);
        assert.equal((await call("/api/auth/password",{method:"POST",auth:head,body:credentials,origin:"http://wrong.invalid"})).status,403);
        assert.equal((await post("/api/auth/password",{ ...credentials,currentPassword:"Incorrect-Password-41" })).status,401);
        assert.equal((await call("/api/auth/me",{auth:head})).status,200);
        assert.equal((await post("/api/auth/password",credentials)).status,204);
        assert.equal((await call("/api/auth/me",{auth:head})).status,401);
        assert.equal((await call("/api/auth/me",{auth:oldSession})).status,401);
        assert.equal((await post("/api/auth/login",{username:"head",password},"")).status,401);
        const resumedHead = await login("head",rotated);
        assert.equal((await call(baseAdmin+"/settings",{auth:resumedHead})).status,200);
        const forbiddenHead = await post("/api/auth/users",{username:"not-an-admin",name:"Test scorer",
            password,allowedSports:["Football"],role:"head"},resumedHead);
        assert.equal(forbiddenHead.status,201);
        assert.equal((await User.findOne({username:"not-an-admin"})).role,"scorer");
        assert.equal(await User.countDocuments({role:"head",isActive:true}),1);



    } finally {
        clients.forEach(client => client.close());
        await stop();
        if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
