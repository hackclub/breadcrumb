"use client";
import { useState } from "react";
import { iconGaps } from "../lib/app-icon-coverage";
import type { AppEntry } from "../lib/apps";
import { duration, type Breakdown } from "../lib/insights";
import { AppIcon } from "./app-icon";

export function AppIconCoverage({
  rows,
  catalog,
  loading = false,
}: {
  rows: Breakdown;
  catalog: AppEntry[];
  loading?: boolean;
}) {
  const gaps = iconGaps(rows, catalog);
  const [status, setStatus] = useState("");
  return (
    <details className="mt-7 border-t border-line pt-4 text-[12px]">
      <summary className="cursor-pointer font-medium text-secondary">
        App icon coverage · {loading ? "Loading…" : `${gaps.length} to review`}
      </summary>
      <p className="max-w-[65ch] leading-relaxed text-muted">
        Apps in this date range that are missing from the catalog or still need artwork review. This
        list is only on your private dashboard.
      </p>
      {gaps.length ? (
        <>
          <ul className="m-0 list-none p-0">
            {gaps.map((row) => (
              <li
                key={row.id ?? row.name}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"
              >
                <div className="min-w-0">
                  <span className="inline-flex items-center">
                    <AppIcon apps={catalog} name={row.name} id={row.id} />
                    {row.name}
                  </span>
                  <p className="my-1 break-all text-[11px] text-muted">
                    {row.id || "No app identifier recorded"}
                  </p>
                </div>
                <span className="text-muted">
                  {row.reason} · {duration(row.seconds)}
                </span>
              </li>
            ))}
          </ul>
          <button
            className="quiet mt-3"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  JSON.stringify(
                    gaps.map(({ name, id, catalogId, reason }) => ({
                      name,
                      id,
                      catalogId,
                      reason,
                    })),
                    null,
                    2,
                  ),
                );
                setStatus("Copied app names and identifiers.");
              } catch {
                setStatus("Could not copy. Select the names and identifiers above to copy them.");
              }
            }}
          >
            Copy list for catalog updates
          </button>
          <p className="text-muted" role="status">
            {status}
          </p>
        </>
      ) : (
        <p className="text-muted">
          Every app in this range has a catalog entry and reviewed artwork.
        </p>
      )}
    </details>
  );
}
