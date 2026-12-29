import { Link, NavLink, Route, Routes, useMatch, useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarDays, Radio, Trophy } from "lucide-react";
import liveFrontierBg from "../../assets/live-frontier-bg.jpg";
import { useFestival, get, slug, sports, sportImage, type Match, type Standing } from "./feed";
import { Club, Clock, DataTable, matchPath, phase, resultLabel, Scoreboard } from "./Scoreboard";
import "./live.css";

type Feed = ReturnType<typeof useFestival>;
const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" });
const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
const ordered = (feed: Feed) => Object.values(feed.fixtures).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
const sportPath = (sport: string) => "/live/sports/" + slug(sport);
const instPath = (id: string) => "/live/institutions/" + id;

function Empty({ children }: { children: React.ReactNode }) {
    return <div className="live-empty">{children}</div>;
}
function Label({ text, options, value, onChange }: { text: string; options: string[]; value: string; onChange: (value: string) => void }) {
    return <label>{text}<select value={value} onChange={event => onChange(event.target.value)}>
        <option value="">All</option>{options.map(value => <option key={value}>{value}</option>)}
    </select></label>;
}
function MatchCard({ match, feed }: { match: Match; feed: Feed }) {
    const active = match.status === "live";
    return <Link className="live-match" to={matchPath(match)} aria-label={match.title + ", " + match.status}>
        <div className="live-card-meta"><span>{match.sport}</span><span className={"live-status " + match.status}>{active && <i />} {match.status}</span></div>
        {match.sportState.rankings ? <div className="live-event-score"><strong>{match.title}</strong>
            <span>{match.participants.length} entrants · {match.sportState.rankings.length} recorded</span></div> :
            (["A", "B"] as const).map((side, index) => {
                const entrant = match.participants[index];
                return <div className="live-side" key={side}>
                    <Club institution={feed.institutions.find(i => i._id === entrant?.institutionId)} name={entrant?.institution || (side === "A" ? match.teamA : match.teamB)} short />
                    <strong>{match.status === "scheduled" ? "—" : (side === "A" ? match.scoreA : match.scoreB)}</strong>
                </div>;
            })}
        <div className="live-match-caption"><span>{active ? phase(match) : resultLabel(match, match.result) || time.format(new Date(match.startsAt))}</span>
            {active && <Clock match={match} />}</div>
        <div className="live-card-footer"><span>{[match.category, match.venue].filter(Boolean).join(" · ")}</span><ArrowUpRight size={16} /></div>
    </Link>;
}
function Cards({ items, feed, empty }: { items: Match[]; feed: Feed; empty: string }) {
    return items.length ? <div className="live-match-grid">{items.map(match => <MatchCard key={match.id} match={match} feed={feed} />)}</div> : <Empty>{empty}</Empty>;
}
function Heading({ icon, title, link, label }: { icon?: React.ReactNode; title: string; link?: string; label?: string }) {
    return <div className="live-section-head"><h2>{icon}{title}</h2>{link && <Link to={link}>{label} <ArrowUpRight size={16} /></Link>}</div>;
}
function StandingsTable({ rows, feed }: { rows: Standing[]; feed: Feed }) {
    return rows.length ? <DataTable headers={["Rank", "Institution", "Points", "Gold", "Silver", "Bronze"]}
        rows={rows.map(row => [row.rank, <Link to={instPath(row.id)}><Club institution={feed.institutions.find(i => i._id === row.id)} name={row.name} logo={row.logo} /></Link>,
            <strong>{row.points}</strong>, row.medals.gold, row.medals.silver, row.medals.bronze])} /> : <Empty>No standings have been published.</Empty>;
}
function Schedule({ feed, items, compact = false }: { feed: Feed; items: Match[]; compact?: boolean }) {
    const [day, setDay] = useState<number>();
    const [choice, setChoice] = useState<Record<string, string>>({});
    const [query, setQuery] = useState("");
    const today = feed.settings.days.indexOf(localDay.format(new Date()));
    const activeDay = day ?? (today >= 0 ? today : compact ? 0 : -1);
    const values = (key: "sport" | "category" | "venue" | "stage" | "status") => [...new Set(items.map(m => m[key]).filter((item): item is string => Boolean(item)))].sort();
    const filtered = items.filter(m => (activeDay === -1 || (m.day ?? 0) === activeDay) &&
        Object.entries(choice).every(([key, value]) => !value || (key === "institution"
            ? m.participants.some(p => p.institutionId === value) : m[key as keyof Match] === value)) &&
        (!query || [m.title, m.venue, ...m.participants.flatMap(p => [p.name, feed.institutions.find(i => i._id === p.institutionId)?.name])]
            .join(" ").toLowerCase().includes(query.toLowerCase())));
    const update = (name: string, value: string) => setChoice(current => ({ ...current, [name]: value }));
    return <>
        <div className="live-day-bar" aria-label="Festival day">
            {[-1, 0, 1, 2].map(i => <button key={i} aria-pressed={activeDay === i} onClick={() => setDay(i)}>
                {i < 0 ? "All days" : "Day " + (i + 1)}
                {i >= 0 && feed.settings.days[i] && <small>{date.format(new Date(feed.settings.days[i] + "T12:00:00+05:30"))}</small>}
            </button>)}
        </div>
        <div className="live-filters">
            {(["sport", "category", "venue", "stage", "status"] as const).map(key => <Label key={key}
                text={key[0].toUpperCase() + key.slice(1)} options={values(key)} value={choice[key] || ""} onChange={value => update(key, value)} />)}
            <label>Institution<select value={choice.institution || ""} onChange={event => update("institution", event.target.value)}>
                <option value="">All</option>{feed.institutions.map(inst => <option key={inst._id} value={inst._id}>{inst.name}</option>)}
            </select></label>
            <label>Search<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Fixture, team or venue" /></label>
        </div>
        {filtered.length ? <div className="live-schedule">
            {(compact ? filtered.slice(0, 6) : filtered).map(m => <Link to={matchPath(m)} key={m.id}>
                <time dateTime={m.startsAt}>{time.format(new Date(m.startsAt))}<small>{date.format(new Date(m.startsAt))}</small></time>
                <div><strong>{m.title}</strong><small>{[m.sport, m.category, m.stage, m.venue].filter(Boolean).join(" · ")}</small></div>
                <div><span className={"live-status " + m.status}>{m.status}</span>
                    <small>{resultLabel(m, m.result) || (m.status === "live" && m.scoreA ? m.scoreA + "–" + m.scoreB : "")}</small></div>
                <ArrowUpRight size={16} />
            </Link>)}
        </div> : <Empty>No fixtures match these filters.</Empty>}
        {compact && filtered.length > 6 && <Link className="live-access" to="/live/schedule">See all scheduled fixtures <ArrowUpRight size={16} /></Link>}
    </>;
}
function SportsGrid({ feed }: { feed: Feed }) {
    const items = ordered(feed);
    return <div className="live-sport-grid">{sports.map(sport => {
        const fixtures = items.filter(m => m.sport === sport);
        return <Link key={sport} to={sportPath(sport)} className="live-sport">
            <img src={sportImage(sport)} alt="" loading="lazy" /><div><h3>{sport}</h3><p>
                {fixtures.filter(m => m.status === "live").length} live · {fixtures.filter(m => m.status === "scheduled").length} upcoming
            </p></div><ArrowUpRight size={20} />
        </Link>;
    })}</div>;
}
function Overview({ feed }: { feed: Feed }) {
    const all = ordered(feed), active = all.filter(m => m.status === "live");
    return <>
        <section className="live-section live-happening">
            <Heading icon={<Radio />} title="Happening now" />
            {active.length ? <Cards items={active} feed={feed} empty="" /> :
                <><Empty>No events are live right now. Check the next scheduled fixtures below.</Empty>
                    <Cards items={all.filter(m => m.status === "scheduled").slice(0, 4)} feed={feed} empty="Upcoming fixtures will appear here." /></>}
        </section>
        <section className="live-section"><Heading icon={<Trophy />} title="Championship standings" link="/live/standings" label="Full standings" />
            <p className="live-context">{feed.settings.finalized ? "Final championship standings" : "Provisional standings · points from approved results"}</p>
            <StandingsTable rows={feed.standings.slice(0, 5)} feed={feed} /></section>
        <section className="live-section"><Heading icon={<CalendarDays />} title="Festival schedule" link="/live/schedule" label="Full schedule" />
            <Schedule items={all} feed={feed} compact /></section>
        <section className="live-section"><Heading title="Explore sports" /><SportsGrid feed={feed} /></section>
    </>;
}
function Awards({ feed, sport, institution }: { feed: Feed; sport?: string; institution?: string }) {
    const rows = feed.awards.filter(row => (!sport || row.sport === sport) && (!institution || row.institutionId === institution));
    return rows.length ? <DataTable headers={["Approved result", "Institution", "Category", "Placement", "Medal", "Points"]}
        rows={rows.map(row => [row.title, <Link to={instPath(row.institutionId)}>{feed.institutions.find(i => i._id === row.institutionId)?.name || "Institution"}</Link>,
            row.category, row.rank, row.medal, row.points])} /> : <Empty>No approved awards for this selection.</Empty>;
}
function Standings({ feed }: { feed: Feed }) {
    const [sport, setSport] = useState("");
    const [sportRows, setSportRows] = useState<{ sport: string; rows: Standing[] }>();
    const [sportError, setSportError] = useState("");
    useEffect(() => {
        if (!sport) return;
        const controller = new AbortController();
        get<Standing[]>("/api/championship?sport=" + encodeURIComponent(sport), controller.signal)
            .then(rows => { if (!controller.signal.aborted) { setSportRows({ sport, rows }); setSportError(""); } })
            .catch(() => { if (!controller.signal.aborted) setSportError(sport); });
        return () => controller.abort();
    }, [sport, feed.standings]);
    const selected = sport ? sportRows?.sport === sport ? sportRows.rows : undefined : feed.standings;
    return <section className="live-section"><Heading icon={<Trophy />} title="Championship standings" />
        <p className="live-context">{feed.settings.finalized ? "Final championship standings" : "Provisional championship · approved awards only"}</p>
        <div className="live-filters"><Label text="Championship contribution by sport" options={sports} value={sport} onChange={setSport} /></div>
        {selected ? <StandingsTable rows={selected} feed={feed} /> : <Empty>{sportError === sport ? "Could not load sport standings." : "Loading sport standings…"}</Empty>}<h2>Approved points breakdown</h2><Awards feed={feed} sport={sport} />
    </section>;
}
function Sport({ feed }: { feed: Feed }) {
    const { sport: code } = useParams();
    const sport = sports.find(item => slug(item) === code);
    if (!sport) return <Empty>Sport not found.</Empty>;
    const items = ordered(feed).filter(m => m.sport === sport);
    const placements = feed.competitions.filter(c => c.sport === sport).flatMap(c => c.placements.map(p => [c.title, c.category, p.rank,
        <Link to={instPath(p.institutionId)}>{feed.institutions.find(i => i._id === p.institutionId)?.name || "Institution"}</Link>]));
    return <>
        <div className="live-sport-hero" style={{ backgroundImage: "linear-gradient(90deg, rgba(5, 8, 17, 0.94) 10%, rgba(8, 13, 24, 0.55) 60%, rgba(8, 13, 24, 0.25)), url(" + sportImage(sport) + ")" }}>
            <Link to="/live/sports">← All sports</Link><h1>{sport}</h1>
        </div>
        <section className="live-section"><Heading title="Live fixtures" /><Cards items={items.filter(m => m.status === "live")} feed={feed} empty="No live fixtures for this sport." /></section>
        <section className="live-section"><Heading title="Schedule and results" /><Schedule key={sport} items={items} feed={feed} /></section>
        <section className="live-section"><Heading title="Approved competition placements" />
            {placements.length ? <DataTable headers={["Competition", "Category", "Placement", "Institution"]} rows={placements} /> : <Empty>No placements have been approved.</Empty>}
            <h2>Championship contribution</h2><Awards feed={feed} sport={sport} />
        </section>
    </>;
}
function Detail({ feed }: { feed: Feed }) {
    const { id } = useParams();
    const match = id && feed.fixtures[id];
    return match ? <Scoreboard match={match} institutions={feed.institutions} /> : <Empty>Fixture not found.</Empty>;
}
function InstitutionPage({ feed }: { feed: Feed }) {
    const { id } = useParams();
    const inst = feed.institutions.find(row => row._id === id);
    if (!inst) return <Empty>Institution not found.</Empty>;
    const standing = feed.standings.filter(row => row.id === id);
    const matches = ordered(feed).filter(m => m.participants.some(p => p.institutionId === id));
    return <section className="live-section"><h1><Club institution={inst} /></h1><StandingsTable rows={standing} feed={feed} />
        <h2>Registered sports</h2><p className="live-links">{[...new Set(inst.members.map(member => member.sport))].map(sport =>
            <Link key={sport} to={sportPath(sport)}>{sport}</Link>)}</p>
        <h2>Live fixtures</h2><Cards items={matches.filter(m => m.status === "live")} feed={feed} empty="This institution has no live fixtures." />
        <h2>Institution schedule and results</h2><Schedule key={id} feed={feed} items={matches} />
        <h2>Approved points and medals</h2><Awards feed={feed} institution={id} />
    </section>;
}

