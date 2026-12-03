import {
    useEffect,
    useRef,
    useState,
    type MouseEvent as ReactMouseEvent,
    type ReactNode,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { SPORT_ICONS, SPORTS, type Match, type Status } from "../types/live";

export function formatTime(iso: string) {
    return new Date(iso).toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
    });
}

export function formatOvers(balls = 0) {
    return `${Math.floor(balls / 6)}.${balls % 6}`;
}

const THEME_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800;900&family=Cinzel+Decorative:wght@700;900&family=Playfair+Display:ital,wght@0,400;0,600;1,400&display=swap');

.western-body {
  font-family: 'Playfair Display', Georgia, serif;
  background-color: #090705;
  color: #dcc7a1;
}

.western-title {
  font-family: 'Cinzel Decorative', 'Cinzel', Georgia, serif;
  letter-spacing: 0.04em;
}

.western-serif {
  font-family: 'Cinzel', Georgia, serif;
  letter-spacing: 0.14em;
}

.tabular-score {
  font-variant-numeric: tabular-nums;
}

/* Crisp Parchment Ivory Heading (matches WHERE GRIT MEETS GLORY / FRONTIER GALLERY) */
.ivory-display {
  color: #fdf1d6;
  text-shadow: 0 4px 24px rgba(0, 0, 0, 0.95), 0 1px 0 rgba(212, 162, 89, 0.25);
}

