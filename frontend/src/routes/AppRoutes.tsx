import { lazy, Suspense } from "react";
import { Routes, Route } from "react-router-dom";

import Navbar from "../components/navbar/Navbar";
import Footer from "../components/Footer";

import Home from "../pages/Home/home";
import Legacy from "../pages/Legacy/legacy";
import Sports from "../pages/Sports/sports";
import Gallery from "../pages/Gallery/gallery";
import Team from "../pages/Team/team";
import Sponsors from "../pages/Sponsors/sponsors";
const Live = lazy(() => import("../pages/Live/live"));

export default function AppRoutes() {
    return (
        <div className="relative isolate min-h-screen flex flex-col justify-between">
            <Navbar />

            <main className="site-content-layer flex-grow">
                <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/legacy" element={<Legacy />} />
                    <Route path="/sports" element={<Sports />} />
                    <Route path="/gallery" element={<Gallery />} />
                    <Route path="/team" element={<Team />} />
                    <Route path="/sponsors" element={<Sponsors />} />
                    <Route path="/live/*" element={<Suspense fallback={<p role="status" className="pt-32 text-center text-amber-100">Loading live sports...</p>}><Live /></Suspense>} />
                </Routes>
            </main>

            <Footer />
        </div>
    );
}