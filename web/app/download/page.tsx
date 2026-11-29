import { SiteHeader } from "../site-header";
import { serverSignedIn } from "../server-session";

import { DownloadOptions } from "./download-options";
// The page's notes are a little larger than the shared small-note.
const note = "small-note text-[12px] leading-[1.6] text-muted";
export default async function DownloadPage() {
  return (
    <main className="portal download-page">
      <SiteHeader signedIn={await serverSignedIn()} />
      <section className="mx-auto my-[70px] w-full max-w-[620px] max-[600px]:my-10">
        <h1 className="mb-4 text-[48px] leading-[1.04] font-semibold tracking-[-0.03em]">
          Breadcrumb for your desktop
        </h1>
        <p className="text-[16px] leading-[1.6] text-secondary">
          Your history, on your device. Record and explore your time without an account. Sign in
          whenever you want to sync.
        </p>
        <DownloadOptions />
        <p className={note}>
          macOS 14 or later. On Mac, drag Breadcrumb into Applications, open it, then allow Screen
          Recording when asked. These Mac previews are signed, with notarization pending. If macOS
          blocks opening the app, allow it in System Settings → Privacy &amp; Security.
        </p>
        <p className={note}>
          <a href="https://github.com/hackclub/breadcrumb/releases/tag/windows-preview">
            Release notes ↗
          </a>
          <span> · </span>
          <a href="https://github.com/hackclub/breadcrumb#development">Build from source</a>
        </p>
      </section>
    </main>
  );
}
