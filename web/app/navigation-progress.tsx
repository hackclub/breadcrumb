"use client";
import { useEffect, useRef, type ComponentProps } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import NProgress from "nprogress";
import "./navigation-progress.css";

let timeout: ReturnType<typeof setTimeout> | undefined;
function finish() {
  clearTimeout(timeout);
  NProgress.done();
}
function start(href?: string) {
  if (href) {
    const destination = new URL(href, location.href);
    if (
      destination.origin !== location.origin ||
      destination.pathname + destination.search === location.pathname + location.search
    )
      return;
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  NProgress.configure({ showSpinner: false, trickle: !reduced, speed: reduced ? 0 : 180 });
  NProgress.start();
  clearTimeout(timeout);
  // A cancelled navigation must not leave an indeterminate bar on screen forever.
  timeout = setTimeout(finish, 30000);
}

/** Next's onNavigate ignores modified clicks, downloads and external destinations. */
export function ProgressLink(props: Omit<ComponentProps<typeof Link>, "onNavigate">) {
  return (
    <Link
      {...props}
      onNavigate={() => start(typeof props.href === "string" ? props.href : undefined)}
    />
  );
}

export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const committed = useRef("");
  useEffect(() => {
    committed.current = pathname + (search.size ? "?" + search.toString() : "");
    finish();
  }, [pathname, search]);
  useEffect(() => {
    // Also cover ordinary anchors that intentionally perform a full-page navigation.
    const click = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      )
        return;
      if (!/^https?:$/.test(anchor.protocol)) return;
      start(anchor.href);
    };
    const back = () => {
      if (location.pathname + location.search !== committed.current) start();
    };
    const restore = () => {
      finish();
      NProgress.remove();
    };
    document.addEventListener("click", click);
    window.addEventListener("popstate", back);
    window.addEventListener("pageshow", restore);
    return () => {
      document.removeEventListener("click", click);
      window.removeEventListener("popstate", back);
      window.removeEventListener("pageshow", restore);
      restore();
    };
  }, []);
  return null;
}
