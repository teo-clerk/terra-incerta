import "./cesium-base";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
// Inter with its optical-size axis, so headings take the display cut and small text the text cut.
import "@fontsource-variable/inter/opsz.css";
import "./styles/index.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
