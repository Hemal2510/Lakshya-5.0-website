import { motion } from "framer-motion";
import { ExternalLink, Film } from "lucide-react";

type TimelineVideo =
  | { videoId: string; driveFileId?: never }
  | { driveFileId: string; videoId?: never };

type TimelineCardProps = TimelineVideo & {
  year: string;
  season: number;
  title: string;
  description: string;
  highlights: string[];
  reverse?: boolean;
};

export default function TimelineCard({
  year,
  season,
  title,
  description,
  highlights,
  videoId,
  driveFileId,
  reverse = false,
}: TimelineCardProps) {
  const driveFileUrl = driveFileId ? `https://drive.google.com/file/d/${driveFileId}` : undefined;

  return (
    <motion.div
      className={`timeline-row ${reverse ? "reverse" : ""}`}
      initial={{ opacity: 0, y: 50 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, ease: "easeOut" }}
    >
      {/* ================= VIDEO (SALOON THEATER SCREEN) ================= */}
      <div className="timeline-video">
        <div className="saloon-theater-box">
          {/* Header Bar */}
          <div className="theater-header-bar">
            <div className="flex items-center gap-2">
              <Film size={15} className="text-[#f5c879]" />
              <span className="theater-header-title">AFTERMOVIE · LAKSHYA {season}.0</span>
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

      {/* ================= CONTENT (WEATHERED DISPATCH LEDGER) ================= */}
      <div className="timeline-content">
        <div className="content-card">
          <p className="dispatch-year">{year}</p>
          <h2 className="dispatch-title">{title}</h2>


          <p className="dispatch-desc">{description}</p>


          <ul className="dispatch-list">
            {highlights.map((item, i) => (
              <li key={i}>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </motion.div>
  );
}