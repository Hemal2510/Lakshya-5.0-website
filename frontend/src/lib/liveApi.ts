import type { Match, ScorerUser, Sport } from "../types/live";

export const API_URL =
    import.meta.env.VITE_API_URL || "http://localhost:5000";

const TOKEN_KEY = "lakshya_scorer_token";

export function getStoredToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = getStoredToken();
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...(init.headers as Record<string, string>),
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${API_URL}${path}`, { ...init, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        throw new Error(data.message || `Request failed (${res.status})`);
    }
    return data as T;
}

export const liveApi = {
    fetchMatches: () => request<Match[]>("/api/matches"),
    fetchSportMatches: (sport: string) =>
        request<Match[]>(`/api/matches/sport/${encodeURIComponent(sport)}`),
    fetchMatchById: (id: string) =>
        request<Match>(`/api/matches/${encodeURIComponent(id)}`),

    login: (username: string, password: string) =>
        request<{ token: string; user: ScorerUser }>("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ username, password }),
        }),
    fetchMe: () => request<{ user: ScorerUser }>("/api/auth/me"),
    fetchUsers: () => request<ScorerUser[]>("/api/auth/users"),
    createUser: (payload: {
        username: string;
        name: string;
        password: string;
        role: "scorer" | "superadmin";
        allowedSports: string[];
    }) =>
        request<{ user: ScorerUser }>("/api/auth/users", {
            method: "POST",
            body: JSON.stringify(payload),
        }),

    createMatch: (payload: {
        sport: Sport;
        title: string;
        teamA: string;
        teamB: string;
        venue: string;
        mapUrl?: string;
        startsAt: string;
        day: number;
        status?: string;
    }) =>
        request<Match>("/api/matches", {
            method: "POST",
            body: JSON.stringify(payload),
        }),

    updateMatch: (id: string, payload: Partial<Match>) =>
        request<Match>(`/api/matches/${encodeURIComponent(id)}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
        }),

    sendCounter: (
        id: string,
        payload: {
            action: string;
            team?: "A" | "B";
            delta?: number;
            value?: unknown;
        }
    ) =>
        request<Match>(`/api/matches/${encodeURIComponent(id)}/counter`, {
            method: "PATCH",
            body: JSON.stringify(payload),
        }),

    deleteMatch: (id: string) =>
        request<{ deleted: boolean; id: string }>(
            `/api/matches/${encodeURIComponent(id)}`,
            { method: "DELETE" }
        ),
};