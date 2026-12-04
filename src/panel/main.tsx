import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { watchDevtoolsTheme } from "./applyTheme";
import "./styles.css";

watchDevtoolsTheme();

chrome.runtime.onMessage.addListener((message: unknown) => {
  if (!message || typeof message !== "object" || !("type" in message)) return;
  if (message.type !== "apigaze-store-global" || !("value" in message) || typeof message.value !== "string") return;
  try {
    JSON.parse(message.value);
  } catch {
    return;
  }
  chrome.devtools?.inspectedWindow?.eval(`window.temp1 = ${message.value}`);
});

const root = document.getElementById("root");

if (!root) {
  throw new Error("APIGaze panel root element was not found.");
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
