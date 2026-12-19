import { captureTransaction } from "../capture/networkMonitor";
import { createRequestStore } from "../capture/requestStore";
import { hostFromUrl, pathFromUrl, webRequestResourceType } from "../shared/har";
import {
  DEVTOOLS_PORT_NAME,
  INSPECTOR_BRIDGE_KEY,
  PRESERVE_SETTING_KEY,
  type InspectorBridge,
  type WebRequestEvent,
} from "../shared/types";

const store = createRequestStore();
let nextId = 1;
let preserve = true;

function connectPendingStream() {
  const tabId = chrome.devtools?.inspectedWindow?.tabId;
  if (typeof tabId !== "number" || !chrome.runtime?.connect) return;
  try {
    const port = chrome.runtime.connect({ name: DEVTOOLS_PORT_NAME });
    port.postMessage({ type: "init", tabId });
    port.onMessage.addListener((event: WebRequestEvent) => {
      if (event.type === "requestStarted") {
        store.addPending({
          id: `wr-${event.requestId}`,
          path: pathFromUrl(event.url),
          host: hostFromUrl(event.url),
          resourceType: webRequestResourceType(event.resourceType),
          pending: true,
          request: {
            url: event.url,
            method: event.method,
            headers: {},
          },
          response: {
            status: 0,
            headers: {},
          },
          timing: {
            startedAt: event.timeStamp,
          },
        });
      } else if (event.type === "requestFailed") {
        store.failPending(`wr-${event.requestId}`, event.error, event.timeStamp);
      } else if (event.type === "requestCompleted") {
        window.setTimeout(() => {
          store.completePending(`wr-${event.requestId}`, event.statusCode, event.timeStamp);
        }, 300);
      }
    });
    port.onDisconnect.addListener(() => {
      window.setTimeout(connectPendingStream, 500);
    });
  } catch {
    // Ignore when extension context is invalidated during reload.
  }
}

connectPendingStream();

if (chrome.storage?.local) {
  chrome.storage.local.get({ [PRESERVE_SETTING_KEY]: true }, (result) => {
    preserve = result[PRESERVE_SETTING_KEY] !== false;
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[PRESERVE_SETTING_KEY]) return;
    preserve = changes[PRESERVE_SETTING_KEY].newValue !== false;
  });
}

chrome.devtools.network.onNavigated.addListener(() => {
  if (!preserve) store.clear();
});

chrome.devtools.network.onRequestFinished.addListener((entry) => {
  if (store.isPaused()) return;
  const id = String(nextId);
  nextId += 1;
  void captureTransaction(entry, id).then((transaction) => {
    if (store.isPaused()) return;
    store.resolveFinished(transaction);
  });
});

chrome.devtools.panels.create(
  "APIGaze",
  "icons/icon-32.png",
  "src/panel/index.html",
  (panel) => {
    panel.onShown.addListener((panelWindow) => {
      const bridge: InspectorBridge = {
        getSnapshot: () => store.getSnapshot(),
        subscribe: (listener) => store.subscribe(listener),
        clear: () => store.clear(),
        setPaused: (paused) => store.setPaused(paused),
      };
      Reflect.set(panelWindow, INSPECTOR_BRIDGE_KEY, bridge);
    });
  },
);
