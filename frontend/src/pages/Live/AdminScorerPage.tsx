import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ConnectionPill, formatOvers, Shell, StatusBadge } from "../../components/LiveUI";
import { getLiveSocket, refreshSocketAuth, useLiveFeed } from "../../hooks/useLiveSocket";
import { getStoredToken, liveApi, setStoredToken } from "../../lib/liveApi";
import {
    DAYS,
    SPORT_ICONS,
    SPORTS,
    type Match,
    type ScorerUser,
    type Sport,
    type Status,
} from "../../types/live";

function CounterBtn({
    label,
    onClick,
    tone = "gold",
}: {
    label: string;
    onClick: () => void;
    tone?: "gold" | "muted" | "danger";
}) {
    const styles =
        tone === "gold"
            ? "leather-active hover:brightness-110"
            : tone === "danger"
                ? "border-[#7a2e14] bg-[#240d06] text-[#ffab85] hover:bg-[#381308]"
                : "border-[#4a341c] bg-[#120c07] text-[#b59d79] hover:border-[#8c6432] hover:text-[#fdf1d6]";
    return (
        <button
            type="button"
            onClick={onClick}
            className={`western-serif rounded-sm border px-3 py-2 text-[11px] font-bold transition active:scale-95 ${styles}`}
        >
            {label}
        </button>
    );
}

