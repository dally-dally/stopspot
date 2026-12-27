import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { loadVbbStops } from "./lib/vbbStops";

// Load the stops at startup, so that the first search has results immediately.
loadVbbStops().catch(() => {});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
