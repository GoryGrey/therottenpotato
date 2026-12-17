# Freebuff Sites hosting — verified configuration (v0.8.0)

**Date verified:** 15 December 2026
**Site:** `therottenpotato` (`d9e61d98-54fc-4cb5-819b-2c1f34351c6f`)
**Plan:** Freebuff Sites free hosting. No paid service, domain or add-on was purchased.

## 1. Environments and addresses

| Environment | Environment ID | URL | Published? |
| --- | --- | --- | --- |
| Preview | `8238fde1-2d5f-4709-8046-25f410e94765` | `https://therottenpotato-dg702w-preview.freebuff.site` | **Yes** — public preview |
| Production | `9f95a795-9ed6-4455-b322-129752b8da4d` | `https://therottenpotato-dg702w.freebuff.site` | **No** — not deployed or published |

The preferred address `https://therottenpotato.freebuff.page` is **not active**. DNS resolves, but an external reader receives HTTP 404. `freebuff.page` is selectable only in the Sites **Domains** panel for a production environment; it is not exposed by the Sites tool. Do not describe it as live until it serves the site.

The owner's local network (Charter) intercepts `*.freebuff.site` and `*.freebuff.page`: HTTP returns a block-page redirect and HTTPS fails TLS. External readers can reach the preview; local CLI/HTTP cannot. All local verification therefore uses Wrangler/workerd on `127.0.0.1` with the same build, bindings and seed. See section 7.

## 2. Runtime and storage

- Worker: Hono application built by `bun run build` to `dist/worker.js`; root `site.manifest.json` is the deploy manifest (`entrypoint: worker.js`, `modules[].path: dist/worker.js`, `assetsDirectory: public`).
- Static assets: `public/` (CSS, JS, images, fonts, media). The Worker also serves them through the `ASSETS` binding when the platform does not serve them first.
- Database: D1 binding `DB` in preview, resource `ebf13400-facb-4ca4-a292-fc1eca34f2ab` (`site-71780b44eb6441ea9f5b5d5b4788332a`). Schema is created idempotently by application code; there is no SQL console.
- No R2 bucket is configured. Product media is served from `public/media/`; the R2 allowance is unused.
- Secrets in preview (5 of 25): `APP_ENV`, `AUTO_APPLY_PUBLIC_SEED`, `CONTENT_SYNC_TOKEN`, `SESSION_SECRET`, `SITE_ORIGIN`. Values live only in the Sites secret store and ignored local files; they are never printed or committed.

## 3. Actual free allowances

These are the values returned by Sites inspect, not marketing copy:

| Resource | Allowance |
| --- | --- |
| Site requests | 200,000/month; 20,000/day |
| CPU time | 10,000,000 ms/month; 1,000,000 ms/day |
| D1 storage | 200,000,000 bytes |
| D1 rows read | 100,000,000/month |
| D1 rows written | 200,000/month; 20,000/day |
| R2 storage | 2,000,000,000 bytes |
| R2 Class A operations | 50,000/month; 5,000/day |
| R2 Class B operations | 500,000/month |
| Secrets | 25 across environments |
| Published sites | 20 free published sites |
| Custom subdomain | One per site, production only |
| Realtime | 20,000,000 incoming events/month; 2,000,000/day |

**Verified cost:** £0 / $0. No paid plan, domain, email provider or other service was activated.

## 4. Deploy and rollback

Preview deploy command used through the Sites tool:

```text
sites deploy
  siteId: d9e61d98-54fc-4cb5-819b-2c1f34351c6f
  environment: preview
  manifestPath: site.manifest.json
```

Successful preview deployments in this release:

| Request ID | Deployment ID | Result |
| --- | --- | --- |
| `preview-deploy-20261215-04` | `6ea894a6-2105-4bdb-bad2-96d4112f10b1` | first preview, empty D1 |
| `preview-deploy-v080-01` | `4ba90887-42e5-47d5-800f-b96366a74efe` | v0.8.0 bundle, seed failed (schema bug) |
| `preview-deploy-v080-02` | `7133c141-209b-4551-a172-95fbd689417e` | media-manifest fix |
| `preview-deploy-v080-03` | `e86cddec-7a0b-42dd-a297-faf059795d4b` | multi-statement schema fix |
| `preview-deploy-v080-04` | `2c880e7f-1aca-4142-bb52-486a515b1212` | asset-origin fix; seed succeeded |
| `preview-deploy-v080-05` | `a9445de7-9225-49a2-808b-744bd63b658b` | final v0.8.0 build (software visuals, score-verification seed) |
| `ben3-review-preview-20261216a` | `5bf1338c-a82a-4cf4-b387-ff7e14a4d208` | BEN3 review and public review media |
| `ben3-review-preview-20261216b` | `41e6d6a1-6f8c-4ae9-97c7-9957af09505a` | BEN3 review media fix |
| `ben3-disclosure-preview-20261216a` | `193ec692-f64e-4016-923d-04af0ba8db9d` | BEN3 byline, research credit and concise AI disclosure |
| `bootstrap-fastpath-preview-20261217a` | `4c35035a-cae4-4f9a-ac59-9fc0e41b2ab2` | bootstrap fast path; no repeated seed import per request |
| `audit-visuals-preview-20261217a` | `ea76cb55-919a-413a-860f-dda8e5821d9b` | audit content/data fixes, charts, figures and diagrams |
| `audit-visuals-preview-20261217b` | `0a95012f-c896-4aad-9dab-1094c507453a` | final audit deploy: hardware-identity machine count |

