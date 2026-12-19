import { createRequestStore } from "./requestStore.ts";
import {
  parseRequestBody,
  parseResponseText,
  shouldSkipGetContent,
} from "../shared/bodies.ts";
import { MAX_BODY_BYTES } from "../shared/constants.ts";
import { countMatches, highlightParts, matchesFilters, sortTransactions, valueContains } from "../shared/filters.ts";
import {
  formatBodyPiece,
  formatCurl,
  formatEntireApi,
  formatFetch,
  formatUrl,
  jsonPreview,
  toCleanTransaction,
} from "../shared/formatters.ts";
import { formatReplayFetch } from "../shared/replay.ts";
import { formatBytes, formatStatus, formatTime, isErrorStatus, pathParts, queryFromHar, queryStringFromUrl, statusTone, toApiTransaction } from "../shared/har.ts";
import { maskHeaders } from "../shared/mask.ts";
import type { ApiTransaction } from "../shared/types.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const sample: ApiTransaction = {
  id: "1",
  path: "/users",
  host: "api.example.com",
  resourceType: "fetch",
  request: {
    url: "https://api.example.com/users?page=1",
    method: "GET",
    headers: {},
  },
  response: { status: 200, headers: {} },
  timing: { startedAt: 1, duration: 120 },
};

const store = createRequestStore(2);
store.add(sample);
store.add({ ...sample, id: "2" });
store.add({ ...sample, id: "3" });
assert(store.getSnapshot().items.map((item) => item.id).join(",") === "2,3", "store should drop the oldest item");
store.setPaused(true);
store.add({ ...sample, id: "4" });
assert(store.getSnapshot().items.length === 2, "paused store should ignore new items");
assert(store.getSnapshot().paused === true, "paused flag should be set");
store.setPaused(false);
store.clear();
assert(store.getSnapshot().items.length === 0, "clear should empty the store");

const ignored = toApiTransaction(
  {
    _resourceType: "script",
    request: { method: "GET", url: "https://example.com/app.js" },
    response: { status: 200 },
  },
  "x",
);
assert(ignored?.resourceType === "script", "script entries should be captured");

const captured = toApiTransaction(
  {
    _resourceType: "xhr",
    startedDateTime: "2026-01-01T00:00:00.000Z",
    time: 230.4,
    request: {
      method: "POST",
      url: "https://api.example.com/users?page=1&page=2",
      headers: [
        { name: "Accept", value: "application/json" },
        { name: "Content-Type", value: "application/json" },
      ],
      queryString: [
        { name: "page", value: "1" },
        { name: "page", value: "2" },
      ],
      postData: { mimeType: "application/json", text: '{"name":"Ashish"}' },
    },
    response: {
      status: 401,
      statusText: "Unauthorized",
      headers: [{ name: "content-type", value: "application/json" }],
    },
  },
  "9",
);

assert(captured?.path === "/users", "path should come from the URL");
assert(captured?.host === "api.example.com", "host should come from the URL");
assert(captured?.request.headers.Accept === "application/json", "request headers should map");
assert(captured?.request.body && JSON.stringify(captured.request.body) === '{"name":"Ashish"}', "JSON request body should parse");
assert(captured?.response.statusText === "Unauthorized", "status text should map");
assert(
  JSON.stringify(captured?.request.query) === JSON.stringify({ page: ["1", "2"] }),
  "duplicate query keys should become arrays",
);
assert(
  JSON.stringify(queryFromHar([{ name: "q", value: "a" }])) === JSON.stringify({ q: "a" }),
  "single query keys should stay strings",
);

const form = parseRequestBody(
  { mimeType: "application/x-www-form-urlencoded", text: "name=Ashish&age=25" },
  {},
);
assert(
  JSON.stringify(form.body) === JSON.stringify({ name: "Ashish", age: "25" }),
  "form bodies should become objects",
);