function LiveHero({ feed, liveCount }: { feed: Feed; liveCount: number }) {
    return (
        <section className="lk-live-hero" aria-labelledby="lk-live-hero-title">
            <div
                className="lk-live-hero__image"
                style={{ backgroundImage: `url(${liveFrontierBg})` }}
                aria-hidden="true"
            />
            <div className="lk-live-hero__vignette" aria-hidden="true" />

            <div className="lk-live-atmosphere" aria-hidden="true">
                <span className="lk-live-light-sweep" />
                <span className="lk-live-western-seal" />
                <span className="lk-live-western-corners" />
                <span className="lk-live-frontier-rail">
                    LIVE DISPATCH · {feed.settings.name.toUpperCase()} {feed.settings.edition} · IIT INDORE
                </span>
                <span className="lk-live-dust lk-live-dust-1" />
                <span className="lk-live-dust lk-live-dust-2" />
                <span className="lk-live-dust lk-live-dust-3" />
                <span className="lk-live-dust lk-live-dust-4" />
                <span className="lk-live-dust lk-live-dust-5" />
            </div>

            <div className="lk-live-hero__content">
                <div className="lk-live-hero__badges">
                    <div className="lk-live-edition-badge">
                        <span aria-hidden="true">★</span>
                        <span>{feed.settings.name.toUpperCase()} {feed.settings.edition} · PROVING GROUNDS</span>
                        <span aria-hidden="true">★</span>
                    </div>
                    <div className="live-indicator" role="status">
                        <span><i /> {liveCount} live {liveCount === 1 ? "fixture" : "fixtures"}</span>
                        <small>{feed.connection}</small>
                        {feed.settings.synthetic && <small>Synthetic festival</small>}
                    </div>
                </div>

                <p className="lk-live-overline">REAL-TIME SCORES &amp; CHAMPIONSHIP LEDGER</p>

                <h1 className="lk-live-hero-title" id="lk-live-hero-title">
                    <span className="lk-live-title-light">LIVE</span>
                    <span className="lk-live-title-gold">FESTIVAL.</span>
                </h1>

                <div className="lk-live-brand-divider" aria-hidden="true">
                    <span />
                    <b>✥</b>
                    <span />
                </div>

                <p className="lk-live-hero__copy">
                    Follow live fixtures, provisional championship standings, and official results across
                    every proving ground at IIT Indore.
                </p>
            </div>
        </section>
    );
}

