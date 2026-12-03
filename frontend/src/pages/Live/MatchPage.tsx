import { Link, useParams } from "react-router-dom";
import {
    ConnectionPill,
    formatOvers,
    formatTime,
    Shell,
    StatusBadge,
} from "../../components/LiveUI";
import { useLiveFeed } from "../../hooks/useLiveSocket";
import { DAYS, SPORT_ICONS } from "../../types/live";

export default function MatchPage({ basePath }: { basePath: string }) {
    const { id } = useParams();
    const { match, loading, connected, updatedIds } = useLiveFeed({
        mode: "match",
        matchId: id || "",
    });

    if (loading) {
        return (
            <Shell heroImage="/images/frontier-live.jpg">
                <main className="px-4 pt-24 text-center">
                    <p className="western-serif text-base text-[#ebd096]">Loading Dispatch...</p>
                </main>
            </Shell>
        );
    }

    if (!match) {
        return (
            <Shell>
                <main className="px-4 pt-24 text-center">
                    <p className="western-serif text-xl text-[#fdf1d6]">Dispatch record not found.</p>
                    <Link
                        to={basePath || "/"}
                        className="mt-4 inline-block text-[#ebd096] underline hover:text-[#fdf1d6]"
                    >
                        ← Back to frontier schedule
                    </Link>
                </main>
            </Shell>
        );
    }

    const showScore = match.status !== "scheduled";
    const st = match.sportState || {};

    return (
        <Shell>
            <main className="px-4 pb-28 pt-12">
                <div className="mx-auto max-w-3xl">
                    <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-2">
                            <Link to={basePath || "/"} className="saloon-badge">
                                <span>← SCHEDULE</span>
                            </Link>
                            <Link to={`${basePath}/sport/${match.sport}`} className="saloon-badge">
                                <span>
                                    {SPORT_ICONS[match.sport]} {match.sport.toUpperCase()}
                                </span>
                            </Link>
                        </div>
                        <ConnectionPill connected={connected} />
                    </div>

                    <div
                        className={`saloon-card p-6 sm:p-10 ${updatedIds[match.id] ? "score-updated-flash" : ""
                            }`}
                    >
                        <div className="wall-tack-assembly">
                            <div className="tack-puncture-hole" />
                            <div className="tack-head">
                                <div className="tack-slot" />
                            </div>
                        </div>

                        <div className="flex items-center justify-between border-b border-[#3b2917] pb-5">
                            <div className="flex items-center gap-3">
                                <span className="flex h-12 w-12 items-center justify-center rounded-sm border border-[#7c5a2c]/70 bg-[#0d0805] text-3xl shadow-inner">
                                    {SPORT_ICONS[match.sport]}
                                </span>
                                <div>
                                    <span className="western-serif text-xs font-bold tracking-[0.18em] text-[#ebd096]">
                                        {match.sport.toUpperCase()}
                                    </span>
                                    <p className="text-xs text-[#9a8060]">LAKSHYA 5.0 PROVING GROUNDS</p>
                                </div>
                            </div>
                            <StatusBadge status={match.status} />
                        </div>

                        <h1 className="western-title ivory-display mt-6 text-2xl font-bold sm:text-4xl">
                            {match.title}
                        </h1>

                        <div className="mt-8 grid grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-sm border border-[#4a341c] bg-[#0c0805] p-6 text-center shadow-inner">
                            <div>
                                <p className="western-serif text-base font-bold text-[#dcc7a1] sm:text-lg">
                                    {match.teamA}
                                </p>
                                {showScore && (
                                    <p className="western-title gold-text tabular-score mt-2 text-4xl font-black sm:text-6xl">
                                        {match.scoreA ?? "0"}
                                    </p>
                                )}
                                {showScore && match.sport === "Cricket" && st.ballsA !== undefined && (
                                    <p className="western-serif mt-1.5 text-[11px] text-[#9a8060]">
                                        ({formatOvers(st.ballsA)} ov)
                                    </p>
                                )}
                            </div>

                            <span className="leather-active flex h-11 w-11 items-center justify-center rounded-sm text-xs font-black">
                                VS
                            </span>

                            <div>
                                <p className="western-serif text-base font-bold text-[#dcc7a1] sm:text-lg">
                                    {match.teamB}
                                </p>
                                {showScore && (
                                    <p className="western-title gold-text tabular-score mt-2 text-4xl font-black sm:text-6xl">
                                        {match.scoreB ?? "0"}
                                    </p>
                                )}
                                {showScore && match.sport === "Cricket" && st.ballsB !== undefined && (
                                    <p className="western-serif mt-1.5 text-[11px] text-[#9a8060]">
                                        ({formatOvers(st.ballsB)} ov)
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Live sport period / note banner */}
                        {(match.liveNote || st.half || st.quarter || st.currentSet || st.round) && (
                            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 rounded-sm border border-[#4a341c] bg-[#140e09] px-4 py-2.5 text-center">
                                {st.half && (
                                    <span className="western-serif text-[11px] font-bold text-[#ebd096]">
                                        {st.half}
                                    </span>
                                )}
                                {st.quarter && (
                                    <span className="western-serif text-[11px] font-bold text-[#ebd096]">
                                        {st.quarter}
                                    </span>
                                )}
                                {st.currentSet && match.sport === "Volleyball" && (
                                    <span className="western-serif text-[11px] font-bold text-[#ebd096]">
                                        SET {st.currentSet}
                                    </span>
                                )}
                                {st.round && (
                                    <span className="western-serif text-[11px] font-bold text-[#ebd096]">
                                        {st.round}
                                    </span>
                                )}
                                {match.liveNote && (
                                    <span className="text-sm text-[#fdf1d6]">{match.liveNote}</span>
                                )}
                            </div>
                        )}

                        <dl className="mt-8 grid gap-4 sm:grid-cols-3">
                            <div className="rounded-sm border border-[#4a341c] bg-[#110c07] p-4">
                                <dt className="western-serif text-[10px] font-bold tracking-[0.18em] text-[#9a8060]">
                                    DATE
                                </dt>
                                <dd className="western-serif mt-1.5 text-xs font-semibold text-[#fdf1d6]">
                                    {DAYS[match.day]?.date} ({DAYS[match.day]?.label})
                                </dd>
                            </div>
                            <div className="rounded-sm border border-[#4a341c] bg-[#110c07] p-4">
                                <dt className="western-serif text-[10px] font-bold tracking-[0.18em] text-[#9a8060]">
                                    START TIME
                                </dt>
                                <dd className="western-serif mt-1.5 text-xs font-semibold text-[#fdf1d6]">
                                    {formatTime(match.startsAt)}
                                </dd>
                            </div>
                            <div className="rounded-sm border border-[#4a341c] bg-[#110c07] p-4">
                                <dt className="western-serif text-[10px] font-bold tracking-[0.18em] text-[#9a8060]">
                                    ARENA VENUE
                                </dt>
                                <dd className="mt-1.5 text-sm text-[#dcc7a1]">
                                    {match.venue}
                                    <a
                                        href={match.mapUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="mt-1 block text-xs text-[#ebd096] underline decoration-[#c89444]/45 hover:text-[#fdf1d6]"
                                    >
                                        Open Arena Map ↗
                                    </a>
                                </dd>
                            </div>
                        </dl>
                    </div>
                </div>
            </main>
        </Shell>
    );
}