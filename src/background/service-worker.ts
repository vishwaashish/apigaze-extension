import {
  DEVTOOLS_PORT_NAME,
  MASK_SETTING_KEY,
  PRESERVE_SETTING_KEY,
  type WebRequestEvent,
} from "../shared/types";

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.get([MASK_SETTING_KEY, PRESERVE_SETTING_KEY], (result) => {
    const next: Record<string, boolean> = {};
    if (!(MASK_SETTING_KEY in result)) next[MASK_SETTING_KEY] = true;
    if (!(PRESERVE_SETTING_KEY in result)) next[PRESERVE_SETTING_KEY] = true;
    if (Object.keys(next).length) void chrome.storage.local.set(next);
  });
});

const portsByTab = new Map<number, Set<chrome.runtime.Port>>();

function sendToTab(tabId: number, event: WebRequestEvent) {
  const ports = portsByTab.get(tabId);
  if (!ports) return;
  for (const port of ports) {
    try {
      port.postMessage(event);
    } catch {
      ports.delete(port);
    }
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== DEVTOOLS_PORT_NAME) return;
  let boundTabId: number | null = null;

  port.onMessage.addListener((msg: { type?: string; tabId?: number }) => {
    if (msg?.type !== "init" || typeof msg.tabId !== "number") return;
    boundTabId = msg.tabId;
    let ports = portsByTab.get(boundTabId);
    if (!ports) {
      ports = new Set();
      portsByTab.set(boundTabId, ports);
    }
    ports.add(port);
  });

  port.onDisconnect.addListener(() => {
    if (boundTabId === null) return;
    const ports = portsByTab.get(boundTabId);
    ports?.delete(port);
    if (ports?.size === 0) portsByTab.delete(boundTabId);
  });
});

chrome.webRequest?.onBeforeRequest.addListener(
  (details) => {
    if (details.tabId < 0 || !portsByTab.has(details.tabId)) return undefined;
    sendToTab(details.tabId, {
      type: "requestStarted",
      requestId: details.requestId,
      url: details.url,
      method: details.method,
      resourceType: details.type,
      timeStamp: details.timeStamp,
    });
    return undefined;
  },
  { urls: ["<all_urls>"] },
);

chrome.webRequest?.onCompleted.addListener(
  (details) => {
    if (details.tabId < 0 || !portsByTab.has(details.tabId)) return;
    sendToTab(details.tabId, {
      type: "requestCompleted",
      requestId: details.requestId,
      timeStamp: details.timeStamp,
      statusCode: details.statusCode,
    });
  },
  { urls: ["<all_urls>"] },
);

chrome.webRequest?.onErrorOccurred.addListener(
  (details) => {
    if (details.tabId < 0 || !portsByTab.has(details.tabId)) return;
    sendToTab(details.tabId, {
      type: "requestFailed",
      requestId: details.requestId,
      timeStamp: details.timeStamp,
      error: details.error,
    });
  },
  { urls: ["<all_urls>"] },
);