export default function Live() {
    const feed = useFestival();
    const liveCount = ordered(feed).filter(m => m.status === "live").length;
    const sportDetailMatch = useMatch("/live/sports/:sport");
    const matchDetailMatch = useMatch("/live/match/:id");
    const eventDetailMatch = useMatch("/live/event/:id");
    const instDetailMatch = useMatch("/live/institutions/:id");
    const showMainHero = !sportDetailMatch && !matchDetailMatch && !eventDetailMatch && !instDetailMatch;

    return <div className="lakshya-live">
        <div className="lk-live-page-grain" aria-hidden="true" />
        <div className="lk-live-header-spacer" aria-hidden="true" />

        {showMainHero && <LiveHero feed={feed} liveCount={liveCount} />}

        <div className={`live-shell${showMainHero ? "" : " live-shell--compact"}`}>
            {!showMainHero && (
                <header className="live-banner-compact">
                    <div>
                        <p>{feed.settings.name} {feed.settings.edition}</p>
                        <strong>Live festival</strong>
                    </div>
                    <div className="live-indicator">
                        <span><i /> {liveCount} live {liveCount === 1 ? "fixture" : "fixtures"}</span>
                        <small role="status">{feed.connection}</small>
                        {feed.settings.synthetic && <small>Synthetic festival</small>}
                    </div>
                </header>
            )}

            <nav className="live-nav" aria-label="Live sports">
                {[["", "Overview"], ["/schedule", "Schedule"], ["/sports", "Sports"], ["/standings", "Standings"]].map(([path, label]) =>
                    <NavLink end={!path} key={path} to={"/live" + path}>{label}</NavLink>)}
            </nav>

            {feed.error && <p className="live-error" role="status">{feed.error}</p>}
            {feed.loading ? <Empty>Loading festival fixtures…</Empty> : <Routes>
                <Route index element={<Overview feed={feed} />} />
                <Route path="schedule" element={<section className="live-section"><Heading title="Festival schedule" /><Schedule feed={feed} items={ordered(feed)} /></section>} />
                <Route path="sports" element={<section className="live-section"><Heading title="Explore sports" /><SportsGrid feed={feed} /></section>} />
                <Route path="sports/:sport" element={<Sport feed={feed} />} />
                <Route path="standings" element={<Standings feed={feed} />} />
                <Route path="match/:id" element={<Detail feed={feed} />} />
                <Route path="event/:id" element={<Detail feed={feed} />} />
                <Route path="institutions/:id" element={<InstitutionPage feed={feed} />} />
                <Route path="*" element={<Empty>This live sports page could not be found.</Empty>} />
            </Routes>}
        </div>
    </div>;
}
