import React from "react";
import ReactDOM from "react-dom/client";
// Interface: IBM Plex Sans and Mono. Display and reading: EB Garamond (see docs/DESIGN.md).
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/400-italic.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/eb-garamond/400.css";
import "@fontsource/eb-garamond/400-italic.css";
import "@fontsource/eb-garamond/500.css";
import "./styles/tokens.css";
import "./styles/index.css";
import App from "./App";
import { apply, readPref, resolve } from "./lib/theme";
import { hydrateLibraryStorage } from "./lib/libraryStorage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { locale } from "./lib/i18n";

document.documentElement.lang = locale();

// Apply the theme before the first frame so night mode never flashes white.
apply(resolve(readPref(), typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches));

// Saved searches and run history live in the library on desktop; load them
// first (a failure only means they are session-only for this run).
void hydrateLibraryStorage().catch(() => {}).finally(() => ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
));
