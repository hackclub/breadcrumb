"use client";
import { useState } from "react";
import { findApp, type AppEntry } from "../lib/apps";
import { isMonochromeMark } from "../lib/brand-marks";
// The class names stay as hooks for page-specific sizes (leaderboard, profiles, dashboard stats).
export const appIconClass =
  "catalog-app-icon mr-[9px] inline-block size-5.5 rounded-[4px] object-contain align-middle";
export const monogramClass =
  "app-monogram mr-[9px] inline-flex size-5.5 items-center justify-center rounded-[5px] bg-raised align-middle text-[10px] text-secondary";
export function AppIcon({ apps, name, id }: { apps: AppEntry[]; name: string; id?: string }) {
  const [failed, setFailed] = useState("");
  const app = findApp(apps, name, id);
  const icon = app?.icon;
  return icon && /^\/app-icons\/[a-z0-9-]+\.png$/.test(icon) && failed !== icon ? (
    <img
      className={appIconClass}
      data-brand-monochrome={isMonochromeMark(icon)}
      src={icon}
      alt=""
      width="22"
      height="22"
      loading="lazy"
      onError={() => setFailed(icon)}
    />
  ) : (
    <span className={monogramClass} aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
