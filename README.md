# Resale Kit

Prepare honest, bilingual listings for used electronics and cameras. It creates **drafts only** from seller-confirmed facts, never publishes, and never invents specifications, functionality, condition, buyers, or market valuations. Prepare real photographs through ordinary non-generative edits while preserving the original.

## Browser workspace

Open https://resale-kit.wiki-power.com/ or run `npm ci && npm run build && npm exec vite preview` locally. The workspace supports up to 12 photos, individually adjusted. Data is in memory only, not persisted or uploaded. Reloading loses the session.

## Local command line

Node.js 22 and npm. From the project:

```sh
npm ci
node bin/resale-kit.mjs draft public/demo-facts.json
node bin/resale-kit.mjs draft your-confirmed-facts.json --format md --output draft.md
node bin/resale-kit.mjs photo original.jpg prepared.jpg --manifest edits.json
```

The demo is fictional and explicitly labeled. It is not an item for sale. All outputs are created as new files; existing files are never overwritten. Input images remain unchanged.

## Confirm facts, don't guess

See public/facts.schema.json and public/demo-facts.json. Each fact has a value or language-specific zh/en text and confirmed boolean, which should be set to true only when the seller verifies the information.

- Use the exact brand and model printed on the device or provided by its owner; unknown stays unknown. A photo is not reliable evidence of internal hardware or variant.
- Enter confirmed specifications, function test result (passed/failed/not_tested), included accessories and visible defects. Unknown tests, defects or accessories remain explicitly unconfirmed.
- “No visible defects observed” requires confirmed inspection and does not imply absence of hidden faults. Any confirmed failure/defect is disclosed even if a condition grade conflicts with it.
- Bilingual labels and sentence templates are generated automatically. Confirmed facts without language-specific translations keep the seller's original wording rather than inventing a translation.
- An asking price is used only when confirmed. User-supplied comparable prices may be summarized per currency with low/median/high/count/sources. That is not a valuation, conversion rate, scraped market price or sale estimate.
- The report contains a review checklist and omitted unconfirmed information. Review before manually publishing.

## Honest photo preparation

The app accepts JPEG, PNG and WebP, one image at a time, up to 25 MB and 24 megapixels. Original files are retained. Exported JPEG/PNG removes embedded EXIF, XMP and IPTC metadata by default. The output has an audit manifest with original/output SHA-256, dimensions and disclosed edits.

Allowed options:

```json
{"rotate":90,"brightness":1.05,"format":"jpeg"}
```

Rotation is 0/90/180/270 degrees after applying the original orientation. Brightness is a modest global factor 0.85–1.15; no local retouching, object removal, blemish hiding, fake background or generative reconstruction. Optional crop uses left/top/width/height in the rotated image, must retain at least 60% of pixels and requires cropKeepsDefectsVisible=true. The tool cannot verify that a crop actually preserves every defect; the seller must check original and output. Retain close-up images of defects and accessories.

Photo metadata removal does not anonymize visible serial numbers, faces, addresses or location clues. Do not publish photos with sensitive information. If the original contains private details, select a different real photo rather than changing the evidence. Browser converts via Canvas; Node via Sharp. Different encoders may produce slightly different pixels.

## Browser core

npm run build:core creates dist-core/resale-kit-offline.js, an ES module exposing createDraft, markdown and processBrowserPhoto. It does not upload data or fetch any external API. Users supply photo files and facts; the source URL and image remain local. For browser decoding, a compressed image may require memory before pixel-size checks; use trusted photographs and split large batches.

## MCP (local only)

```json
{"command":"node","args":["/absolute/path/to/resale-kit/bin/mcp.mjs"]}
```

- create_listing_draft: accepts {facts} using facts.schema.json. Returns a structured draft and review checklist.
- prepare_listing_photo: accepts absolute local input/output paths and optional rotate/brightness/format/crop options. Reads only the specified authorized photo; output path must be new. Returns an adjustment manifest.

No accounts, marketplace integrations, AI API, photo uploads or automatic posting.

## Verification

npm test and npm run build:core. Tests include confirmed/unknown facts, defects, translation fallback, price validation, original preservation, EXIF removal, crop/brightness restrictions, CLI and MCP. Public demo image is an original synthetic illustration, not commercial product photography.

MIT license.

Browser regression: install Playwright separately or set `PW_PATH` to its module path; `CHROME_PATH` can select Chrome. Start Vite preview on port 18768 and run `node tests/browser.mjs`. Set `TEST_URL` for deployed site.