const multipart = parseRequestBody(
  {
    mimeType: "multipart/form-data",
    params: [
      { name: "name", value: "Ashish" },
      { name: "file", fileName: "a.png", contentType: "image/png" },
    ],
  },
  {},
);
assert((multipart.body as { name: string }).name === "Ashish", "multipart fields should be kept");

const missing = parseRequestBody(undefined, {}, 128);
assert(missing.bodyUnavailable === true, "missing postData with a body size should be unavailable");

const huge = "x".repeat(MAX_BODY_BYTES + 1);
assert(parseRequestBody({ text: huge }, {}).bodyTruncated === true, "huge request bodies should truncate");
assert(shouldSkipGetContent(MAX_BODY_BYTES + 1) === true, "huge responses should skip getContent");

const jsonResponse = parseResponseText('{"ok":true}', "", "application/json");
assert(JSON.stringify(jsonResponse.body) === '{"ok":true}', "JSON responses should parse");

const binary = parseResponseText("////", "base64", "image/png");
assert(binary.bodyBinary === true, "base64 or binary responses should not be parsed");

const unavailable = parseResponseText("", "", "application/json", 40);
assert(unavailable.bodyUnavailable === true, "empty content with a reported size should be unavailable");

assert(maskHeaders({ Authorization: "Bearer secret", Accept: "json" }, true).Authorization === "****", "sensitive headers should mask");
assert(
  !JSON.stringify(toCleanTransaction(sample)).includes('"id"'),
  "copied JSON should drop internal ids",
);
assert(
  matchesFilters(sample, "users", ["fetch"], ["2xx"], ["GET"]) === true,
  "search and filters should match the sample",
);
assert(
  matchesFilters(sample, "orders", [], [], []) === false,
  "search should reject unrelated paths",
);
assert(
  highlightParts("/api/v1/users", "USERS").map((part) => `${part.hit ? "*" : ""}${part.text}`).join("|") ===
    "/api/v1/|*users",
  "highlightParts should mark case-insensitive matches",
);
assert(
  highlightParts("users", "  ").every((part) => !part.hit),
  "blank search should not highlight",
);
assert(countMatches("clinic clinic", "CLINIC") === 2, "countMatches should count case-insensitive hits");
assert(valueContains({ clinic: { name: "Skin" } }, "skin"), "valueContains should find nested values");
assert(
  matchesFilters(sample, "", [], ["4xx"], []) === false,
  "status multi-select should exclude other classes",
);
assert(
  matchesFilters(sample, "", [], [], ["POST"]) === false,
  "method multi-select should exclude other methods",
);
assert(
  matchesFilters(sample, "", [], ["2xx", "4xx"], ["GET", "POST"]) === true,
  "multi-select should keep matching values",
);
assert(
  matchesFilters(sample, "", ["js"], [], []) === false,
  "type filter should exclude other resource types",
);
assert(
  matchesFilters(sample, "", ["xhr"], [], []) === false,
  "xhr filter should exclude fetch",
);
assert(
  matchesFilters(sample, "", ["fetch", "xhr"], [], []) === true,
  "fetch/xhr filter should keep fetch",
);
assert(
  matchesFilters(sample, "", [], [], [], "other.com") === false,
  "domain filter should exclude other hosts",
);
assert(
  matchesFilters(sample, "", [], [], [], "api.example.com") === true,
  "domain filter should keep matching hosts",
);
const bodyHit = { ...sample, request: { ...sample.request, body: { email: "hidden-token" } } };
assert(
  matchesFilters(bodyHit, "hidden-token", [], [], []) === true,
  "search should match request body text",
);
assert(
  matchesFilters(bodyHit, "email", [], [], []) === true,
  "cached body search should match another term",
);
assert(
  matchesFilters(bodyHit, "hidden-token", [], [], [], "", false, "url") === false,
  "URL search should ignore request body text",
);
assert(
  matchesFilters(bodyHit, "hidden-token", [], [], [], "", false, "request") === true,
  "request-body search should match request body text",
);
assert(
  matchesFilters(
    { ...sample, request: { ...sample.request, headers: { Authorization: "Bearer abc" } } },
    "bearer abc",
    [],
    [],
    [],
    "",
    false,
    "headers",
  ) === true,
  "header search should match header values",
);
assert(
  matchesFilters(sample, "", [], [], [], "", true) === false,
  "errors-only should hide 2xx",
);
assert(
  matchesFilters({ ...sample, response: { status: 500, headers: {} } }, "", [], [], [], "", true) === true,
  "errors-only should keep 5xx",
);
assert(formatUrl(sample) === sample.request.url, "URL copy should be the request URL");
assert(
  formatBodyPiece({ ...sample, request: { ...sample.request, body: { ok: true } } }, "request") ===
    '{\n  "ok": true\n}',
  "body copy should pretty-print JSON",
);
assert(formatReplayFetch(sample).startsWith("fetch("), "replay should be a fetch() call");
assert(
  sortTransactions(
    [
      { ...sample, id: "a", response: { ...sample.response, status: 500 } },
      { ...sample, id: "b", response: { ...sample.response, status: 200 } },
    ],
    "status",
    "desc",
  )
    .map((item) => item.id)
    .join(",") === "a,b",
  "status desc should put 500 before 200",
);
assert(formatEntireApi(sample).includes('"method": "GET"'), "entire API copy should include the request");
assert(formatCurl(sample).startsWith("curl -X 'GET'"), "cURL should quote the method");
assert(
  formatCurl({ ...sample, request: { ...sample.request, method: "GET&true" } }).startsWith("curl -X 'GET&true'"),
  "cURL should quote a method that contains shell metacharacters",
);
assert(formatFetch(sample).startsWith("fetch("), "fetch copy should be a fetch() call");
assert(formatBytes(2048) === "2.0 kB" || formatBytes(2048).endsWith("kB"), "byte formatting should use kB");
assert(
  pathParts("/api/auth/session").dir === "/api/auth/" &&
    pathParts("/api/auth/session").name === "session",
  "path should split into directory and last segment",
);
assert(pathParts("/session").dir === "/" && pathParts("/session").name === "session", "single segment should keep the slash");
assert(pathParts("/").dir === "" && pathParts("/").name === "/", "root path should stay intact");
assert(pathParts("session").dir === "" && pathParts("session").name === "session", "bare name should have no dir");
const previewText = (value: unknown) => jsonPreview(value).map((token) => token.text).join("");
const previewBody = {
  statusCode: 200,
  data: [{ id: "6940024788aa2296330a47eb", firstName: "Ashish", lastName: "Vishwakarma", city: "Pune" }],
  message: "User details fetched successfully",
  success: true,
};
assert(
  previewText(previewBody).startsWith('{statusCode: 200, data: [{id: "6940024788aa2296330a47eb", firstName: "Ashish"'),
  "object preview should inline the first fields",
);
assert(previewText(previewBody).endsWith("…}"), "object preview should ellipsize and close");
assert(
  previewText(previewBody.data) === '[{id: "6940024788aa2296330a47eb", firstName: "Ashish", lastName: "Vishwakarma", city: "Pune"}]',
  "array preview should stay on one line",
);
assert(previewText({ a: { b: { c: { d: 1 } } } }) === "{a: {b: {c: {…}}}}", "deeper objects should collapse");
assert(
  jsonPreview([{ id: "abc" }]).some((token) => token.kind === "key" && token.text === "id"),
  "preview keys should keep the key color token",
);

