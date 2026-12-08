# 文枢工坊 · QuillAxis — DESIGN.md (Semantic Design System)

> **Source of Truth** for all UI surfaces, tokens, typography, responsive layouts, accessibility guardrails, and AI visual/prompt generation inside **文枢工坊 · QuillAxis** (`@dsh-local/view-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6`).

---

## 1. Visual Theme & Atmosphere

- **Design Identity**: **朱砂书印 × 雅致编辑部（Atelier Quiet Luxury + Atmospheric Glass Depth）**.
- **Mood**: Focused, tactile, high-craft editorial workspace. Opens directly into live creation tools without marketing hero bloat (`gemini-frontend-design` §2).
- **Brand Mark**: `icon.svg` — Deep ink-charcoal squircle, subtle axis compass ring, warm rice-paper ivory fountain-pen nib, and cinnabar vermilion breather pivot & chop seal.

---

## 2. Color & Surface Architecture (Strict Zero-Literal-Color Invariant)

**Hard Build Rule**: `src/style.css` MUST contain **zero** hardcoded literal colors (`#hex`, `rgb()`, `rgba()`, `hsl()`, `hsla()`). Every color MUST derive from the **10 allowlisted Harness host tokens** and `color-mix(in srgb, ...)`:

| Host Token | Functional Role |
|---|---|
| `--dsw-alias-bg-base` | Primary elevated card / canvas surface |
| `--dsw-alias-bg-layer-1` | Secondary recessed workspace layer |
| `--dsw-alias-bg-layer-2` | Subtle tracks, pill fills, neutral badges |
| `--dsw-alias-border-l2` | Hairline structural borders |
| `--dsw-alias-brand-primary` | Primary interactive accent & active state |
| `--dsw-alias-label-primary` | High-contrast headings & body prose |
| `--dsw-alias-label-secondary` | Muted metadata, captions, axis labels |
| `--dsw-alias-state-success-primary` | Completed / save-funnel / ready states |
| `--dsw-alias-state-warn-primary` | Warning / shortfall / search-funnel states |
| `--dsw-alias-state-error-primary` | Error / destructive / blocked states |

### 5-Tier Atmospheric Surface & Glass Ladder (Derived in `.cs-ddb4-root`)
1. `--cs-ddb4-surface-lowest`: `color-mix(in srgb, var(--dsw-alias-bg-layer-1) 64%, var(--dsw-alias-bg-base))` — recessed wells & tracks
2. `--cs-ddb4-surface-low`: `color-mix(in srgb, var(--dsw-alias-bg-layer-1) 36%, var(--dsw-alias-bg-base))` — nested radar/sub-cards
3. `--cs-ddb4-surface`: `var(--dsw-alias-bg-base)` — primary cards & inputs
4. `--cs-ddb4-surface-high`: `color-mix(in srgb, var(--dsw-alias-bg-layer-2) 58%, var(--dsw-alias-bg-base))` — raised controls & hover states
5. `--cs-ddb4-glass` / `--cs-ddb4-glass-strong`: translucent `color-mix` + `backdrop-filter: blur(10px–14px)` + `--cs-ddb4-glass-border` + `--cs-ddb4-specular-top` for floating popovers, composer focus rings, and KPI overlays.

### Curated Editorial / SVG Export Palettes (Generated Media Only)
- **听风朱砂（公众号首选）**: `#FBF8F3` paper / `#1C1B19` ink / `#B23A2E` cinnabar
- **Anthropic 暖纸刊物**: `#F5F2EB` paper / `#1A1917` ink / `#C96442` terracotta
- **Linear 曜黑极简**: `#09090B` obsidian / `#F4F4F5` ink / `#818CF8` cool indigo
- **Swiss 瑞士建筑网格**: `#F7F7F5` paper / `#111111` ink / `#D93025` Bauhaus red

---

## 3. Typography & Hierarchy (`gemini-frontend-design` Discipline)

- **2-Font Discipline**:
  - Display / Editorial Titles: `--cs-ddb4-serif` (`"Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif`)
  - UI & Body Copy: Host system sans-serif stack (zero external CDN font requests)
- **3-Size Body Scale**:
  - Primary body & prose: `14px` (`line-height: 1.6`, reading measure `<= 65ch`)
  - Controls, buttons, card titles: `13px–13.5px`
  - Secondary metadata, badges, axis labels: `11px–12px`
- **Numeric Discipline**: All counters, KPIs, latency badges, ranks, and radar readouts use `font-variant-numeric: tabular-nums`.

---

## 4. Component Stylings & Layout Rhythm

- **Concentric Radii**: `9px` buttons/inputs (`--cs-ddb4-r-sm`) · `12px` cards (`--cs-ddb4-r-md`) · `16px` containers/cockpits (`--cs-ddb4-r-lg`) · `999px` pills.
- **Crisp Flat Editorial Elevation**: Zero 3D bevels (`--cs-ddb4-specular: 0 0 0 0 transparent`), zero resting card/button/input drop shadows (`--cs-ddb4-shadow-xs/sm: none`), and zero pop-up `translateY` hover lifts. Hierarchy relies on `1px` hairline borders and tonal surface contrast, reserving ultra-light shadows (`--cs-ddb4-shadow-md/modal`) strictly for floating popovers, modals, and toasts.
- **Inspiration Center**: 3-column Strategy Radar Bento Cockpit (`212px` 5-axis SVG radar · `1fr` KPI banner + 2×2 funnel tiles + inline pipeline bar · `210px` shortfall action card) above a funnel-accented multi-column card board (`minmax(272px, 1fr)`).
- **Container-Query Responsiveness (`@container`)**: `.cs-ddb4-root` and `.cs-ddb4-content` declare `container-type: inline-size`; breakpoints at `<=820px`, `<=580px`, and `<=485px` collapse grids cleanly without overflowing the host pane.

---

## 5. Accessibility & Motion Guardrails (`a11y-debugging`)

- **Focus Rings**: Every interactive button, chip, input, and SVG radar vertex exposes `:focus-visible` (`2px solid var(--dsw-alias-brand-primary)`).
- **Hit Targets**: Desktop compact icon buttons (`>= 30px`) and SVG radar hit circles (`r = 18`); touch devices (`@media (pointer: coarse)`) expand interactive targets to `>= 44px × 44px`.
- **Contrast & Reduced Motion**: All text/label pairs meet WCAG AA contrast across dark and light modes; `@media (prefers-reduced-motion: reduce)` disables non-essential transitions and transforms.

---

## 6. AI Visual & Prompt Contracts

- **Nano Banana 6-Part Image Formula** (`src/ai.js`): Every `imagePrompt` specifies `(1) Subject & Action + (2) Tactile Scene & Materials + (3) Lighting & Mood + (4) Framing & Lens + (5) Medium & 3-Color Palette + (6) 45–60% Focal Balance & >=12% Margin` (forbidding floating 3D neon cubes or garbled text).
- **Brief Enhancement** (`enhanceCreativeBrief` in `src/model.js`): Evaluates raw user prompts across 6 dimensions (`platform`, `audience`, `structure`, `voice`, `visual`, `guardrails`) and appends only missing specifications idempotently.
