# Application icons

These bundled 64px PNGs identify applications across operating systems. Brand marks come from [gilbarbara/logos](https://github.com/gilbarbara/logos) (CC0 collection) and the official app repositories. Pinned revisions, artwork URLs, and project links are recorded in `web/lib/app-logo-sources.json`. Rebuild upstream artwork with `bun run --cwd web scripts/app-logos.ts`. Application names, logos, and trademarks belong to their respective owners. Official project links and bundle/name aliases are recorded in `web/lib/app-seed.json`.

Apple apps and utilities use default artwork from Apple's application bundles, independent of the user's icon appearance setting. Books uses Apple's published App Store artwork. Apps without downloadable web artwork use their original application-bundle icons; `bundle:` source identifiers document those without inventing a project URL. These reviewed bundled icons are recorded separately and preserved by the rebuild script. CleanShot X uses a user-selected replacement hosted on Hack Club's CDN. The private dashboard’s **App icon coverage** panel lists unknown apps and entries still needing artwork review, with a copyable list of names and identifiers. It uses only the selected date range and does not publish app activity.

Add a PNG and a catalog entry there, then run `bun --env-file=.env.local scripts/app-catalog.ts` from `web/` to update the PostgreSQL catalog. Icons are served from this website; viewing your activity does not request images from third-party icon services.

Hosted builds can run that same catalog update with `BREADCRUMB_SEED_APPS=1`. Ordinary builds do not contact the database. Chrome for Testing's responsive SVG selects its full-size group for PNG rendering; other upstream artwork is resized without changing its design.

## Coding agents and model makers

The coding-agent view uses the same flat marks, with official-site fallbacks for `zai.png` (z.ai) and `inception.png` (inceptionlabs.ai). DeepSeek, Qwen, and Hunyuan use the colored brand artwork from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT), pinned in the source manifest. The mapping lives in `web/lib/agent-icons.ts`.
