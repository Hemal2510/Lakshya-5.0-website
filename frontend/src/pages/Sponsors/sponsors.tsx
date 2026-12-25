import { useEffect, useState } from "react";
import sponsorsFrontierBg from "../../assets/sponsors-frontier-bg.jpg";
import "./sponsors.css";

/* ============================================================
   LAKSHYA 5.0 - OUR PAST SPONSORS & PARTNERS
   ────────────────────────────────────────────────────────────
   • Clean, minimal Western Hero: "OUR PAST SPONSORS"
   • All past sponsors treated with equal prominence in a unified grid
   • Western corner-notched cards with high-prominence logo badges
   ============================================================ */

export type Sponsor = {
  name: string;
  role: string;
  logo: string;
  website?: string;
  description?: string;
};

/* ── Unified Past Sponsors Roster (All Treated Equally) ── */
const ALL_PAST_SPONSORS: Sponsor[] = [
  {
    name: "Plum BodyLovin'",
    role: "TITLE SPONSOR",
    logo: "/images/sponsors/sponsor_title.jpg",
    website: "https://plumgoodness.com/",
  },
  {
    name: "ICICI Bank",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_14.jpg",
    website: "https://www.icicibank.com/",
  },
  {
    name: "RED BULL",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_9.jpg",
    website: "https://www.redbull.com/in-en",
  },
  {
    name: "Campa Sure",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_5.jpg",
  },
  {
    name: "Pepero",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_10.jpg",
  },
  {
    name: "ConfirmTkt",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_3.jpg",
    website: "https://www.confirmtkt.com/",
  },
  {
    name: "Doon Merchandise",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_4.jpg",
  },
  {
    name: "Döner & Gyros",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_13.jpg",
  },
  {
    name: "Beanzy",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_2.png",
  },
  {
    name: "Circuit One",
    role: "ASSOCIATE SPONSOR",
    logo: "/images/sponsors/sponsor_8.jpg",
  },
];

export default function SponsorsPage() {
  const [revealReady, setRevealReady] = useState(false);

  useEffect(() => {
    setRevealReady(true);
    const elements = document.querySelectorAll<HTMLElement>(".sponsors-page .sp-reveal");

    if (!("IntersectionObserver" in window)) {
      elements.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -30px 0px" }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <main className={`sponsors-page${revealReady ? " is-reveal-ready" : ""}`}>
      {/* =========================================================================
          1. CINEMATIC CANYON HORIZON BACKDROP & ATMOSPHERE
      ========================================================================= */}
      <div className="lk-sponsors-scene" aria-hidden="true">
        <img
          src={sponsorsFrontierBg}
          alt="Western Frontier Horizon"
          className="lk-sponsors-scene-image"
        />
      </div>

      <div className="lk-sponsors-atmosphere" aria-hidden="true">
        <div className="lk-sponsors-light-sweep" />
        <div className="lk-sponsors-dust" style={{ top: "20%", left: "15%", animationDelay: "0s" }} />
        <div className="lk-sponsors-dust" style={{ top: "35%", left: "80%", animationDelay: "3s" }} />
        <div className="lk-sponsors-dust" style={{ top: "55%", left: "22%", animationDelay: "6s" }} />
        <div className="lk-sponsors-dust" style={{ top: "75%", left: "72%", animationDelay: "1.5s" }} />
      </div>

      <div className="lk-sponsors-grain" aria-hidden="true" />

      {/* =========================================================================
          2. CLEAN MINIMAL HERO SECTION
      ========================================================================= */}
      <section className="sp-hero">
        <div className="sp-hero-inner sp-reveal">
          <div className="sp-hero-ribbon">
            <span>★ LAKSHYA 5.0 ALLIES ★</span>
          </div>

          <h1 className="sp-hero-title">OUR PAST SPONSORS</h1>

          <div className="sp-divider">
            <span className="sp-divider-line" />
            <span className="sp-divider-star">✥</span>
            <span className="sp-divider-line right" />
          </div>

          <p className="sp-hero-subtitle">
            Honoring the esteemed brands and stalwart partners who powered the glory of Lakshya.
          </p>
        </div>
      </section>

      {/* =========================================================================
          3. UNIFIED PAST SPONSORS GRID (ALL TREATED EQUALLY)
      ========================================================================= */}
      <section className="sp-associate-section">
        <div className="sp-grid">
          {ALL_PAST_SPONSORS.map((sponsor, index) => {
            const cardContent = (
              <>
                {/* 4 Engraved Corner Notches */}
                <span className="sp-corner sp-corner--tl" aria-hidden="true" />
                <span className="sp-corner sp-corner--tr" aria-hidden="true" />
                <span className="sp-corner sp-corner--bl" aria-hidden="true" />
                <span className="sp-corner sp-corner--br" aria-hidden="true" />


                <div className="sp-card-logo-wrap">
                  <img
                    src={sponsor.logo}
                    alt=""
                    className="sp-card-logo-img"
                    loading="lazy"
                  />
                </div>

                <div className="sp-card-divider" aria-hidden="true" />

                {/* Role & Name */}
                <div className="sp-card-info">
                  <span className="sp-card-role">{sponsor.role}</span>
                  <h4 className="sp-card-name">{sponsor.name}</h4>
                </div>

                {sponsor.website && (
                  <span className="sp-card-hover-visit">
                    VISIT <span>↗</span>
                  </span>
                )}
              </>
            );

            return sponsor.website ? (
              <a
                key={sponsor.name + index}
                href={sponsor.website}
                target="_blank"
                rel="noreferrer"
                className="sp-card sp-reveal"
                style={{ animationDelay: `${index * 35}ms` }}
              >
                {cardContent}
              </a>
            ) : (
              <div
                key={sponsor.name + index}
                className="sp-card sp-reveal"
                style={{ animationDelay: `${index * 35}ms` }}
              >
                {cardContent}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
