import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { loadVbbStops } from "./lib/vbbStops";

// Haltestellen schon beim Start laden, damit die erste Suche sofort Ergebnisse hat.
loadVbbStops().catch(() => {});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
