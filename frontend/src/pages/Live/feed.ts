import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { mergeFixture, slug } from "./contract";
export { slug } from "./contract";

export const sports = ["Football", "Hockey", "Basketball", "Volleyball", "Badminton", "Tennis", "Table Tennis", "Squash", "Cricket", "Water Polo", "Athletics", "Aquatics"];
const images: Record<string, string> = { "Water Polo": "waterpolo.webp", Tennis: "tennis.jpeg", Squash: "squash.jpeg" };
export const sportImage = (sport: string) => "/images/sports/" + (images[sport] || slug(sport) + ".webp");
export type Pair = { A: number; B: number };
export type ResultRow = { entrant: number; status: string; rank?: number; value?: number; medal?: string; qualified?: boolean };
export type Result = { kind: string; winner?: "A" | "B"; margin?: number; unit?: string; rankings?: ResultRow[] };
type Innings = { team: "A" | "B"; runs: number; wickets: number; oversDisplay: string; closed?: string; extras: Record<string, number>;
    recent: { runs: number; kind: string; dismissal?: string }[]; overs: { runs: number; wickets: number; balls: number }[] };
type SportState = {
    phase?: string; periodNumber?: number; interval?: boolean; ended?: boolean;
    periods?: { phase: string; score: Pair; stoppage: number }[];
    shootout?: { goals: Pair }; regulation?: Pair; extra?: Pair;
    points?: Pair; pointDisplay?: { A: string; B: string }; games?: Pair; sets?: Pair;
    mode?: string; gameNumber?: number; setNumber?: number; pointFor?: { A?: string; B?: string };
    history?: { points?: Pair; games?: Pair; tiebreak?: Pair }[];
    innings?: Innings[]; battingTeam?: "A" | "B"; inningsNumber?: number; target?: number;
    runsRequired?: number; ballsRemaining?: number; wicketsRemaining?: number; runRate?: number; requiredRate?: number;
    rankings?: ResultRow[]; completion?: string; detectedResult?: Result;
};
export type Institution = { _id: string; name: string; shortName: string; logo?: string; members: { sport: string }[] };
export type Match = {
    id: string; sport: string; title: string; category?: string; stage?: string; venue: string;
    startsAt: string; day?: number; status: string; scoreA: string; scoreB: string; teamA?: string; teamB?: string;
    participants: { name: string; institution?: string; institutionId?: string; logo?: string }[];
    rules: { bestOf?: number; event?: string; unit?: string; distance?: number };
    sportState: SportState; result?: Result; resultStatus: string; revision: number; serverTime: string; receivedAt?: number;
    clock?: { elapsedMs: number; startedAt?: string; durationMs: number; mode: string };
};
export type Standing = { id: string; name: string; shortName: string; logo?: string; rank: number; points: number;
    medals: { gold: number; silver: number; bronze: number }; sports: Record<string, { points: number; medals: Standing["medals"] }> };
export type Competition = { id: string; title: string; sport: string; category: string;
    placements: { institutionId: string; rank: number; medal?: string }[] };
export type Award = { institutionId: string; sport: string; title: string; category: string; rank?: number; medal?: string; points: number };
type Festival = { name: string; edition: string; days: string[]; finalized: boolean; synthetic?: boolean };

const api = import.meta.env.VITE_LIVE_API_URL ?? "";
export async function get<T>(path: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(api + path, { signal });
    if (!response.ok) throw Error("Festival information is temporarily unavailable.");
    return response.json();
}

export function useFestival() {
    const [fixtures, setFixtures] = useState<Record<string, Match>>({});
    const [institutions, setInstitutions] = useState<Institution[]>([]);
    const [standings, setStandings] = useState<Standing[]>([]);
    const [competitions, setCompetitions] = useState<Competition[]>([]);
    const [awards, setAwards] = useState<Award[]>([]);
    const [settings, setSettings] = useState<Festival>({ name: "Lakshya", edition: "5.0", days: [], finalized: false });
    const [connection, setConnection] = useState("Connecting");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    useEffect(() => {
        const controller = new AbortController();
        const signal = controller.signal;
        const socket = io(api || undefined);
        let generation = 0;
        let timer: ReturnType<typeof setTimeout> | undefined;
        async function refresh(includeMatches: boolean) {
            const run = ++generation;
            try {
                const metadata = Promise.all([
                    get<Institution[]>("/api/institutions", signal),
                    get<Standing[]>("/api/championship", signal),
                    get<Competition[]>("/api/competitions", signal),
                    get<Award[]>("/api/festival/awards", signal),
                    get<Festival>("/api/festival", signal),
                ]);
                const pages = async () => {
                    const all: Match[] = [];
                    for (let offset = 0;; offset += 200) {
                        const page = await get<Match[]>("/api/matches?offset=" + offset, signal);
                        all.push(...page);
                        if (page.length < 200) return all;
                    }
                };
                const [info, matches] = await Promise.all([metadata, includeMatches ? pages() : Promise.resolve([])]);
                if (signal.aborted || run !== generation) return;
                setInstitutions(info[0]); setStandings(info[1]); setCompetitions(info[2]); setAwards(info[3]); setSettings(info[4]);
                setFixtures(current => matches.reduce((registry, match) => mergeFixture(registry, { ...match, receivedAt: Date.now() }), current));
                setLoading(false); setError("");
            } catch {
                if (!signal.aborted && run === generation) { setLoading(false); setError("Could not refresh festival information. Reconnecting automatically."); }
            }
        }
        const invalidate = () => { clearTimeout(timer); timer = setTimeout(() => { void refresh(true); }, 500); };
        socket.on("connect", () => {
            setConnection("Live connection");
            socket.emit("join:all"); socket.emit("join:championship");
            socket.timeout(5000).emitWithAck("join:match", "public-feed-barrier").then(() => {
                socket.emit("leave:match", "public-feed-barrier");
                return refresh(true);
            }).catch(() => { void refresh(true); });
        });
        socket.on("disconnect", () => setConnection("Offline · last available scores"));
        socket.on("connect_error", () => setConnection("Reconnecting · last available scores"));
        for (const event of ["match:created", "match:updated"]) socket.on(event, (match: Match) => {
            setFixtures(current => mergeFixture(current, { ...match, receivedAt: Date.now() }));
        });
        socket.on("championship:updated", invalidate);
        void refresh(true);
        const poll = setInterval(() => { if (!socket.connected) void refresh(true); }, 15000);
        return () => { controller.abort(); socket.disconnect(); clearInterval(poll); clearTimeout(timer); };
    }, []);
    return { fixtures, institutions, standings, competitions, awards, settings, connection, loading, error };
}
