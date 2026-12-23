# Maintainer & Agent Guide — Open World (Web) (`open-world.win`)

## Standard Maintenance Checklist
- **Releases & caching**: Never hardcode `?v=...` or `assets/...` paths; source files link plain `js/` and `css/`. `scripts/build_site.py` puts each release's code in `assets/<content hash>/` (cached for ever, last 10 kept) and stamps icons, manifest, and OG image with `?v=`. `.github/workflows/deploy.yml` publishes the new code first, confirms every file is live, then publishes the page. New top-level public files must be added to `PAGE_FILES` in that script.
- **Visual / UI changes**: After changing gameplay art, HUD layout, or themes, run `node scripts/capture_media.mjs` to refresh `og-image.png`.
- **100% self-contained & private**: Keep all fonts, scripts, libraries, and models self-hosted with zero external runtime requests, zero trackers, and strict CSP in `_headers`.
- **Verification & PRs**: Run `npm test && npm run lint` locally, submit changes via pull request, wait for CI to pass, and merge to `main` (which deploys automatically to Cloudflare Pages).
