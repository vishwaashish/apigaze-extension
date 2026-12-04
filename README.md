# APIGaze

[![Latest release](https://img.shields.io/github/v/release/vishwaashish/apigaze-extension?label=release)](https://github.com/vishwaashish/apigaze-extension/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A Chromium DevTools extension for inspecting Fetch and XHR requests with a JSON tree view.

Works on Chrome, Edge, Brave, Opera, and other Chromium-based browsers.

## Features

- **Real-time API inspection** — Fetch and XHR as they happen
- **JSON tree view** — Expand/collapse all, syntax highlighting, one-line previews
- **Open in tab** — Open any JSON body in a full-page viewer (own expand state)
- **Smart filtering** — Method, status range, and request type
- **Quick search** — URLs, paths, methods, and status codes
- **Copy anywhere** — Values, objects, or property paths via context menu
- **Export** — HAR, JSON, or Markdown
- **Privacy-focused** — Mask sensitive headers (Authorization, Cookie, etc.)
- **Global variables** — Store a value as `window.temp1` in the page console
- **Persistent settings** — Filters and view preferences stay local

## Installation

### From a release (recommended)

Builds are published on [GitHub Releases](https://github.com/vishwaashish/apigaze-extension/releases) — the `dist/` folder is not in git.

1. Download `apigaze-extension-x.y.z.zip` from the [latest release](https://github.com/vishwaashish/apigaze-extension/releases/latest)
2. Unzip it to a folder
3. Open your browser extensions page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
   - Opera: `opera://extensions`
4. Enable **Developer mode**
5. Click **Load unpacked** and select the unzipped folder
6. Open any webpage → DevTools (F12) → **APIGaze** tab

### Load unpacked (for development)

1. Clone and build:
   ```bash
   git clone https://github.com/vishwaashish/apigaze-extension.git
   cd apigaze-extension
   npm install
   npm run build
   ```

2. Load the `dist` folder via **Load unpacked** (same extensions page steps as above)

### After rebuilding

After `npm run build`:
- Click **Reload** on the extension card
- Close and reopen DevTools
- You do not need to "Load unpacked" again

## Usage

### Basic workflow

1. Open DevTools on any page (F12 or Cmd+Option+I)
2. Switch to the **APIGaze** panel
3. Trigger Fetch or XHR requests on your page
4. Click on any request to see details
5. Use filters and search to narrow down results

### JSON inspection

- Use the **JSON** tab for the tree view (**Expand all** / **Collapse all**)
- Use the **RAW** tab for plain text
- Click **Open** to view the same JSON in a new browser tab
- Right-click a node:
  - **Copy value** — pretty-printed JSON
  - **Copy object** — object as JSON
  - **Copy property path** — e.g. `data.users[0].name`
  - **Store as global variable** — `window.temp1` in the page console

### Filtering

- **Type** - Filter by All, Fetch, or XHR
- **Status** - Filter by All, 2xx, 4xx, or 5xx
- **Method** - Filter by HTTP method (GET, POST, PUT, PATCH, DELETE)
- **Search** - Search URLs, paths, methods, and status codes

### Exporting

Click the **Export** dropdown to:
- **JSON** - Export all captured requests as JSON
- **HAR** - Export in HAR format
- **Markdown** - Export as Markdown documentation

### Keyboard shortcuts

- **Arrow Up/Down** - Navigate through requests
- **Enter** - Open/collapse selected request
- **Escape** - Close details or blur search input
- **Cmd/Ctrl + C** - Copy entire API when a request is focused

## Permissions

| Manifest key | Why |
| --- | --- |
| `devtools_page` | Required to add a DevTools panel and use `chrome.devtools.network` |
| `storage` | Saves mask, filters, and view preferences. Opening JSON in a new tab keeps that body in session storage until the browser closes. Column visibility is not saved |
| `clipboardWrite` | Copies JSON / cURL / Markdown from the panel |

**No `host_permissions` and no `<all_urls>`** - This extension works entirely locally and does not access any external websites.

## Privacy

- The request list stays in memory in the DevTools page and is dropped when DevTools closes
- Opening JSON in a new tab stores that body in `chrome.storage.session` until the browser session ends
- Nothing is sent to an external server
- No analytics or telemetry
- Local storage keeps settings only: mask, filters, the selected details tab, and the JSON or RAW choice

## Browser Compatibility

Works on all Chromium-based browsers:
- Google Chrome
- Microsoft Edge
- Brave
- Opera
- Vivaldi
- And other Chromium-based browsers

## Browser limits

- Traffic is captured only while DevTools is open. Reload the page if requests happened earlier.
- Response bodies come from `chrome.devtools.network.Request.getContent()`
- Request bodies come from HAR `postData` when the browser includes them. Some POST bodies are omitted (encoded blobs). The panel shows that the body is unavailable.
- Binary / base64 bodies are not parsed as JSON.
- Bodies larger than 5 MB are truncated or skipped so the panel does not freeze.
- The in-memory list keeps the last 500 requests and is discarded when DevTools closes.

## Development

```bash
npm install
npm run build          # output → dist/
npm run typecheck
npm run check          # self-check
npm run release:local  # version check + build + zip (does not publish)
```

## Releasing

`dist/` is gitignored. Each version is a git tag; CI builds and attaches the zip.

1. Set the **same** version in `package.json` and `public/manifest.json` (e.g. `0.2.0`)
2. Commit on `main` and push
3. Create and push an annotated tag:
   ```bash
   git tag -a v0.2.0 -m "v0.2.0"
   git push origin v0.2.0
   ```
4. The [Release](https://github.com/vishwaashish/apigaze-extension/releases) workflow runs on the tag: version check → `npm run build` → zip → GitHub Release asset `apigaze-extension-0.2.0.zip`

Rules:
- Tag name is `v` + version (`v0.2.0`)
- CI fails if the tag, `package.json`, and `manifest.json` disagree
- Optional local dry-run: `npm run release:local` (writes the zip; does not publish)

Check progress under **Actions**, then download from **Releases**.

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
