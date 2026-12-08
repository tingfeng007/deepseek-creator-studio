# Security & Billing Policy / 安全与计费边界声明

**文枢工坊 · QuillAxis** is designed with strict credential isolation, explicit billing gates, and honest editorial boundaries.

## Credential & Secret Isolation
- **Endpoint-scoped API keys**: Image API credentials are bound to the canonical API base URL and stored exclusively inside DeepSeek Harness (DSH) encrypted credentials — never inside public settings, client state, logs, Markdown exports, or JSON workspace backups.
- **No secret echo or redirect forwarding**: The settings password input accepts only new secrets and clears immediately after saving. Connection checks (`GET /models`) run with `redirect: 'manual'` and never forward `Authorization` headers across redirects.
- **UI-only credential mutations**: Saving or clearing an API key requires an explicit `userAction: true` signal from the authenticated UI and cannot be triggered autonomously by LLM tool calls.

## Paid Image Generation Safety
- **Zero-cost default**: New notes default to local 1242×1656 Chinese editorial rendering (`@napi-rs/canvas`), requiring no external image API or paid quota.
- **Frozen confirmation gate**: Paid image API generation is strictly two-phase — requests are frozen with exact prompts, dimensions, model, and quality, and only execute after an explicit UI user confirmation (`images.confirm` with `userAction: true`).
- **No silent auto-retry**: Ambiguous or interrupted paid responses are marked `unknown` / `interrupted` and never automatically re-submitted.

## Data Integrity & Editorial Honesty
- **Explicit candidate adoption**: AI drafts, revisions, designs, and reviews are stored as separate candidates and never silently overwrite saved notes or unsaved local drafts.
- **No fabricated numeric scores**: Local deterministic checks and 6-axis AI editorial reviews surface structured findings (`block` / `warn` / `info` and `pass` / `revise` / `human`) without invented `/100` scores.

## Reporting a Vulnerability
If you discover a security issue, credential leak vector, or billing-gate bypass, please open a private security advisory on GitHub or contact the repository maintainers before publishing exploit details publicly.