/* Warm Brushed Gold Accent Text */
.gold-text {
  background: linear-gradient(180deg, #fff5dc 0%, #ebd096 48%, #c79246 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

/* Brushed Brass Plaque Button (matches EXPLORE THE ARENAS) */
.gold-fill {
  background: linear-gradient(135deg, #e5ba73 0%, #c89444 60%, #9c6b27 100%);
  box-shadow: inset 0 1px 0 rgba(255, 245, 215, 0.55), 0 6px 18px rgba(0, 0, 0, 0.8);
}

/* Thin Frontier Pill Badge (matches ★ THE FRONTIER ARENA · LAKSHYA 5.0 ★) */
.saloon-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 18px;
  border-radius: 999px;
  background: rgba(16, 11, 7, 0.85);
  border: 1px solid rgba(200, 150, 74, 0.55);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.75);
  color: #ebd096;
  font-family: 'Cinzel', serif;
  font-weight: 700;
  font-size: 0.7rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  transition: all 0.25s ease;
}
.saloon-badge:hover {
  border-color: #f3d79e;
  color: #fdf1d6;
  box-shadow: 0 0 18px rgba(200, 150, 74, 0.28);
}

/* Stitched Dark Leather Active Plaque (matches SPORTS / GALLERY active nav tab) */
.leather-active {
  position: relative;
  background: linear-gradient(180deg, #33190b 0%, #1d0d05 100%);
  border: 1px solid #c89444;
  color: #fdf1d6;
  box-shadow:
    inset 0 0 0 2px rgba(18, 9, 4, 0.9),
    inset 0 0 0 3px rgba(235, 200, 138, 0.28),
    0 6px 18px rgba(0, 0, 0, 0.85);
}

/* Weathered Frontier Timber & Brass Ledger Card */
.saloon-card {
  position: relative;
  background: linear-gradient(180deg, rgba(24, 17, 11, 0.96) 0%, rgba(13, 9, 6, 0.98) 100%);
  border: 1px solid rgba(168, 124, 62, 0.38);
  border-radius: 6px;
  box-shadow:
    0 16px 36px rgba(0, 0, 0, 0.9),
    inset 0 0 0 1px rgba(255, 232, 185, 0.05),
    inset 0 1px 0 rgba(235, 200, 138, 0.12);
  transform-style: preserve-3d;
  transition: transform 0.25s ease-out, box-shadow 0.35s ease, border-color 0.35s ease;
  will-change: transform;
}
.saloon-card::before {
  content: "";
  position: absolute;
  inset: 5px;
  border: 1px solid rgba(200, 150, 74, 0.12);
  border-radius: 3px;
  pointer-events: none;
}
.saloon-card:hover {
  border-color: rgba(229, 186, 115, 0.72);
  box-shadow:
    0 24px 50px rgba(0, 0, 0, 0.98),
    0 0 30px rgba(200, 145, 65, 0.2);
}

/* Card Glare */
.saloon-glare {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.3s ease;
  background: radial-gradient(420px circle at var(--mx, 50%) var(--my, 50%), rgba(229, 186, 115, 0.12), transparent 55%);
}
.saloon-card:hover .saloon-glare { opacity: 1; }

/* Brass Corner Pin / Tack */
.wall-tack-assembly {
  position: absolute;
  top: -9px;
  left: 50%;
  transform: translateX(-50%);
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10;
  pointer-events: none;
}
.tack-puncture-hole {
  position: absolute;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #050302;
}
.tack-head {
  position: relative;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #fdf1d6 0%, #c89444 45%, #5c3814 85%, #1c0f06 100%);
  border: 1px solid #1a0d05;
  box-shadow: 0 3px 6px rgba(0, 0, 0, 0.95);
  display: flex;
  align-items: center;
  justify-content: center;
}
.tack-slot {
  width: 7px;
  height: 1.5px;
  background: #1a0d05;
  transform: rotate(35deg);
}

/* Frontier Architectural Frame Corners */

.frontier-corner-frame {
  position: fixed;
  top: 92px;
  right: 20px;
  bottom: 20px;
  left: 20px;
  pointer-events: none;
  z-index: 2;
  border-top: 1px solid rgba(200, 150, 74, 0.22);
}
.frontier-corner-frame::before,
.frontier-corner-frame::after {
  content: "";
  position: absolute;
  top: -1px;
  width: 24px;
  height: 24px;
  border-top: 1.5px solid rgba(229, 186, 115, 0.45);
}
.frontier-corner-frame::before {
  left: 0;
  border-left: 1.5px solid rgba(229, 186, 115, 0.45);
}
.frontier-corner-frame::after {
  right: 0;
  border-right: 1.5px solid rgba(229, 186, 115, 0.45);
}

@keyframes lantern-glow {
  0%, 100% { box-shadow: 0 0 0 0 rgba(215, 75, 25, 0.75); }
  50% { box-shadow: 0 0 0 7px rgba(215, 75, 25, 0); }
}
.lantern-dot { animation: lantern-glow 1.8s ease-out infinite; }

@keyframes score-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(229, 186, 115, 0.55);
    border-color: #fdf1d6;
  }
  100% {
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.9);
  }
}
.score-updated-flash {
  animation: score-pulse 0.9s ease-out;
}

/* Subtle Dust & Sunset Canyon Haze */
.frontier-grain {
  position: fixed;
  inset: 0;
  opacity: 0.04;
  pointer-events: none;
  background-image: radial-gradient(rgba(235, 200, 138, 0.65) 0.5px, transparent 0.5px);
  background-size: 24px 24px;
}

