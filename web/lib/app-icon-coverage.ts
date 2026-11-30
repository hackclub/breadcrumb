import { findApp, type AppEntry } from "./apps";
import type { Breakdown } from "./insights";
import sources from "./app-logo-sources.json";

export function iconGaps(rows: Breakdown, catalog: AppEntry[]) {
  return rows.flatMap((row) => {
    const app = findApp(catalog, row.name, row.id);
    if (app && app.id in sources.logos) return [];
    return [
      { ...row, catalogId: app?.id ?? null, reason: app ? "Needs flat artwork" : "Not in catalog" },
    ];
  });
}
