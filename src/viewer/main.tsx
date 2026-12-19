import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { copyText } from "../shared/clipboard";
import { VIEWER_JSON_EXPANDED_KEY, JSON_VIEW_KEY, JSON_VIEWS } from "../shared/constants";
import { countMatches, valueContains } from "../shared/filters";
import { readJsonTab } from "../shared/openJson";
import { Highlight } from "../panel/components/Highlight";
import { useStorageFlag, useStoredString } from "../panel/useStorageFlag";
import "./viewer.css";

function Viewer() {
  const id = new URLSearchParams(location.search).get("id");
  const [value, setValue] = useState<unknown>(undefined);
  const [raw, setRaw] = useState<string | undefined>(undefined);
  const [missing, setMissing] = useState(false);
  const [view, setView] = useStoredString(JSON_VIEW_KEY, JSON_VIEWS, "json");
  const [copied, setCopied] = useState(false);
  const [expandAll, setExpandAll] = useStorageFlag(VIEWER_JSON_EXPANDED_KEY, false);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<NodeMenu | null>(null);
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function close() {
      setMenu(null);
    }
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  useEffect(() => {
    if (!id) {
      setMissing(true);
      return;
    }
    void readJsonTab(id)
      .then((stored) => {
        if (stored === undefined) setMissing(true);
        else {
          setValue(stored.value);
          setRaw(stored.raw);
          if (stored.search) setSearch(stored.search);
        }
      })
      .catch(() => setMissing(true));
  }, [id]);

  const rawText = useMemo(() => {
    if (view !== "raw" || value === undefined) return "";
    return raw ?? JSON.stringify(value, null, 2);
  }, [view, raw, value]);

  const pretty = useMemo(
    () => (value === undefined ? "" : (raw ?? JSON.stringify(value, null, 2))),
    [raw, value],
  );
  const found = countMatches(view === "raw" ? rawText || pretty : pretty, search);
  const matchPaths = useMemo(() => {
    const paths = new Set<string>();
    if (value !== undefined && search.trim()) collectMatchPaths(value, "$", search, undefined, paths);
    return paths;
  }, [value, search]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchRef]);

  if (missing) {
    return <p className="missing">This JSON is no longer available. Open it again from APIGaze.</p>;
  }
  if (value === undefined) return null;

  function openState(path: string) {
    if (path in overrides) return overrides[path];
    if (search.trim()) return matchPaths.has(path);
    return expandAll;
  }

  function toggle(path: string) {
    setOverrides((prev) => ({ ...prev, [path]: !openState(path) }));
  }

  async function copy() {
    const ok = await copyText(view === "json" ? JSON.stringify(value, null, 2) : rawText);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  async function copyNode(text: string) {
    setMenu(null);
    if (await copyText(text)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  }

  function storeAsGlobal(nodeValue: unknown) {
    setMenu(null);
    const valueStr = JSON.stringify(nodeValue);
    if (chrome.devtools?.inspectedWindow) {
      chrome.devtools.inspectedWindow.eval(`window.temp1 = ${valueStr}`);
      return;
    }
    void chrome.runtime.sendMessage({ type: "apigaze-store-global", value: valueStr });
  }

  return (
    <>
      <div className="bar">
        <button type="button" className={view === "json" ? "active" : ""} onClick={() => setView("json")}>
          JSON
        </button>
        <button type="button" className={view === "raw" ? "active" : ""} onClick={() => setView("raw")}>
          RAW
        </button>
        {view === "json" ? (
          <button
            type="button"
            onClick={() => {
              setExpandAll(!expandAll);
              setOverrides({});
            }}
          >
            {expandAll ? "Collapse all" : "Expand all"}
          </button>
        ) : null}
        <input
          ref={searchRef}
          className="viewer-search"
          type="search"
          placeholder="Search this JSON"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setOverrides({});
          }}
        />
        {search.trim() ? <span className="viewer-count">{found} found</span> : null}
        <button type="button" className="bar-end" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {view === "json" ? (
        <div className="tree" onContextMenu={(event) => event.preventDefault()}>
          <TreeNode
            path="$"
            value={value}
            isOpen={openState}
            onToggle={toggle}
            search={search}
            onMenu={(event, nodeValue, path, keyName) => {
              event.preventDefault();
              event.stopPropagation();
              setMenu({
                x: Math.min(event.clientX, window.innerWidth - 220),
                y: Math.min(event.clientY, window.innerHeight - 180),
                value: nodeValue,
                path,
                keyName,
              });
            }}
          />
        </div>
      ) : (
        <RawText text={rawText} search={search} />
      )}
      {menu ? (
        <div className="menu" style={{ left: menu.x, top: menu.y }} onClick={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => void copyNode(JSON.stringify(menu.value, null, 2))}>
            Copy value
          </button>
          {menu.value !== null && typeof menu.value === "object" ? (
            <button type="button" onClick={() => void copyNode(JSON.stringify(menu.value, null, 2))}>
              Copy object
            </button>
          ) : null}
          {menu.keyName !== undefined ? (
            <button type="button" onClick={() => void copyNode(menu.keyName ?? "")}>
              Copy key
            </button>
          ) : null}
          <button type="button" onClick={() => void copyNode(propertyPath(menu.path))}>
            Copy property path
          </button>
          <button type="button" onClick={() => storeAsGlobal(menu.value)}>
            Store as global variable
          </button>
        </div>
      ) : null}
    </>
  );
}