@media (prefers-reduced-motion: reduce) {
  .lantern-dot { animation: none; }
  .score-updated-flash { animation: none; }
  .saloon-card { transform: none !important; }
}
`;

export function Shell({
    children,
    heroImage = "/images/live/frontier-live-bg.jpg",
}: {
    children: ReactNode;
    heroImage?: string;
}) {
    return (
        <div className="western-body relative min-h-screen overflow-x-hidden">
            <style>{THEME_CSS}</style>

            {/* Hero Overlay Image Behind Heading (fades smoothly into #090705) */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[560px] overflow-hidden sm:h-[640px]">
                {heroImage ? (
                    <img
                        src={heroImage}
                        alt=""
                        aria-hidden="true"
                        className="h-full w-full object-cover object-center opacity-45 sepia-[0.2] contrast-110"
                    />
                ) : (
                    /* Built-in Cowboy Canyon & Frontier Village Silhouette Fallback */
                    <svg
                        viewBox="0 0 1440 520"
                        preserveAspectRatio="xMidYMax slice"
                        aria-hidden="true"
                        className="h-full w-full opacity-35"
                    >
                        <defs>
                            <radialGradient id="canyonSun" cx="62%" cy="38%" r="48%">
                                <stop offset="0%" stopColor="#e5a952" stopOpacity="0.55" />
                                <stop offset="45%" stopColor="#8c4d19" stopOpacity="0.28" />
                                <stop offset="100%" stopColor="#090705" stopOpacity="0" />
                            </radialGradient>
                        </defs>
                        <rect width="1440" height="520" fill="url(#canyonSun)" />
                        {/* Distant Mesas & Ridges */}
                        <path
                            d="M0 360 L140 310 L210 310 L260 250 L360 250 L410 325 L610 340 L740 275 L860 275 L940 330 L1110 220 L1270 220 L1340 295 L1440 280 L1440 520 L0 520 Z"
                            fill="#17100a"
                        />
                        {/* Frontier Saloon & Village Rooflines */}
                        <path
                            d="M0 440 L70 440 L70 365 L120 350 L185 350 L185 425 L235 425 L235 385 L295 385 L295 445 L420 445 L420 410 L460 390 L500 410 L500 450 L980 450 L980 400 L1050 385 L1120 400 L1120 440 L1175 440 L1175 355 L1255 340 L1335 355 L1335 435 L1440 435 L1440 520 L0 520 Z"
                            fill="#0e0906"
                        />
                    </svg>
                )}

                {/* Smoky Vignette & Bottom Fade */}
                <div
                    className="absolute inset-0"
                    style={{
                        background: `
              linear-gradient(180deg, rgba(9,7,5,0.72) 0%, rgba(9,7,5,0.28) 38%, rgba(9,7,5,0.82) 78%, #090705 100%),
              radial-gradient(ellipse 85% 75% at 50% 42%, transparent 35%, rgba(9,7,5,0.78) 100%)
            `,
                    }}
                />
            </div>

            {/* Canyon Dusk & Saloon Lantern Ambient Backdrop */}
            <div className="pointer-events-none fixed inset-0 z-0">
                <div
                    className="absolute inset-0"
                    style={{
                        background: `
              radial-gradient(ellipse 80% 420px at 58% 12%, rgba(196, 132, 52, 0.16) 0%, rgba(112, 66, 22, 0.08) 45%, transparent 78%),
              radial-gradient(ellipse 90% 50% at 50% 100%, rgba(105, 55, 18, 0.16) 0%, transparent 70%)
            `,
                    }}
                />
                <div
                    className="absolute -right-24 top-1/3 h-96 w-96 rounded-full border border-[#c89444]/10 opacity-40"
                    style={{ boxShadow: "inset 0 0 0 28px rgba(200, 148, 68, 0.03)" }}
                />
                <div className="frontier-grain" />
            </div>

            {/* Subtle Corner Bracket Frame & Side Margin Stamp */}
            <div className="frontier-corner-frame hidden sm:block" />
            <div className="pointer-events-none fixed left-3 top-1/2 z-10 hidden -translate-y-1/2 -rotate-90 select-none text-[9px] uppercase tracking-[0.35em] text-[#8f7147]/50 xl:block">
                PROVING GROUNDS · LAKSHYA V · IIT INDORE
            </div>

            <div className="relative z-10 pt-24">{children}</div>
        </div>
    );
}

export function StatusBadge({ status }: { status: Status }) {
    if (status === "live") {
        return (
            <span className="western-serif inline-flex items-center gap-2 rounded-sm border border-[#c89444] bg-[#2a1207] px-3 py-1 text-[11px] font-bold text-[#fdf1d6] shadow-[0_0_12px_rgba(200,148,68,0.28)]">
                <span className="lantern-dot h-2 w-2 rounded-full bg-[#e84a22]" />
                LIVE
            </span>
        );
    }
    if (status === "completed") {
        return (
            <span className="western-serif rounded-sm border border-[#4a341c] bg-[#120d08] px-3 py-1 text-[11px] font-semibold text-[#9a8060]">
                CONCLUDED
            </span>
        );
    }
    return (
        <span className="western-serif rounded-sm border border-[#7c5a2c] bg-[#191109] px-3 py-1 text-[11px] font-semibold text-[#ebd096]">
            SCHEDULED
        </span>
    );
}

export function ConnectionPill({ connected }: { connected: boolean }) {
    return (
        <span
            className={`western-serif inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[10px] font-bold tracking-[0.16em] ${connected
                ? "border-[#7c5a2c]/70 bg-[#100b07]/90 text-[#ebd096]"
                : "border-[#8a3318] bg-[#240d06]/90 text-[#ffab85]"
                }`}
        >
            <span
                className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-amber-500 animate-pulse"
                    }`}
            />
            {connected ? "LIVE FEED SYNCED" : "RECONNECTING..."}
        </span>
    );
}

