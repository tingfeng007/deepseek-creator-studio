# Contributing to 文枢工坊 · QuillAxis / 参与贡献指南

Thank you for your interest in contributing to **文枢工坊 · QuillAxis**!

## Quick Start

```bash
# 1. Install dependencies
pnpm install   # or npm install

# 2. Build Host modules & browser client bundle
npm run build

# 3. Run the full automated test suite
npm run check

# 4. Launch standalone browser preview (no DSH Desktop required!)
npm run preview
# Open http://127.0.0.1:47831/ (supports ?theme=dark&lang=en)
```

## Project Layout

```text
├── src/
│   ├── index.js           # DSH plugin entry, authenticated HTTP routes & tool registration
│   ├── store.js           # Durable storage (V4 schema, backward-compatible V1–V3), optimistic locking
│   ├── ai.js              # Bounded multi-stage, Nano Banana image prompts & 1-call direct-revise
│   ├── writing-system.js  # Versioned 5-method writing handbook & deterministic local checks
│   ├── visual.js          # 16 signature visual style palettes, typography & 13 layout policies
│   ├── editorial.js       # 1242×1656 / 2.35:1 / 16:9 local Chinese infographic renderer (@napi-rs/canvas)
│   ├── media.js           # Paid image API client, raw/composed asset store & ZIP exporter
│   ├── connections.js     # Registered DSH catalog discovery & read-only endpoint checks
│   ├── runner.js          # Background job runner, cancellation & graceful unload settlement
│   ├── model.js           # Pure client state store, radar geometry, brief enhancer, Markdown & JSON backup
│   ├── novel-client.js    # Novel Studio UI (long serial & short-story mode)
│   ├── locales.js         # Complete Chinese (zh) & English (en) dictionaries
│   ├── client.js          # React 18 UI (Studio, Inspiration Radar, Library, Accounts, Tasks, Settings)
│   └── style.css          # Theme-token-only flat responsive stylesheet (see DESIGN.md)
├── scripts/
│   ├── build.mjs          # Zero-bundler build, syntax verification & strict invariant checks
│   └── dev-preview.mjs    # Standalone browser preview with live local PNG rendering
├── tests/                 # Node native test runner suites (unit, integration, PNG/ZIP, UI state)
└── docs/                  # Architecture specs, contracts & showcase screenshots
```

## Mandatory Invariants (Checked Automatically)

Before opening a pull request, make sure `npm run build && npm run check` passes cleanly:

1. **Theme Tokens Only in CSS (`DESIGN.md`)**: `src/style.css` MUST NOT contain raw `#hex`, `rgb()`, `rgba()`, `hsl()`, or `hsla()` color literals, and may ONLY reference the 10 allowlisted Harness host tokens (`--dsw-alias-*`) documented in [DESIGN.md](./DESIGN.md) plus `color-mix(in srgb, ...)`.
2. **100% Bilingual Parity**: Every UI string added to `dictionaries.zh` in `src/locales.js` must have a matching key and identical `{placeholder}` variables in `dictionaries.en`.
3. **Preserve Security & Editorial Boundaries**:
   - Never bypass `userAction: true` for paid image confirmations or API key mutations.
   - Never include credentials or API keys in public settings, exports, or backups.
   - Never silently overwrite a saved note with an AI candidate or invent fake `/100` quality scores.
4. **Add Tests for New Behavior**: Put new pure logic in `src/model.js` or `src/writing-system.js` with deterministic unit tests in `tests/`.

## Submitting a Pull Request

1. Fork the repository and create a focused branch (`feat/...` or `fix/...`).
2. Run `npm run build && npm run check` and verify your changes visually via `npm run preview` in both light and dark themes.
3. Keep PR descriptions clear and include before/after screenshots for UI changes.
