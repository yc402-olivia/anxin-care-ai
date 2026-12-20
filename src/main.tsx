import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CareCompanion } from "../app/CareCompanion";
import "@fontsource-variable/inter";
import "../app/globals.css";
import { PwaSupport } from "../app/pwa/PwaSupport";
import { AppearanceProvider } from "../app/care/Appearance";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppearanceProvider><PwaSupport /><CareCompanion /></AppearanceProvider>
  </StrictMode>,
);