function MatchCounterCard({
    match,
    onCounter,
    onDelete,
    canDelete,
}: {
    match: Match;
    onCounter: (
        matchId: string,
        payload: { action: string; team?: "A" | "B"; delta?: number; value?: unknown }
    ) => void;
    onDelete: (matchId: string) => void;
    canDelete: boolean;
}) {
    const [noteInput, setNoteInput] = useState(match.liveNote || "");
    const [metricA, setMetricA] = useState(match.sportState?.metricA || "");
    const [metricB, setMetricB] = useState(match.sportState?.metricB || "");

    useEffect(() => {
        setNoteInput(match.liveNote || "");
    }, [match.liveNote]);

    const st = match.sportState || {};

    return (
        <div className="saloon-card p-5 sm:p-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3b2917] pb-4">
                <div>
                    <p className="western-serif text-[11px] font-bold text-[#c89444]">
                        {SPORT_ICONS[match.sport]} {match.sport.toUpperCase()} · {match.id}
                    </p>
                    <h3 className="western-serif mt-1 text-base font-bold text-[#fdf1d6]">{match.title}</h3>
                </div>
                <div className="flex items-center gap-2">
                    <StatusBadge status={match.status} />
                    {canDelete && (
                        <button
                            type="button"
                            onClick={() => onDelete(match.id)}
                            className="western-serif rounded-sm border border-red-900/70 bg-red-950/40 px-2.5 py-1 text-[10px] font-bold text-red-300 hover:bg-red-900/50"
                        >
                            DELETE
                        </button>
                    )}
                </div>
            </div>

            {/* Status Switcher */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="western-serif text-[11px] text-[#9a8060]">STATUS:</span>
                {(["scheduled", "live", "completed"] as Status[]).map((s) => (
                    <CounterBtn
                        key={s}
                        label={s.toUpperCase()}
                        tone={match.status === s ? "gold" : "muted"}
                        onClick={() => onCounter(match.id, { action: "SET_STATUS", value: s })}
                    />
                ))}
            </div>

            {/* Live Score Display */}
            <div className="mt-4 grid grid-cols-2 gap-4 rounded-sm border border-[#4a341c] bg-[#0c0805] p-4 text-center shadow-inner">
                <div>
                    <p className="western-serif text-xs font-bold text-[#dcc7a1]">{match.teamA}</p>
                    <p className="western-title gold-text tabular-score mt-1 text-3xl font-black">
                        {match.scoreA ?? "0"}
                    </p>
                    {match.sport === "Cricket" && (
                        <p className="text-xs text-[#9a8060]">Overs: {formatOvers(st.ballsA)}</p>
                    )}
                </div>
                <div>
                    <p className="western-serif text-xs font-bold text-[#dcc7a1]">{match.teamB}</p>
                    <p className="western-title gold-text tabular-score mt-1 text-3xl font-black">
                        {match.scoreB ?? "0"}
                    </p>
                    {match.sport === "Cricket" && (
                        <p className="text-xs text-[#9a8060]">Overs: {formatOvers(st.ballsB)}</p>
                    )}
                </div>
            </div>

            {/* Sport-Specific Counters */}
            {match.sport === "Cricket" && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {(["A", "B"] as const).map((team) => (
                        <div key={team} className="rounded-sm border border-[#3b2917] bg-[#110c07] p-3">
                            <p className="western-serif mb-2.5 text-[11px] font-bold text-[#ebd096]">
                                {team === "A" ? match.teamA : match.teamB} COUNTERS
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {[1, 2, 3, 4, 6].map((r) => (
                                    <CounterBtn
                                        key={r}
                                        label={`+${r}`}
                                        onClick={() =>
                                            onCounter(match.id, { action: "CRICKET_RUN", team, delta: r })
                                        }
                                    />
                                ))}
                                <CounterBtn
                                    label="-1"
                                    tone="danger"
                                    onClick={() =>
                                        onCounter(match.id, { action: "CRICKET_RUN", team, delta: -1 })
                                    }
                                />
                                <CounterBtn
                                    label="+1 WKT"
                                    tone="gold"
                                    onClick={() =>
                                        onCounter(match.id, { action: "CRICKET_WICKET", team, delta: 1 })
                                    }
                                />
                                <CounterBtn
                                    label="-1 WKT"
                                    tone="muted"
                                    onClick={() =>
                                        onCounter(match.id, { action: "CRICKET_WICKET", team, delta: -1 })
                                    }
                                />
                                <CounterBtn
                                    label="+1 BALL"
                                    tone="gold"
                                    onClick={() =>
                                        onCounter(match.id, { action: "CRICKET_BALL", team, delta: 1 })
                                    }
                                />
                                <CounterBtn
                                    label="-1 BALL"
                                    tone="muted"
                                    onClick={() =>
                                        onCounter(match.id, { action: "CRICKET_BALL", team, delta: -1 })
                                    }
                                />
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {match.sport === "Football" && (
                <div className="mt-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                        {(["A", "B"] as const).map((team) => (
                            <div key={team} className="flex items-center justify-center gap-2 rounded-sm border border-[#3b2917] bg-[#110c07] p-3">
                                <CounterBtn
                                    label="+1 GOAL"
                                    onClick={() =>
                                        onCounter(match.id, { action: "FOOTBALL_GOAL", team, delta: 1 })
                                    }
                                />
                                <CounterBtn
                                    label="-1"
                                    tone="danger"
                                    onClick={() =>
                                        onCounter(match.id, { action: "FOOTBALL_GOAL", team, delta: -1 })
                                    }
                                />
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {["1st Half", "Half Time", "2nd Half", "Extra Time", "Penalties"].map((h) => (
                            <CounterBtn
                                key={h}
                                label={h}
                                tone={st.half === h ? "gold" : "muted"}
                                onClick={() =>
                                    onCounter(match.id, { action: "FOOTBALL_HALF", value: h })
                                }
                            />
                        ))}
                    </div>
                </div>
            )}

            {match.sport === "Basketball" && (
                <div className="mt-4 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                        {(["A", "B"] as const).map((team) => (
                            <div key={team} className="flex flex-wrap justify-center gap-2 rounded-sm border border-[#3b2917] bg-[#110c07] p-3">
                                {[1, 2, 3].map((p) => (
                                    <CounterBtn
                                        key={p}
                                        label={`+${p}`}
                                        onClick={() =>
                                            onCounter(match.id, { action: "BASKETBALL_PTS", team, delta: p })
                                        }
                                    />
                                ))}
                                <CounterBtn
                                    label="-1"
                                    tone="danger"
                                    onClick={() =>
                                        onCounter(match.id, { action: "BASKETBALL_PTS", team, delta: -1 })
                                    }
                                />
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {["Q1", "Q2", "Q3", "Q4", "OT"].map((q) => (
                            <CounterBtn
                                key={q}
                                label={q}
                                tone={st.quarter === q ? "gold" : "muted"}
                                onClick={() =>
                                    onCounter(match.id, { action: "BASKETBALL_QUARTER", value: q })
                                }
                            />
                        ))}
                    </div>
                </div>
            )}

            {match.sport === "Volleyball" && (
                <div className="mt-4 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                        {(["A", "B"] as const).map((team) => (
                            <div key={team} className="space-y-2 rounded-sm border border-[#3b2917] bg-[#110c07] p-3 text-center">
                                <p className="western-serif text-[11px] text-[#ebd096]">
                                    {team === "A" ? match.teamA : match.teamB}
                                </p>
                                <div className="flex flex-wrap justify-center gap-1.5">
                                    <CounterBtn
                                        label="+1 PT"
                                        onClick={() =>
                                            onCounter(match.id, { action: "VOLLEYBALL_PT", team, delta: 1 })
                                        }
                                    />
                                    <CounterBtn
                                        label="-1 PT"
                                        tone="danger"
                                        onClick={() =>
                                            onCounter(match.id, { action: "VOLLEYBALL_PT", team, delta: -1 })
                                        }
                                    />
                                    <CounterBtn
                                        label="+1 SET"
                                        onClick={() =>
                                            onCounter(match.id, { action: "VOLLEYBALL_SET", team, delta: 1 })
                                        }
                                    />
                                    <CounterBtn
                                        label="-1 SET"
                                        tone="muted"
                                        onClick={() =>
                                            onCounter(match.id, { action: "VOLLEYBALL_SET", team, delta: -1 })
                                        }
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {[1, 2, 3, 4, 5].map((n) => (
                            <CounterBtn
                                key={n}
                                label={`SET ${n}`}
                                tone={st.currentSet === n ? "gold" : "muted"}
                                onClick={() =>
                                    onCounter(match.id, { action: "VOLLEYBALL_CURRENT_SET", value: n })
                                }
                            />
                        ))}
                        <CounterBtn
                            label="RESET SET PTS"
                            tone="danger"
                            onClick={() => onCounter(match.id, { action: "VOLLEYBALL_RESET_SET" })}
                        />
                    </div>
                </div>
            )}

            {(match.sport === "Aquatics" || match.sport === "Athletics") && (
                <div className="mt-4 space-y-3 rounded-sm border border-[#3b2917] bg-[#110c07] p-3">
                    <div className="grid grid-cols-2 gap-3">
                        {(["A", "B"] as const).map((team) => (
                            <div key={team} className="flex justify-center gap-2">
                                <CounterBtn
                                    label="+1 PT"
                                    onClick={() =>
                                        onCounter(match.id, { action: "RACE_POINT", team, delta: 1 })
                                    }
                                />
                                <CounterBtn
                                    label="-1 PT"
                                    tone="danger"
                                    onClick={() =>
                                        onCounter(match.id, { action: "RACE_POINT", team, delta: -1 })
                                    }
                                />
                            </div>
                        ))}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <input
                            value={metricA}
                            onChange={(e) => setMetricA(e.target.value)}
                            placeholder={`${match.teamA} time/mark (e.g. 10.84s)`}
                            className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-xs text-[#fdf1d6] placeholder-[#7d6548]"
                        />
                        <input
                            value={metricB}
                            onChange={(e) => setMetricB(e.target.value)}
                            placeholder={`${match.teamB} time/mark`}
                            className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-xs text-[#fdf1d6] placeholder-[#7d6548]"
                        />
                        <CounterBtn
                            label="UPDATE MARKS"
                            onClick={() =>
                                onCounter(match.id, {
                                    action: "RACE_INFO",
                                    value: { metricA, metricB },
                                })
                            }
                        />
                    </div>
                </div>
            )}

            {/* Live Note / Ticker */}
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    onCounter(match.id, { action: "SET_NOTE", value: noteInput });
                }}
                className="mt-4 flex gap-2"
            >
                <input
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Live commentary / ticker note (e.g. SVVV needs 14 off 9 balls)"
                    className="flex-1 rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-xs text-[#fdf1d6] placeholder-[#7d6548]"
                />
                <CounterBtn
                    label="SAVE NOTE"
                    onClick={() => onCounter(match.id, { action: "SET_NOTE", value: noteInput })}
                />
            </form>
        </div>
    );
}

export default function AdminScorerPage({ basePath }: { basePath: string }) {
    const [user, setUser] = useState<ScorerUser | null>(null);
    const [checkingAuth, setCheckingAuth] = useState(true);
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [authError, setAuthError] = useState<string | null>(null);
    const [actionMsg, setActionMsg] = useState<string | null>(null);

    const { matches, connected } = useLiveFeed({ mode: "all" });
    const [sportFilter, setSportFilter] = useState<string>("All");

    // Create Match form state
    const [showCreateMatch, setShowCreateMatch] = useState(false);
    const [newMatch, setNewMatch] = useState({
        sport: "Cricket" as Sport,
        title: "",
        teamA: "",
        teamB: "",
        venue: "",
        startsAt: "2026-02-13T15:00",
        day: 1,
    });

    // Superadmin: Create Scorer form state
    const [showCreateScorer, setShowCreateScorer] = useState(false);
    const [newScorer, setNewScorer] = useState({
        username: "",
        name: "",
        password: "",
        allowedSports: ["Cricket"] as string[],
    });

    useEffect(() => {
        const token = getStoredToken();
        if (!token) {
            setCheckingAuth(false);
            return;
        }
        liveApi
            .fetchMe()
            .then(({ user: me }) => setUser(me))
            .catch(() => setStoredToken(null))
            .finally(() => setCheckingAuth(false));
    }, []);

    const handleLogin = async (e: FormEvent) => {
        e.preventDefault();
        setAuthError(null);
        try {
            const res = await liveApi.login(username, password);
            setStoredToken(res.token);
            setUser(res.user);
            refreshSocketAuth();
        } catch (err) {
            setAuthError(err instanceof Error ? err.message : "Login failed");
        }
    };

    const handleLogout = () => {
        setStoredToken(null);
        setUser(null);
        refreshSocketAuth();
    };

    const editableSports = useMemo(() => {
        if (!user) return [];
        if (user.role === "superadmin" || user.allowedSports.includes("*")) return SPORTS;
        return SPORTS.filter((s) => user.allowedSports.includes(s));
    }, [user]);

    const visibleMatches = useMemo(() => {
        return matches.filter((m) => {
            const permitted = editableSports.includes(m.sport);
            const selected = sportFilter === "All" || m.sport === sportFilter;
            return permitted && selected;
        });
    }, [matches, editableSports, sportFilter]);

    const handleCounter = async (
        matchId: string,
        payload: { action: string; team?: "A" | "B"; delta?: number; value?: unknown }
    ) => {
        setActionMsg(null);
        const socket = getLiveSocket();
        if (socket.connected) {
            socket.emit("scorer:counter", { matchId, ...payload }, async (ack: { ok: boolean; message?: string }) => {
                if (!ack?.ok) {
                    try {
                        await liveApi.sendCounter(matchId, payload);
                    } catch (err) {
                        setActionMsg(err instanceof Error ? err.message : "Update failed");
                    }
                }
            });
        } else {
            try {
                await liveApi.sendCounter(matchId, payload);
            } catch (err) {
                setActionMsg(err instanceof Error ? err.message : "Update failed");
            }
        }
    };

    const handleCreateMatch = async (e: FormEvent) => {
        e.preventDefault();
        try {
            await liveApi.createMatch(newMatch);
            setShowCreateMatch(false);
            setNewMatch({ ...newMatch, title: "", teamA: "", teamB: "", venue: "" });
            setActionMsg("Match created & broadcast to all viewers.");
        } catch (err) {
            setActionMsg(err instanceof Error ? err.message : "Failed to create match");
        }
    };

    const handleCreateScorer = async (e: FormEvent) => {
        e.preventDefault();
        try {
            await liveApi.createUser({ ...newScorer, role: "scorer" });
            setShowCreateScorer(false);
            setNewScorer({ username: "", name: "", password: "", allowedSports: ["Cricket"] });
            setActionMsg("Authorized scorer account created.");
        } catch (err) {
            setActionMsg(err instanceof Error ? err.message : "Failed to create scorer");
        }
    };

    return (
        <Shell heroImage="/images/frontier-live.jpg">
            <main className="px-4 pb-28 pt-12">
                <div className="mx-auto max-w-4xl">
                    <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
                        <Link to={basePath || "/"} className="saloon-badge">
                            <span>← PUBLIC SCHEDULE</span>
                        </Link>
                        <ConnectionPill connected={connected} />
                    </div>

                    {checkingAuth ? (
                        <div className="saloon-card p-10 text-center">
                            <p className="western-serif text-sm text-[#ebd096]">
                                Verifying Marshal Credentials...
                            </p>
                        </div>
                    ) : !user ? (
                        <form onSubmit={handleLogin} className="saloon-card mx-auto max-w-md space-y-5 p-8">
                            <div className="text-center">
                                <p className="western-serif text-[10px] tracking-[0.22em] text-[#c89444]">
                                    ★ AUTHORIZED MARSHALS ONLY ★
                                </p>
                                <h1 className="western-title ivory-display mt-2 text-2xl font-bold">
                                    MARSHAL SCORING GATE
                                </h1>
                                <div className="my-3 flex items-center justify-center gap-2">
                                    <div className="h-px w-12 bg-gradient-to-r from-transparent to-[#a87c3e]" />
                                    <span className="text-xs text-[#e5ba73]">❖</span>
                                    <div className="h-px w-12 bg-gradient-to-l from-transparent to-[#a87c3e]" />
                                </div>
                                <p className="text-xs text-[#9a8060]">
                                    Authorized sport coordinators only. All score updates transmit live via sockets.
                                </p>
                            </div>

                            {authError && (
                                <p className="rounded-sm border border-red-800 bg-red-950/50 p-2.5 text-center text-xs text-red-300">
                                    {authError}
                                </p>
                            )}

                            <div>
                                <label className="western-serif block text-[11px] text-[#ebd096]">USERNAME</label>
                                <input
                                    required
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    className="mt-1.5 w-full rounded-sm border border-[#4a341c] bg-[#0c0805] px-3.5 py-2.5 text-sm text-[#fdf1d6]"
                                />
                            </div>

                            <div>
                                <label className="western-serif block text-[11px] text-[#ebd096]">PASSWORD</label>
                                <input
                                    required
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="mt-1.5 w-full rounded-sm border border-[#4a341c] bg-[#0c0805] px-3.5 py-2.5 text-sm text-[#fdf1d6]"
                                />
                            </div>

                            <button
                                type="submit"
                                className="western-serif gold-fill w-full rounded-sm py-3 text-xs font-black tracking-wider text-[#160e07] transition hover:brightness-110"
                            >
                                ENTER SCORING CONSOLE
                            </button>
                        </form>
                    ) : (
                        <div className="space-y-6">
                            {/* Scorer Header */}
                            <div className="saloon-card flex flex-wrap items-center justify-between gap-4 p-5">
                                <div>
                                    <p className="western-serif text-xs font-bold text-[#ebd096]">
                                        {user.role.toUpperCase()} · {user.name}
                                    </p>
                                    <p className="mt-1 text-xs text-[#9a8060]">
                                        Authorized Sports: {editableSports.join(", ")}
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <CounterBtn
                                        label={showCreateMatch ? "CLOSE FORM" : "+ NEW MATCH"}
                                        onClick={() => setShowCreateMatch((v) => !v)}
                                    />
                                    {user.role === "superadmin" && (
                                        <CounterBtn
                                            label={showCreateScorer ? "CLOSE" : "+ ADD SCORER"}
                                            tone="muted"
                                            onClick={() => setShowCreateScorer((v) => !v)}
                                        />
                                    )}
                                    <CounterBtn label="LOGOUT" tone="danger" onClick={handleLogout} />
                                </div>
                            </div>

                            {actionMsg && (
                                <div className="rounded-sm border border-[#c89444] bg-[#21140a] px-4 py-2.5 text-xs text-[#fdf1d6]">
                                    {actionMsg}
                                </div>
                            )}

                            {/* Create Match Form */}
                            {showCreateMatch && (
                                <form onSubmit={handleCreateMatch} className="saloon-card grid gap-3 p-6 sm:grid-cols-2">
                                    <select
                                        value={newMatch.sport}
                                        onChange={(e) => setNewMatch({ ...newMatch, sport: e.target.value as Sport })}
                                        className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6]"
                                    >
                                        {editableSports.map((s) => (
                                            <option key={s} value={s}>
                                                {s}
                                            </option>
                                        ))}
                                    </select>
                                    <select
                                        value={newMatch.day}
                                        onChange={(e) => setNewMatch({ ...newMatch, day: Number(e.target.value) })}
                                        className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6]"
                                    >
                                        {DAYS.map((d, i) => (
                                            <option key={d.label} value={i}>
                                                {d.label} ({d.date})
                                            </option>
                                        ))}
                                    </select>
                                    <input
                                        required
                                        placeholder="Title (e.g. Pool A - IIT vs NIT)"
                                        value={newMatch.title}
                                        onChange={(e) => setNewMatch({ ...newMatch, title: e.target.value })}
                                        className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6] placeholder-[#7d6548] sm:col-span-2"
                                    />
                                    <input
                                        required
                                        placeholder="Team A"
                                        value={newMatch.teamA}
                                        onChange={(e) => setNewMatch({ ...newMatch, teamA: e.target.value })}
                                        className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6] placeholder-[#7d6548]"
                                    />
                                    <input
                                        required
                                        placeholder="Team B"
                                        value={newMatch.teamB}
                                        onChange={(e) => setNewMatch({ ...newMatch, teamB: e.target.value })}
                                        className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6] placeholder-[#7d6548]"
                                    />
                                    <input
                                        required
                                        placeholder="Venue"
                                        value={newMatch.venue}
                                        onChange={(e) => setNewMatch({ ...newMatch, venue: e.target.value })}
                                        className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6] placeholder-[#7d6548]"
                                    />
                                    <input
                                        required
                                        type="datetime-local"
                                        value={newMatch.startsAt}
                                        onChange={(e) => setNewMatch({ ...newMatch, startsAt: e.target.value })}
                                        className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6]"
                                    />
                                    <button
                                        type="submit"
                                        className="western-serif gold-fill rounded-sm py-2.5 text-xs font-black text-[#160e07] sm:col-span-2"
                                    >
                                        CREATE & BROADCAST MATCH
                                    </button>
                                </form>
                            )}

                            {/* Superadmin: Create Sport Scorer */}
                            {showCreateScorer && user.role === "superadmin" && (
                                <form onSubmit={handleCreateScorer} className="saloon-card space-y-3 p-6">
                                    <p className="western-serif text-xs font-bold text-[#ebd096]">
                                        CREATE SPORT COORDINATOR ACCOUNT
                                    </p>
                                    <div className="grid gap-3 sm:grid-cols-3">
                                        <input
                                            required
                                            placeholder="Username"
                                            value={newScorer.username}
                                            onChange={(e) => setNewScorer({ ...newScorer, username: e.target.value })}
                                            className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6] placeholder-[#7d6548]"
                                        />
                                        <input
                                            required
                                            placeholder="Full Name"
                                            value={newScorer.name}
                                            onChange={(e) => setNewScorer({ ...newScorer, name: e.target.value })}
                                            className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6] placeholder-[#7d6548]"
                                        />
                                        <input
                                            required
                                            type="password"
                                            placeholder="Password"
                                            value={newScorer.password}
                                            onChange={(e) => setNewScorer({ ...newScorer, password: e.target.value })}
                                            className="rounded-sm border border-[#4a341c] bg-[#0c0805] px-3 py-2 text-sm text-[#fdf1d6] placeholder-[#7d6548]"
                                        />
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {SPORTS.map((s) => {
                                            const active = newScorer.allowedSports.includes(s);
                                            return (
                                                <button
                                                    key={s}
                                                    type="button"
                                                    onClick={() =>
                                                        setNewScorer((prev) => ({
                                                            ...prev,
                                                            allowedSports: active
                                                                ? prev.allowedSports.filter((x) => x !== s)
                                                                : [...prev.allowedSports, s],
                                                        }))
                                                    }
                                                    className={`western-serif rounded-sm border px-3 py-1.5 text-[11px] font-bold ${active
                                                        ? "leather-active"
                                                        : "border-[#4a341c] bg-[#120c07] text-[#b59d79]"
                                                        }`}
                                                >
                                                    {s}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <button
                                        type="submit"
                                        className="western-serif gold-fill rounded-sm px-6 py-2.5 text-xs font-black text-[#160e07]"
                                    >
                                        SAVE SCORER
                                    </button>
                                </form>
                            )}

                            {/* Sport Tabs Filter */}
                            <div className="flex flex-wrap gap-2">
                                {["All", ...editableSports].map((s) => (
                                    <CounterBtn
                                        key={s}
                                        label={s === "All" ? "ALL PERMITTED" : `${SPORT_ICONS[s]} ${s.toUpperCase()}`}
                                        tone={sportFilter === s ? "gold" : "muted"}
                                        onClick={() => setSportFilter(s)}
                                    />
                                ))}
                            </div>

                            {/* Match Counter Cards */}
                            <div className="space-y-6">
                                {visibleMatches.map((m) => (
                                    <MatchCounterCard
                                        key={m.id}
                                        match={m}
                                        onCounter={handleCounter}
                                        canDelete={user.role === "superadmin"}
                                        onDelete={async (id) => {
                                            await liveApi.deleteMatch(id);
                                        }}
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </main>
        </Shell>
    );
}