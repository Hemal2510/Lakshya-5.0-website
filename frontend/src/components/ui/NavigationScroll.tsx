import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

type Position = { left: number; top: number };
const currentPosition = (): Position => ({ left: window.scrollX, top: window.scrollY });
const jump = (position: Position) => window.scrollTo({ ...position, behavior: "instant" });
const pathnameKey = (path: string) => path.replace(/\/+$/, "") || "/";

export function scrollIntent(previous: { pathname: string; hash: string } | null,
    next: { pathname: string; hash: string }, action: string, saved?: Position) {
    const changedPage = previous && pathnameKey(previous.pathname) !== pathnameKey(next.pathname);
    if (previous && action === "POP" && saved) return { position: saved };
    if (next.hash && (!previous || changedPage || previous.hash !== next.hash)) return { hash: next.hash };
    if (changedPage) return { position: { left: 0, top: 0 } };
    return {};
}

function follow(intent: { position?: Position; hash?: string }) {
    const { position, hash } = intent;
    if (!position && !hash) return;
    let anchor: string | undefined;
    if (hash) {
        try { anchor = decodeURIComponent(hash.slice(1)); }
        catch { anchor = hash.slice(1); }
    }
    const apply = () => {
        if (anchor) {
            const target = document.getElementById(anchor) || document.getElementsByName(anchor)[0];
            if (!target) return false;
            target.scrollIntoView({ behavior: "instant" });
            return true;
        }
        if (!position) return true;
        const root = document.scrollingElement;
        jump(position);
        return !root || root.scrollHeight - root.clientHeight + 1 >= position.top;
    };

    if (apply()) return;
    // A route can render its anchor or regain its height after a lazy load.
    const observer = new MutationObserver(() => { if (apply()) stop(); });
    const resize = new ResizeObserver(() => { if (apply()) stop(); });
    const activity = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const timeout = window.setTimeout(stop, 5000);
    function stop() {
        observer.disconnect();
        resize.disconnect();
        window.clearTimeout(timeout);
        for (const event of activity) window.removeEventListener(event, stop);
    }
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    resize.observe(document.body);
    for (const event of activity) window.addEventListener(event, stop, { passive: true });
    return stop;
}

export default function NavigationScroll() {
    const { key, pathname, hash } = useLocation();
    const action = useNavigationType();
    const previous = useRef<{ key: string; pathname: string; hash: string; intent: ReturnType<typeof scrollIntent> } | null>(null);
    const entry = useRef(key);
    const positions = useRef(new Map<string, Position>());

    useLayoutEffect(() => {
        const restoration = window.history.scrollRestoration;
        window.history.scrollRestoration = "manual";
        function remember() { positions.current.set(entry.current, currentPosition()); }
        window.addEventListener("scroll", remember, { passive: true });
        return () => {
            window.removeEventListener("scroll", remember);
            window.history.scrollRestoration = restoration;
        };
    }, []);

    useLayoutEffect(() => {
        const next = { key, pathname, hash };
        const last = previous.current;
        const intent = last?.key === key ? last.intent : scrollIntent(last, next, action, positions.current.get(key));
        previous.current = { ...next, intent };
        entry.current = key;
        const cleanup = follow(intent);
        positions.current.set(key, currentPosition());
        return cleanup;
    }, [key, pathname, hash, action]);

    return null;
}
