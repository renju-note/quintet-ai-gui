import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { isTauriRuntime } from "./engine";
import "./index.css";
import { registerServiceWorker } from "./pwa";

// The browser build frames the app on a backdrop when the viewport is larger
// than the app; the desktop window is sized to the app itself.
// It is also the one that runs as a PWA: the desktop app needs no service
// worker.
if (!isTauriRuntime()) {
  document.documentElement.classList.add("web");
  registerServiceWorker();
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
