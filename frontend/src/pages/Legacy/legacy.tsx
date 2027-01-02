import "./legacy.css";
import TimelineSection from "./TimelineSection.tsx";
import legacyFrontierBg from "@/assets/legacy-frontier-bg.webp";

const stats = [
  {
    value: "4",
    title: "EDITIONS",
  },
  {
    value: "5000+",
    title: "ATHLETES",
  },
  {
    value: "14",
    title: "SPORTING ARENAS",
  },
  {
    value: "250+",
    title: "INSTITUTES",
  },
];

export default function Legacy() {
  return (
    <section className="legacy-section relative select-none">
      {/* =========================================================================
          WESTERN ATMOSPHERIC BACKDROP & EFFECTS (Inspired by Home & Sports)
      ========================================================================= */}
      {/* =========================================================================
          WESTERN FRONTIER PANORAMA (Team Page Vibe with Steam Locomotive)
      ========================================================================= */}
      <div className="lk-legacy-scene">
        <img
          src={legacyFrontierBg}
          alt="Legacy Frontier Locomotive"
          className="lk-legacy-scene-image"
        />
      </div>

      <div className="legacy-bg-backdrop">
        <div className="legacy-bg-glow" />
      </div>

      {/* Western Atmosphere Layer */}
      <div className="lk-atmosphere" aria-hidden="true">
        <span className="lk-light-sweep" />
        <span className="lk-western-seal" />
        <span className="lk-western-corners" />
        <span className="lk-frontier-rail">
          THE ARCHIVES · FOUR EDITIONS OF VALOR · IIT INDORE
        </span>

        {/* Western Bullet-Hole Impacts */}
        <span className="lk-bullet-hole lk-bullet-hole-1" />
        <span className="lk-bullet-hole lk-bullet-hole-2" />
        <span className="lk-bullet-hole lk-bullet-hole-3" />

        {/* Floating Saloon Dust / Golden Embers */}
        <span className="lk-dust lk-dust-1" />
        <span className="lk-dust lk-dust-2" />
        <span className="lk-dust lk-dust-3" />
        <span className="lk-dust lk-dust-4" />
        <span className="lk-dust lk-dust-5" />
        <span className="lk-dust lk-dust-6" />
      </div>

      {/* =========================================================================
          HERO SECTION (WESTERN ARCHIVES BANNER)
      ========================================================================= */}
      <div className="legacy-hero relative z-10">
        {/* Main Western Display Title */}
        <h1 className="legacy-main-title">
          <span className="legacy-title-light">LAKSHYA LEGACY</span>
        </h1>

        <p className="legacy-hero-desc">
          Lakshya began as a sports festival for IIT Indore students and grew to welcome teams from across the country.
        </p>
      </div>

      {/* =========================================================================
          STATS GRID (SALOON LEDGER PLAQUES)
      ========================================================================= */}
      <div className="stats-grid relative z-10">
        {stats.map((card) => (
          <div className="stat-card" key={card.title}>
            <h2 className="stat-value">{card.value}</h2>

            <h4 className="stat-title">{card.title}</h4>

          </div>
        ))}
      </div>

      {/* =========================================================================
          TIMELINE SECTION (RAILWAY & REVOLVER CYLINDER)
      ========================================================================= */}
      <TimelineSection />

      {/* =========================================================================
      ========================================================================= */}
    </section>
  );
}
