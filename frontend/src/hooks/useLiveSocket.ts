import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { API_URL, getStoredToken, liveApi } from "../lib/liveApi";
import type { Match } from "../types/live";

let socketInstance: Socket | null = null;

export function getLiveSocket(): Socket {
    if (!socketInstance) {
        socketInstance = io(API_URL, {
            transports: ["websocket", "polling"],
            auth: { token: getStoredToken() || undefined },
            autoConnect: true,
        });
    }
    return socketInstance;
}

export function refreshSocketAuth() {
    const socket = getLiveSocket();
    socket.auth = { token: getStoredToken() || undefined };
    if (socket.connected) {
        socket.disconnect().connect();
    }
}

type FeedOptions =
    | { mode: "all" }
    | { mode: "sport"; sport: string }
    | { mode: "match"; matchId: string };

export function useLiveFeed(options: FeedOptions) {
    const [matches, setMatches] = useState<Match[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [connected, setConnected] = useState(false);
    const [updatedIds, setUpdatedIds] = useState<Record<string, boolean>>({});
    const timersRef = useRef<Record<string, number>>({});

    const flashMatch = useCallback((id: string) => {
        setUpdatedIds((prev) => ({ ...prev, [id]: true }));
        if (timersRef.current[id]) {
            window.clearTimeout(timersRef.current[id]);
        }
        timersRef.current[id] = window.setTimeout(() => {
            setUpdatedIds((prev) => {
                const next = { ...prev };
                delete next[id];
                return next;
            });
        }, 950);
    }, []);

    const loadInitial = useCallback(async () => {
        try {
            setError(null);
            if (options.mode === "all") {
                const data = await liveApi.fetchMatches();
                setMatches(data);
            } else if (options.mode === "sport") {
                const data = await liveApi.fetchSportMatches(options.sport);
                setMatches(data);
            } else {
                const single = await liveApi.fetchMatchById(options.matchId);
                setMatches([single]);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Failed to load matches");
        } finally {
            setLoading(false);
        }
    }, [
        options.mode,
        options.mode === "sport" ? options.sport : "",
        options.mode === "match" ? options.matchId : "",
    ]);

    useEffect(() => {
        setLoading(true);
        loadInitial();
    }, [loadInitial]);

    useEffect(() => {
        const socket = getLiveSocket();

        const joinRoom = () => {
            setConnected(true);
            if (options.mode === "all") socket.emit("join:all");
            else if (options.mode === "sport") socket.emit("join:sport", options.sport);
            else socket.emit("join:match", options.matchId);
        };

        const onDisconnect = () => setConnected(false);

        const onUpdated = (updated: Match) => {
            setMatches((prev) => {
                const exists = prev.some((m) => m.id === updated.id);
                return exists
                    ? prev.map((m) => (m.id === updated.id ? updated : m))
                    : [...prev, updated];
            });
            flashMatch(updated.id);
        };

        const onCreated = (created: Match) => {
            if (options.mode === "sport" && created.sport !== options.sport) return;
            if (options.mode === "match" && created.id !== options.matchId) return;
            setMatches((prev) =>
                prev.some((m) => m.id === created.id) ? prev : [...prev, created]
            );
            flashMatch(created.id);
        };

        const onDeleted = ({ id }: { id: string }) => {
            setMatches((prev) => prev.filter((m) => m.id !== id));
        };

        if (socket.connected) joinRoom();

        socket.on("connect", joinRoom);
        socket.on("reconnect", () => {
            joinRoom();
            loadInitial();
        });
        socket.on("disconnect", onDisconnect);
        socket.on("match:updated", onUpdated);
        socket.on("match:created", onCreated);
        socket.on("match:deleted", onDeleted);

        return () => {
            if (options.mode === "all") socket.emit("leave:all");
            else if (options.mode === "sport") socket.emit("leave:sport", options.sport);
            else socket.emit("leave:match", options.matchId);

            socket.off("connect", joinRoom);
            socket.off("disconnect", onDisconnect);
            socket.off("match:updated", onUpdated);
            socket.off("match:created", onCreated);
            socket.off("match:deleted", onDeleted);
        };
    }, [
        options.mode,
        options.mode === "sport" ? options.sport : "",
        options.mode === "match" ? options.matchId : "",
        flashMatch,
        loadInitial,
    ]);

    return {
        matches,
        match: matches[0] ?? null,
        loading,
        error,
        connected,
        updatedIds,
        reload: loadInitial,
    };
}