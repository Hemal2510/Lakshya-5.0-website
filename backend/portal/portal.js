"use strict";
const byId = id => document.getElementById(id);
const sports = ["Aquatics", "Athletics", "Basketball", "Cricket", "Football", "Volleyball"];
const pads = {
    Aquatics: [["RACE_POINT", 1, "+1 point"]],
    Athletics: [["RACE_POINT", 1, "+1 point"]],
    Basketball: [1, 2, 3].map(n => ["BASKETBALL_PTS", n, "+" + n + " points"]),
    Cricket: [...[1, 2, 3, 4, 6].map(n => ["CRICKET_RUN", n, "+" + n + " runs"]),
        ["CRICKET_WICKET", 1, "+1 wicket"], ["CRICKET_BALL", 1, "+1 ball"]],
    Football: [["FOOTBALL_GOAL", 1, "+1 goal"]],
    Volleyball: [["VOLLEYBALL_PT", 1, "+1 point"], ["VOLLEYBALL_SET", 1, "+1 set"]],
};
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
    panel.append(el("h2", match.title), el("p", match.venue + " · " + match.status),
        el("p", "Scheduled " + new Date(match.startsAt).toLocaleString()));
    const elapsed = el("p");
    elapsed.id = "elapsed";
    panel.append(elapsed);
    showClock();
    if (busy) {
        panel.append(el("p", "A command is awaiting confirmation. New actions are held until it is reconciled."),
            button("Retry pending command", deliver, sending));
    }
    const actions = el("div");
    actions.className = "actions";
    const transitions = { scheduled: ["Start match", "START"], live: ["Pause", "PAUSE"], paused: ["Resume", "RESUME"] };
    const transition = transitions[match.status];
    if (transition) actions.append(button(transition[0], () => queue(transition[1]), busy));
    if (["live", "paused"].includes(match.status)) {
        actions.append(button("Undo last score", () => queue("UNDO", { targetCommandId: undoTarget.commandId }),
            busy || undoTarget?.id !== match.id || undoTarget?.revision !== match.revision));
    }
    panel.append(actions);
    for (const team of ["A", "B"]) {
        const name = match["team" + team] || match.participants?.[team === "A" ? 0 : 1]?.name || team;
        const score = el("p", name + " · " + match["score" + team]);
        score.className = "score";
        panel.append(score);
        if (match.status !== "live") continue;
        const group = el("fieldset");
        group.append(el("legend", name + " scoring"));
        const controls = el("div");
        controls.className = "actions";
        for (const [action, delta, caption] of pads[match.sport] || []) {
            controls.append(button(caption, () => queue("SCORE:" + action, { team, delta }), busy));
        }
        group.append(controls);
        panel.append(group);
    }
    if (match.status === "live") renderSportDetails(panel, match, busy);
    if (match.result) panel.append(el("p", "Result: " + (match.result.label ||
        (match.result.kind === "winner" ? "Side " + match.result.winner + " won" : "Draw"))));
    if (["live", "paused"].includes(match.status)) {
        const form = el("form");
        form.onsubmit = event => event.preventDefault();
        const result = options(form, "Result", "result", [["A", "Side A won"], ["B", "Side B won"],
            ["draw", "Draw"], ["manual", "Manual result"]]);
        const description = field(form, "label", "Result description");
        description.required = false;
        description.maxLength = 120;
        description.parentElement.hidden = true;
        result.onchange = () => { description.parentElement.hidden = result.value !== "manual"; };
        const finalize = button("Finalize match", () => {
            if (result.value === "manual" && !description.value.trim()) return status("Enter a result description.");
            const choice = result.selectedOptions[0].textContent;
            if (!window.confirm("Finalize " + match.title + "? Result: " + choice)) return;
            const value = result.value;
            queue("COMPLETE", { result: value === "manual" ? { kind: "manual", label: description.value } :
                value === "draw" ? { kind: "draw" } : { kind: "winner", winner: value } });
        }, busy);
        form.append(finalize);
        panel.append(form);
    }
    if (session.user.role === "head") renderHeadMatch(panel, match, busy);
}
function renderSportDetails(panel, match, busy) {
    const phases = {
        Cricket: ["Batting side", "CRICKET_BATTING", ["A", "B"], "battingTeam"],
        Football: ["Phase", "FOOTBALL_HALF", ["1st Half", "2nd Half", "Extra Time", "Penalties"], "half"],
        Basketball: ["Quarter", "BASKETBALL_QUARTER", ["Q1", "Q2", "Q3", "Q4", "OT"], "quarter"],
        Volleyball: ["Set", "VOLLEYBALL_CURRENT_SET", [1, 2, 3, 4, 5], "currentSet"],
    };
    const phase = phases[match.sport];
    if (phase) {
        const [label, action, values, fieldName] = phase;
        const select = options(panel, label, "phase", values.map(value => [String(value), String(value)]));
        select.value = String(match.sportState?.[fieldName] ?? values[0]);
        select.disabled = busy;
        select.onchange = () => queue("SCORE:" + action, { value: values[select.selectedIndex] });
    }
    if (match.sport === "Volleyball") {
        panel.append(button("Reset current set points", () => {
            if (window.confirm("Reset the current set points for both sides?")) queue("SCORE:VOLLEYBALL_RESET_SET");
        }, busy));
    }
    if (["Aquatics", "Athletics"].includes(match.sport)) {
        const form = el("form");
        form.onsubmit = event => event.preventDefault();
        for (const [name, label] of [["metricA", "Side A metric"], ["metricB", "Side B metric"], ["round", "Round"]]) {
            const input = field(form, name, label, "text", match.sportState?.[name] || "");
            input.maxLength = 24;
            input.required = false;
        }
        form.append(button("Save metrics", () => {
            if (form.reportValidity()) queue("SCORE:RACE_INFO", { value: Object.fromEntries(new FormData(form)) });
        }, busy));
        panel.append(form);
    }
}
function renderHeadMatch(panel, match, busy) {
    if (["scheduled", "live", "paused", "postponed"].includes(match.status)) {
        panel.append(button("Cancel fixture", () => {
            if (window.confirm("Cancel " + match.title + "?")) queue("CANCEL");
        }, busy));
    }
    if (["scheduled", "live", "paused"].includes(match.status)) panel.append(button("Postpone fixture", () => queue("POSTPONE"), busy));
    if (match.status === "postponed") panel.append(button("Return to schedule", () => queue("RESCHEDULE"), busy));
    if (match.status === "completed") panel.append(button("Reopen match", () => {
        const reason = window.prompt("Reason for reopening");
        if (reason?.trim()) queue("REOPEN", { reason });
    }, busy));
    if (["scheduled", "live", "paused", "postponed"].includes(match.status)) {
        panel.append(button("Assign scorekeeper", async () => {
            const list = accounts.filter(a => a.isActive && a.allowedSports.includes(match.sport));
            const current = accounts.find(a => a.id === match.assignedScorer);
            const choice = window.prompt("Enter a username to assign, or leave blank to allow sport scorekeepers.\n" +
                list.map(a => a.username).join(", "), current?.username || "");
            if (choice === null) return;
            const scorer = list.find(a => a.username === choice.trim());
            if (choice.trim() && !scorer) return status("Choose an active scorekeeper for this sport.");
            try {
                apply(await api("/api/matches/" + match.id, "PATCH",
                    { expectedRevision: match.revision, assignedScorer: scorer?.id || null }));
                await refresh();
                status("Fixture assignment saved.");
            } catch (err) { showError(err); }
        }, busy));
    }
    if (["live", "paused"].includes(match.status)) {
        const form = el("form");
        form.onsubmit = event => event.preventDefault();
        const numeric = Object.entries(match.sportState || {}).filter(([, value]) => Number.isInteger(value));
        const fields = options(form, "Counter to correct", "counter", numeric.map(([name]) => [name, name]));
        const value = field(form, "value", "Correct value", "number");
        const reason = field(form, "reason", "Reason for correction");
        form.append(button("Save correction", () => {
            if (form.reportValidity()) queue("CORRECT", { field: fields.value, value: Number(value.value), reason: reason.value });
        }, busy || !numeric.length));
        panel.append(form);
    }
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
function fixtureForm() {
    const form = el("form");
    field(form, "title", "Fixture title");
    options(form, "Sport", "sport", sports.map(sport => [sport, sport]));
    field(form, "teamA", "Team or participant A");
    field(form, "teamB", "Team or participant B");
    field(form, "venue", "Venue");
    field(form, "startsAt", "Start date and time", "datetime-local");
    submit(form, "Create fixture");
    form.onsubmit = async event => {
        event.preventDefault();
        const body = Object.fromEntries(new FormData(form));
        body.startsAt = new Date(body.startsAt).toISOString();
        try {
            await api("/api/matches", "POST", body);
            form.reset();
            await refresh();
            status("Fixture created.");
        } catch (err) { showError(err); }
    };
    byId("schedule").replaceChildren(el("h2", "Schedule fixture"), form);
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
    const clock = currentMatch?.clock;
    const output = byId("elapsed");
    if (!clock || !output) return;
    const seconds = Math.floor((clock.elapsedMs + (clock.startedAt ?
        Math.max(0, Date.now() - Date.parse(clock.startedAt)) : 0)) / 1000);
    output.textContent = "Elapsed " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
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
