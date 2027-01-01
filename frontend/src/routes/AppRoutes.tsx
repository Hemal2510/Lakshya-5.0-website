import { lazy, Suspense } from "react";
import { Routes, Route, useLocation } from "react-router-dom";

import Navbar from "../components/navbar/Navbar";
import Footer from "../components/Footer";

import Home from "../pages/Home/home";
const Legacy = lazy(() => import("../pages/Legacy/legacy"));
const Sports = lazy(() => import("../pages/Sports/sports"));
const Gallery = lazy(() => import("../pages/Gallery/gallery"));
const Team = lazy(() => import("../pages/Team/team"));
const Sponsors = lazy(() => import("../pages/Sponsors/sponsors"));
const Live = lazy(() => import("../pages/Live/live"));

export default function AppRoutes() {
    const location = useLocation();
    const hideFooter = ["/live"].includes(location.pathname);

    return (
        <div className="relative isolate min-h-screen flex flex-col justify-between">
            <Navbar />

            <main className="site-content-layer flex-grow">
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
    );
}