Sites exposes deploy, inspect and `set_published`. It does **not** expose a one-click code rollback. The supported rollback path is:

1. Keep every verified release commit/tag and its `dist/worker.js` + `site.manifest.json`.
2. Redeploy the previous verified commit's build to preview.
3. Use `bun run sync:rollback` for **content** rollback (see `docs/CONTENT_SYNC.md`), not for code.
4. Production is unpublished; no production rollback has been exercised.

Unpublishing keeps code, data, secrets and URL. Do not delete the site to take it offline.

## 5. Preview content bootstrap

Freebuff Sites has no SQL console, so the Worker bundles `data/seed/public-content.json` and `data/seed/public-media-manifest.json`. With `AUTO_APPLY_PUBLIC_SEED=1`, the first request to a non-sync route (when the bundled seed digest changes):

1. creates the schema idempotently;
2. verifies scores and the published media digests;
3. applies the public seed with the same diff/upsert engine as the authenticated sync endpoint;
4. records a `bundled` run and short-circuits later isolates when the latest successful run has the same seed digest.

This path only writes public tables. It never creates users, sessions, subscribers, community records or admin accounts. After the 17 December 2026 audit the preview holds 64 products, 44 published articles, 54 accepted reviews, 171 score snapshots, 88 score-verification rows, 4 experiments (2 completed, 2 planned), 17 benchmark rows and 12 approved media records, with 0 demo rows.

## 6. Production gate

Production is **not deployed or published**. Before any production deploy the owner must approve:

- the public launch and the final production origin;
- a production `SESSION_SECRET` and `CONTENT_SYNC_TOKEN` (different from preview);
- production D1 creation/attachment and a backup/restore drill;
- the custom domain/`freebuff.page` choice in the Sites Domains panel;
- the GitHub visibility/licence decision in `docs/GITHUB_RELEASE_AUDIT_080.md`;
- legal/privacy/editorial launch review.

Do not copy preview secrets to production. Do not publish production to test it.

## 7. Connectivity failure: root cause and remedy

Checked 2026-12-15 at 13:54–13:57 UTC.

**The hosted preview is up.** The platform reports preview `published: true` and deploy `preview-deploy-v080-05` succeeded. Quota is healthy. External fetches return `/api/health` 200 (`{"ok":true,...}`), `/` 200, `/reviews` 200, `/labs` 200 and `/newsletter` 200. DNS resolves to Cloudflare and TLS is correct.

**The owner's ISP blocks both Freebuff hosting domains.** From this network, TCP port 443 to `*.freebuff.site` and `*.freebuff.page` is intercepted. The peer returns a plain HTTP `302` to `https://block.charter-prod.hosted.cujo.io/warn.html` with the text "Suspicious Site Blocked" (Spectrum Security Shield). The block is:

- domain-wide: random subdomains of both domains are blocked as well;
- SNI-based, not DNS-based: DNS returns the correct Cloudflare addresses, so a DNS change or DNS-over-HTTPS will not help;
- upstream of the router: it is enforced by the Spectrum account setting.

`freebuff.com` and `freebuff.dev` are not blocked, but neither serves Sites. `freebuff.app` is a Vercel catch-all that returns `DEPLOYMENT_NOT_FOUND`. `freebuff.dev` returns 404. A custom subdomain needs the owner's own domain, so it cannot fix this without a purchase.

**Remedy (owner action).** Allow `freebuff.site` and `freebuff.page` in Spectrum Security Shield, using the My Spectrum app (Residential) or `spectrumbusiness.net` (Business). Until then, open the site on mobile data or a phone hotspot, or through a VPN.

**Platform action.** Report the false positive to Freebuff support (`support@freebuff.com` or the Discord help forum) and ask for recategorisation with Spectrum/CUJO. The block affects every Freebuff Sites user on Spectrum.

**Local verification limitation (15 December 2026).** Local `curl`, Node, Bun and Chrome could not reach the preview at that time: HTTP redirected to the block page and HTTPS failed with `SEC_E_INVALID_TOKEN` / `wrong version number`. External `read_url` was then the only verified route to the preview from this machine. The local workerd server (`bun x wrangler dev` under Node) uses the same Worker, D1 schema, assets and seed for sync, rollback, browser smoke and screenshots. Never claim a local CLI login or sync against the preview succeeded.

**Update 17 December 2026.** Local `curl` and headless Chrome reached `https://therottenpotato-dg702w-preview.freebuff.site` directly during the audit: 220/220 pages and 51/51 assets returned HTTP 200, and 44 desktop/mobile browser renders completed with 0 failed requests. The earlier Spectrum block was not observed in this session. The section above is kept as the historical record of the 15 December diagnosis.
