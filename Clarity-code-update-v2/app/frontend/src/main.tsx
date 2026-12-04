import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/index.css";
import "./styles-b/index.css";
import "./styles-c/index.css";

// Three visual designs share one markup. Design C is the default on screen; print always uses design A's sheet.
// ?design=a or ?design=b switches (add &theme=light for design B's light theme); ?design=c switches back.
// The choice is remembered on this device.
function remembered(key: string, allowed: string[]): string | null {
  const asked = new URLSearchParams(window.location.search).get(key);
  const valid = asked !== null && allowed.includes(asked) ? asked : null;
  try {
    if (valid) window.localStorage.setItem("clarity-" + key, valid);
    return valid ?? window.localStorage.getItem("clarity-" + key);
  } catch {
    return valid;
  }
}
const design = remembered("design", ["a", "b", "c"]) ?? "c";
if (design === "b" || design === "c")
  document.documentElement.dataset.design = design;
if (remembered("theme", ["dark", "light"]) === "light")
  document.documentElement.dataset.theme = "light";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
