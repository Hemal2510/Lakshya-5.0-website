"use strict";
window.festivalBoard = (() => {
    function node(tag, text) {
        const value = document.createElement(tag);
        value.textContent = text;
        return value;
    }
    const team = (m, side) => m["team" + side] || side;
    const names = (m, side) => m.participants?.[side === "A" ? 0 : 1];
    function clock(m, offset = 0) {
        if (!m.clock || m.clock.mode === "off" || !m.clock.mode) return "Clock unavailable";
        const { startedAt, durationMs, mode, elapsedMs } = m.clock;
        const elapsed = Math.min(durationMs, elapsedMs + (startedAt ? Math.max(0, Date.now() + offset - Date.parse(startedAt)) : 0));
        const seconds = Math.ceil((mode === "down" ? durationMs - elapsed : elapsed) / 1000);
        const mmss = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
        return mmss + (elapsed >= durationMs ? " · period time reached" : startedAt ? " · running" : " · stopped");
    }
    function result(m, r) {
        if (!r) return "";
        if (r.kind === "draw") return "Draw";
        if (r.kind === "event") return "Event results";
        return team(m, r.winner) + " won" + (r.margin !== undefined ? " by " + r.margin + " " + r.unit : "");
    }
    function addTable(panel, headers, rows) {
        const table = node("table", "");
        const heading = table.createTHead().insertRow();
        for (const label of headers) {
            const th = node("th", label);
            th.scope = "col";
            heading.append(th);
        }
        const body = table.createTBody();
        for (const values of rows) {
            const row = body.insertRow();
            for (const value of values) row.insertCell().textContent = value ?? "-";
        }
        panel.append(table);
    }
    function render(panel, m, { heading = true, clockId, entrants = true, compact = false } = {}) {
        const s = m.sportState || {};
        if (heading) panel.append(node("h2", m.title));
        panel.append(node("p", [m.sport, m.category, m.stage, m.venue, m.status, m.resultStatus].filter(Boolean).join(" · ")),
            node("p", new Date(m.startsAt).toLocaleString()));
        if (!s.rankings && entrants) {
            for (const side of ["A", "B"]) {
                const line = node("p", "");
                const p = names(m, side);
                if (p?.logo && /^https:\/\//i.test(p.logo)) {
                    const image = document.createElement("img");
                    image.src = p.logo;
                    image.alt = "";
                    image.width = image.height = 24;
                    line.append(image, " ");
                }
                line.append(team(m, side) + " · " + m["score" + side] + (p?.institution ? " · " + p.institution : ""));
                panel.append(line);
            }
        }
        if (s.periods) {
            const output = node("p", clock(m));
            if (clockId) output.id = clockId;
            panel.append(node("p", s.ended ? "Play ended" : s.phase === "shootout" ? "Shootout" :
                (s.interval ? "Interval before " : "") + (s.phase === "extra" ? "Extra period " : "Period ") + s.periodNumber), output);
            if (!compact) addTable(panel, ["Phase", "A", "B"], s.periods.map((p, i) =>
                [p.phase + " " + (i + 1) + (p.stoppage ? " +" + p.stoppage + "s" : ""), p.score.A, p.score.B]));
            if (s.shootout) panel.append(node("p", "Shootout " + s.shootout.goals.A + "–" + s.shootout.goals.B));
        }
        if (s.points) {
            const points = s.pointDisplay || s.points;
            panel.append(node("p", (s.mode === "game" || !s.mode ? "Points" : s.mode) + ": " + points.A + "–" + points.B));
            if (s.games) panel.append(node("p", (s.sets ? "Games in set" : "Games won") + ": " + s.games.A + "–" + s.games.B));
            if (s.pending) panel.append(node("p", "Awaiting confirmation: " + team(m, s.pending)));
            for (const [side, label] of Object.entries(s.pointFor || {})) panel.append(node("p", team(m, side) + " has " + label + " point"));
            if (!compact && s.history?.length) addTable(panel, [s.sets || m.sport === "Volleyball" ? "Set" : "Game", "A", "B", "Winner"],
                s.history.map((row, i) => [i + 1, (row.games || row.points).A, (row.games || row.points).B, team(m, row.winner)]));
        }
        if (s.innings) {
            panel.append(node("p", "Batting: " + team(m, s.battingTeam) + " · Run rate " + (s.runRate ?? 0).toFixed(2)));
            if (s.target !== null) panel.append(node("p", "Target " + s.target + " · " + s.runsRequired + " needed from " +
                s.ballsRemaining + " balls · Required rate " + (s.requiredRate?.toFixed(2) || "-")));
            for (const i of compact ? s.innings.slice(-1) : s.innings) {
                panel.append(node("h3", team(m, i.team) + " " + i.runs + "/" + i.wickets + " (" + i.oversDisplay + " overs)"),
                    node("p", [i.closed, "Extras: " + Object.entries(i.extras).map(([k,v]) => k + " " + v).join(", ")].filter(Boolean).join(" · ")),
                    node("p", "Recent: " + i.recent.map(d => [d.runs, d.kind === "legal" ? "" : d.kind, d.dismissal ? "W" : ""].filter(v => v !== "").join(" ")).join(" · ")));
                if (!compact && i.overs.length) {
                    const details = node("details", "");
                    details.append(node("summary", "Over-by-over totals"));
                    addTable(details, ["Over", "Runs", "Wickets", "Legal balls"], i.overs.map((over, n) =>
                        [n + 1, over.runs, over.wickets, over.balls]));
                    panel.append(details);
                }
            }
        }
        if (s.rankings && !compact) {
            const rankings = m.result?.kind === "event" ? m.result.rankings : s.rankings;
            const recorded = new Map(rankings.map(row => [row.entrant, row]));
            const ordered = [...rankings.map(row => row.entrant),
                ...m.participants.map((_, i) => i).filter(i => !recorded.has(i))];
            panel.append(node("h3", [m.rules.event, m.rules.distance ? m.rules.distance + " m" : ""].filter(Boolean).join(" · ")));
            addTable(panel, ["Entrant", "Institution", "Mark", "Rank", "Award"], ordered.map(index => {
                const p = m.participants[index], row = recorded.get(index);
                return [p.name, p.institution, row?.status === "OK" ? (row.value ?? "-") + " " + m.rules.unit : row?.status,
                    row?.rank, [row?.medal, row?.qualified ? "qualified" : ""].filter(Boolean).join(", ")];
            }));
        }
        if (m.result) panel.append(node("strong", (m.resultStatus === "official" ? "Official: " : "Provisional: ") + result(m, m.result)));
        else if (s.detectedResult) panel.append(node("p", "Detected: " + result(m, s.detectedResult)));
    }
    return { render, clock, result, addTable, team };
})();
