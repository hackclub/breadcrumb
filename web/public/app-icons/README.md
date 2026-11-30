# Application icons

These bundled 64px PNGs identify applications across operating systems. Flat brand marks come from [gilbarbara/logos](https://github.com/gilbarbara/logos) (CC0 collection); the pinned revision and SVG filenames are recorded in `web/lib/app-logo-sources.json`. Rebuild them with `bun run --cwd web scripts/app-logos.ts`. Application names, logos, and trademarks belong to their respective owners. Official project links and bundle/name aliases are recorded in `web/lib/app-seed.json`.

Apps without an upstream flat mark temporarily retain their bundled application icon. The private dashboard’s **App icon coverage** panel lists unknown apps and entries still needing flat artwork, with a copyable list of names and identifiers. It uses only the selected date range and does not publish app activity.

Add a PNG and a catalog entry there, then run `bun --env-file=.env.local scripts/app-catalog.ts` from `web/` to update the PostgreSQL catalog. Icons are served from this website; viewing your activity does not request images from third-party icon services.

## Coding agents and model makers

The coding-agent view uses the same flat marks, with official-site fallbacks for `zai.png` (z.ai) and `inception.png` (inceptionlabs.ai). The mapping lives in `web/lib/agent-icons.ts`.
