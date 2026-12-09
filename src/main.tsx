import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { applyTheme, useSettings } from "@/lib/settings";
import "./globals.css";

function Themed() {
  applyTheme(useSettings().theme);
  return <App />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Themed />
  </StrictMode>,
);
