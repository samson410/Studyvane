import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The API is reached through /api on the same address, so the login cookie stays same-site.
// On Vercel the same idea is done with a rewrite from /api to the backend.
const api = { "/api": { target: process.env.VITE_API_PROXY ?? "http://localhost:4000", changeOrigin: false } };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: api },
  preview: { proxy: api },
});
