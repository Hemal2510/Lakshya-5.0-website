import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
    plugins: [
        react(),
        tailwindcss(),
    ],
    server: {
        proxy: {
            "/api": process.env.LIVE_BACKEND_URL || "http://127.0.0.1:5000",
            "/socket.io": { target: process.env.LIVE_BACKEND_URL || "http://127.0.0.1:5000", ws: true },
        },
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "./src"),
        },
    },
});