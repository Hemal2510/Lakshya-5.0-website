import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { ConnectionPill, MatchCard, Shell } from "../../components/LiveUI";
import { useLiveFeed } from "../../hooks/useLiveSocket";
import { SPORT_ICONS, SPORTS, type Sport } from "../../types/live";

export default function SportPage({ basePath }: { basePath: string }) {
    const { sport: rawSport } = useParams();
    const sport = SPORTS.find(
        (s) => s.toLowerCase() === String(rawSport || "").toLowerCase()
    ) as Sport | undefined;

    const { matches, loading, error, connected, updatedIds } = useLiveFeed({
        mode: "sport",
        sport: sport || "Cricket",
    });

    const sections = useMemo(() => {
        const sorted = [...matches].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
        return {
            live: sorted.filter((m) => m.status === "live"),
            scheduled: sorted.filter((m) => m.status === "scheduled"),
            completed: sorted.filter((m) => m.status === "completed"),
        };
    }, [matches]);

    if (!sport) {
        return (
            <Shell heroImage="/images/frontier-live.jpg">
                <main className="px-4 pt-24 text-center">
                    <p className="western-serif text-xl text-[#fdf1d6]">Arena not found.</p>
                    <Link
                        to={basePath || "/"}
                        className="mt-4 inline-block text-[#ebd096] underline hover:text-[#fdf1d6]"
                    >
                        ← Back to Frontier Schedule
                    </Link>
                </main>
            </Shell>
        );
    }

    return (
        <Shell>
            <main className="px-4 pb-28 pt-12">
                <div className="mx-auto max-w-3xl">
                    <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
                        <Link to={basePath || "/"} className="saloon-badge">
                            <span>← ALL SPORTS SCHEDULE</span>
                        </Link>
                        <ConnectionPill connected={connected} />
                    </div>

                    <div className="text-center">
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-sm border border-[#c89444]/60 bg-[#140e09] text-3xl shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
                            {SPORT_ICONS[sport]}
                        </div>
                        <p className="western-serif mt-4 text-[10px] tracking-[0.26em] text-[#c89444]">
                            THE FRONTIER ARENA · LAKSHYA 5.0
                        </p>
                        <h1 className="western-title ivory-display mt-2 text-3xl font-black sm:text-5xl">
                            {sport.toUpperCase()} ARENA
                        </h1>

                        <div className="my-4 flex select-none items-center justify-center gap-3">
                            <div className="h-px w-20 bg-gradient-to-r from-transparent to-[#a87c3e]" />
                            <span className="text-sm text-[#e5ba73]">❖</span>
                            <div className="h-px w-20 bg-gradient-to-l from-transparent to-[#a87c3e]" />
                        </div>

                        <p className="text-sm text-[#cbb38e]">
                            Dedicated live feed for all {sport} showdowns at Lakshya 5.0.
                        </p>
                    </div>

                    {/* Switch between sport pages */}
                    <div className="mt-8 flex flex-wrap justify-center gap-2">
                        {SPORTS.map((s) => (
                            <Link
                                key={s}
                                to={`${basePath}/sport/${s}`}
                                className={`western-serif inline-flex items-center gap-1.5 rounded-sm border px-3.5 py-2 text-[11px] font-bold transition ${s === sport
                                    ? "leather-active"
                                    : "border-[#4a341c] bg-[#140e09]/90 text-[#b59d79] hover:border-[#8c6432] hover:text-[#fdf1d6]"
                                    }`}
                            >
                                <span>{SPORT_ICONS[s]}</span>
                                <span>{s.toUpperCase()}</span>
                            </Link>
                        ))}
                    </div>

                    <div className="mt-10 space-y-10">
                        {loading && (
                            <div className="saloon-card p-10 text-center">
                                <p className="western-serif text-sm text-[#ebd096]">
                                    Loading {sport} dispatches...
                                </p>
                            </div>
                        )}

                        {error && (
                            <div className="saloon-card border-red-900 p-6 text-center text-sm text-red-300">
                                {error}
                            </div>
                        )}

                        {!loading && !error && matches.length === 0 && (
                            <div className="saloon-card p-10 text-center">
                                <p className="western-serif text-sm text-[#fdf1d6]">
                                    No {sport} matches scheduled yet.
                                </p>
                            </div>
                        )}

                        {(
                            [
                                ["LIVE NOW", sections.live],
                                ["UPCOMING SHOWDOWNS", sections.scheduled],
                                ["CONCLUDED", sections.completed],
                            ] as const
                        ).map(
                            ([heading, list]) =>
                                list.length > 0 && (
                                    <section key={heading}>
                                        <div className="mb-4 flex items-center gap-3">
                                            <span className="western-serif text-base font-black tracking-wider text-[#ebd096]">
                                                ★ {heading} ({list.length})
                                            </span>
                                            <div className="h-px flex-1 bg-gradient-to-r from-[#8c6432] via-[#4a341c] to-transparent" />
                                        </div>
                                        <div className="space-y-5">
                                            {list.map((m) => (
                                                <MatchCard
                                                    key={m.id}
                                                    match={m}
                                                    basePath={basePath}
                                                    justUpdated={Boolean(updatedIds[m.id])}
                                                />
                                            ))}
                                        </div>
                                    </section>
                                )
                        )}
                    </div>
                </div>
            </main>
        </Shell>
    );
}