export function PinIcon() {
    return (
        <svg className="h-4 w-4 text-[#c89444]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" />
            <circle cx="12" cy="10" r="2.5" />
        </svg>
    );
}

export function ClockIcon() {
    return (
        <svg className="h-4 w-4 text-[#c89444]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
        </svg>
    );
}

export function SportDropdown({
    value,
    onChange,
}: {
    value: string;
    onChange: (sport: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const boxRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClick);
        return () => document.removeEventListener("mousedown", handleClick);
    }, []);

    const options = ["All", ...SPORTS];

    return (
        <div ref={boxRef} className="relative w-full sm:w-64">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={open}
                className="western-serif flex w-full items-center justify-between rounded-sm border border-[#7c5a2c] bg-[#140e09] px-4 py-2.5 text-xs font-bold text-[#fdf1d6] shadow-[0_4px_16px_rgba(0,0,0,0.75)] transition hover:border-[#c89444] focus:outline-none"
            >
                <span>
                    {value === "All" ? "ALL SPORTS" : `${SPORT_ICONS[value]} ${value.toUpperCase()}`}
                </span>
                <svg
                    className={`h-4 w-4 text-[#c89444] transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                    viewBox="0 0 20 20"
                    fill="currentColor"
                >
                    <path d="M5.5 7.5 10 12l4.5-4.5H5.5Z" />
                </svg>
            </button>

            {open && (
                <ul
                    role="listbox"
                    className="absolute z-30 mt-1.5 max-h-72 w-full overflow-auto rounded-sm border border-[#7c5a2c] bg-[#140e09]/98 p-1.5 shadow-2xl shadow-black/95 backdrop-blur-xl"
                >
                    {options.map((sport) => (
                        <li key={sport}>
                            <button
                                type="button"
                                role="option"
                                aria-selected={sport === value}
                                onClick={() => {
                                    onChange(sport);
                                    setOpen(false);
                                }}
                                className={`western-serif flex w-full items-center gap-3 rounded-sm px-3.5 py-2.5 text-left text-[11px] font-bold tracking-wider transition ${sport === value
                                    ? "gold-fill text-[#160e07]"
                                    : "text-[#cbb38e] hover:bg-[#23160c] hover:text-[#fdf1d6]"
                                    }`}
                            >
                                <span className="w-5 text-center">
                                    {sport === "All" ? "" : SPORT_ICONS[sport]}
                                </span>
                                {sport === "All" ? "ALL SPORTS" : sport.toUpperCase()}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

export function MatchCard({
    match,
    basePath,
    justUpdated = false,
}: {
    match: Match;
    basePath: string;
    justUpdated?: boolean;
}) {
    const navigate = useNavigate();
    const cardRef = useRef<HTMLDivElement>(null);
    const showScore = match.status !== "scheduled";
    const isLive = match.status === "live";

    const handleMove = (e: ReactMouseEvent<HTMLDivElement>) => {
        const el = cardRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 6}deg) rotateY(${(x - 0.5) * 8}deg) translateY(-3px)`;
        el.style.setProperty("--mx", `${x * 100}%`);
        el.style.setProperty("--my", `${y * 100}%`);
    };

    const handleLeave = () => {
        if (cardRef.current) cardRef.current.style.transform = "";
    };

    const open = () => navigate(`${basePath}/match/${match.id}`);

    return (
        <div
            ref={cardRef}
            role="link"
            tabIndex={0}
            onClick={open}
            onKeyDown={(e) => e.key === "Enter" && open()}
            onMouseMove={handleMove}
            onMouseLeave={handleLeave}
            className={`saloon-card group cursor-pointer p-6 focus:outline-none ${isLive ? "border-[#c89444] shadow-[0_0_25px_rgba(200,148,68,0.22)]" : ""
                } ${justUpdated ? "score-updated-flash" : ""}`}
        >
            <div className="wall-tack-assembly">
                <div className="tack-puncture-hole" />
                <div className="tack-head">
                    <div className="tack-slot" />
                </div>
            </div>

            <div className="saloon-glare" />

            <div className="flex items-center justify-between">
                <Link
                    to={`${basePath}/sport/${match.sport}`}
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-3 rounded-sm transition hover:opacity-85"
                    title={`Open ${match.sport} Arena`}
                >
                    <span className="flex h-10 w-10 items-center justify-center rounded-sm border border-[#7c5a2c]/70 bg-[#0d0805] text-xl shadow-inner">
                        {SPORT_ICONS[match.sport]}
                    </span>
                    <span className="western-serif text-xs font-bold tracking-[0.16em] text-[#ebd096] underline decoration-[#c89444]/35 underline-offset-4">
                        {match.sport.toUpperCase()}
                    </span>
                </Link>
                <StatusBadge status={match.status} />
            </div>

            <h3 className="western-serif mt-5 text-base font-bold tracking-wider text-[#fdf1d6] transition-colors group-hover:text-[#ebd096]">
                {match.title}
            </h3>

            <div
                className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center"
                style={{ transform: "translateZ(26px)" }}
            >
                <div>
                    <p className="western-serif text-sm font-bold text-[#dcc7a1]">{match.teamA}</p>
                    {showScore && (
                        <p className="western-title gold-text tabular-score mt-1.5 text-3xl font-black transition-transform duration-300">
                            {match.scoreA ?? "0"}
                        </p>
                    )}
                </div>

                <div className="flex flex-col items-center">
                    <span className="leather-active flex h-9 w-9 items-center justify-center rounded-sm text-[11px] font-black tracking-wider">
                        VS
                    </span>
                </div>

                <div>
                    <p className="western-serif text-sm font-bold text-[#dcc7a1]">{match.teamB}</p>
                    {showScore && (
                        <p className="western-title gold-text tabular-score mt-1.5 text-3xl font-black transition-transform duration-300">
                            {match.scoreB ?? "0"}
                        </p>
                    )}
                </div>
            </div>

            {match.liveNote && (
                <p className="western-serif mt-4 rounded-sm border border-[#4a341c] bg-[#0e0906] px-3 py-1.5 text-center text-[11px] text-[#ebd096]">
                    {match.liveNote}
                </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#3b2917] pt-4 text-xs text-[#b59d79]">
                <div className="flex items-center gap-2">
                    <PinIcon />
                    <span>{match.venue}</span>
                    <a
                        href={match.mapUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-[#ebd096] underline decoration-[#c89444]/45 underline-offset-4 hover:text-[#fdf1d6]"
                    >
                        View Map
                    </a>
                </div>
                <div className="western-serif flex items-center gap-2 text-[11px] font-medium text-[#ebd096]/90">
                    <ClockIcon />
                    <span>{formatTime(match.startsAt)}</span>
                </div>
            </div>
        </div>
    );
}