import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";

import App from "./App";
import NavigationScroll from "./components/ui/NavigationScroll";
import "./index.css";


ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
        <BrowserRouter>
            <NavigationScroll />
            <App />

        </BrowserRouter>
    </React.StrictMode>
);