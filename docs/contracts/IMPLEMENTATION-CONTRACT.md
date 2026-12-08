# Creator studio v2 implementation contract

All work updates this one package, preserving PACKAGE, PANEL, ENDPOINT and DOMAIN names. Existing V1 fields and operations remain usable. UI uses the same ctx.connection.rpc.call('/api', ENDPOINT, payload) envelope. Host uses exact ctx.connection.fetch.register routes; never a shared RPC interceptor or custom channel.

## Ownership
- Backend agent: src/store.js, src/index.js, src/ai.js, src/runner.js and backend tests only. No package/build/client/style edits.
- UI agent: src/client.js, src/model.js, src/locales.js, src/style.css only.
- Main agent: src/media.js, image/render/export tests, package/build/patch/resources and final integration.

## Data
Note retains id/platform/revision/title/idea/body/topics/pages/status/createdAt/updatedAt. Add optional accountId, titles:string[], design:{style:string,palette:string[],template:string}, review:{summary:string,issues:string[]}. Each page retains id/heading/copy and adds optional imagePrompt:string, rawAssetId:string, assetId:string, template:string. Default 4 pages (cover+3), permitted 3..9. New fields optional for V1 compatibility. account={id,name,field,audience,voice,visualStyle,pillars:string[],revision}. Version={id,noteId,note,createdAt,label}. Public asset={id,noteId,pageId,kind:'raw'|'composed',mime,width,height,createdAt}; persisted asset additionally has data:string base64. Never return asset.data in lists/state/tools. All writes durable before success.

Run={id,noteId?:string,accountId?:string,stage,status,progress:number 0..100,message,baseRevision?:number,input:{brief?,instruction?,pageCount?,pageId?},result?:object,error?:{code,message},createdAt,updatedAt}. Stages account/topics/draft/design/review/revise/full/images/compose. Status queued/running/awaiting-confirm/completed/failed/cancelled/interrupted/unknown. Text outputs validated objects, not placeholders. Runs survive panel closure; interrupted Host jobs are marked recoverable, never silently replay image requests.

## Operations (payload action strings)
- Existing list/read/create/update unchanged, but update.patch accepts new optional fields. create optionally idea,accountId.
- state -> {notes: summaries[],accounts:Account[],runs:RunSummary[],settings:PublicSettings}. RunSummary can include result when bounded; run.read returns full run. List summaries include pageCount and thumbnail asset id if present.
- account.save {account:partial Account with optional id,revision} -> {account}
- settings.read -> {settings}; settings.save {image?:{baseUrl,model,size,quality,apiKey?},text?:{provider,model}} -> {settings}. apiKey only UI userAction path, never tools. Empty/omitted key preserves existing key. PublicSettings={image:{baseUrl,model,size,quality,hasKey},text:{provider,model},capabilities?:object}. Default text selection follows DSH agentDefaultModel; user setting optional. Read masks key entirely.
- run.start {stage,noteId?,accountId?,brief?,instruction?,pageCount?:3..9,pageId?} -> {run}. Async starts immediately except stage images, which returns awaiting-confirm without paid work. full generates text+design into a candidate, then completed; images are separate explicit confirmed step.
- run.read {id} -> {run}; run.cancel {id} -> {run} (AbortController plus persisted state)
- run.adopt {id,revision?:number} -> {note?,account?}. Explicit candidate adoption; enforce source revision and preserve user edits. Topics results are chosen by UI creating a note from selected title+angle; account result adoption saves account. full/draft/revise result={title,titles,idea?,body,topics,pages,design?,review?}; design result={design,pages}; review={review}; topics={topics:[{id,title,angle,audience,reason,outline:string[]}]}; account={account:{name,field,audience,voice,visualStyle,pillars}}; images/compose result={pages:[...full page with image ids]}.
- images.confirm {id} -> {run}. ONLY ctx HTTP UI userAction:true, must verify stored awaiting-confirm run and freeze input hash/snapshot before generating. Tool may request preparation but cannot confirm/pay. No model-callable authority granting. ID repeat returns same existing job.
- versions.list {noteId} -> {versions:[{id,noteId,createdAt,label}]}; versions.restore {id,revision} -> {note}, preserve prior version before restoring.

## UI
Single sidebar entry. Main tabs Create/Library/Accounts/Tasks/Settings (localized zh/en). Create: brief box, account select and page count, AI topics and direct full-draft actions; topic cards flow into note. Studio steps Text/Design/Images/Review; editable fields and natural-language revise input; actual image preview from asset URL; latest candidate preview + adopt explicitly, per-page regenerate uses run.start images with pageId then confirmation. Show task progress and recoverable errors immediately. Global active-run polling 1-3s while active, abort and dispose on unload, no independent setInterval leaks. Inputs keep dirty edits across refresh/poll. UI must distinguish candidate from adopted content and never mark full publish-ready while raw/composed images absent. Public settings include image API fields and password key input (do not echo saved key); explain Codex login does not include image API. Billing confirmation includes exact page count, prompts, provider/model/size/quality and warns unknown cost. No secrets in tools or logs. Export ZIP and preview ordered generated PNG images. Buttons remain usable after errors.

## Media module interface (main authors)
`export function createMediaService(ctx, { saveAsset, getAsset })` where callbacks persist/read full assets; exports object:
- `hasKey():Promise<boolean>` and `setKey(apiKey):Promise<void>` use ctx.credentials record only.
- `generatePage({note,page,settings,signal,requestId}):Promise<PublicAsset>` settings=image config only; returns raw asset descriptor (already saved); caller persists rawAssetId. Single paid submission; no blind retries after timeout/network unknown outcome. Explicit error code image-outcome-unknown for ambiguous failures.
- `composePage({note,page,rawAssetId?,signal}):Promise<PublicAsset>` read raw via callback, create 1242x1656 PNG with exact heading/copy/system Chinese font; theme-independent export design palette; save composed asset. Missing raw image explicitly fails (no pretending image generation succeeded).
- `exportZip({note}):Promise<Uint8Array>` require all page.assetId composed artifacts, writes ordered PNGs+title/body/topics text+nonsecret manifest; throws missing-assets if incomplete.
- `assetResponse(id):Promise<Response>` validates lookup, returns actual image bytes with no-store.

Backend creates media with domain.table('assets') callbacks; tables schema for assets accepts data base64 and required metadata. src/index.js additionally exports GET exact fetch routes `/api/creator-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6/asset?id=<id>` and `/export?id=<noteId>` calling backend methods. All transport auth remains DSH Connection. UI URLs are document-relative `api/creator-ddb4f4db-af94-4322-a17f-a5fa90ae9aa6/asset?id=...` and `/export?id=...` so desktop carrier sees /api.

Runner images uses source note frozen at run creation, calls generatePage then composePage per page, stores each success in run.result.pages incrementally. Preserve successful pages if later failures. Status unknown on ambiguous paid outcome; do not replay. Retry uses new explicit run restricted to failed page and new approval. Image input cannot mutate after approval; identity is run id + page id. Full-draft stage stops before paid images. Render-only compose stage does not call generator.

## Quality gates
Restore/migrate V1 without data loss; no toy fallback outputs; live Codex text run is required. Image config absence is an honest not-configured state. Test real DSH activation, authenticated HTTP and async polling, current model success/failure, candidates/conflicts, paid dedup/cancel/unknown outcome, Chinese PNG dimensions and ZIP contents, unload/restart behavior. Do not claim live paid generation verified without user-provided API and explicit real submission. No profile hand-writes; use plugin_manager final install only (main). No automatic external publishing or social data collection.
