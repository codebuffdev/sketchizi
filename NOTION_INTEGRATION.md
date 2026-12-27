# Write in Notion (frontend)

Publishes a Markdown document and selected canvases to Notion pages through the Sketchizi backend. Architecture, API
contract, environment variables, Notion OAuth setup and deployment are documented in the backend repository
(`NOTION_INTEGRATION.md`).

## Entry points

- **Account menu → Integrations → Notion**: `src/features/notion/NotionIntegrationSettings.jsx`
- **Markdown tab → Notion** (button labelled "Write in Notion"): `src/features/notion/NotionPublishDialog.jsx`. This replaces the
  clipboard copy as the primary Notion action. "Copy for pasting into Notion" is still offered inside the dialog
  when Notion is not connected.

- **Every other tab (not Todo) → Save to Notion** (next to Download on the active tab): `NotionTabPublish.jsx` opens the
  same dialog with content from `notionTabContent.js`: one picture per canvas, page or frame; System Design cards as an
  architecture diagram; a Brainstorming board as its text outline.

- **New tab (+) → Open from Notion**: `NotionOpenDialog.jsx` opens a Notion page as a Markdown tab that stays in sync
  with Notion (two-way). The tab keeps `tab.notionLive` (page id, base, last synced text). `useNotionLiveSync` in
  `NotionLiveBar.jsx` saves edits a moment after typing stops, polls Notion every 15 s while the tab is visible and has
  nothing unsaved, and shows the bar above the editor (synced / unsaved / saving / conflict with Keep mine or Keep
  Notion's / reconnect, Open in Notion, auto-save switch, Stop syncing). Merging happens on the backend; see
  “Live documents” in the backend's `NOTION_INTEGRATION.md`.

## Files

| File | Role |
|---|---|
| `functions/api/notion/[[path]].js` | Pages gateway to the backend: same-origin and CSRF checks for writes, JSON or raw image bodies only, OAuth redirects passed through, never cached |
| `src/features/notion/notionClient.js` | API client (session cookie and CSRF; never sees Notion tokens) |
| `src/features/notion/notionSnapshot.js` | Pure snapshot builder: document identity, canvas candidates and order, picture extraction, Markdown rewriting, sizes |
| `NotionPublishDialog.jsx` | Save to Notion panel: format (image / page blocks; live embed shown as “Soon”) → destination → title → Save; progress, reconnect and resume |
| `NotionSavePanel.jsx`, `notion-save.css` | Notion-styled dropdown frame anchored under the top-bar button (sheet on small screens) |
| `NotionDestinationField.jsx` | Breadcrumb + search + “Create new page in Notion” switch (on: new page inside; off: add section to the page); linked pages first |
| `NotionDestinationPicker.jsx` | Search, recent pages, parent context, pagination |
| `NotionCanvasSelector.jsx`, `NotionImageWarnings.jsx` | Canvas selection with sizes; explicit "continue without oversized images" |
| `NotionPublishPreview.jsx` | Renders the server-stored snapshot and its compatibility warnings |
| `NotionPublishProgress.jsx` | Job polling, retry, resume, recreate section, reconnect |
| `NotionPublishedDestinations.jsx`, `NotionPublishingHistory.jsx` | Linked pages (Open, Update, History, Remove link) and history |
| `NotionConnectionStatus.jsx`, `NotionDialogShell.jsx`, `notion.css` | Shared UI |
| `notionLive.js` | Live documents: tab state, unsaved-change check, sync request, re-applying typing done during a sync |
| `NotionLiveBar.jsx`, `notion-live.css` | `useNotionLiveSync` (auto-save, polling, conflicts) and the bar above a live tab |
| `NotionOpenDialog.jsx`, `notion-open.css`, `notionOpenModel.js` | Open from Notion picker: search or paste a link, filters (All Recent, Favorites = pages pinned in this browser, Pages, Databases = database rows, Shared with Me = every page shared with the connection), recently opened, keyboard navigation |

Small edits elsewhere:

- `MarkdownTab.jsx`: the Notion button opens the dialog; adds the `storageMode` prop.
- `App.jsx`: passes `storageMode`; handles `?sketchiziTab=<id>` deep links from Notion; archives Notion links when a
  document is deleted.
- `useWorkspaceTabs.js`: archives Notion links when a closed tab is permanently removed.
- `AuthenticationControl.jsx`: adds the Integrations → Notion entry.
- `MarkdownTab.jsx`: `externalUpdate` (text pushed from Notion, applied once, undoable), `topBanner`, `onOpenNotionLink`
  (a Notion page link opens as a synced tab) and `onOpenExternalLink` (web links, bookmarks and files open in a new
  browser tab; files stored in Notion get a fresh link first, since Notion's file links expire) props.
- `CanvasTabs.jsx`: “Open from Notion” in the new-tab menu. `useWorkspaceTabs.js`: `createCanvasTab({ markdownText, extra })`
  and `updateNotionLive`.
- `public/service-worker.js`: `/api/notion` bypasses the service worker, like `/api/auth` and `/api/workspace`.

## Tests

- `npm run test:notion`: snapshot builder, gateway, client and UI render tests (also part of `npm run test:all`).
- `PW_CHANNEL=chrome npx --prefix e2e playwright test -c e2e/playwright.config.js e2e/notion-publish.spec.js`: browser
  flows with the backend mocked at the network layer.
