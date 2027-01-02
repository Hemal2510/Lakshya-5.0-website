import { forwardRef } from "react";
import "./SaloonDoorTransition.css";

const images = "/images/transitions";

const SaloonScene = forwardRef<HTMLDivElement>(function SaloonScene(_, ref) {
  return (
    <div ref={ref} className="lk-saloon-world" aria-hidden="true">
      <picture>
        <source media="(max-aspect-ratio: 3/4)" srcSet={images + "/saloon-frame-mobile.webp"} />
        <img className="lk-saloon-frame" src={images + "/saloon-frame.webp"} alt="" draggable={false} />
      </picture>
      <div className="lk-saloon-slot">
        <div className="lk-saloon-leaf lk-saloon-leaf--left">
          <img src={images + "/saloon-door.webp"} alt="" draggable={false} />
        </div>
        <div className="lk-saloon-leaf lk-saloon-leaf--right">
          <img src={images + "/saloon-door.webp"} alt="" draggable={false} />
        </div>
      </div>
    </div>
  );
});

export default SaloonScene;
