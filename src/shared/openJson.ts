const PREFIX = "json-tab:";

async function tabInsertIndex(): Promise<{ index?: number; windowId?: number }> {
  try {
    const inspectedId = chrome.devtools?.inspectedWindow?.tabId;
    if (typeof inspectedId === "number") {
      const tab = await chrome.tabs.get(inspectedId);
      return { index: tab.index + 1, windowId: tab.windowId };
    }
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (active?.index !== undefined) {
      return { index: active.index + 1, windowId: active.windowId };
    }
  } catch {
    /* fall through — open at end of window */
  }
  return {};
}

export async function openJsonTab(value: unknown, raw?: string, search?: string): Promise<boolean> {
  const id = crypto.randomUUID();
  try {
    await chrome.storage.session.set({ [PREFIX + id]: { value, raw, search } });
    const place = await tabInsertIndex();
    await chrome.tabs.create({
      url: chrome.runtime.getURL(`src/viewer/index.html?id=${encodeURIComponent(id)}`),
      ...place,
    });
    return true;
  } catch {
    return false;
  }
}

export async function readJsonTab(
  id: string,
): Promise<{ value: unknown; raw?: string; search?: string } | undefined> {
  const key = PREFIX + id;
  const stored = await chrome.storage.session.get(key);
  const entry = stored[key] as { value?: unknown; raw?: string; search?: string } | undefined;
  if (!entry || !("value" in entry)) return undefined;
  return { value: entry.value, raw: entry.raw, search: entry.search };
}