const corsFailed = toApiTransaction(
  {
    _resourceType: "fetch",
    request: { method: "POST", url: "https://api.example.com/blocked" },
    response: { status: 0, _error: "net::ERR_FAILED" },
  },
  "cors-1",
);
assert(corsFailed.response.error === "net::ERR_FAILED", "HAR _error should be preserved");
assert(isErrorStatus(0) && isErrorStatus(404) && isErrorStatus(502) && !isErrorStatus(200), "isErrorStatus should match 0 and >=400");
assert(statusTone(0) === "server", "status 0 should use red server tone");
assert(matchesFilters(corsFailed, "", [], [], [], "", true), "errorsOnly filter should include status 0");
assert(formatStatus(0, "net::ERR_ABORTED") === "canceled", "aborted requests should display as canceled");
assert(formatStatus(0, "net::ERR_BLOCKED_BY_CLIENT") === "blocked", "blocked requests should display as blocked");
assert(formatStatus(0, "net::ERR_FAILED") === "failed", "other status 0 requests should display as failed");
assert(formatStatus(200) === "200", "numeric statuses should stay numeric");

const aborted = toApiTransaction(
  {
    _resourceType: "fetch",
    request: { method: "POST", url: "https://capi.skinbb.com/scanner/ingredient?name=Sodium+Hyaluronate" },
    response: { status: 0, _error: "net::ERR_ABORTED" },
  },
  "abort-1",
);
assert(matchesFilters(aborted, "canceled", [], [], [], "", false), "search should match canceled status label");
assert(matchesFilters(aborted, "", [], ["failed"], [], "", false), "failed status filter should match status 0");
assert(
  matchesFilters({ ...sample, response: { status: 304, headers: {} } }, "", [], ["3xx"], [], "", false),
  "3xx status filter should match 304",
);
assert(formatTime(Date.now()).length > 0, "formatTime should return a non-empty locale time");
assert(formatTime(undefined) === "—", "formatTime(undefined) should return em dash");
assert(
  queryStringFromUrl("https://capi.skinbb.com/scanner/ingredient?name=Sodium+Hyaluronate") ===
    "?name=Sodium+Hyaluronate",
  "queryStringFromUrl should extract the query string",
);
assert(queryStringFromUrl("https://api.example.com/users") === "", "queryStringFromUrl should return empty string when absent");

