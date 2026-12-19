import { parseRequestBody, type HarPostDataLike } from "./bodies.ts";
import type { ApiTransaction, ResourceType } from "./types.ts";

export interface HarNameValue {
  name: string;
  value: string;
}

export interface HarEntryLike {
  _resourceType?: string | null;
  startedDateTime?: string;
  time?: number;
  request: {
    method: string;
    url: string;
    headers?: HarNameValue[];
    queryString?: HarNameValue[];
    postData?: HarPostDataLike;
    bodySize?: number;
  };
  response: {
    status: number;
    statusText?: string;
    _error?: string;
    headers?: HarNameValue[];
    bodySize?: number;
    content?: {
      size?: number;
      mimeType?: string;
    };
  };
}

const RESOURCE_TYPES: ResourceType[] = [
  "document",
  "stylesheet",
  "image",
  "media",
  "font",
  "script",
  "texttrack",
  "xhr",
  "fetch",
  "prefetch",
  "eventsource",
  "websocket",
  "manifest",
  "signed-exchange",
  "ping",
  "csp-report",
  "preflight",
  "wasm",
  "other",
];

export function resourceTypeOf(entry: HarEntryLike): ResourceType {
  const type = entry._resourceType;
  return type && RESOURCE_TYPES.includes(type as ResourceType) ? (type as ResourceType) : "other";
}

export function webRequestResourceType(type: string): ResourceType {
  if (type === "xmlhttprequest") return "fetch";
  if (type === "main_frame" || type === "sub_frame") return "document";
  if (type === "csp_report") return "csp-report";
  return RESOURCE_TYPES.includes(type as ResourceType) ? (type as ResourceType) : "other";
}

export function headersFromHar(
  headers: HarNameValue[] | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const header of headers ?? []) {
    const existing = out[header.name];
    out[header.name] = existing ? `${existing}, ${header.value}` : header.value;
  }
  return out;
}

export function queryFromHar(
  queryString: HarNameValue[] | undefined,
): Record<string, string | string[]> | undefined {
  if (!queryString?.length) return undefined;

  const out: Record<string, string | string[]> = {};
  for (const param of queryString) {
    const existing = out[param.name];
    if (existing === undefined) {
      out[param.name] = param.value;
    } else if (Array.isArray(existing)) {
      existing.push(param.value);
    } else {
      out[param.name] = [existing, param.value];
    }
  }
  return out;
}

export function pathFromUrl(url: string): string {
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
}

export function queryStringFromUrl(url: string): string {
  try {
    return new URL(url).search;
  } catch {
    const idx = url.indexOf("?");
    return idx >= 0 ? url.slice(idx) : "";
  }
}

/** Directory prefix (with trailing slash) and final segment, for the narrow name column. */
export function pathParts(path: string): { dir: string; name: string } {
  const end = path.endsWith("/") ? path.length - 1 : path.length;
  const slash = path.lastIndexOf("/", end - 1);
  if (slash < 0) return { dir: "", name: path };
  const name = path.slice(slash + 1);
  if (!name) return { dir: "", name: path };
  return { dir: path.slice(0, slash + 1), name };
}

export function hostFromUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

export function toApiTransaction(entry: HarEntryLike, id: string): ApiTransaction {
  const startedAt = entry.startedDateTime
    ? Date.parse(entry.startedDateTime)
    : Date.now();
  const requestHeaders = headersFromHar(entry.request.headers);
  const responseHeaders = headersFromHar(entry.response.headers);
  const requestBody = parseRequestBody(
    entry.request.postData,
    requestHeaders,
    entry.request.bodySize,
  );

  const size = entry.response.content?.size ?? entry.response.bodySize;

  return {
    id,
    path: pathFromUrl(entry.request.url),
    host: hostFromUrl(entry.request.url),
    resourceType: resourceTypeOf(entry),
    request: {
      url: entry.request.url,
      method: entry.request.method,
      headers: requestHeaders,
      query: queryFromHar(entry.request.queryString),
      ...requestBody,
    },
    response: {
      status: entry.response.status,
      statusText: entry.response.statusText,
      ...(entry.response._error ? { error: entry.response._error } : {}),
      headers: responseHeaders,
      contentType:
        entry.response.content?.mimeType ||
        Object.entries(responseHeaders).find(
          ([name]) => name.toLowerCase() === "content-type",
        )?.[1],
      ...(typeof size === "number" && size > 0 ? { size } : {}),
    },
    timing: {
      startedAt: Number.isFinite(startedAt) ? startedAt : Date.now(),
      duration: typeof entry.time === "number" ? entry.time : undefined,
    },
  };
}

export function isErrorStatus(status: number, pending = false): boolean {
  if (pending) return false;
  return status === 0 || status >= 400;
}

export function formatStatus(status: number, error?: string, pending = false): string {
  if (pending) return "pending";
  if (status !== 0) return String(status);
  if (error === "net::ERR_ABORTED") return "canceled";
  if (error?.startsWith("net::ERR_BLOCKED_")) return "blocked";
  return "failed";
}

export function statusTone(
  status: number,
  pending = false,
): "success" | "redirect" | "client" | "server" | "other" {
  if (pending) return "other";
  if (status === 0 || status >= 500) return "server";
  if (status >= 200 && status < 300) return "success";
  if (status >= 300 && status < 400) return "redirect";
  if (status >= 400 && status < 500) return "client";
  return "other";
}

export function formatDuration(duration?: number): string {
  if (duration === undefined) return "—";
  return `${Math.round(duration)}ms`;
}

export function formatTime(timestamp?: number): string {
  if (timestamp === undefined || !Number.isFinite(timestamp)) return "—";
  return new Date(timestamp).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
  });
}

export function formatBytes(size?: number): string {
  if (size === undefined || size < 0) return "—";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(size < 10 * 1024 ? 1 : 0)} kB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
