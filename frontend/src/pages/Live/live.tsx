import { Route, Routes, useResolvedPath } from "react-router-dom";
import AdminScorerPage from "./AdminScorerPage";
import MatchPage from "./MatchPage";
import SchedulePage from "./SchedulePage";
import SportPage from "./SportPage";

export default function Live() {
    const resolved = useResolvedPath("");
    const basePath =
        resolved.pathname === "/" ? "" : resolved.pathname.replace(/\/$/, "");

    return (
        <Routes>
            <Route path="/" element={<SchedulePage basePath={basePath} />} />
            <Route path="/sport/:sport" element={<SportPage basePath={basePath} />} />
            <Route path="/match/:id" element={<MatchPage basePath={basePath} />} />
            <Route path="/admin" element={<AdminScorerPage basePath={basePath} />} />
        </Routes>
    );
}