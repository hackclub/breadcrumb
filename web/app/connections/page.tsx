import type { Metadata } from "next";
import { SiteHeader } from "../site-header";
import { serverSignedIn } from "../server-session";
import { Connections } from "./connections";

export const metadata: Metadata = {
  title: "Connections · Breadcrumb",
  robots: { index: false, follow: false },
};

export default async function ConnectionsPage() {
  const signedIn = await serverSignedIn();
  return (
    <main className="portal connections-page">
      <SiteHeader signedIn={signedIn} />
      <div className="page-header">
        <h1 className="page-title">Connections</h1>
        <p className="page-intro">Control which devices and apps can reach your data.</p>
        <a
          className="mt-3 inline-block text-[12px] text-muted underline underline-offset-4"
          href="/docs"
        >
          API and MCP setup ↗
        </a>
      </div>
      {signedIn ? (
        <Connections />
      ) : (
        <section className="connections-panel mt-7 mb-5 rounded-[10px] border border-line p-[22px] narrow:p-4 [&_li]:text-[13px] [&_li]:text-muted [&_p]:text-[13px] [&_p]:text-muted">
          <h2 className="mt-0 text-[18px] font-medium">Sign in to manage connections</h2>
          <p className="max-w-[460px] leading-[1.7]">
            See which devices, apps and agents can reach your Breadcrumb data, and disconnect them.
          </p>
          <a className="button-link" href="/?next=/connections">
            Sign in
          </a>
        </section>
      )}
    </main>
  );
}
