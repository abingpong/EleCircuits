import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/blueprint.css";
import "./styles/landing.css";
import "./styles/simulator.css";
import App from "./App";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      // Abaikan jika browser menonaktifkan service worker
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
