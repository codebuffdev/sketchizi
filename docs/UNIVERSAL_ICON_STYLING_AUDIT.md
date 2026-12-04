# Universal Icon Styling Engine — Phase 0 Audit

## Repository baseline

- Repository: `codebuffdev/sketchizi`
- Base: `main`
- Base commit audited: `bf1629f48fbd7c7a1a76e9d9e776dc61d37695f9`
- Feature branch: `feature/universal-icon-styling-engine`

## Existing insertion paths

| Source | Existing insertion behavior | Styling integration |
|---|---|---|
| Standard icon catalog / Eraser | `iconInsertionService.js`; SVG data URL; content-derived `contentFileId`; `api.addFiles`; `putCachedFiles` | Add canonical source/style metadata and retain original file ID |
| AWS architecture resources | `awsResourceService.js`; image is one part of a grouped resource card; unique resource file ID | Cache original image and attach metadata only to the image part |
| Kubernetes resources | `kubernetesResourceService.js`; same grouped card pattern | Cache original image and attach metadata only to the image part |
| Networking resources | `networkingResourceService.js`; editable native Excalidraw glyph elements, no image file | Keep native shape formatting; do not rasterize |
| UML / Mind Map templates | `createEditableLibraryElements`; grouped native Excalidraw elements | Keep editable and use existing shape/text formatting |
| System Design primitives | React SVG primitives using `currentColor` | Retain native CSS/currentColor styling; do not route through image transformation |

## Existing canvas and persistence contracts

- The contextual formatting toolbar deliberately skips diagram icon images in its ordinary shape-formatting loop. The Icon Appearance controls therefore use a separate handler.
- `commitStyleScene` is the existing style-only update helper; the icon adapter uses one Excalidraw scene update with `CaptureUpdateAction.IMMEDIATELY` for a single undo step.
- `binaryFileCache.js` provides an in-memory + IndexedDB cache and deterministic `contentFileId` helper.
- Local sketch persistence serializes the editor's `api.getFiles()` collection.
- `createCloudDocument` only includes referenced image files. It now also includes each icon's `iconMetadata.originalFileId`, so reset-to-original survives cloud save/reload.
- AWS and Kubernetes image insertion previously registered files with Excalidraw but did not warm the shared binary cache; the implementation now does both.

## Integration constraints

1. Resource card containers, names and details must never be treated as image targets.
2. Original file IDs are retained in icon metadata; transformed assets receive content-derived IDs and are registered as new files.
3. SVG is parsed through the browser XML DOM parser and sanitized before transformation. Unsupported SVG constructs fail without replacing the canvas asset.
4. Raster recoloring is deliberately limited to transparent monochrome PNGs. JPEG and multicolor raster assets retain their original artwork; opacity remains available.
5. Networking glyphs and native templates remain editable native shapes.

## Regression risks and verification

- Excalidraw image-file hydration, copy/paste and cloud document serialization are the highest-risk integration points.
- The production workflow runs the new `test:icon-styling` suite in addition to existing regression, build and browser-smoke checks.
- SVG transformation tests run when a DOMParser is available; the Node test runner verifies safe failure when it is not.
- The branch must remain unmerged until the production verification workflow passes and the changed-file review is complete.
