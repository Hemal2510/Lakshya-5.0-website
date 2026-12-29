"use strict";
const get = id => document.getElementById(id);
const socket = io();
const fixtures = new Map();
let selected = new URLSearchParams(location.search).get("match"), current, offset = 0, load = 0;
const read = async path => {
    const res = await fetch(path);
    if (!res.ok) throw new Error("Feed unavailable");
    return res.json();
};
function apply(match) {
    if ((fixtures.get(match.id)?.revision ?? -1) <= match.revision) fixtures.set(match.id, match);
}
function render() {
    const list = get("fixtures");
    list.replaceChildren();
    for (const m of [...fixtures.values()].sort((a,b) => a.startsAt.localeCompare(b.startsAt))) {
        if (get("filter").value && m.status !== get("filter").value) continue;
        if (get("sport").value && m.sport !== get("sport").value) continue;
        if (get("institution").value && !m.participants.some(p => p.institutionId === get("institution").value)) continue;
        const b = document.createElement("button");
        b.textContent = m.title + " · " + m.status + " · " + m.scoreA + " : " + m.scoreB;
        b.onclick = () => { selected = m.id; render(); };
        list.append(b);
    }
    const m = fixtures.get(selected);
    if (m && current !== m) {
        const panel = get("match");
        panel.replaceChildren();
        festivalBoard.render(panel, m, { clockId: "preview-clock" });
        current = m;
        offset = Date.parse(m.serverTime) - Date.now();
    }
}
async function scoreFeed() {
    const request = ++load;
    const all = await read("/api/matches");
    if (request !== load) return;
    all.forEach(apply);
    if (selected && !fixtures.has(selected)) apply(await read("/api/matches/" + encodeURIComponent(selected)));
    const menu = get("sport");
    for (const sport of new Set(all.map(m => m.sport))) {
        if (![...menu.options].some(option => option.value === sport)) menu.add(new Option(sport, sport));
    }
    render();
}
async function leaderboard() {
    const rows = await read("/api/championship");
    const panel = get("standings");
    panel.replaceChildren();
    festivalBoard.addTable(panel, ["Rank", "Institution", "Points", "Gold", "Silver", "Bronze"],
        rows.map(row => [row.rank, row.name, row.points, row.medals.gold, row.medals.silver, row.medals.bronze]));
}
const report = err => { get("connection").textContent = err.message; };
socket.on("connect", () => {
    get("connection").textContent = "Connected";
    socket.emit("join:all");
    socket.emit("join:championship");
    socket.timeout(5000).emitWithAck("join:match", "preview-subscription-barrier").then(() => {
        socket.emit("leave:match", "preview-subscription-barrier");
        return Promise.all([scoreFeed(), leaderboard()]);
    }).catch(report);
});
socket.on("disconnect", () => { get("connection").textContent = "Disconnected. Showing the last received scores."; });
for (const event of ["match:created", "match:updated"]) socket.on(event, m => { apply(m); render(); });
socket.on("championship:updated", () => leaderboard().catch(report));
for (const id of ["filter", "sport", "institution"]) get(id).onchange = render;
read("/api/institutions").then(rows => rows.forEach(i => get("institution").add(new Option(i.name, i._id)))).catch(report);
setInterval(() => {
    if (current && get("preview-clock")) get("preview-clock").textContent = festivalBoard.clock(current, offset);
}, 1000);
