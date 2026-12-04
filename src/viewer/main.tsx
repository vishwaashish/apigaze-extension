import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { copyText } from "../shared/clipboard";
import { VIEWER_JSON_EXPANDED_KEY, JSON_VIEW_KEY, JSON_VIEWS } from "../shared/constants";
import { readJsonTab } from "../shared/openJson";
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
        }
      })
      .catch(() => setMissing(true));
  }, [id]);

  const rawText = useMemo(() => {
    if (view !== "raw" || value === undefined) return "";
    return raw ?? JSON.stringify(value, null, 2);
  }, [view, raw, value]);

  if (missing) {
    return <p className="missing">This JSON is no longer available. Open it again from APIGaze.</p>;
  }
  if (value === undefined) return null;

  function openState(path: string) {
    if (path in overrides) return overrides[path];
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
        <RawText text={rawText} />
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

function RawText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="raw">
      {lines.map((line, index) => (
        <div key={index} className="raw-line">
          <span className="raw-no">{index + 1}</span>
          <span>{line || " "}</span>
        </div>
      ))}
    </div>
  );
}

function TreeNode({
  name,
  path,
  value,
  depth = 0,
  isOpen,
  onToggle,
  onMenu,
  trailingComma = false,
}: {
  name?: string;
  path: string;
  value: unknown;
  depth?: number;
  isOpen: (path: string) => boolean;
  onToggle: (path: string) => void;
  onMenu: (event: React.MouseEvent, value: unknown, path: string, keyName?: string) => void;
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
          {name !== undefined ? <KeyName name={name} /> : null}
          <Value value={value} />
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
          {name !== undefined ? <KeyName name={name} /> : null}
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

function KeyName({ name }: { name: string }) {
  return (
    <>
      <span className="key">{JSON.stringify(name)}</span>
      <span className="colon">: </span>
    </>
  );
}

function Value({ value }: { value: unknown }) {
  if (value === null) return <span className="null">null</span>;
  if (typeof value === "string") {
    const text = JSON.stringify(value);
    if (/^https?:\/\//.test(value)) {
      return (
        <a className="string link" href={value} target="_blank" rel="noreferrer">
          {text}
        </a>
      );
    }
    return <span className="string">{text}</span>;
  }
  if (typeof value === "number") return <span className="number">{String(value)}</span>;
  if (typeof value === "boolean") return <span className="bool">{String(value)}</span>;
  return <span className="null">{String(value)}</span>;
}

const root = document.getElementById("root");
if (!root) throw new Error("APIGaze viewer root element was not found.");

createRoot(root).render(
  <StrictMode>
    <Viewer />
  </StrictMode>,
);
