"use client";
import { useState } from "react";

const release = "https://github.com/hackclub/breadcrumb/releases/download/windows-preview/";
const option =
    "flex items-center justify-between gap-5 rounded-[18px] bg-surface px-[22px] py-5 hover:bg-raised max-[600px]:flex-col max-[600px]:items-stretch max-[600px]:gap-5 max-[600px]:p-4",
  platform = "flex min-w-0 items-center gap-4",
  platformName = "block text-[15px] font-medium",
  platformDetail = "mt-1 block text-muted",
  actions =
    "flex min-w-0 shrink-0 items-center gap-4 max-[600px]:min-h-9 max-[600px]:justify-between",
  downloadLink = "shrink-0 text-[13px] text-accent";
function PlatformIcon({ windows = false }: { windows?: boolean }) {
  return (
    <svg
      className="shrink-0"
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      {windows ? (
        <path d="M2 4.5 11 3.3v8.2H2zm10-1.3L22 1.8v9.7H12zM2 12.5h9v8.2L2 19.5zm10 0h10v9.7l-10-1.4z" />
      ) : (
        <path d="M17.1 12.7c0-2 1.6-3 1.7-3.1-1-1.5-2.6-1.7-3.2-1.7-1.4-.2-2.7.8-3.4.8-.7 0-1.8-.8-2.9-.8-1.5 0-2.9.9-3.7 2.2-1.6 2.7-.4 6.8 1.2 9 .8 1.1 1.6 2.3 2.8 2.2 1.1 0 1.6-.7 3-.7s1.9.7 3.1.7c1.3 0 2-1.1 2.7-2.2.9-1.3 1.2-2.6 1.2-2.7-.1 0-2.5-1-2.5-3.7M14.8 6.4c.6-.8 1.1-1.9 1-3-.9 0-2 .6-2.7 1.4-.6.7-1.2 1.8-1 2.8 1 .1 2-.5 2.7-1.2" />
      )}
    </svg>
  );
}
export function DownloadOptions() {
  const [intel, setIntel] = useState(false);
  return (
    <div className="mt-8 mb-[22px] grid gap-3">
      <div className={option}>
        <div className={platform}>
          <PlatformIcon />
          <div>
            <strong className={platformName}>macOS</strong>
            <small className={platformDetail}>Preview · macOS 14 or later</small>
          </div>
        </div>
        <div className={actions}>
          <select
            className="w-[140px]"
            aria-label="Mac processor"
            value={intel ? "intel" : "silicon"}
            onChange={(event) => setIntel(event.target.value === "intel")}
          >
            <option value="silicon">Apple Silicon</option>
            <option value="intel">Intel</option>
          </select>
          <a
            className={downloadLink}
            href={
              release +
              (intel ? "Breadcrumb-macOS-Intel.dmg" : "Breadcrumb-macOS-Apple-Silicon.dmg")
            }
            aria-label={`Download Breadcrumb for macOS ${intel ? "Intel" : "Apple Silicon"}`}
          >
            Download ↓
          </a>
        </div>
      </div>
      <div className={option}>
        <div className={platform}>
          <PlatformIcon windows />
          <div>
            <strong className={platformName}>Windows</strong>
            <small className={platformDetail}>64-bit installer</small>
          </div>
        </div>
        <div className={actions}>
          <a
            className={downloadLink}
            href={release + "Breadcrumb-Windows-x64-setup.exe"}
            aria-label="Download Breadcrumb for Windows"
          >
            Download ↓
          </a>
        </div>
      </div>
    </div>
  );
}
