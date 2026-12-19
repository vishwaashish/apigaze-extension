import { formatStatus, isErrorStatus } from "./har.ts";
import type {
  ApiTransaction,
  MethodFilter,
  ResourceType,
  SearchScope,
  SortDir,
  SortKey,
  StatusFilter,
  TypeFilter,
} from "./types.ts";

const TYPE_GROUPS: Record<Exclude<TypeFilter, "other">, readonly ResourceType[]> = {
  fetch: ["fetch"],
  xhr: ["xhr"],
  doc: ["document"],
  css: ["stylesheet"],
  js: ["script"],
  font: ["font"],
  img: ["image"],
  media: ["media"],
  manifest: ["manifest"],
  ws: ["websocket", "eventsource"],
  wasm: ["wasm"],
};

const GROUPED_TYPES = new Set<ResourceType>(Object.values(TYPE_GROUPS).flat());

function bodyHaystack(value?: unknown, raw?: string): string {
  if (raw) return raw;
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

// ponytail: one lowercased copy per captured transaction. Dropped when the transaction is. Upgrade path: skip the copy until search is used.
const bodyTextCache = new WeakMap<ApiTransaction, { request: string; response: string }>();

function bodyText(item: ApiTransaction) {
  const cached = bodyTextCache.get(item);
  if (cached) return cached;
  const text = {
    request: bodyHaystack(item.request.body, item.request.bodyRaw).toLowerCase(),
    response: bodyHaystack(item.response.body, item.response.bodyRaw).toLowerCase(),
  };
  bodyTextCache.set(item, text);
  return text;
}

function headersText(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([name, value]) => `${name}: ${value}`)
    .join("\n")
    .toLowerCase();
}

function matchesUrl(item: ApiTransaction, q: string): boolean {
  return (
    item.request.url.toLowerCase().includes(q) ||
    item.path.toLowerCase().includes(q) ||
    item.host.toLowerCase().includes(q) ||
    item.request.method.toLowerCase().includes(q) ||
    formatStatus(item.response.status, item.response.error, item.pending).includes(q) ||
    (item.response.error?.toLowerCase().includes(q) ?? false)
  );
}

export function matchesSearch(
  item: ApiTransaction,
  search: string,
  scope: SearchScope = "all",
): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  if (scope === "url") return matchesUrl(item, q);
  if (scope === "headers") {
    return headersText(item.request.headers).includes(q) || headersText(item.response.headers).includes(q);
  }
  const bodies = bodyText(item);
  if (scope === "request") return bodies.request.includes(q);
  if (scope === "response") return bodies.response.includes(q);
  return (
    matchesUrl(item, q) ||
    headersText(item.request.headers).includes(q) ||
    headersText(item.response.headers).includes(q) ||
    bodies.request.includes(q) ||
    bodies.response.includes(q)
  );
}

export function countMatches(text: string, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q || !text) return 0;
  const lower = text.toLowerCase();
  let count = 0;
  let from = 0;
  while (from < lower.length) {
    const at = lower.indexOf(q, from);
    if (at < 0) break;
    count += 1;
    from = at + q.length;
  }
  return count;
}

export function valueContains(value: unknown, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value).toLowerCase().includes(q);
  }
  if (Array.isArray(value)) return value.some((entry) => valueContains(entry, q));
  return Object.entries(value).some(
    ([key, entry]) => key.toLowerCase().includes(q) || valueContains(entry, q),
  );
}

export function highlightParts(
  text: string,
  query: string,
): { text: string; hit: boolean }[] {
  const q = query.trim().toLowerCase();
  if (!q || !text) return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const parts: { text: string; hit: boolean }[] = [];
  let from = 0;
  while (from < text.length) {
    const at = lower.indexOf(q, from);
    if (at < 0) {
      parts.push({ text: text.slice(from), hit: false });
      break;
    }
    if (at > from) parts.push({ text: text.slice(from, at), hit: false });
    parts.push({ text: text.slice(at, at + q.length), hit: true });
    from = at + q.length;
  }
  return parts;
}

function statusClass(status: number, pending = false): StatusFilter | null {
  if (pending) return null;
  if (status === 0) return "failed";
  if (status >= 200 && status < 300) return "2xx";
  if (status >= 300 && status < 400) return "3xx";
  if (status >= 400 && status < 500) return "4xx";
  if (status >= 500) return "5xx";
  return null;
}

export function matchesType(item: ApiTransaction, types: readonly TypeFilter[]): boolean {
  if (types.length === 0) return true;
  return types.some((type) =>
    type === "other"
      ? !GROUPED_TYPES.has(item.resourceType)
      : TYPE_GROUPS[type].includes(item.resourceType),
  );
}

export function matchesFilters(
  item: ApiTransaction,
  search: string,
  types: readonly TypeFilter[],
  statuses: StatusFilter[],
  methods: MethodFilter[],
  domain = "",
  errorsOnly = false,
  scope: SearchScope = "all",
): boolean {
  if (!matchesSearch(item, search, scope)) return false;
  if (!matchesType(item, types)) return false;
  if (domain && item.host !== domain) return false;
  if (methods.length && !methods.includes(item.request.method.toUpperCase() as MethodFilter)) {
    return false;
  }
  if (errorsOnly) {
    if (!isErrorStatus(item.response.status, item.pending)) return false;
  } else if (statuses.length) {
    const bucket = statusClass(item.response.status, item.pending);
    if (!bucket || !statuses.includes(bucket)) return false;
  }
  return true;
}

function sortValue(item: ApiTransaction, key: SortKey): number | string {
  if (key === "time") return item.timing?.startedAt ?? 0;
  if (key === "method") return item.request.method;
  if (key === "path") return item.path;
  if (key === "type") return item.resourceType;
  if (key === "status") return item.response.status;
  if (key === "size") return item.response.size ?? -1;
  return item.timing?.duration ?? -1;
}

export function sortTransactions(
  items: ApiTransaction[],
  key: SortKey,
  dir: SortDir,
): ApiTransaction[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    const left = sortValue(a, key);
    const right = sortValue(b, key);
    if (left < right) return -sign;
    if (left > right) return sign;
    return 0;
  });
}
