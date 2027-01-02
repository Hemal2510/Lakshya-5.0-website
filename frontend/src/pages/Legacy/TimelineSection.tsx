import TimelineCard from "./TimelineCard.tsx";
import { motion } from "framer-motion";

const timelineData = [
  {
    year: "2023",
    season: 1,
    title: "Lakshya 1.0 – Breaking Barriers",
    subtitle: "The first campus edition",
    description:
      "Lakshya started as an intra-college sports festival. Students at IIT Indore competed against one another in the first edition.",
    highlights: [
      "500+ participants",
      "10 competition venues",
    ],
    videoId: "Adc-OIDQPWo",
  },
  {
    year: "2024",
    season: 2,
    title: "Lakshya 2.0 – Embrace the Chase",
    subtitle: "Visiting teams join",
    description:
      "In its second year, Lakshya opened up to teams from other institutes.",
    highlights: [
      "900+ participants",
      "15 sports",
    ],
    videoId: "iz3SeNEjVr0",
  },
  {
    year: "2025",
    season: 3,
    title: "Lakshya 3.0 – Ignite the Spirit",
    subtitle: "Sports and cultural events",
    description:
      "The third edition drew more athletes and added more cultural events alongside the matches.",
    highlights: [
      "1,600+ athletes",
      "18 sporting categories",
    ],
    videoId: "Jr9P5HL_3aw",
  },
  {
    year: "2026",
    season: 4,
    title: "Lakshya 4.0 – Defy the Odds",
    subtitle: "Teams from across India",
    description:
      "IIT Indore’s annual sports festival drew teams from across the country for its fourth edition.",
    highlights: [
      "2,500+ athletes",
      "20+ sporting arenas",
    ],
    driveFileId: "1yW4D-DCk6IiYnJkL5rySJ4RwmIDUbn8D",
  },
];

export default function TimelineSection() {
  return (
    <section className="timeline-section relative z-10">
      {/* Western Section Header */}
      <motion.div
        className="timeline-header"
        initial={{ opacity: 0, y: 50 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.8 }}
      >
        {/* Brass Header Badge */}
        <div className="lk-edition-badge mb-4">
          <span aria-hidden="true">★</span>
          <span>THE HISTORIC TRAIL · FOUR CHAPTERS</span>
          <span aria-hidden="true">★</span>
        </div>

        {/* Title */}
        <h2 className="timeline-main-title">
          <span className="timeline-title-light">LAKSHYA</span>{" "}
          <span className="timeline-title-gold">THROUGH THE YEARS</span>
        </h2>

        {/* Ornamental Western Divider */}
        <div className="lk-brand-divider mx-auto my-4" aria-hidden="true">
          <span />
          <b>✥</b>
          <span />
        </div>

        <p className="timeline-header-copy">
          Explore each edition and watch its aftermovie.
        </p>
      </motion.div>

      {/* Timeline Rows Container with Central Continuous Spine Line */}
      <div className="timeline-wrapper">
        {/* Continuous Unbroken Central Timeline Gold Spine */}
        <div className="central-unbroken-spine" aria-hidden="true">
          <div className="spine-glow-line" />
        </div>

        {timelineData.map((item, index) => (
          <TimelineCard
            key={item.year}
            {...item}
            reverse={index % 2 !== 0}
          />
        ))}
      </div>
    </section>
  );
}
