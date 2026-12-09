import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API runs on :4000; proxy it so the browser sees one origin (cookies just work).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:4000",
      "/socket.io": { target: "http://localhost:4000", ws: true },
    },
  },
});
