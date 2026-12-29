"use strict";
const byId = id => document.getElementById(id);
const sports = ["Aquatics", "Athletics", "Basketball", "Cricket", "Football", "Volleyball", "Hockey", "Badminton", "Tennis", "Table Tennis", "Squash", "Water Polo"];
let clockOffset = 0;
let session, selected, socket, pending, sending = false, undoTarget, currentMatch, accounts = [];
let fixtureRequest = 0;
function newId() {
    return globalThis.crypto.randomUUID?.() ||
        Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
}
const fixtures = new Map();
const status = text => { byId("message").textContent = text; };
const key = name => "lakshya:" + session.user.id + ":" + name;
function store(name, value) {
    if (value == null) localStorage.removeItem(key(name));
    else localStorage.setItem(key(name), JSON.stringify(value));
}
function restore(name) {
    try { return JSON.parse(localStorage.getItem(key(name))); } catch { return null; }
}
function recover() {
    const prefix = key("outbox:");
    try {
        return Object.keys(localStorage).filter(name => name.startsWith(prefix)).map(name => {
            try { return JSON.parse(localStorage.getItem(name)); } catch { return null; }
        }).filter(Boolean).sort((a, b) => a.queuedAt - b.queuedAt)[0] || null;
    } catch { return null; }
}
function el(tag, text) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
}
function button(text, action, disabled = false) {
    const node = el("button", text);
    node.type = "button";
    node.disabled = disabled;
    node.onclick = action;
    return node;
}
function field(form, name, label, type = "text", value = "") {
    const wrapper = el("label", label);
    const input = el("input");
    Object.assign(input, { type, name, value, required: true });
    wrapper.append(input);
    form.append(wrapper);
    return input;
}
function options(form, label, name, values) {
    const wrapper = el("label", label);
    const select = el("select");
    select.name = name;
    for (const [value, text] of values) {
        const option = el("option", text);
        option.value = value;
        select.append(option);
    }
    wrapper.append(select);
    form.append(wrapper);
    return select;
}
function submit(form, label) {
    const node = el("button", label);
    node.type = "submit";
    form.append(node);
}
async function api(path, method = "GET", body) {
    const headers = body === undefined ? {} : { "Content-Type": "application/json" };
    if (session && method !== "GET") headers["X-CSRF-Token"] = session.csrf;
    const res = await fetch(path, { method, headers, signal: AbortSignal.timeout(8000),
        body: body === undefined ? undefined : JSON.stringify(body) });
    const payload = res.status === 204 ? {} : await res.json();
    if (!res.ok) throw Object.assign(new Error(payload.message || "Request failed"), { status: res.status, match: payload.match });
    return payload;
}
function apply(match) {
    if (!match) return;
    const known = fixtures.get(match.id);
    if (known && known.revision > match.revision) return;
    match = { ...known, ...match };
    fixtures.set(match.id, match);
    if (match.id === selected && match.revision !== currentMatch?.revision) renderMatch();
    if (!known || known.status !== match.status) renderFixtures();
}
async function refresh() {
    const request = ++fixtureRequest;
    const matches = await api("/api/matches/assigned");
    if (request !== fixtureRequest || !session) return;
    const allowed = new Set(matches.map(m => m.id));
    for (const id of fixtures.keys()) if (!allowed.has(id)) fixtures.delete(id);
    matches.forEach(apply);
    if (selected && !allowed.has(selected)) {
        socket?.emit("leave:match", selected);
        selected = null;
        store("match", null);
        status("That fixture is outside your current assignments.");
    }
    renderFixtures();
    if (fixtures.get(selected) !== currentMatch && fixtures.get(selected)?.revision !== currentMatch?.revision) renderMatch();
}
function showError(err) {
    status(err.status ? err.message : "Connection interrupted. Reconnect to continue.");
    if (err.status === 401) showLogin();
}
function refreshAndReconcile() {
    refresh().then(deliver).catch(showError);
}
function showLogin() {
    socket?.disconnect();
    fixtureRequest++;
    session = null;
    selected = null;
    pending = null;
    undoTarget = null;
    currentMatch = null;
    fixtures.clear();
    byId("workspace").hidden = true;
    byId("logout").hidden = true;
    byId("login").hidden = false;
    byId("connection").textContent = "Sign-in required";
}
function renderFixtures() {
    const panel = byId("fixtures");
    const priority = { live: 0, paused: 1, scheduled: 2, postponed: 3, completed: 4, cancelled: 5 };
    const ordered = [...fixtures.values()].sort((a, b) => priority[a.status] - priority[b.status] ||
        Date.parse(a.startsAt) - Date.parse(b.startsAt));
    panel.replaceChildren(el("h2", "Fixtures"));
    if (!ordered.length) panel.append(el("p", "No fixtures are assigned to you."));
    for (const match of ordered) {
        const label = match.status + " · " + match.sport + " · " + match.title;
        panel.append(button(label, () => select(match.id), match.id === selected || Boolean(pending)));
    }
}
async function select(id) {
    if (selected) socket?.emit("leave:match", selected);
    selected = id;
    store("match", id);
    socket?.emit("join:match", id);
    undoTarget = null;
    renderFixtures();
    renderMatch();
    byId("match").scrollIntoView({ block: "start" });
    try {
        const history = await api("/api/matches/" + encodeURIComponent(id) + "/history");
        const last = history.at(-1);
        if (selected === id && last?.actor === session?.user.id && last.action.startsWith("SCORE:") &&
            last.revision === fixtures.get(id)?.revision) {
            undoTarget = { id, commandId: last.commandId, revision: last.revision };
            renderMatch();
        }
    } catch (err) { showError(err); }
}
function renderMatch() {
    const match = fixtures.get(selected);
    currentMatch = match;
    const panel = byId("match");
    panel.replaceChildren();
    if (!match) {
        if (pending) panel.append(button("Retry pending command", deliver, sending));
        return;
    }
    const busy = Boolean(pending);
    clockOffset = Date.parse(match.serverTime) - Date.now();
    festivalBoard.render(panel, match, { clockId: "elapsed", compact: true });
    if (busy) panel.append(el("p", "Awaiting confirmation. New actions are held."),
        button("Retry pending command", deliver, sending));
    if (match.engineVersion !== 2) {
        panel.append(el("p", "This Phase 1 fixture is read-only. Create a new fixture for Phase 2 scoring."));
        return;
    }
    const controls = el("div");
    controls.className = "actions";
    const transitions = { scheduled: ["Start match", "START"], live: ["Pause match", "PAUSE"], paused: ["Resume match", "RESUME"] };
    const transition = transitions[match.status];
    if (transition) controls.append(button(transition[0], () => queue(transition[1]), busy));
    if (["live", "paused"].includes(match.status)) {
        controls.append(button(match.sport === "Cricket" ? "Undo last delivery or action" : "Undo last action",
            () => queue("UNDO", { targetCommandId: undoTarget.commandId }),
            busy || undoTarget?.id !== match.id || undoTarget?.revision !== match.revision));
        controls.append(button("Submit final result", () => {
            const result = festivalBoard.result(match, match.sportState.detectedResult);
            if (window.confirm("Submit " + match.title + "? " + result)) queue("COMPLETE");
        }, busy || !match.sportState.detectedResult));
    }
    panel.append(controls);
    if (match.status === "live") renderSportDetails(panel, match, busy);
    if (session.user.role === "head") renderHeadMatch(panel, match, busy);
    const details = el("details");
    details.append(el("summary", "Full score and results"));
    festivalBoard.render(details, match, { heading: false });
    panel.append(details);
}
function renderSportDetails(panel, match, busy) {
    const s = match.sportState;
    const command = (label, action, data, disabled = false) =>
        button(label, () => queue("SCORE:" + action, data), busy || disabled);
    if (s.periods || s.points) {
        const shootout = s.phase === "shootout";
        for (const team of ["A", "B"]) {
            const group = el("fieldset");
            group.append(el("legend", festivalBoard.team(match, team)));
            const actions = el("div");
            actions.className = "actions";
            if (shootout) for (const scored of [true, false]) {
                actions.append(command(scored ? "Shootout goal" : "Missed kick", "KICK", { team, scored },
                    s.ended || s.shootout.next !== team));
            } else if (match.sport === "Basketball") {
                for (const delta of [1, 2, 3]) actions.append(command("+" + delta + " points", "POINT", { team, delta }, s.ended));
            } else actions.append(command(s.periods ? "+1 goal" : "Point won", "POINT", { team },
                Boolean(s.ended || s.pending || s.between || s.winner)));
            group.append(actions);
            panel.append(group);
        }
        if (s.periods && !shootout && !s.ended) {
            panel.append(command("Confirm end of period", "END_PERIOD", {}));
            if (match.clock.mode !== "off") {
                panel.append(command(match.clock.startedAt ? "Pause clock" : "Start / resume clock",
                    match.clock.startedAt ? "CLOCK_PAUSE" : "CLOCK_START", {}));
                panel.append(button("Reset clock", () => {
                    if (confirm("Reset this period clock?")) queue("SCORE:CLOCK_RESET");
                }, busy));
                numberControl(panel, "Elapsed seconds", "Correct clock", busy, seconds => queue("SCORE:CLOCK_SET", { seconds }));
            }
            if (match.sport === "Football") numberControl(panel, "Stoppage seconds", "Set stoppage", busy,
                seconds => queue("SCORE:STOPPAGE", { seconds }));
        }
        if (s.pending) panel.append(command(match.sport === "Volleyball" ? "Confirm set" : "Confirm game", "CONFIRM_GAME", {}));
        if (s.between && !s.winner) panel.append(command(match.sport === "Volleyball" ? "Start next set" : "Start next game", "NEXT_GAME", {}));
        return;
    }
    if (s.innings) {
        if (s.outcome) return;
        if (s.inningsNumber === 1 && !s.innings[0].deliveryCount) for (const team of ["A", "B"]) {
            panel.append(command(festivalBoard.team(match, team) + " bats first", "BATTING_FIRST", { team }));
        }
        const closed = Boolean(s.completion);
        const actions = el("div"); actions.className = "actions";
        for (let bat = 0; bat <= 6; bat++) actions.append(command(bat ? String(bat) + (bat === 1 ? " run" : " runs") : "Dot ball",
            "DELIVERY", { bat }, closed));
        actions.append(command("Wicket (bowled)", "DELIVERY", { dismissal: "bowled" }, closed),
            command("Wide", "DELIVERY", { kind: "wide" }, closed), command("No ball", "DELIVERY", { kind: "no-ball" }, closed),
            command("Bye", "DELIVERY", { extraType: "bye", extras: 1 }, closed),
            command("Leg bye", "DELIVERY", { extraType: "leg-bye", extras: 1 }, closed));
        panel.append(actions, command("Confirm innings", "CONFIRM_INNINGS", {}, !closed));
        const extras = el("details"); extras.append(el("summary", "Delivery details and unusual extras"));
        const form = el("form"); form.onsubmit = event => event.preventDefault();
        const kind = options(form, "Delivery", "kind", ["legal", "wide", "no-ball", "penalty"].map(value => [value, value]));
        const bat = field(form, "bat", "Runs off bat", "number", "0");
        const amount = field(form, "extras", "Extra completed runs", "number", "0");
        const type = options(form, "Extra type (leave blank for wides)", "extraType", [["", "None"], ["bye", "Bye"], ["leg-bye", "Leg bye"]]);
        const penalty = field(form, "penalty", "Penalty runs", "number", "0");
        const dismissal = options(form, "Dismissal", "dismissal", ["", "bowled", "caught", "lbw", "stumped", "hit-wicket",
            "run-out", "obstructing", "hit-ball-twice"].map(value => [value, value || "None"]));
        form.append(button("Record delivery", () => {
            if (form.reportValidity()) queue("SCORE:DELIVERY", { kind: kind.value, bat: Number(bat.value),
                extras: Number(amount.value), extraType: type.value || undefined, penalty: Number(penalty.value),
                dismissal: dismissal.value || undefined });
        }, busy || closed));
        extras.append(form); panel.append(extras);
        return;
    }
    if (s.rankings) for (const [index, entrant] of match.participants.entries()) {
        const current = s.rankings.find(row => row.entrant === index);
        const form = el("form"); form.onsubmit = event => event.preventDefault();
        const group = el("fieldset"); group.append(el("legend", entrant.name + " · " + entrant.institution));
        const state = options(group, "Finish status", "status", ["OK", "DNS", "DNF", "DSQ"].map(value => [value, value]));
        state.value = current?.status || "OK";
        const value = field(group, "value", "Official " + match.rules.measure + " (" + match.rules.unit + ")", "number", current?.value ?? "");
        value.step = "any";
        value.required = false;
        group.append(button("Save mark", () => {
            if (form.reportValidity()) queue("SCORE:MARK", { entrant: index, status: state.value, value: Number(value.value) });
        }, busy));
        if (session.user.role === "head" && current?.status === "OK") group.append(button("Override rank", () => {
            const position = prompt("Official position");
            const reason = position && prompt("Reason for rank override");
            if (reason?.trim()) queue("SCORE:RANK_OVERRIDE", { entrant: index, position: Number(position), reason });
        }, busy));
        form.append(group); panel.append(form);
    }
}
function numberControl(parent, label, caption, busy, act) {
    const form = el("form"); form.onsubmit = event => event.preventDefault();
    const value = field(form, "number", label, "number");
    value.min = "0";
    form.append(button(caption, () => { if (form.reportValidity()) act(Number(value.value)); }, busy));
    parent.append(form);
}
function reasonCommand(action, caption, busy, extra = {}) {
    return button(caption, () => {
        const reason = window.prompt("Official reason");
        if (reason?.trim()) queue(action, { ...extra, reason });
    }, busy);
}
function jsonEditor(parent, label, object) {
    const wrapper = el("label", label), editor = el("textarea");
    editor.rows = 5;
    editor.value = JSON.stringify(object, null, 2);
    wrapper.append(editor); parent.append(wrapper);
    return editor;
}
function edited(editor) {
    try { return JSON.parse(editor.value); } catch { status("Enter valid JSON."); return null; }
}
function renderHeadMatch(panel, match, busy) {
    const details = el("details");
    details.append(el("summary", "Official management"));
    if (match.status === "completed") {
        if (match.resultStatus === "submitted") details.append(button("Approve official result", () => {
            if (confirm("Approve this result and recalculate eligible championship points?")) queue("APPROVE");
        }, busy));
        details.append(reasonCommand("REOPEN", "Reopen match", busy));
        if (match.resultStatus !== "disputed") details.append(reasonCommand("DISPUTE", "Mark as disputed", busy));
        const editor = jsonEditor(details, "Official override", match.result || {});
        details.append(button("Apply official result", () => {
            const result = edited(editor);
            const reason = result && prompt("Reason for official correction");
            if (reason?.trim()) queue("OFFICIAL_RESULT", { result, reason });
        }, busy));
    }
    if (["scheduled", "live", "paused", "postponed"].includes(match.status)) {
        details.append(button("Assign scorekeeper", async () => {
            const list = accounts.filter(a => a.isActive && a.allowedSports.includes(match.sport));
            const current = accounts.find(a => a.id === match.assignedScorer);
            const choice = prompt("Enter a username or leave blank to allow sport scorekeepers.\n" +
                list.map(a => a.username).join(", "), current?.username || "");
            if (choice === null) return;
            const scorer = list.find(a => a.username === choice.trim());
            if (choice.trim() && !scorer) return status("Choose an active scorekeeper for this sport.");
            try {
                apply(await api("/api/matches/" + match.id, "PATCH",
                    { expectedRevision: match.revision, assignedScorer: scorer?.id || null }));
                await refresh(); status("Fixture assignment saved.");
            } catch (err) { showError(err); }
        }, busy));
    }
    if (["scheduled", "paused"].includes(match.status)) {
        const editor = jsonEditor(details, "Fixture rules", match.rules);
        details.append(button("Apply audited rules change", () => {
            const rules = edited(editor);
            const reason = rules && prompt("Reason for changing rules");
            if (reason?.trim()) queue("CHANGE_RULES", { rules, reason });
        }, busy));
    }
    if (["live", "paused"].includes(match.status)) {
        const suggested = match.sportState.detectedResult || (match.sportState.rankings
            ? { kind: "event", rankings: match.sportState.rankings } : { kind: "winner", winner: "A" });
        const referee = jsonEditor(details, "Referee result if play cannot produce a result", suggested);
        details.append(button("Submit referee result", () => {
            const result = edited(referee);
            if (!result || !confirm("Submit the referee result for official approval?")) return;
            const reason = prompt("Official reason for submitting this result");
            if (reason?.trim()) queue("COMPLETE", { result, reason });
        }, busy));
        details.append(button("Amend a prior scoring action", async () => {
            try {
                const history = await api("/api/matches/" + match.id + "/history");
                const actions = history.filter(e => e.action.startsWith("SCORE:"));
                const revision = Number(prompt("Enter the action revision:\n" +
                    actions.slice(-12).map(e => e.revision + " " + e.action + " " + JSON.stringify(e.data)).join("\n")));
                const original = actions.find(e => e.revision === revision);
                if (!original) return;
                const raw = prompt("Replacement action data", JSON.stringify(original.data));
                if (!raw) return;
                const replacement = JSON.parse(raw);
                const reason = prompt("Reason for amendment");
                if (reason?.trim()) queue("AMEND", { targetCommandId: original.commandId, replacement, reason });
            } catch (err) { status(err.message); }
        }, busy));
        if (match.sport === "Cricket") {
            numberControl(details, "Revised chase target", "Apply revised target", busy, target => {
                const raw = prompt("Revised overs limit (blank keeps the current limit)");
                if (raw === null) return;
                const reason = prompt("Official reason for target revision");
                if (reason?.trim()) queue("SCORE:REVISE_TARGET", { target, overs: raw ? Number(raw) : undefined, reason });
            });
            if (match.status === "live") details.append(reasonCommand("SCORE:CONFIRM_INNINGS", "End interrupted innings", busy));
        }
    }
    if (["scheduled", "live", "paused"].includes(match.status)) details.append(button("Postpone fixture", () => queue("POSTPONE"), busy));
    if (match.status === "postponed") details.append(button("Return to schedule", () => queue("RESCHEDULE"), busy));
    if (["scheduled", "live", "paused", "postponed"].includes(match.status)) details.append(button("Cancel fixture", () => {
        if (confirm("Cancel " + match.title + "?")) queue("CANCEL");
    }, busy));
    panel.append(details);
}
function queue(action, data = {}) {
    if (pending || !currentMatch) return;
    const command = { commandId: newId(),
        expectedRevision: currentMatch.revision, action, data };
    const entry = { matchId: currentMatch.id, command, queuedAt: Date.now() };
    try { store("outbox:" + entry.command.commandId, entry); } catch { return status("Could not save the pending command on this device."); }
    pending = entry;
    renderMatch();
    renderFixtures();
    deliver();
}
async function deliver() {
    if (!session || sending || !navigator.onLine) return;
    pending ||= recover();
    if (!pending) return;
    const entry = pending;
    const owner = session.user.id;
    sending = true;
    renderMatch();
    try {
        const response = await api("/api/matches/" + encodeURIComponent(entry.matchId) + "/counter", "PATCH", entry.command);
        if (session?.user.id !== owner) return;
        store("outbox:" + entry.command.commandId, null);
        pending = null;
        undoTarget = entry.command.action.startsWith("SCORE:") ?
            { id: entry.matchId, commandId: entry.command.commandId, revision: response.commandRevision } : null;
        apply(response.match);
        status(response.duplicate ? "Previously submitted command confirmed." : "Score or match change confirmed.");
    } catch (err) {
        if (session?.user.id !== owner) return;
        if ([400, 403, 404, 409].includes(err.status)) {
            store("outbox:" + entry.command.commandId, null);
            pending = null;
            if (err.status === 403) refresh().catch(showError);
            status("Pending command rejected: " + err.message);
            apply(err.match);
        } else {
            showError(err);
            if (session) status("Submission unconfirmed. The same command will be retried.");
        }
    } finally {
        sending = false;
        if (session?.user.id === owner) {
            renderMatch();
            renderFixtures();
        }
    }
}
function sportChecks(form, assigned = []) {
    const group = el("fieldset");
    group.append(el("legend", "Assigned sports"));
    for (const sport of sports) {
        const label = el("label", sport);
        const box = el("input");
        Object.assign(box, { type: "checkbox", name: "sport", value: sport, checked: assigned.includes(sport) });
        label.prepend(box);
        group.append(label);
    }
    form.append(group);
}
function password(form, label) {
    const input = field(form, "password", label, "password");
    input.autocomplete = "new-password";
    input.minLength = 12;
    input.maxLength = 72;
    return input;
}
async function dashboard() {
    accounts = await api("/api/auth/users");
    if (session?.user.role !== "head") return;
    const panel = byId("accounts");
    panel.replaceChildren(el("h2", "Scorekeeper accounts"));
    const link = location.origin + "/scorekeeper/";
    panel.append(el("p", link), button("Copy portal link", async () => {
        try { await navigator.clipboard.writeText(link); status("Portal link copied."); }
        catch { status("Select the portal link above and copy it."); }
    }));
    const create = el("form");
    field(create, "name", "Volunteer name");
    const username = field(create, "username", "Unique username");
    username.pattern = "[a-zA-Z0-9][a-zA-Z0-9._-]{2,39}";
    const initialPassword = password(create, "Individual password");
    create.append(button("Generate individual password", () => {
        initialPassword.value = newId().replaceAll("-", "").slice(0, 24);
        initialPassword.type = "text";
        initialPassword.select();
    }));
    sportChecks(create);
    submit(create, "Create account");
    create.onsubmit = async event => {
        event.preventDefault();
        const data = new FormData(create);
        try {
            await api("/api/auth/users", "POST", { name: data.get("name"), username: data.get("username"),
                password: data.get("password"), allowedSports: data.getAll("sport") });
            create.reset();
            await dashboard();
            status("Account created. Share the link and individual credentials privately.");
        } catch (err) { showError(err); }
    };
    panel.append(create);
    for (const account of accounts) {
        const card = el("details");
        card.append(el("summary", account.name + " · " + account.username + (account.isActive ? "" : " · Disabled")));
        const form = el("form");
        sportChecks(form, account.allowedSports);
        submit(form, "Save sports");
        const update = async change => {
            try {
                await api("/api/auth/users/" + account.id, "PATCH", change);
                await dashboard();
                status("Account updated.");
            } catch (err) { showError(err); }
        };
        form.onsubmit = event => { event.preventDefault(); update({ allowedSports: new FormData(form).getAll("sport") }); };
        const reset = el("form");
        const freshPassword = password(reset, "New password");
        reset.append(button("Generate new password", () => {
            freshPassword.value = newId().replaceAll("-", "").slice(0, 24);
            freshPassword.type = "text";
            freshPassword.select();
        }));
        submit(reset, "Reset password");
        reset.onsubmit = event => { event.preventDefault(); update({ password: new FormData(reset).get("password") }); };
        card.append(form, reset, button(account.isActive ? "Deactivate account" : "Reactivate account", () => {
            if (!account.isActive || window.confirm("Deactivate " + account.username + " and revoke access?")) {
                update({ isActive: !account.isActive });
            }
        }));
        panel.append(card);
    }
}
async function fixtureForm() {
    const panel = byId("schedule");
    try {
        const [institutions, versions, competitions] = await Promise.all([
            api("/api/institutions"), api("/api/championship/rules"), api("/api/competitions"),
        ]);
        if (session?.user.role !== "head") return;
        const form = el("form");
        field(form, "title", "Fixture title");
        const sport = options(form, "Sport", "sport", sports.map(value => [value, value]));
        const category = field(form, "category", "Category (for example, Women's doubles)");
        const stage = field(form, "stage", "Round or stage");
        category.required = stage.required = false;
        field(form, "venue", "Venue or court");
        field(form, "startsAt", "Start date and time", "datetime-local");
        const sides = el("div"); form.append(sides);
        const editor = jsonEditor(form, "Fixture rules", {});
        const versionsList = [["", "No championship rule version"], ...versions.map(v => [v._id, v.label])];
        options(form, "Championship rules", "ruleVersion", versionsList);
        function roster() {
            const registered = institutions.flatMap(inst => inst.members.filter(m => m.sport === sport.value)
                .map(m => [inst._id + ":" + m._id, inst.shortName + " · " + m.name]));
            sides.replaceChildren();
            if (["Aquatics", "Athletics"].includes(sport.value)) {
                const select = options(sides, "Registered entrants (select at least two)", "entrant", registered);
                select.multiple = true;
            } else {
                options(sides, "Side A", "entrantA", registered);
                options(sides, "Side B", "entrantB", registered);
            }
            api("/api/matches/rules/" + encodeURIComponent(sport.value)).then(data => {
                if (sport.value === data.sport) editor.value = JSON.stringify(data.rules, null, 2);
            }).catch(showError);
        }
        sport.onchange = roster; roster();
        submit(form, "Create fixture");
        form.onsubmit = async event => {
            event.preventDefault();
            const fields = new FormData(form);
            const body = Object.fromEntries(fields);
            const picks = fields.getAll("entrant");
            if (!picks.length && (fields.get("entrantA") || fields.get("entrantB"))) picks.push(fields.get("entrantA"), fields.get("entrantB"));
            if (picks.length < 2 || picks.some(value => !value)) return status("Select at least two registered entrants.");
            body.participants = picks.map(value => {
                const [institutionId, memberId] = value.split(":");
                return { institutionId, memberId };
            });
            for (const key of ["entrant", "entrantA", "entrantB"]) delete body[key];
            body.rules = edited(editor);
            if (!body.rules) return;
            body.startsAt = new Date(body.startsAt).toISOString();
            if (!body.ruleVersion) delete body.ruleVersion;
            try {
                await api("/api/matches", "POST", body);
                form.reset(); roster();
                await refresh(); status("Fixture created.");
            } catch (err) { showError(err); }
        };
        const manage = el("details");
        manage.append(el("summary", "Institutions, rosters and championship"));
        const mount = (title, path, setup, convert, method = "POST") => {
            const sub = el("form");
            sub.append(el("h3", title));
            setup(sub);
            submit(sub, title);
            sub.onsubmit = async event => {
                event.preventDefault();
                try {
                    const data = Object.fromEntries(new FormData(sub));
                    const url = typeof path === "function" ? path(data) : path;
                    const body = convert(data);
                    if (!body) return;
                    await api(url, method, body);
                    await fixtureForm();
                    status(title + " saved.");
                } catch (err) { showError(err); }
            };
            manage.append(sub);
        };
        mount("Register institution", "/api/institutions", sub => {
            field(sub, "name", "Institution name");
            field(sub, "shortName", "Short name");
            field(sub, "logo", "HTTPS logo URL", "url").required = false;
        }, ({ name, shortName, logo }) => ({ name, shortName, logo: logo || undefined }));
        if (institutions.length) mount("Register team or participant", data => "/api/institutions/" + data.institutionId + "/members", sub => {
            options(sub, "Institution", "institutionId", institutions.map(row => [row._id, row.name]));
            field(sub, "name", "Registered name");
            options(sub, "Sport", "sport", sports.map(value => [value, value]));
            options(sub, "Kind", "kind", [["team", "Team or doubles pair"], ["participant", "Participant"]]);
        }, ({ name, sport, kind }) => ({ name, sport, kind }));
        let ruleEditor;
        mount("Save championship rule version", "/api/championship/rules", sub => {
            ruleEditor = jsonEditor(sub, "Rule version", { label: "", allocations: [], tiebreak: [] });
        }, () => edited(ruleEditor));
        mount("Create competition", "/api/competitions", sub => {
            field(sub, "title", "Competition title");
            options(sub, "Sport", "sport", sports.map(value => [value, value]));
            field(sub, "category", "Category");
            options(sub, "Championship rules", "ruleVersion", versionsList);
        }, ({title, sport, category, ruleVersion}) => ({ title, sport, category, ruleVersion: ruleVersion || undefined }));
        if (competitions.length) {
            let placementEditor;
            mount("Approve competition placements", data => "/api/competitions/" + data.competition + "/placements", sub => {
                options(sub, "Competition", "competition", competitions.map(row => [row.id, row.title]));
                field(sub, "reason", "Official reason");
                placementEditor = jsonEditor(sub, "Institution IDs and ranks", institutions.slice(0, 2)
                    .map((row,i) => ({ institutionId: row._id, rank: i + 1 })));
            }, data => {
                const placements = edited(placementEditor);
                return placements && { commandId: newId(), expectedRevision: competitions.find(row => row.id === data.competition).revision,
                    reason: data.reason, placements };
            }, "PUT");
        }
        panel.replaceChildren(el("h2", "Schedule fixture"), form, manage);
    } catch (err) { showError(err); }
}
async function enter(auth) {
    session = auth;
    selected = restore("match");
    pending = recover();
    byId("login").hidden = true;
    byId("workspace").hidden = false;
    byId("logout").hidden = false;
    byId("head").hidden = auth.user.role !== "head";
    byId("assignment").textContent = auth.user.role === "head" ? "Head of Live Sports" :
        "Assigned sports: " + (auth.user.allowedSports.join(", ") || "None");
    socket = io({ transports: ["websocket", "polling"] });
    socket.on("connect", () => {
        byId("connection").textContent = "Connected";
        if (session.user.role === "head") socket.emit("join:all");
        if (selected) socket.emit("join:match", selected, refreshAndReconcile);
        else refreshAndReconcile();
    });
    socket.on("disconnect", () => { byId("connection").textContent = "Live connection interrupted"; });
    socket.on("connect_error", () => { byId("connection").textContent = "Live connection unavailable"; });
    socket.on("match:updated", match => { if (fixtures.has(match.id)) apply(match); });
    socket.on("match:created", () => refresh().catch(showError));
    if (auth.user.role === "head") {
        dashboard().catch(showError);
        fixtureForm();
    }
    await refresh();
    if (selected && !pending) await select(selected);
    await deliver();
}
byId("login").querySelector("form").onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
        const auth = await api("/api/auth/login", "POST", Object.fromEntries(new FormData(form)));
        form.reset();
        await enter(auth);
        if (!pending) status("Signed in.");
    } catch (err) { showError(err); }
};
byId("logout").onclick = async () => {
    try {
        await api("/api/auth/logout", "POST", {});
        showLogin();
        status("Signed out.");
    } catch (err) { showError(err); }
};
function showClock() {
    const output = byId("elapsed");
    if (currentMatch && output) output.textContent = festivalBoard.clock(currentMatch, clockOffset);
}
setInterval(showClock, 1000);
window.addEventListener("online", () => {
    if (session) refreshAndReconcile();
    else api("/api/auth/me").then(enter).catch(err => { if (err.status !== 401) showError(err); });
});
window.addEventListener("offline", () => { byId("connection").textContent = "Offline"; });
setInterval(() => { if (session && navigator.onLine) refreshAndReconcile(); }, 15000);
api("/api/auth/me").then(enter).catch(err => {
    showLogin();
    if (err.status !== 401) showError(err);
});
