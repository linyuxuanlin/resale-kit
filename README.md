# Resale Kit

Prepare honest, bilingual listings for used electronics and cameras. It creates **drafts only** from seller-confirmed facts, never publishes, and never invents specifications, functionality, condition, buyers, or market valuations. Prepare real photographs through ordinary non-generative edits while preserving the original.

## Browser workspace

Use the [English workspace](https://resale-kit.wiki-power.com/en/) and [English guide](https://resale-kit.wiki-power.com/en/guide/) or the [Chinese workspace](https://resale-kit.wiki-power.com/) and [Chinese guide](https://resale-kit.wiki-power.com/guide/). To run locally, use `npm ci && npm run build && npm exec vite preview` and open the same paths. Both guides work without JavaScript. The workspaces require JavaScript and photo hashing needs HTTPS or localhost.

Each workspace handles up to 12 photos with individual settings. In English, use “What this shows” to track photos of the item, model, wear and accessories. These temporary tags do not confirm facts or enter exports. The asking price starts blank. English defaults to USD and Chinese to CNY for new entries. Choose the correct currency before confirming.

The browser keeps work in memory only. Reloading or switching workspace routes starts a new session. With work in progress, the demo, clear button and language link ask before discarding it. Change the preview language within a workspace to keep your work. Markdown and JSON include both listings. JSON also contains unconfirmed inputs and source records. Save photos and logs separately. The synthetic demo is bundled into the workspace so even loading the example requires no connection after page load.

Choose a category to start a draft. Editing the original wording clears both translations for that fact and resets its confirmation. Give each function test a name and resolve every reported defect before selecting “No visible defects observed”. Asking prices and comparisons use whole units for JPY, KRW and VND. Other supported currencies allow up to two decimal places.

## Local command line

Use Node.js 22+ from the root of your local Resale Kit checkout. Text drafts, MCP startup and tool discovery run directly from source without an npm install, even with native addons disabled.

```sh
node bin/resale-kit.mjs draft public/demo-facts.json
node --no-addons bin/resale-kit.mjs draft public/demo-facts.json --format md
```

For Node photo processing and the full test suite, install the locked dependencies in the checkout and run with native addons enabled. `sharp` is a regular npm dependency. Its platform binaries are optional dependencies, so keep them enabled during installation.

```sh
npm ci --include=optional
node bin/resale-kit.mjs photo public/demo-camera.jpg prepared.jpg --manifest edits.json
```

The demo facts and image are synthetic and for testing only. Use seller-confirmed facts and authorized original photos for real drafts. Choose new output filenames each time. Existing files and input images are preserved.

## Confirm facts, don't guess

See public/facts.schema.json and public/demo-facts.json. Each fact has a value or language-specific zh/en text and confirmed boolean, which should be set to true only when the seller verifies the information.

- Use the exact brand and model printed on the device or provided by its owner; unknown stays unknown. A photo is not reliable evidence of internal hardware or variant.
- Enter confirmed specifications, function test result (passed/failed/not_tested), included accessories and visible defects. Unknown tests, defects or accessories remain explicitly unconfirmed.
- “No visible defects observed” requires confirmed inspection and does not imply absence of hidden faults. Any confirmed failure/defect is disclosed even if a condition grade conflicts with it.
- Bilingual labels and sentence templates are generated automatically. Confirmed facts without language-specific translations keep the seller's original wording rather than inventing a translation.
- An asking price is used only when confirmed. User-supplied comparable prices may be summarized per currency with low/median/high/count/sources. That is not a valuation, conversion rate, scraped market price or sale estimate.
- The report contains a review checklist and omitted unconfirmed information. Review before manually publishing.

## Honest photo preparation

The photo processor accepts JPEG, PNG and WebP, one image per operation, up to 25 MB and 24 megapixels. Original files are retained. Exported JPEG/PNG removes embedded EXIF, XMP and IPTC metadata by default. The output has an audit manifest with original/output SHA-256, dimensions and disclosed edits.

The browser checks file signatures against the declared image type. Copies made from the bundled demo JPEG carry a visible synthetic label after all adjustments and a `synthetic` flag in the edit log. The fixture is recognized by its exact SHA-256. This check cannot identify arbitrary synthetic images.

Allowed options:

```json
{"rotate":90,"brightness":1.05,"format":"jpeg"}
```

Rotation is 0/90/180/270 degrees after applying the original orientation. Brightness is a modest global factor 0.85–1.15; no local retouching, object removal, blemish hiding, fake background or generative reconstruction. Optional crop uses left/top/width/height in the rotated image, must retain at least 60% of pixels and requires cropKeepsDefectsVisible=true. The tool cannot verify that a crop actually preserves every defect; the seller must check original and output. Retain close-up images of defects and accessories.

Photo metadata removal does not anonymize visible serial numbers, faces, addresses or location clues. Do not publish photos with sensitive information. If the original contains private details, select a different real photo rather than changing the evidence. Browser converts via Canvas; Node via Sharp. Different encoders may produce slightly different pixels.

## Browser core

npm run build:core creates dist-core/resale-kit-offline.js, an ES module exposing createDraft, markdown and processBrowserPhoto. It does not upload data or fetch any external API. Users supply photo files and facts; the source URL and image remain local. For browser decoding, a compressed image may require memory before pixel-size checks; use trusted photographs and split large batches.

## MCP (local only)

Replace `/absolute/path/to/resale-kit` in your MCP client configuration (or a private local copy of [the tool descriptor](public/ai-tool.json)) with the absolute path to your checkout. Do not edit the tracked public descriptor or publish a local path. A relative script path can launch a different project from the client's working directory.

```json
{"command":"node","args":["/absolute/path/to/resale-kit/bin/mcp.mjs"]}
```

Check that `initialize` returns `serverInfo.name` equal to `resale-kit`. Both tools remain listed when native addons are unavailable.

- `create_listing_draft` takes a `facts` object matching `public/facts.schema.json`. To try the demo, pass the parsed contents of `public/demo-facts.json` as `facts`. The result includes a draft and review checklist.
- `prepare_listing_photo` takes absolute local `input` and `output` paths and an optional `options` object. Use an authorized photo and a new output path. If `sharp` cannot load, the call returns `isError: true` without writing a file. Drafts still work in the same session.

No accounts, marketplace integrations, AI API, photo uploads or automatic posting.

## Verification

npm test and npm run build:core. Tests include confirmed/unknown facts, defects, translation fallback, price validation, original preservation, EXIF removal, crop/brightness restrictions, CLI and MCP. Public demo image is an original synthetic illustration, not commercial product photography.

MIT license.

### Browser regression

Install Playwright separately or set `PW_PATH` to its module path. Set `CHROME_PATH` to select a Chrome executable. Run against the built files and their actual `_headers` without a server.

```sh
npm run build
PW_DIST=1 node tests/browser.mjs
PW_DIST=1 node tests/browser-en.mjs
PW_DIST=1 node tests/browser-pages.mjs
PW_DIST=1 node tests/browser-integrity.mjs
```

For local HTTP testing, omit `PW_DIST`, run `npm exec vite preview -- --port 18768` and use the same four Node commands. Preview uses the release headers. `TEST_URL` overrides the base URL. On macOS, leave `CHROME_PATH` and `PW_SINGLE_PROCESS` unset to use installed Chrome in normal multiprocess mode. The integrity suite exercises keyboard completion, pending imports, destructive actions and request interception in both languages.

The browser suites use synthetic inputs at 1440, 768, 390 and 320 pixels. They cover both preview languages, confirmation, review links, validation, crop safeguards, original and copy hashes, local-only interactions, and all four routes with JavaScript disabled. Screenshots go to the ignored `playwright-output/` directory.