type NodeMenu = { x: number; y: number; value: unknown; path: string; keyName?: string };

function propertyPath(path: string) {
  if (path === "$") return "";
  return path.replace(/^\$\./, "");
}

function RawText({ text, search }: { text: string; search: string }) {
  const lines = text.split("\n");
  return (
    <div className="raw">
      {lines.map((line, index) => (
        <div key={index} className="raw-line">
          <span className="raw-no">{index + 1}</span>
          <span>
            <Highlight text={line || " "} query={search} />
          </span>
        </div>
      ))}
    </div>
  );
}

function collectMatchPaths(
  value: unknown,
  path: string,
  query: string,
  name: string | undefined,
  out: Set<string>,
) {
  const q = query.trim().toLowerCase();
  const hit = (name?.toLowerCase().includes(q) ?? false) || valueContains(value, q);
  if (!hit) return;
  let current = path;
  while (current) {
    out.add(current);
    const dot = current.lastIndexOf(".");
    if (dot < 0) break;
    current = current.slice(0, dot);
  }
  if (value === null || typeof value !== "object") return;
  const entries = Array.isArray(value)
    ? value.map((entry, index) => [String(index), entry] as const)
    : Object.entries(value);
  for (const [key, entry] of entries) {
    collectMatchPaths(entry, `${path}.${key}`, query, Array.isArray(value) ? undefined : key, out);
  }
}

function TreeNode({
  name,
  path,
  value,
  depth = 0,
  isOpen,
  onToggle,
  onMenu,
  search,
  trailingComma = false,
}: {
  name?: string;
  path: string;
  value: unknown;
  depth?: number;
  isOpen: (path: string) => boolean;
  onToggle: (path: string) => void;
  onMenu: (event: React.MouseEvent, value: unknown, path: string, keyName?: string) => void;
  search: string;
  trailingComma?: boolean;
}) {
  const comma = trailingComma ? <span className="comma">,</span> : null;
  const complex = value !== null && typeof value === "object";
  if (!complex) {
    return (
      <div className="row" onContextMenu={(event) => onMenu(event, value, path, name)}>
        <span className="ln">
          <span className="caret-spacer" />
        </span>
        <span className="code" style={{ "--depth": depth } as React.CSSProperties}>
          {name !== undefined ? <KeyName name={name} search={search} /> : null}
          <Value value={value} search={search} />
          {comma}
        </span>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((entry, index) => [String(index), entry] as const)
    : Object.entries(value);
  const array = Array.isArray(value);
  const open = entries.length > 0 && isOpen(path);
  const openBracket = array ? "[" : "{";
  const closeBracket = array ? "]" : "}";

  return (
    <div className="block">
      <div className="row" onContextMenu={(event) => onMenu(event, value, path, name)}>
        <span className="ln">
          {entries.length > 0 ? (
            <button type="button" className="caret" onClick={() => onToggle(path)} aria-expanded={open}>
              <span className={open ? "fold fold-open" : "fold"} />
            </button>
          ) : (
            <span className="caret-spacer" />
          )}
        </span>
        <span className="code" style={{ "--depth": depth } as React.CSSProperties}>
          {name !== undefined ? <KeyName name={name} search={search} /> : null}
          <span className="bracket">
            {entries.length === 0 ? (array ? "[]" : "{}") : open ? openBracket : array ? "[…]" : "{…}"}
          </span>
          {open ? null : comma}
        </span>
      </div>
      {open ? (
        <>
          <div className="children">
            {entries.map(([key, entry], index) => (
              <TreeNode
                key={key}
                name={array ? undefined : key}
                path={`${path}.${key}`}
                value={entry}
                depth={depth + 1}
                isOpen={isOpen}
                onToggle={onToggle}
                onMenu={onMenu}
                search={search}
                trailingComma={index < entries.length - 1}
              />
            ))}
          </div>
          <div className="row" onContextMenu={(event) => onMenu(event, value, path, name)}>
            <span className="ln">
              <span className="caret-spacer" />
            </span>
            <span className="code" style={{ "--depth": depth } as React.CSSProperties}>
              <span className="bracket">{closeBracket}</span>
              {comma}
            </span>
          </div>
        </>
      ) : null}
    </div>
  );
}

function KeyName({ name, search }: { name: string; search: string }) {
  return (
    <>
      <span className="key">
        <Highlight text={JSON.stringify(name)} query={search} />
      </span>
      <span className="colon">: </span>
    </>
  );
}

function Value({ value, search }: { value: unknown; search: string }) {
  if (value === null) return <span className="null">null</span>;
  if (typeof value === "string") {
    const text = JSON.stringify(value);
    if (/^https?:\/\//.test(value)) {
      return (
        <a className="string link" href={value} target="_blank" rel="noreferrer">
          <Highlight text={text} query={search} />
        </a>
      );
    }
    return (
      <span className="string">
        <Highlight text={text} query={search} />
      </span>
    );
  }
  if (typeof value === "number") {
    return (
      <span className="number">
        <Highlight text={String(value)} query={search} />
      </span>
    );
  }
  if (typeof value === "boolean") {
    return (
      <span className="bool">
        <Highlight text={String(value)} query={search} />
      </span>
    );
  }
  return <span className="null">{String(value)}</span>;
}

const root = document.getElementById("root");
if (!root) throw new Error("APIGaze viewer root element was not found.");

createRoot(root).render(
  <StrictMode>
    <Viewer />
  </StrictMode>,
);
