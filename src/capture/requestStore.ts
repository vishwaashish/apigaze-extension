import { MAX_REQUESTS } from "../shared/constants.ts";
import type { ApiTransaction, InspectorSnapshot } from "../shared/types.ts";

export function createRequestStore(max = MAX_REQUESTS) {
  let items: ApiTransaction[] = [];
  let paused = false;
  const listeners = new Set<(snapshot: InspectorSnapshot) => void>();

  function snapshot(): InspectorSnapshot {
    return { items, paused };
  }

  function notify() {
    const next = snapshot();
    for (const listener of listeners) listener(next);
  }

  return {
    add(item: ApiTransaction) {
      if (paused) return;
      items = items.length >= max ? [...items.slice(1), item] : [...items, item];
      notify();
    },
    addPending(item: ApiTransaction) {
      if (paused) return;
      if (items.some((existing) => existing.id === item.id)) return;
      items = items.length >= max ? [...items.slice(1), item] : [...items, item];
      notify();
    },
    completePending(id: string, status: number, endedAt: number) {
      const index = items.findIndex((existing) => existing.id === id && existing.pending);
      if (index < 0) return;
      const current = items[index];
      const startedAt = current.timing?.startedAt ?? endedAt;
      const updated: ApiTransaction = {
        ...current,
        pending: false,
        response: {
          ...current.response,
          status,
          bodyUnavailable: true,
        },
        timing: {
          startedAt,
          duration: Math.max(0, endedAt - startedAt),
        },
      };
      items = items.map((existing, i) => (i === index ? updated : existing));
      notify();
    },
    failPending(id: string, error: string, endedAt: number) {
      const index = items.findIndex((existing) => existing.id === id && existing.pending);
      if (index < 0) return;
      const current = items[index];
      const startedAt = current.timing?.startedAt ?? endedAt;
      const updated: ApiTransaction = {
        ...current,
        pending: false,
        response: {
          ...current.response,
          status: 0,
          error,
          bodyUnavailable: true,
        },
        timing: {
          startedAt,
          duration: Math.max(0, endedAt - startedAt),
        },
      };
      items = items.map((existing, i) => (i === index ? updated : existing));
      notify();
    },
    resolveFinished(item: ApiTransaction) {
      if (paused) return;
      const match = (existing: ApiTransaction) =>
        existing.request.method === item.request.method &&
        existing.request.url === item.request.url;
      let index = items.findIndex((existing) => existing.pending && match(existing));
      if (index < 0 && item.response.status === 0) {
        index = items.findIndex(
          (existing) =>
            existing.id.startsWith("wr-") &&
            existing.response.status === 0 &&
            match(existing),
        );
      }
      if (index >= 0) {
        const preservedId = items[index].id;
        items = items.map((existing, i) =>
          i === index ? { ...item, id: preservedId, pending: false } : existing,
        );
      } else {
        items = items.length >= max ? [...items.slice(1), item] : [...items, item];
      }
      notify();
    },
    getSnapshot: snapshot,
    isPaused() {
      return paused;
    },
    setPaused(next: boolean) {
      if (paused === next) return;
      paused = next;
      notify();
    },
    clear() {
      items = [];
      notify();
    },
    subscribe(listener: (snapshot: InspectorSnapshot) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type RequestStore = ReturnType<typeof createRequestStore>;
