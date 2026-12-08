import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { isTauriRuntime } from "./engine";
import "./index.css";

// The browser build frames the app on a backdrop when the viewport is larger
// than the app; the desktop window is sized to the app itself.
if (!isTauriRuntime()) document.documentElement.classList.add("web");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
