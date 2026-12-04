import { useEffect, useState } from "react";

export function useStorageFlag(key: string, fallback: boolean) {
  const [value, setValue] = useState(fallback);

  useEffect(() => {
    if (!chrome.storage?.local) return;
    void chrome.storage.local.get({ [key]: fallback }, (result) => {
      if (chrome.runtime?.lastError) return;
      setValue(fallback ? result[key] !== false : result[key] === true);
    });
  }, [key, fallback]);

  function update(next: boolean) {
    setValue(next);
    void chrome.storage?.local.set({ [key]: next });
  }

  return [value, update] as const;
}

const storedStrings = new Map<string, string>();

export function useStoredString<T extends string>(key: string, allowed: readonly T[], fallback: T) {
  const [value, setValue] = useState<T>(() => {
    const cached = storedStrings.get(key);
    return cached !== undefined && allowed.includes(cached as T) ? (cached as T) : fallback;
  });

  useEffect(() => {
    if (!chrome.storage?.local) return;
    void chrome.storage.local.get(key, (result) => {
      if (chrome.runtime?.lastError) return;
      const stored = result[key];
      if (typeof stored === "string" && allowed.includes(stored as T)) {
        storedStrings.set(key, stored);
        setValue(stored as T);
      }
    });
  }, [key, fallback, allowed]);

  function update(next: T) {
    storedStrings.set(key, next);
    setValue(next);
    void chrome.storage?.local.set({ [key]: next });
  }

  return [value, update] as const;
}
