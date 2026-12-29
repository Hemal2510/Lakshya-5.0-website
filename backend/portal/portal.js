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
const status = (text, tone = "") => {
    const msg = byId("message");
    msg.textContent = text;
    if (tone) msg.dataset.tone = tone;
    else delete msg.dataset.tone;
};
const setConnection = (text, state = "") => {
    const pill = byId("connection");
    pill.textContent = text;
    if (state) pill.dataset.state = state;
    else delete pill.dataset.state;
};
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
function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}
function button(text, action, disabled = false, className = "") {
    const node = el("button", text, className);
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
    const node = el("button", label, "btn-primary");
    node.type = "submit";
    form.append(node);
}
async function api(path, method = "GET", body) {
    const headers = body === undefined ? {} : { "Content-Type": "application/json" };
    if (session && method !== "GET") headers["X-CSRF-Token"] = session.csrf;
    const res = await fetch(path, { method, headers, signal: AbortSignal.timeout(path.includes("/import/") ? 60000 : 12000),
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
        status("That fixture is outside your current assignments.", "err");
    }
    renderFixtures();
    if (fixtures.get(selected) !== currentMatch && fixtures.get(selected)?.revision !== currentMatch?.revision) renderMatch();
}
function showError(err) {
    status(err.status ? err.message : "Connection interrupted. Reconnect to continue.", "err");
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
    byId("password-toggle").hidden = true;
    closePasswordPanel();
    byId("login").hidden = false;
    setConnection("Sign-in required", "warn");
}
function renderFixtures() {
    const panel = byId("fixtures");
    const priority = { live: 0, paused: 1, scheduled: 2, postponed: 3, completed: 4, cancelled: 5 };
    const ordered = [...fixtures.values()].sort((a, b) => priority[a.status] - priority[b.status] ||
        Date.parse(a.startsAt) - Date.parse(b.startsAt));
    panel.replaceChildren(el("h2", "Fixtures"));
    if (!ordered.length) {
        panel.append(el("p", "No fixtures are assigned to you.", "empty-hint"));
        return;
    }
    for (const match of ordered) {
        const isSelected = match.id === selected;
        const btn = button("", () => select(match.id), isSelected || Boolean(pending),
            "fixture-btn" + (isSelected ? " is-selected" : ""));
        btn.dataset.status = match.status;
        const info = el("span", undefined, "fixture-btn-info");
        info.append(
            el("span", match.title, "fixture-btn-title"),
            el("span", [match.sport, match.venue].filter(Boolean).join(" · "), "fixture-btn-meta")
        );
        btn.append(info, el("span", match.status, "fixture-status-tag"));
        panel.append(btn);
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
    if (window.innerWidth < 900) byId("match").scrollIntoView({ block: "start", behavior: "smooth" });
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
        if (pending) {
            const box = el("div", undefined, "pending-banner");
            box.append(el("span", "Pending command waiting to sync."), button("Retry pending command", deliver, sending, "btn-warning"));
            panel.append(box);
        } else {
            panel.append(el("p", "Select a fixture from the list to open the scoring console.", "empty-hint"));
        }
        return;
    }
    const busy = Boolean(pending);
    clockOffset = Date.parse(match.serverTime) - Date.now();
    if (!match.sportState.rankings) {
        const strip = el("div", undefined, "portal-score-strip");
        strip.append(
            el("strong", (match.teamA || "Side A") + " " + match.scoreA),
            el("span", "VS", "portal-vs"),
            el("strong", (match.teamB || "Side B") + " " + match.scoreB)
        );
        panel.append(strip);
    }
    festivalBoard.render(panel, match, { clockId: "elapsed", compact: true });
    if (busy) {
        const banner = el("div", undefined, "pending-banner");
        banner.append(el("span", "Awaiting confirmation. New actions are held."), button("Retry pending command", deliver, sending, "btn-warning"));
        panel.append(banner);
    }
    if (match.engineVersion !== 2) {
        panel.append(el("p", "This Phase 1 fixture is read-only. Create a new fixture for Phase 2 scoring.", "empty-hint"));
        return;
    }
    const controls = el("div", undefined, "actions");
    const transitions = {
        scheduled: ["Start match", "START", "btn-primary"],
        live: ["Pause match", "PAUSE", "btn-warning"],
        paused: ["Resume match", "RESUME", "btn-primary"],
    };
    const transition = transitions[match.status];
    if (transition) controls.append(button(transition[0], () => queue(transition[1]), busy, transition[2]));
    if (["live", "paused"].includes(match.status)) {
        controls.append(button(match.sport === "Cricket" ? "Undo last delivery or action" : "Undo last action",
            () => queue("UNDO", { targetCommandId: undoTarget.commandId }),
            busy || undoTarget?.id !== match.id || undoTarget?.revision !== match.revision, "btn-muted"));
        controls.append(button("Submit final result", () => {
            const result = festivalBoard.result(match, match.sportState.detectedResult);
            if (window.confirm("Submit " + match.title + "? " + result)) queue("COMPLETE");
        }, busy || !match.sportState.detectedResult, "btn-primary"));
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
    const command = (label, action, data, disabled = false, className = "btn-score") =>
        button(label, () => queue("SCORE:" + action, data), busy || disabled, className);
    if (s.periods || s.points) {
        const shootout = s.phase === "shootout";
        const grid = el("div", undefined, "team-pads-grid");
        for (const team of ["A", "B"]) {
            const group = el("fieldset");
            group.append(el("legend", festivalBoard.team(match, team)));
            const actions = el("div", undefined, "actions");
            if (shootout) for (const scored of [true, false]) {
                actions.append(command(scored ? "Shootout goal" : "Missed kick", "KICK", { team, scored },
                    s.ended || s.shootout.next !== team, scored ? "btn-score" : "btn-danger"));
            } else if (match.sport === "Basketball") {
                for (const delta of [1, 2, 3]) actions.append(command("+" + delta + " points", "POINT", { team, delta }, s.ended));
            } else actions.append(command(s.periods ? "+1 goal" : "Point won", "POINT", { team },
                Boolean(s.ended || s.pending || s.between || s.winner)));
            group.append(actions);
            grid.append(group);
        }
        panel.append(grid);
        if (s.periods && !shootout && !s.ended) {
            const periodControls = el("div", undefined, "actions");
            periodControls.append(command("Confirm end of period", "END_PERIOD", {}, false, "btn-warning"));
            if (match.clock.mode !== "off") {
                periodControls.append(command(match.clock.startedAt ? "Pause clock" : "Start / resume clock",
                    match.clock.startedAt ? "CLOCK_PAUSE" : "CLOCK_START", {}, false, "btn-primary"));
                periodControls.append(button("Reset clock", () => {
                    if (confirm("Reset this period clock?")) queue("SCORE:CLOCK_RESET");
                }, busy, "btn-danger"));
            }
            panel.append(periodControls);
            if (match.clock.mode !== "off") {
                numberControl(panel, "Elapsed seconds", "Correct clock", busy, seconds => queue("SCORE:CLOCK_SET", { seconds }));
            }
            if (match.sport === "Football") numberControl(panel, "Stoppage seconds", "Set stoppage", busy,
                seconds => queue("SCORE:STOPPAGE", { seconds }));
        }
        if (s.pending) panel.append(command(match.sport === "Volleyball" ? "Confirm set" : "Confirm game", "CONFIRM_GAME", {}, false, "btn-primary"));
        if (s.between && !s.winner) panel.append(command(match.sport === "Volleyball" ? "Start next set" : "Start next game", "NEXT_GAME", {}, false, "btn-primary"));
        return;
    }
    if (s.innings) {
        if (s.outcome) return;
        if (s.inningsNumber === 1 && !s.innings[0].deliveryCount) {
            const batWrap = el("div", undefined, "actions");
            for (const team of ["A", "B"]) {
                batWrap.append(command(festivalBoard.team(match, team) + " bats first", "BATTING_FIRST", { team }, false, "btn-primary"));
            }
            panel.append(batWrap);
        }
        const closed = Boolean(s.completion);
        const actions = el("div", undefined, "actions");
        for (let bat = 0; bat <= 6; bat++) actions.append(command(bat ? String(bat) + (bat === 1 ? " run" : " runs") : "Dot ball",
            "DELIVERY", { bat }, closed));
        actions.append(command("Wicket (bowled)", "DELIVERY", { dismissal: "bowled" }, closed, "btn-danger"),
            command("Wide", "DELIVERY", { kind: "wide" }, closed, "btn-warning"),
            command("No ball", "DELIVERY", { kind: "no-ball" }, closed, "btn-warning"),
            command("Bye", "DELIVERY", { extraType: "bye", extras: 1 }, closed),
            command("Leg bye", "DELIVERY", { extraType: "leg-bye", extras: 1 }, closed));
        panel.append(actions, command("Confirm innings", "CONFIRM_INNINGS", {}, !closed, "btn-primary"));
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
        }, busy || closed, "btn-primary"));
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
        const rowActions = el("div", undefined, "actions");
        rowActions.append(button("Save mark", () => {
            if (form.reportValidity()) queue("SCORE:MARK", { entrant: index, status: state.value, value: Number(value.value) });
        }, busy, "btn-primary"));
        if (session.user.role === "head" && current?.status === "OK") rowActions.append(button("Override rank", () => {
            const position = prompt("Official position");
            const reason = position && prompt("Reason for rank override");
            if (reason?.trim()) queue("SCORE:RANK_OVERRIDE", { entrant: index, position: Number(position), reason });
        }, busy, "btn-warning"));
        group.append(rowActions);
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
    }, busy, "btn-warning");
}
function renderHeadMatch(panel, match, busy) {
    const details = el("details");
    details.append(el("summary", "Official management"));
    if (match.status === "completed") {
        if (match.resultStatus === "submitted") details.append(button("Approve official result", () => {
            if (confirm("Approve this result and recalculate eligible championship points?")) queue("APPROVE");
        }, busy, "btn-primary"));
        details.append(reasonCommand("REOPEN", "Reopen match", busy));
        if (match.resultStatus !== "disputed") details.append(reasonCommand("DISPUTE", "Mark as disputed", busy));
        officialForm(details, match, "Correct official result", busy, "OFFICIAL_RESULT");
    }
    if (["scheduled", "paused"].includes(match.status)) {
        const rules = el("details");
        rules.append(el("summary", "Change fixture scoring rules"));
        const form = el("form"), fields = el("fieldset"); form.append(fields);
        const read = ruleFields(fields, match.rules, match.sport);
        const reason = field(form, "reason", "Reason for change");
        submit(form, "Save audited rules change");
        form.querySelector("button").disabled = busy;
        form.onsubmit = event => { event.preventDefault(); queue("CHANGE_RULES", { rules: read(), reason: reason.value }); };
        rules.append(form); details.append(rules);
    }
    if (["live", "paused"].includes(match.status)) {
        officialForm(details, match, "Submit referee result", busy, "COMPLETE");
        if (match.sport === "Cricket") {
            const revise = el("form");
            const target = field(revise, "target", "Revised chase target", "number");
            const overs = optional(field(revise, "overs", "Revised overs limit (optional)", "number"));
            const reason = field(revise, "reason", "Official reason");
            submit(revise, "Apply revised target"); revise.querySelector("button").disabled = busy;
            revise.onsubmit = event => { event.preventDefault(); queue("SCORE:REVISE_TARGET",
                { target: Number(target.value), overs: overs.value ? Number(overs.value) : undefined, reason: reason.value }); };
            details.append(revise);
            if (match.status === "live") details.append(reasonCommand("SCORE:CONFIRM_INNINGS", "End interrupted innings", busy));
        }
    }
    historySection(details, match, busy, ["live", "paused"].includes(match.status));
    if (["scheduled", "live", "paused"].includes(match.status)) details.append(button("Postpone fixture", () => {
        if (confirm("Postpone this fixture?")) queue("POSTPONE");
    }, busy, "btn-warning"));
    if (match.status === "postponed") details.append(button("Return to schedule", () => queue("RESCHEDULE"), busy, "btn-primary"));
    if (["scheduled", "live", "paused", "postponed"].includes(match.status)) details.append(button("Cancel fixture", () => {
        if (confirm("Cancel " + match.title + "?")) queue("CANCEL");
    }, busy, "btn-danger"));
    panel.append(details);
}
function queue(action, data = {}) {
    if (pending || !currentMatch) return;
    const command = { commandId: newId(),
        expectedRevision: currentMatch.revision, action, data };
    const entry = { matchId: currentMatch.id, command, queuedAt: Date.now() };
    try { store("outbox:" + entry.command.commandId, entry); } catch { return status("Could not save the pending command on this device.", "err"); }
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
        status(response.duplicate ? "Previously submitted command confirmed." : "Score or match change confirmed.", "ok");
    } catch (err) {
        if (session?.user.id !== owner) return;
        if ([400, 403, 404, 409].includes(err.status)) {
            store("outbox:" + entry.command.commandId, null);
            pending = null;
            if (err.status === 403) refresh().catch(showError);
            status("Pending command rejected: " + err.message, "err");
            apply(err.match);
        } else {
            showError(err);
            if (session) status("Submission unconfirmed. The same command will be retried.", "err");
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
async function dashboard(panel = byId("accounts")) {
    accounts = await api("/api/auth/users");
    if (session?.user.role !== "head") return;
    panel.replaceChildren(el("h2", "Scorekeeper accounts"));
    const link = location.origin + "/scorekeeper/";
    panel.append(el("p", link), button("Copy portal link", async () => {
        try { await navigator.clipboard.writeText(link); status("Portal link copied.", "ok"); }
        catch { status("Select the portal link above and copy it.", "err"); }
    }, false, "btn-muted"));
    const create = el("form");
    field(create, "name", "Volunteer name");
    const username = field(create, "username", "Unique username");
    username.pattern = "[a-zA-Z0-9][a-zA-Z0-9._-]{2,39}";
    const initialPassword = password(create, "Individual password");
    create.append(button("Generate individual password", () => {
        initialPassword.value = newId().replaceAll("-", "").slice(0, 24);
        initialPassword.type = "text";
        initialPassword.select();
    }, false, "btn-muted"));
    sportChecks(create);
    submit(create, "Create account");
    create.onsubmit = async event => {
        event.preventDefault();
        const data = new FormData(create);
        try {
            await api("/api/auth/users", "POST", { name: data.get("name"), username: data.get("username"),
                password: data.get("password"), allowedSports: data.getAll("sport") });
            const issued = ["Portal: " + link, "Username: " + data.get("username"), "Password: " + data.get("password")].join("\n");
            create.reset();
            await dashboard(panel);
            const receipt = el("section", undefined, "portal-issued");
            const contents = textArea(receipt, "New credentials (available here once)", issued);
            contents.readOnly = true;
            receipt.append(button("Copy new credentials", async () => {
                try { await navigator.clipboard.writeText(issued); status("Credentials copied.", "ok"); }
                catch { contents.focus(); contents.select(); status("Copy the selected credentials."); }
            }, false, "btn-primary"), button("Dismiss credentials", () => receipt.remove(), false, "btn-muted"));
            panel.prepend(receipt);
            status("Account created. Share credentials privately.", "ok");
        } catch (err) { showError(err); }
    };
    panel.append(create);
    for (const account of accounts) {
        const card = el("details");
        card.append(el("summary", account.name + " · " + account.username + (account.isActive ? "" : " · Disabled")));
        const assignments = [...fixtures.values()].filter(match => match.assignedScorer === account.id);
        card.append(el("p", assignments.length ? "Assigned fixtures: " + assignments.map(match => match.title).join(", ") :
            "No individual fixture assignments."));
        const form = el("form");
        sportChecks(form, account.allowedSports);
        submit(form, "Save sports");
        const update = async change => {
            try {
                await api("/api/auth/users/" + account.id, "PATCH", change);
                await dashboard(panel);
                status("Account updated.", "ok");
            } catch (err) { showError(err); }
        };
        form.onsubmit = event => { event.preventDefault(); update({ allowedSports: new FormData(form).getAll("sport") }); };
        const reset = el("form");
        const freshPassword = password(reset, "New password");
        reset.append(button("Generate new password", () => {
            freshPassword.value = newId().replaceAll("-", "").slice(0, 24);
            freshPassword.type = "text";
            freshPassword.select();
        }, false, "btn-muted"));
        submit(reset, "Reset password");
        reset.onsubmit = event => { event.preventDefault(); update({ password: new FormData(reset).get("password") }); };
        card.append(form, reset, button(account.isActive ? "Deactivate account" : "Reactivate account", () => {
            if (!account.isActive || window.confirm("Deactivate " + account.username + " and revoke access?")) {
                update({ isActive: !account.isActive });
            }
        }, false, account.isActive ? "btn-danger" : "btn-primary"));
        panel.append(card);
    }
}
async function enter(auth) {
    const administration = location.pathname.startsWith("/festival-admin");
    if (!administration && auth.user.role === "head") { location.replace("/festival-admin/"); return; }
    if (administration && auth.user.role !== "head") { location.replace("/scorekeeper/"); return; }
    session = auth;
    document.body.classList.toggle("festival-admin", administration);
    byId("portal-title").textContent = administration ? "Festival management" : "Lakshya scorekeeper";
    byId("fixtures").hidden = administration;
    byId("match").hidden = administration;
    byId("accounts").hidden = true;
    selected = restore("match");
    pending = recover();
    byId("login").hidden = true;
    byId("workspace").hidden = false;
    byId("logout").hidden = false;
    byId("password-toggle").hidden = false;
    byId("head").hidden = auth.user.role !== "head";
    byId("assignment").textContent = auth.user.role === "head" ? "Head of Live Sports" :
        "Assigned sports: " + (auth.user.allowedSports.join(", ") || "None");
    socket = io({ transports: ["websocket", "polling"] });
    socket.on("connect", () => {
        setConnection("Connected", "ok");
        if (session.user.role === "head") socket.emit("join:all");
        if (selected) socket.emit("join:match", selected, refreshAndReconcile);
        else refreshAndReconcile();
    });
    socket.on("disconnect", () => { setConnection("Live connection interrupted", "warn"); });
    socket.on("connect_error", () => { setConnection("Live connection unavailable", "off"); });
    socket.on("match:updated", match => { if (fixtures.has(match.id)) apply(match); });
    socket.on("match:created", () => refresh().catch(showError));
    await refresh();
    if (administration) await startAdmin();
    if (!administration && selected && !pending) await select(selected);
    await deliver();
}
byId("login").querySelector("form").onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
        const auth = await api("/api/auth/login", "POST", Object.fromEntries(new FormData(form)));
        form.reset();
        await enter(auth);
        if (!pending) status("Signed in.", "ok");
    } catch (err) { showError(err); }
};
function closePasswordPanel() {
    byId("password-panel").hidden = true;
    byId("password-panel").querySelector("form").reset();
    byId("password-toggle").setAttribute("aria-expanded", "false");
}
byId("password-toggle").onclick = () => {
    if (!byId("password-panel").hidden) { closePasswordPanel(); return; }
    byId("password-panel").hidden = false;
    byId("password-toggle").setAttribute("aria-expanded", "true");
    byId("password-panel").querySelector("input").focus();
};
byId("password-panel").querySelector("form").onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const { currentPassword, newPassword, confirmPassword } = Object.fromEntries(new FormData(form));
    if (newPassword !== confirmPassword) { status("The new passwords do not match."); return; }
    const submit = form.querySelector("button");
    submit.disabled = true;
    try {
        await api("/api/auth/password", "POST", { currentPassword, newPassword });
        showLogin();
        status("Password changed. Sign in with your new password.");
    } catch (err) {
        status(err.message || "Password could not be changed.");
    } finally {
        submit.disabled = false;
    }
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
window.addEventListener("offline", () => { setConnection("Offline", "off"); });
setInterval(() => { if (session && navigator.onLine) refreshAndReconcile(); }, 15000);
api("/api/auth/me").then(enter).catch(err => {
    showLogin();
    if (err.status !== 401) showError(err);
});
