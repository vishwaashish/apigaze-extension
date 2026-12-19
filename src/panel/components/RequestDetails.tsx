import { memo, useState } from "react";
import { copyText } from "../../shared/clipboard";
import { DETAILS_TAB_KEY } from "../../shared/constants";
import { formatBytes, formatDuration, formatStatus, formatTime } from "../../shared/har";
import { maskTransaction } from "../../shared/mask";
import type { ApiTransaction, SearchScope } from "../../shared/types";
import { useStoredString } from "../useStorageFlag";
import { CopyMenu } from "./CopyMenu";
import { Highlight } from "./Highlight";
import { JsonViewer } from "./JsonViewer";

const TABS = [
  ["response", "Response"],
  ["responseHeaders", "Response Headers"],
  ["request", "Request"],
  ["requestParams", "Request Params"],
  ["requestHeaders", "Request Headers"],
] as const;

type Tab = (typeof TABS)[number][0];
const TAB_IDS = TABS.map(([id]) => id);

export const RequestDetails = memo(function RequestDetails({
  item,
  mask,
  search,
  searchScope,
}: {
  item: ApiTransaction;
  mask: boolean;
  search: string;
  searchScope: SearchScope;
}) {
  const [tab, setTab] = useStoredString<Tab>(DETAILS_TAB_KEY, TAB_IDS, "response");
  const view = maskTransaction(item, mask);
  const visible = TABS.filter(([id]) => tabHasContent(id, view));
  const active = visible.some(([id]) => id === tab) ? tab : visible[0]?.[0];
  const urlQuery = searchScope === "all" || searchScope === "url" ? search : "";
  const headerQuery = searchScope === "all" || searchScope === "headers" ? search : "";
  const requestQuery = searchScope === "all" || searchScope === "request" ? search : "";
  const responseQuery = searchScope === "all" || searchScope === "response" ? search : "";

  return (
    <section className="details">
      <div className="details-head">
        <div className="details-url">
          <h2>
            <Highlight text={view.request.url} query={urlQuery} />
          </h2>
          <CopyUrlButton url={view.request.url} />
        </div>
        <CopyMenu item={item} mask={mask} />
      </div>
      <dl className="details-meta">
        <div>
          <dt>Method</dt>
          <dd>
            <Highlight text={view.request.method} query={urlQuery} />
          </dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>
            <Highlight
              text={formatStatus(view.response.status, view.response.error, view.pending)}
              query={urlQuery}
            />
            {view.pending
              ? ""
              : view.response.status === 0
                ? view.response.error
                  ? (
                    <>
                      {" ("}
                      <Highlight text={view.response.error} query={urlQuery} />
                      {")"}
                    </>
                  )
                  : ""
                : view.response.statusText
                  ? ` ${view.response.statusText}`
                  : ""}
          </dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>{formatDuration(view.timing?.duration)}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{formatTime(view.timing?.startedAt)}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{formatBytes(view.response.size)}</dd>
        </div>
      </dl>

      {visible.length > 0 ? (
        <div className="tab-row">
          {visible.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={active === id ? "tab tab-active" : "tab"}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {active === "response" ? (
        <BodyBlock
          title="Response body"
          value={view.response.body}
          raw={view.response.bodyRaw}
          unavailable={view.response.bodyUnavailable}
          truncated={view.response.bodyTruncated}
          binary={view.response.bodyBinary}
          empty="No response body."
          search={responseQuery}
        />
      ) : null}

      {active === "responseHeaders" ? (
        <BodyBlock title="Response headers" value={view.response.headers} empty="No response headers." search={headerQuery} />
      ) : null}

      {active === "request" ? (
        <BodyBlock
          title="Request body"
          value={view.request.body}
          raw={view.request.bodyRaw}
          unavailable={view.request.bodyUnavailable}
          truncated={view.request.bodyTruncated}
          empty="No request body."
          search={requestQuery}
        />
      ) : null}

      {active === "requestParams" ? (
        <BodyBlock title="Request params" value={view.request.query} empty="No query." search={urlQuery} />
      ) : null}

      {active === "requestHeaders" ? (
        <BodyBlock title="Request headers" value={view.request.headers} empty="No request headers." search={headerQuery} />
      ) : null}
    </section>
  );
});

function tabHasContent(id: Tab, item: ApiTransaction) {
  if (id === "response") return true;
  if (id === "responseHeaders") return Object.keys(item.response.headers).length > 0;
  if (id === "request") {
    const body = item.request;
    return (
      body.body !== undefined ||
      body.bodyRaw !== undefined ||
      body.bodyUnavailable === true ||
      body.bodyTruncated === true
    );
  }
  if (id === "requestParams") return Object.keys(item.request.query ?? {}).length > 0;
  return Object.keys(item.request.headers).length > 0;
}

function CopyUrlButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className="icon-btn details-copy-url"
      data-tooltip={copied ? "Copied" : "Copy URL"}
      aria-label="Copy URL"
      onClick={() => {
        void copyText(url).then((ok) => {
          if (!ok) return;
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      <CopyIcon />
    </button>
  );
}

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5.5" y="5.5" width="7" height="8" rx="1" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M3.5 10.5V3.5h7" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function BodyBlock({
  title,
  value,
  raw,
  unavailable,
  truncated,
  binary,
  empty,
  search,
}: {
  title: string;
  value?: unknown;
  raw?: string;
  unavailable?: boolean;
  truncated?: boolean;
  binary?: boolean;
  empty: string;
  search: string;
}) {
  let message: string | undefined;
  if (binary) message = "Binary / unsupported response body";
  else if (unavailable) {
    message = title.startsWith("Request")
      ? "Some request information is unavailable."
      : "Response body unavailable";
  } else if (truncated && value === undefined && raw === undefined) {
    message = "Response body truncated.";
  }

  const hasContent = value !== undefined || raw !== undefined;

  return (
    <div className="details-block">
      {truncated && hasContent ? <p className="app-muted">Body truncated.</p> : null}
      {message ? <p className="app-muted">{message}</p> : null}
      {hasContent ? (
        <JsonViewer value={value} raw={raw} search={search} />
      ) : !message ? (
        <p className="app-muted">{empty}</p>
      ) : null}
    </div>
  );
}
