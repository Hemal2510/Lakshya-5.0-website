export type Status = "scheduled" | "live" | "completed";

export type Sport =
    | "Aquatics"
    | "Athletics"
    | "Basketball"
    | "Cricket"
    | "Football"
    | "Volleyball";

export interface SportState {
    // Cricket
    runsA?: number;
    wicketsA?: number;
    ballsA?: number;
    runsB?: number;
    wicketsB?: number;
    ballsB?: number;
    battingTeam?: "A" | "B";
    // Football
    goalsA?: number;
    goalsB?: number;
    half?: string;
    // Basketball
    pointsA?: number;
    pointsB?: number;
    quarter?: string;
    // Volleyball
    setsA?: number;
    setsB?: number;
    currentSetPtsA?: number;
    currentSetPtsB?: number;
    currentSet?: number;
    // Aquatics / Athletics
    metricA?: string;
    metricB?: string;
    round?: string;
}

export interface Match {
    id: string;
    sport: Sport;
    title: string;
    teamA: string;
    teamB: string;
    venue: string;
    mapUrl: string;
    startsAt: string;
    day: number;
    status: Status;
    scoreA?: string;
    scoreB?: string;
    liveNote?: string;
    sportState?: SportState;
}

export interface ScorerUser {
    id: string;
    username: string;
    name: string;
    role: "superadmin" | "scorer";
    allowedSports: string[];
    isActive: boolean;
}

export const DAYS = [
    { label: "DAY 00", date: "Thu Feb 12 2026" },
    { label: "DAY 01", date: "Fri Feb 13 2026" },
    { label: "DAY 02", date: "Sat Feb 14 2026" },
    { label: "DAY 03", date: "Sun Feb 15 2026" },
];

export const SPORTS: Sport[] = [
    "Aquatics",
    "Athletics",
    "Basketball",
    "Cricket",
    "Football",
    "Volleyball",
];

export const SPORT_ICONS: Record<string, string> = {
    Aquatics: "🏊",
    Athletics: "🏃",
    Basketball: "🏀",
    Cricket: "🏏",
    Football: "⚽",
    Volleyball: "🏐",
};