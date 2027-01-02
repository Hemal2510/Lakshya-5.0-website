import { lazy, Suspense, useRef, useState } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { createPortal } from "react-dom";

import Navbar from "../components/navbar/Navbar";
import Footer from "../components/Footer";
import IntroVideoOverlay from "../components/transitions/IntroVideoOverlay";

import { INTRO_SEEN_KEY, MUTE_KEY, readPreference, savePreference } from "../components/transitions/preferences";

import Home from "../pages/Home/home";
const Legacy = lazy(() => import("../pages/Legacy/legacy"));
const Sports = lazy(() => import("../pages/Sports/sports"));
const Gallery = lazy(() => import("../pages/Gallery/gallery"));
const Team = lazy(() => import("../pages/Team/team"));
const Sponsors = lazy(() => import("../pages/Sponsors/sponsors"));
const Live = lazy(() => import("../pages/Live/live"));

const MOBILE_INTRO_BYPASS = "(max-width: 760px), (hover: none) and (pointer: coarse)";

export default function AppRoutes() {
    const location = useLocation();
    const [showIntro, setShowIntro] = useState(() =>
        location.pathname === "/" &&
        !window.matchMedia(MOBILE_INTRO_BYPASS).matches &&
        !readPreference(INTRO_SEEN_KEY)
    );
    const [muted, setMuted] = useState(() => readPreference(MUTE_KEY));
    const siteMain = useRef<HTMLElement>(null);
    const hideFooter = ["/live"].includes(location.pathname);

    return (
        <>
            {showIntro && (
                <IntroVideoOverlay muted={muted} toggleMute={() => {
                    savePreference(MUTE_KEY, !muted);
                    setMuted(!muted);
                }} onComplete={() => {
                    savePreference(INTRO_SEEN_KEY, true);
                    setShowIntro(false);
                    requestAnimationFrame(() => siteMain.current?.focus({ preventScroll: true }));
                }} />
            )}
            <div className="relative isolate min-h-screen flex flex-col justify-between" inert={showIntro}>
                {!showIntro && createPortal(<Navbar />, document.body)}

                <main ref={siteMain} tabIndex={-1} className="site-content-layer flex-grow">
                    <Suspense fallback={null}>
                        <Routes>
                            <Route path="/" element={<Home />} />
                            <Route path="/legacy" element={<Legacy />} />
                            <Route path="/sports" element={<Sports />} />
                            <Route path="/gallery" element={<Gallery />} />
                            <Route path="/team" element={<Team />} />
                            <Route path="/sponsors" element={<Sponsors />} />
                            <Route path="/live" element={<Live />} />
                        </Routes>
                    </Suspense>
                </main>

                {!hideFooter && <Footer />}
            </div>
        </>
    );
}
