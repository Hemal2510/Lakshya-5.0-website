import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    ConnectionPill,
    formatTime,
    MatchCard,
    Shell,
    SportDropdown,
} from "../../components/LiveUI";
import { useLiveFeed } from "../../hooks/useLiveSocket";
import { DAYS, SPORT_ICONS, SPORTS, type Match, type Status } from "../../types/live";

type DayFilter = "event" | number;
type StatusFilter = "all" | Status;

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
    { key: "all", label: "ALL SHOWDOWNS" },
    { key: "scheduled", label: "SCHEDULED" },
    { key: "live", label: "LIVE" },
    { key: "completed", label: "CONCLUDED" },
];

export default function SchedulePage({ basePath }: { basePath: string }) {
    const { matches, loading, error, connected, updatedIds } = useLiveFeed({ mode: "all" });
    const [day, setDay] = useState<DayFilter>("event");
    const [sport, setSport] = useState("All");
    const [status, setStatus] = useState<StatusFilter>("all");

    const filtered = useMemo(() => {
        return matches
            .filter((m) => {
                const dayOk = day === "event" ? true : m.day === day;
                const sportOk = sport === "All" || m.sport === sport;
                const statusOk = status === "all" || m.status === status;
                return dayOk && sportOk && statusOk;
            })
            .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    }, [matches, day, sport, status]);

    const groups = useMemo(() => {
        const map = new Map<string, Match[]>();
        filtered.forEach((m) => {
            const key =
                day === "event"
                    ? `${DAYS[m.day]?.date ?? "Event"}, ${formatTime(m.startsAt)}`
                    : formatTime(m.startsAt);
            map.set(key, [...(map.get(key) ?? []), m]);
        });
        return Array.from(map.entries());
    }, [filtered, day]);

    const liveCount = matches.filter((m) => m.status === "live").length;

    return (
        <Shell heroImage="/images/frontier-live.jpg">
            <main className="px-4 pb-28 pt-12 sm:pt-16">
                <div className="mx-auto max-w-3xl">
                    <div className="text-center">
                        <div className="flex flex-wrap items-center justify-center gap-3">
                            <div className="saloon-badge">
                                <span>★</span>
                                <span>PROVING GROUNDS LEDGER · IIT INDORE</span>
                                <span>★</span>
                            </div>
                            <ConnectionPill connected={connected} />
                        </div>

                        <h1 className="western-title ivory-display mt-7 text-4xl font-black sm:text-6xl">
                            FRONTIER SCHEDULE
                        </h1>

                        <div className="my-5 flex select-none items-center justify-center gap-3">
                            <div className="h-px w-24 bg-gradient-to-r from-transparent to-[#a87c3e]" />
                            <span className="text-sm text-[#e5ba73]">❖</span>
                            <div className="h-px w-24 bg-gradient-to-l from-transparent to-[#a87c3e]" />
                        </div>

                        <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#cbb38e] sm:text-base">
                            The official battle ledger of Lakshya 5.0. Track live scores, upcoming clashes,
                            and historic verdicts etched onto the proving grounds.
                        </p>
                    </div>

                    {/* Dedicated Sport Arena Quick Links */}
                    <div className="mt-8 flex flex-wrap justify-center gap-2">
                        {SPORTS.map((s) => (
                            <Link
                                key={s}
                                to={`${basePath}/sport/${s}`}
                                className="western-serif inline-flex items-center gap-1.5 rounded-sm border border-[#5a4124] bg-[#140e09]/90 px-3.5 py-1.5 text-[10px] font-bold text-[#dcc7a1] transition hover:border-[#c89444] hover:text-[#fdf1d6]"
                            >
                                <span>{SPORT_ICONS[s]}</span>
                                <span>{s.toUpperCase()} ARENA</span>
                            </Link>
                        ))}
                    </div>

                    {/* Day tabs */}
                    <div className="mt-8 flex justify-center">
                        <div className="flex max-w-full gap-1.5 overflow-x-auto rounded-sm border border-[#6e502a] bg-[#120c07] p-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
                            <button
                                onClick={() => setDay("event")}
                                className={`western-serif whitespace-nowrap rounded-sm px-5 py-2 text-[11px] font-extrabold tracking-wider transition ${day === "event"
                                    ? "gold-fill text-[#160e07]"
                                    : "text-[#b59d79] hover:text-[#fdf1d6]"
                                    }`}
                            >
                                ALL EXPEDITIONS
                            </button>
                            {DAYS.map((d, i) => (
                                <button
                                    key={d.label}
                                    onClick={() => setDay(i)}
                                    className={`western-serif whitespace-nowrap rounded-sm px-5 py-2 text-[11px] font-extrabold tracking-wider transition ${day === i
                                        ? "leather-active"
                                        : "text-[#b59d79] hover:text-[#fdf1d6]"
                                        }`}
                                >
                                    {d.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <p className="western-serif mt-3 text-center text-[11px] uppercase tracking-[0.26em] text-[#ebd096]/70">
                        {day === "event" ? "All Event Days" : DAYS[day].date}
                    </p>

                    {/* Sport dropdown & status tabs */}
                    <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <SportDropdown value={sport} onChange={setSport} />

                        <div className="flex gap-2 overflow-x-auto pb-1">
                            {STATUS_TABS.map((s) => (
                                <button
                                    key={s.key}
                                    onClick={() => setStatus(s.key)}
                                    className={`western-serif flex items-center gap-2 whitespace-nowrap rounded-sm border px-4 py-2 text-[11px] font-bold tracking-wider transition ${status === s.key
                                        ? "leather-active"
                                        : "border-[#4a341c] bg-[#130d08]/90 text-[#b59d79] hover:border-[#8c6432] hover:text-[#fdf1d6]"
                                        }`}
                                >
                                    {s.key === "live" && (
                                        <span className="lantern-dot h-2 w-2 rounded-full bg-[#e84a22]" />
                                    )}
                                    {s.label}
                                    {s.key === "live" && liveCount > 0 && (
                                        <span className="text-[10px] text-[#ebd096]">({liveCount})</span>
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Match list */}
                    <div className="mt-12 space-y-12">
                        {loading && (
                            <div className="saloon-card p-10 text-center">
                                <p className="western-serif text-sm text-[#ebd096]">
                                    Loading Frontier Ledger...
                                </p>
                            </div>
                        )}

                        {error && (
                            <div className="saloon-card border-red-900 p-6 text-center text-sm text-red-300">
                                {error}
                            </div>
                        )}

                        {!loading && !error && groups.length === 0 && (
                            <div className="saloon-card p-10 text-center">
                                <p className="western-serif text-sm text-[#fdf1d6]">
                                    No dispatches found for this selection.
                                </p>
                                <p className="mt-1.5 text-xs text-[#9a8060]">
                                    Try adjusting your day, sport, or showdown status.
                                </p>
                            </div>
                        )}

                        {groups.map(([timeLabel, dayMatches]) => (
                            <section key={timeLabel}>
                                <div className="mb-5 flex items-center gap-3">
                                    <span className="western-serif text-base font-black tracking-wider text-[#ebd096] sm:text-lg">
                                        ★ {timeLabel}
                                    </span>
                                    <div className="h-px flex-1 bg-gradient-to-r from-[#8c6432] via-[#4a341c] to-transparent" />
                                </div>
                                <div className="space-y-5">
                                    {dayMatches.map((m) => (
                                        <MatchCard
                                            key={m.id}
                                            match={m}
                                            basePath={basePath}
                                            justUpdated={Boolean(updatedIds[m.id])}
                                        />
                                    ))}
                                </div>
                            </section>
                        ))}
                    </div>

                    <div className="mt-16 text-center">
                        <Link
                            to={`${basePath}/admin`}
                            className="western-serif text-[11px] text-[#7c5a2c] underline decoration-[#4a341c] underline-offset-4 hover:text-[#ebd096]"
                        >
                            Scorer Marshal Console
                        </Link>
                    </div>
                </div>
            </main>
        </Shell>
    );
}