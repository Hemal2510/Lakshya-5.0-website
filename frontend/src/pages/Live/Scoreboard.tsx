import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Institution, Match, Result } from "./feed";
import { slug } from "./contract";

export const gameName = (sport: string) => sport === "Volleyball" || sport === "Tennis" ? "Set" : "Game";
export const phase = (match: Match) => {
    const s = match.sportState;
    if (s.periods) {
        if (s.ended) return "Full time";
        if (s.phase === "shootout") return "Penalty shootout";
        const unit = match.sport === "Football" ? "Half" : match.sport === "Water Polo" ? "Period" : "Quarter";
        if (s.interval && match.sport === "Football" && s.phase === "regulation" && s.periodNumber === 2) return "Half-time";
        return (s.interval ? "Interval · " : "") + (s.phase === "extra" ? "Extra period" : unit) + " " + s.periodNumber;
    }
    if (s.innings) return "Innings " + s.inningsNumber + " · " + s.innings.at(-1)?.oversDisplay + " overs";
    if (s.points) return gameName(match.sport) + " " + (s.setNumber || s.gameNumber || 1) + " · " +
        ((s.pointDisplay || s.points).A + "–" + (s.pointDisplay || s.points).B);
    return [match.rules.event, match.stage].filter(Boolean).join(" · ");
};
export const matchPath = (match: Match) => "/live/" + (match.sportState.rankings ? "event/" : "match/") + match.id;
export const resultLabel = (match: Match, result?: Result) => {
    if (!result) return "";
    if (result.kind === "draw") return "Draw";
    if (result.kind === "event") return "Event results";
    return (result.winner === "A" ? match.teamA : match.teamB) + " won" +
        (result.margin === undefined ? "" : " by " + result.margin + " " + result.unit);
};
export function Club({ institution, name, logo, short = false }: {
    institution?: Institution; name?: string; logo?: string; short?: boolean;
}) {
    const label = institution ? (short ? institution.shortName : institution.name) : name || "Institution";
    const image = institution?.logo || logo;
    return <span className="live-club">{image ? <img src={image} alt="" loading="lazy" /> :
        <span className="live-monogram" aria-hidden="true">{label.split(" ").slice(0, 2).map(word => word[0]).join("")}</span>}
        <span>{label}</span></span>;
}
export function Clock({ match }: { match: Match }) {
    const [now, setNow] = useState(Date.now);
    const clock = match.clock;
    const active = Boolean(clock?.startedAt && clock.mode !== "off" && match.status === "live");
    useEffect(() => {
        if (!active) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [active]);
    if (!clock || clock.mode === "off") return null;
    const serverNow = match.receivedAt ? Date.parse(match.serverTime) + Math.max(0, now - match.receivedAt) : now;
    const elapsed = Math.min(clock.durationMs, clock.elapsedMs + (active ? Math.max(0, serverNow - Date.parse(clock.startedAt!)) : 0));
    const seconds = Math.max(0, Math.ceil((clock.mode === "down" ? clock.durationMs - elapsed : elapsed) / 1000));
    return <span className="live-clock" aria-label="Informational match clock">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </span>;
}
export function DataTable({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
    return <div className="live-table-wrap" tabIndex={0} role="region" aria-label={headers.join(", ")}><table>
        <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, column) =>
            <td key={column}>{value ?? "—"}</td>)}</tr>)}</tbody>
    </table></div>;
}
export function Scoreboard({ match, institutions }: { match: Match; institutions: Institution[] }) {
    const s = match.sportState;
    const club = (index: number) => institutions.find(i => i._id === match.participants[index]?.institutionId);
    const result = match.result || s.detectedResult;
    return <>
        <Link className="live-back" to={"/live/sports/" + slug(match.sport)}>← {match.sport}</Link>
        <article className="live-scoreboard">
            <div className="live-card-meta"><span>{[match.sport, match.category, match.stage].filter(Boolean).join(" / ")}</span>
                <span className={"live-status " + match.status}>{match.status}</span></div>
            <h1>{match.title}</h1>
            <p>{match.venue} · {new Date(match.startsAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
            {!s.rankings && <div className="live-scoreline">{(["A", "B"] as const).map((side, index) => <div key={side}>
                {club(index) ? <Link to={"/live/institutions/" + club(index)!._id}><Club institution={club(index)} /></Link> :
                    <Club name={match.participants[index]?.institution} logo={match.participants[index]?.logo} />}
                <span>{match.participants[index]?.name || (side === "A" ? match.teamA : match.teamB)}</span>
                <strong>{(side === "A" ? match.scoreA : match.scoreB)}</strong>
            </div>)}</div>}
            <p className="live-phase">{phase(match)} <Clock match={match} /></p>
            {result && <p className="live-result">{match.resultStatus === "official" ? "Official" : match.resultStatus === "disputed" ? "Disputed" : "Provisional"} · {resultLabel(match, result)}</p>}
        </article>
        {s.periods && <section className="live-section"><h2>Scoring by {match.sport === "Football" ? "half" : "period"}</h2>
            <DataTable headers={["Phase", match.teamA || "Side A", match.teamB || "Side B"]}
                rows={s.periods.map((p, i) => [p.phase + " " + (i + 1) + (p.stoppage ? " +" + p.stoppage + "s" : ""), p.score.A, p.score.B])} />
            {s.shootout && <p>Penalty shootout · {s.shootout.goals.A}–{s.shootout.goals.B}</p>}
        </section>}
        {s.points && <section className="live-section"><h2>{match.sport === "Tennis" ? "Points and sets" : "Points and " + gameName(match.sport).toLowerCase() + "s"}</h2>
            <p>{s.mode && s.mode !== "game" ? s.mode + " · " : ""}{(s.pointDisplay || s.points).A}–{(s.pointDisplay || s.points).B}
                {match.rules.bestOf ? " · Best of " + match.rules.bestOf : ""}</p>
            {s.pointFor && Object.entries(s.pointFor).map(([side, point]) => <p key={side}>{point} point · {side === "A" ? match.teamA : match.teamB}</p>)}
            {s.pointDisplay?.A === "40" && s.pointDisplay.B === "40" && <p>Deuce</p>}
            {s.games && <p>{s.sets ? "Games in current set" : gameName(match.sport) + "s won"} · {s.games.A}–{s.games.B}</p>}
            {s.history?.length ? <DataTable headers={[gameName(match.sport), match.teamA || "Side A", match.teamB || "Side B", "Tiebreak"]}
                rows={s.history.map((item, i) => [i + 1, (item.games || item.points)?.A, (item.games || item.points)?.B,
                    item.tiebreak ? item.tiebreak.A + "–" + item.tiebreak.B : null])} /> : null}
        </section>}
        {s.innings && <section className="live-section"><h2>Innings and chase</h2>
            <div className="live-metrics"><span>Batting <strong>{s.battingTeam === "A" ? match.teamA : match.teamB}</strong></span>
                <span>Run rate <strong>{s.runRate?.toFixed(2) ?? "—"}</strong></span>
                {s.target != null && <><span>Target <strong>{s.target}</strong></span><span>Chase <strong>{s.runsRequired} off {s.ballsRemaining}</strong></span>
                    <span>Required rate <strong>{s.requiredRate?.toFixed(2) ?? "—"}</strong></span></>}</div>
            {s.innings.map((innings, i) => <article className="live-panel" key={i}><h3>{innings.team === "A" ? match.teamA : match.teamB} · {innings.runs}/{innings.wickets} ({innings.oversDisplay} ov)</h3>
                <p>{innings.closed || (s.completion && i === s.innings!.length - 1 ? s.completion : "In progress")}</p>
                <p className="live-balls">{innings.recent.map((ball, j) => <span key={j} className={ball.dismissal ? "wicket" : ""}>
                    {ball.dismissal ? "W" : ball.kind === "legal" ? ball.runs : ball.runs + " " + ball.kind}</span>)}</p>
                <p>Extras · {Object.entries(innings.extras).map(([key, value]) => key + " " + value).join(" · ")}</p>
                <details><summary>Over-by-over scoring</summary><DataTable headers={["Over", "Runs", "Wickets", "Legal balls"]}
                    rows={innings.overs.flatMap((over, j) => over ? [[j + 1, over.runs, over.wickets, over.balls]] : [])} /></details>
            </article>)}
        </section>}
        {s.rankings && <section className="live-section"><h2>{match.rules.event || "Event results"}{match.rules.distance ? " · " + match.rules.distance + " m" : ""}</h2>
            <DataTable headers={["Rank", "Participant", "Institution", "Result", "Award"]}
                rows={[...(result?.rankings || s.rankings), ...match.participants.flatMap((_, index) =>
                    (result?.rankings || s.rankings!).some(row => row.entrant === index) ? [] : [{ entrant: index, status: "Awaiting result", rank: undefined, value: undefined, medal: undefined, qualified: false }])]
                    .map(row => [row.rank, match.participants[row.entrant]?.name,
                        <Club institution={club(row.entrant)} name={match.participants[row.entrant]?.institution} />,
                        row.status === "OK" ? [row.value, match.rules.unit].filter(Boolean).join(" ") : row.status,
                        [row.medal, row.qualified ? "Qualified" : ""].filter(Boolean).join(" · ")])} />
        </section>}
    </>;
}
