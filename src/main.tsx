import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/blueprint.css";
import "./styles/landing.css";
import "./styles/simulator.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