const pendingStore = createRequestStore(5);
const pendingItem: ApiTransaction = {
  ...sample,
  id: "wr-99",
  pending: true,
  response: { status: 0, headers: {} },
  timing: { startedAt: 1000 },
};
assert(formatStatus(0, undefined, true) === "pending", "pending status should format as pending");
assert(!isErrorStatus(0, true), "pending request should not be treated as error");
assert(statusTone(0, true) === "other", "pending request should use muted tone");
assert(!matchesFilters(pendingItem, "", [], [], [], "", true), "errorsOnly should exclude pending requests");
assert(matchesFilters(pendingItem, "pending", [], [], [], "", false), "search should match pending");

pendingStore.addPending(pendingItem);
pendingStore.resolveFinished({ ...sample, id: "10" });
assert(pendingStore.getSnapshot().items.length === 1, "resolveFinished should replace pending item in place");
assert(pendingStore.getSnapshot().items[0].id === "wr-99", "resolveFinished should preserve pending row id");
assert(pendingStore.getSnapshot().items[0].pending === false, "resolved item should no longer be pending");
assert(pendingStore.getSnapshot().items[0].response.status === 200, "resolved item should have finished status");

pendingStore.addPending({ ...pendingItem, id: "wr-100" });
pendingStore.failPending("wr-100", "net::ERR_ABORTED", 1450);
assert(pendingStore.getSnapshot().items[1].pending === false, "failPending should clear pending flag");
assert(pendingStore.getSnapshot().items[1].response.error === "net::ERR_ABORTED", "failPending should record error");
assert(pendingStore.getSnapshot().items[1].timing?.duration === 450, "failPending should compute duration");
pendingStore.resolveFinished({ ...sample, id: "11", response: { status: 0, error: "net::ERR_ABORTED", headers: {} } });
assert(pendingStore.getSnapshot().items.length === 2, "resolveFinished after failPending should not duplicate row");

console.log("self-check ok");
