# Changelog

All notable changes to **文枢工坊 · QuillAxis** are documented here.

## [3.7.0] — QuillAxis Rebrand, Inspiration Radar, Short Story Studio & Flat Editorial System

### Highlights
- **Brand Identity & Design System**: Renamed to **文枢工坊 · QuillAxis** with a bespoke **朱砂书印** vector brand icon (`icon.svg` + matching sidebar emblem), codified in [DESIGN.md](./DESIGN.md) under a crisp flat editorial hierarchy (zero bevels, zero resting shadows, 10 allowlisted `--dsw-alias-*` host tokens, zero literal CSS colors).
- **Inspiration Center Strategy Radar (`InspirationHub`)**: Added a 5-axis interactive SVG Strategy Radar (`traffic / save / search / trust / hotspots`), 3-column Bento cockpit with runway & shortfall 1-click AI fill, funnel-coded multi-column Topic Card board, and hotspot source distribution & signal bars.
- **Viewpoint-Matched WeChat Figures & Nano Banana Prompts**: WeChat Official Account design now extracts正文 viewpoints (`bodyViewpoints`) for deterministic `1 + N` cover & inline figures; upgraded `src/ai.js` image prompts with the 6-part Nano Banana visual formula and added 1-click **Brief Enhancer** (`enhanceCreativeBrief`).
- **Novel Cover Studio & Story AI Consultant (`novel.chat`)**: Added a full Novel Cover Studio (8 genre-matched themes, 4 layouts including vertical calligraphy with vermilion seal, 3 aspect ratios `3:4` / `2:3` / `16:9`, live SVG preview, AI art direction, local HD PNG rendering via `@napi-rs/canvas`, background art upload/AI generation, and shelf thumbnail sync) plus a context-aware read-only Story AI Consultant drawer (`Ctrl+/`) grounded in brief, bible, open threads, and active chapter prose.
- **Short Story Mode & Full-Stack Hardening**: Added single-loop short-story creation, pacing bars, dirty-save guards before preview, `Ctrl/Cmd+S` / `Escape` ergonomics, fixed `ToastStack` `t` prop on InspirationHub platform switch, hardened RSS/Atom & HTML extraction (`src/hotspots.js`, `src/article-extract.js`), and expanded the automated suite to **347 passing tests**.
- **WeChat Official Account + Browser Draft Helpers**: Full support across Xiaohongshu carousels (16 styles / 13 layouts / browser draft assistant), WeChat deep long-form articles (10 structural layouts + 14 themes + AppID/AppSecret draft push), and Fanqie novel batch TXT/draft export.
- **Comprehensive Security & Stability Audit Fixes**:
  - Hardened CLI/API provider execution (`src/agent-providers.js`), tool action allowlists & body caps (`src/index.js`), IPv6/redirect SSRF & bounded streaming reads (`src/article-extract.js`, `src/hotspots.js`, `src/media.js`), SVG & WeChat HTML sanitization + preview CSP (`src/visual.js`, `src/wechat-format.js`), and TTS worker lifecycle/URL/path validation (`src/tts.js`).
  - Fixed rendering/audio/pipeline defects (`src/video.js`, `src/editorial.js`, `src/writing-system.js`, `src/ai.js`), model/locale/CSS token gaps (`src/model.js`, `src/locales.js`, `src/client.js`, `src/style.css`), and consolidated build output to `dist/v370` with multiline ESM stripping and i18n verification.

## [3.4.0] — Open-Source Commercial Release

### Highlights
- **Bento Editorial Creation Home (`开始创作`)**: Redesigned the launchpad into a compact, zero-waste 2-column Bento cockpit with a sculptural hero composer on the left, live 8-style interactive miniature poster showcase + studio analytics & connection readiness on the right, recent notes above the fold, and a 5-method interactive blueprint strip below.
- **Full-Height Dockable & Resizable AI Co-Pilot Studio (`StudioCoPilotPane`)**: Dedicated split-pane AI command center (`Ctrl+K`) with 1-click Left/Right docking (`⇥`/`⇤`), smooth drag-to-resize (`300px–560px`), 30 `/` slash commands + natural language omni-control, contextual starter cards, live tracked run badges with 1-click candidate adoption, and `↑`/`↓` prompt history.
- **Direct-Edit `revise` Fast-Track & Dynamic Length / Concrete Tool Enforcement**: Natural-language revisions (such as *"扩到 900 字，要有实际的工具推荐"*) now execute in **1 primary model call** (with at most 1 bounded repair if local checks flag missing depth or generic filler), accurately honoring custom word-count targets (`~550` / `~900` / `~1200` chars) and concrete named tools.
- **8 Built-in 1242×1656 Editorial Visual Styles (Free Local Rendering)**: Added **Matcha Studio (森系抹茶)** and **Klein Gallery (克莱因画廊)** alongside Obsidian Gold, Kinfolk Linen, Swiss Grid, Song Celadon (with authentic vermilion seal `印`), Cobalt Cyber, and Bordeaux Velvet — complete with multi-slide carousel progress indicators.
- **Zero-Lock-In Data Portability**:
  - Export any note & ordered slide deck to clean YAML-frontmatter **Markdown (`.md`)** (via button or `/exportmd`).
  - Import existing **Markdown / plain text** drafts directly from the Library into ready-to-edit carousel notes.
  - Export / import full **Workspace JSON Backups** (notes + account personas, strictly zero API keys/secrets).
- **Desktop-Grade Productivity & Resilience**:
  - 30-step local **Undo / Redo** (`Ctrl+Z` / `Ctrl+Shift+Z`), `Ctrl+S` quick save, `?` **Keyboard Shortcuts & Slash Commands modal**, and floating **Toast notifications**.
  - **Duplicate Note** (`/duplicate`), **Duplicate Slide** + **AI Polish This Page**, **Candidate vs Current Diff View**, stale-candidate recovery, and **React Error Boundary**.
- **Standalone Open-Source Dev Preview (`npm run preview`)**: Full browser sandbox (`scripts/dev-preview.mjs`) with live `@napi-rs/canvas` 1242×1656 rendering, dark/light switcher, and ZH/EN switcher — runnable without DeepSeek Harness Desktop.
- **Expanded Verification Suite**: 157 automated unit & integration tests covering storage, revisions, bounded AI orchestration, direct-edit fast-track, all 8 PNG render styles, Markdown/JSON portability, bilingual parity, and Harness CSS token compliance.

## [3.3.0] — Native Full-Page Infographic & Editorial Compositor
- Added local 1242×1656 Chinese editorial infographic compositor (`src/editorial.js`) and optional native full-page AI image generation mode with strict portrait dimension validation and byte-for-byte PNG preservation.
- Added Dual Phone Simulator (Post Detail + Xiaohongshu Explore Feed preview) and 6-axis Editorial Radar Matrix.

## [3.2.0] — Connection Hub & Endpoint-Scoped Credentials
- Separated text model routes (DSH managed) and independent OpenAI-compatible image API endpoints with read-only `GET /models` checks, settings optimistic locking, and endpoint-scoped key isolation.

## [3.1.0] — Writing System 1.1.0 & Durable Revision Comparison
- Introduced 5 structured writing methods, 3-tier diagnostic severities (`block` / `warn` / `info`), deterministic local checks without fabricated numeric scores, and durable before/after repair snapshots.
