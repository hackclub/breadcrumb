import type { Metadata } from "next";
import { SiteHeader } from "../site-header";
import { serverSignedIn } from "../server-session";
import { ScreenshotLibrary } from "./screenshot-library";

export const metadata: Metadata = {
  title: "Screenshots · Breadcrumb",
  robots: { index: false, follow: false },
};

export default async function ScreenshotsPage() {
  const signedIn = await serverSignedIn();
  return (
    <main className="portal">
      <SiteHeader signedIn={signedIn} />
      <div className="mt-14 mb-8 max-w-[560px] max-sm:mt-9">
        <h1 className="m-0 text-[40px] leading-[1.05] font-semibold tracking-[-0.03em] max-sm:text-[28px]">
          Screenshots
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-secondary">
          Only screenshots from clips you chose to upload in the desktop app are here. Everything
          else stays on your computer.
        </p>
      </div>
      {signedIn ? (
        <ScreenshotLibrary />
      ) : (
        <section className="rounded-[18px] bg-surface p-7">
          <h2 className="m-0 text-lg font-semibold">Sign in to see your screenshots</h2>
          <p className="mt-2 text-sm text-muted">
            View, share and delete the screenshots you uploaded.
          </p>
          <a
            className="mt-4 inline-block rounded-full bg-accent px-4 py-2 text-[13px] font-semibold text-accent-ink hover:bg-accent-hover"
            href="/?next=/screenshots"
          >
            Sign in
          </a>
        </section>
      )}
    </main>
  );
}
