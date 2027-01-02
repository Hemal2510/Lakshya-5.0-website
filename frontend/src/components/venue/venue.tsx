import { motion } from "framer-motion";
import { Compass, MapPin, ExternalLink } from "lucide-react";
import "./venue.css";

export default function Venue() {
  return (
    <section className="western-venue-poster-section relative">
      {/* Sunkissed Canyon Glow */}
      <div className="venue-desert-glow" />

      <div className="western-venue-container">
        <motion.a
          href="https://www.google.com/maps/place/IIT+Indore+Indoor+Sports+Complex/@22.5297809,75.916784,17.13z/data=!4m14!1m7!3m6!1s0x3962efc88fd7f1ed:0xd6e41cc6370ff6e1!2sIIT+Indore+Indoor+Sports+Complex!8m2!3d22.5298317!4d75.9194996!16s%2Fg%2F11f3rbw343!3m5!1s0x3962efc88fd7f1ed:0xd6e41cc6370ff6e1!8m2!3d22.5298317!4d75.9194996!16s%2Fg%2F11f3rbw343?entry=ttu"
          target="_blank"
          rel="noopener noreferrer"
          initial={{ opacity: 0, y: 25 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          viewport={{ once: true }}
          className="western-trailhead-card group"
        >
          {/* Top Corner Rivets */}
          <span className="trailhead-rivet tl" />
          <span className="trailhead-rivet tr" />
          <span className="trailhead-rivet bl" />
          <span className="trailhead-rivet br" />
          
{/* Western wanted-poster heading */}
<div className="trailhead-poster-heading">
  <span className="trailhead-wanted-title">LOCATION</span>
  <span className="trailhead-wanted-subtitle">
    OFFICIAL FRONTIER GROUNDS · LAKSHYA 5.0
  </span>
  <div className="trailhead-poster-ornament" aria-hidden="true">
    <span />
    <b>✦</b>
    <span />
  </div>
</div>

          {/* Left: Venue Information */}
          <div className="trailhead-left">
            <div className="trailhead-tag">
              <MapPin className="w-3.5 h-3.5 text-[#f5b041]" />
              <span>OFFICIAL PROVING GROUNDS · IIT INDORE</span>
            </div>

            <h2 className="trailhead-title">
              <span>IIT INDORE</span> INDOOR SPORTS COMPLEX
            </h2>

            <p className="trailhead-address">
              Simrol, Khandwa Road · Indore, Madhya Pradesh 453552
            </p>

            <p className="trailhead-desc">
              Where athletes from across the nation converge on the frontier grounds.
            </p>
          </div>

          {/* Right: Coordinates & Launch Action */}
          <div className="trailhead-right">
            
<div className="trailhead-coords-strip">
  <div className="trailhead-coord-box">
    <span className="t-coord-label">LATITUDE</span>
    <strong className="t-coord-val">22.5298° N</strong>
  </div>

  <div className="trailhead-coord-box">
    <span className="t-coord-label">LONGITUDE</span>
    <strong className="t-coord-val">75.9195° E</strong>
  </div>

  <div className="trailhead-coord-box">
    <span className="t-coord-label">ELEVATION</span>
    <strong className="t-coord-val">560 M</strong>
  </div>
</div>


            {/* Launch Map Button */}
            <div className="trailhead-map-btn">
              <Compass className="w-4 h-4 text-[#f5b041] group-hover:rotate-45 transition-transform duration-300" />
              <span>OPEN IN GOOGLE MAPS</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#f5b041] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </div>
          </div>
        </motion.a>
      </div>
    </section>
  );
}


