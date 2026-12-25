import { useState } from "react";
import { motion } from "framer-motion";
import { ExternalLink, Film } from "lucide-react";
import WesternTimelineNode from "./WesternTimelineNode.tsx";

type TimelineVideo =
  | { videoId: string; driveFileId?: never }
  | { driveFileId: string; videoId?: never };

type TimelineCardProps = TimelineVideo & {
  year: string;
  season: number;
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  reverse?: boolean;
};

export default function TimelineCard({
  year,
  season,
  title,
  subtitle,
  description,
  highlights,
  videoId,
  driveFileId,
  reverse = false,
}: TimelineCardProps) {
  const [isHovered, setIsHovered] = useState(false);
  const driveFileUrl = driveFileId ? `https://drive.google.com/file/d/${driveFileId}` : undefined;

  return (
    <motion.div
      className={`timeline-row ${reverse ? "reverse" : ""}`}
      initial={{ opacity: 0, y: 50 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, ease: "easeOut" }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* ================= VIDEO (SALOON THEATER SCREEN) ================= */}
      <div className="timeline-video">
        <div className="saloon-theater-box">
          <span className="lk-card-corners" aria-hidden="true" />
          {/* Header Bar */}
          <div className="theater-header-bar">
            <div className="flex items-center gap-2">
              <Film size={15} className="text-[#f5c879]" />
              <span className="theater-header-title">ARCHIVAL FOOTAGE · LAKSHYA {season}.0</span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-[#ffd580] font-mono tracking-wider font-bold">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>OFFICIAL TAPE</span>
            </div>
          </div>

          {/* Large Video Screen */}
          <div className="theater-screen-wrapper">
            <iframe
              src={driveFileUrl ? `${driveFileUrl}/preview` : `https://www.youtube.com/embed/${videoId}`}
              title={driveFileUrl ? `Lakshya ${season}.0 aftermovie` : title}
              loading={driveFileUrl ? "lazy" : undefined}
              allow={driveFileUrl ? "fullscreen" : "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"}
              allowFullScreen
            />
          </div>
          {driveFileUrl && (
            <a
              className="theater-aftermovie-link"
              href={`${driveFileUrl}/view`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Watch Aftermovie <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      {/* ================= CENTER (CONTINUOUS SPINE & REVOLVER NODE) ================= */}
      <div className="timeline-center">
        {/* Continuous Solid Gold Timeline Spine */}
        <div className="timeline-spine-track" />

        {/* 6-Chamber Revolver Node */}
        <WesternTimelineNode season={season} isHovered={isHovered} />
      </div>

      {/* ================= CONTENT (WEATHERED DISPATCH LEDGER) ================= */}
      <div className="timeline-content">
        {/* Western Engraved Brass Year Plaque */}
        <div className={`year-pill ${reverse ? "year-right" : "year-left"}`}>
          <span className="year-star">★</span>
          <span>EST. {year} · EDITION 0{season}</span>
          <span className="year-star">★</span>
        </div>

        <div className="content-card">
          <span className="lk-card-corners" aria-hidden="true" />
          {/* Parchment Inner Border Frame */}
          <div className="parchment-inner-border" />

          {/* Chamber Rounds Status Header */}
          <div className="flex items-center justify-between gap-2 mb-4 select-none">
            <div className="lk-brand-divider my-0 max-w-[140px]" aria-hidden="true">
              <span />
              <b>✥</b>
              <span />
            </div>
            <div className="chamber-status-badge">
              <span className="bullet-indicator">
                {Array.from({ length: 6 }).map((_, i) => (
                  <span key={i} className={i < season ? "bullet-loaded" : "bullet-empty"}>
                    ●
                  </span>
                ))}
              </span>
              <span className="chamber-label">CHAMBER {season}/6</span>
            </div>
          </div>

          <h2 className="dispatch-title">{title}</h2>

          <h4 className="dispatch-subtitle">{subtitle}</h4>

          <p className="dispatch-desc">{description}</p>

          <div className="highlights-header">
            <span>★ FRONTIER ACHIEVEMENTS ★</span>
          </div>

          <ul className="dispatch-list">
            {highlights.map((item, i) => (
              <li key={i}>
                <span className="bullet-star">★</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </motion.div>
  );
}