import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "react-router";
import { X } from "lucide-react";
import bmcLogo from "@/assets/bmc-logo.svg";
import { trackPageview } from "@/lib/counterscale";

type SupportSource = "landing" | "report";
type OutboundPlacement = "card" | "button";

interface BuyMeACoffeeCardProps {
  reportReady?: boolean;
}

const PLAYLIST_REPORT_PATH = /^\/playlist\/[^/]+\/?$/;
const BMC_USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;
export const SUPPORT_CARD_DISMISSED_KEY = "ytpr.supportCard.dismissed.v1";
// Let visitors read their report before the card slides in.
export const SUPPORT_CARD_DELAY_MS = 2_500;

const isCardDismissed = () => {
  try {
    return window.localStorage.getItem(SUPPORT_CARD_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
};

const rememberCardDismissed = () => {
  try {
    window.localStorage.setItem(SUPPORT_CARD_DISMISSED_KEY, "true");
  } catch {
    // Storage can be unavailable in private or restricted browsing contexts.
  }
};

const supportSourceForPath = (pathname: string): SupportSource | null => {
  if (pathname === "/") {
    return "landing";
  }

  return PLAYLIST_REPORT_PATH.test(pathname) ? "report" : null;
};

const supportUrl = (username: string, source: SupportSource) => {
  const url = new URL(
    `/${encodeURIComponent(username)}`,
    "https://buymeacoffee.com"
  );

  url.searchParams.set("utm_source", "ytpr");
  url.searchParams.set("utm_medium", "app");
  url.searchParams.set("utm_campaign", "support");
  url.searchParams.set("utm_content", source);

  return url.toString();
};

const BuyMeACoffeeCard = ({ reportReady = false }: BuyMeACoffeeCardProps) => {
  const location = useLocation();
  const source = supportSourceForPath(location.pathname);
  const username = import.meta.env.VITE_BMC_USERNAME?.trim();
  const hasValidUsername = Boolean(
    username && BMC_USERNAME_PATTERN.test(username)
  );
  const [expandedRouteKey, setExpandedRouteKey] = useState<string | null>(
    null
  );
  const activeRouteKey = useRef<string | null>(null);
  const lastTrackedExposure = useRef<string | null>(null);
  const lastScheduledCard = useRef<string | null>(null);
  const compactLinkRef = useRef<HTMLAnchorElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const restoreFocusAfterDismiss = useRef(false);
  const titleId = useId();
  const isExpanded =
    source === "report" && expandedRouteKey === location.key;

  useEffect(() => {
    if (source && !hasValidUsername && import.meta.env.DEV) {
      console.warn(
        "Buy Me a Coffee support is disabled: VITE_BMC_USERNAME is missing or invalid"
      );
    }
  }, [hasValidUsername, source]);

  useEffect(() => {
    // Every new route view, including Back to an earlier entry, starts fresh.
    if (activeRouteKey.current === location.key) {
      return;
    }

    activeRouteKey.current = location.key;
    lastTrackedExposure.current = null;
    lastScheduledCard.current = null;
    setExpandedRouteKey(null);
  }, [location.key]);

  useEffect(() => {
    if (
      !source ||
      !hasValidUsername ||
      lastTrackedExposure.current === location.key
    ) {
      return;
    }

    lastTrackedExposure.current = location.key;
    trackPageview(`/support/bmc/widget?source=${source}`);
  }, [hasValidUsername, location.key, source]);

  useEffect(() => {
    if (
      source !== "report" ||
      !reportReady ||
      !hasValidUsername ||
      lastScheduledCard.current === location.key ||
      isCardDismissed()
    ) {
      return;
    }

    const routeKey = location.key;
    const timeoutId = window.setTimeout(() => {
      lastScheduledCard.current = routeKey;

      // Swapping the link for the card would drop a keyboard user's focus.
      if (document.activeElement === compactLinkRef.current) {
        return;
      }

      setExpandedRouteKey(routeKey);
      trackPageview("/support/bmc/card?source=report");
    }, SUPPORT_CARD_DELAY_MS);

    return () => window.clearTimeout(timeoutId);
  }, [hasValidUsername, location.key, reportReady, source]);

  useEffect(() => {
    if (isExpanded || !restoreFocusAfterDismiss.current) {
      return;
    }

    restoreFocusAfterDismiss.current = false;
    compactLinkRef.current?.focus();
  }, [isExpanded]);

  if (!source || !username || !hasValidUsername) {
    return null;
  }

  const href = supportUrl(username, source);
  const trackOutbound = (placement: OutboundPlacement) =>
    trackPageview(`/outbound/bmc/${placement}?source=${source}`);

  const dismissCard = () => {
    restoreFocusAfterDismiss.current = Boolean(
      cardRef.current?.contains(document.activeElement)
    );
    rememberCardDismissed();
    setExpandedRouteKey(null);
    trackPageview("/support/bmc/dismiss?source=report");
  };

  if (isExpanded) {
    return (
      <aside
        ref={cardRef}
        aria-labelledby={titleId}
        className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-neutral-200 bg-white text-left shadow-[0_24px_60px_-24px_rgba(15,23,42,0.55)] animate-in fade-in-0 slide-in-from-bottom-4 duration-300 motion-reduce:animate-none print:hidden"
      >
        <button
          type="button"
          aria-label="Hide this message"
          onClick={dismissCard}
          className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 motion-reduce:transition-none"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        <div className="px-5 pb-5 pt-5">
          <span
            className="grid size-11 place-items-center rounded-2xl bg-neutral-100"
            aria-hidden="true"
          >
            <img src={bmcLogo} alt="" className="h-6 w-auto" />
          </span>
          <h2
            id={titleId}
            className="mt-4 pr-8 text-lg font-black leading-snug tracking-tight text-neutral-950"
          >
            Hey there 👋
          </h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600">
            I’m a solo developer, and I build small, free tools that make
            life a bit easier. YTPR is one of them. If it helped you today,
            your support would mean a lot to me.
          </p>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackOutbound("card")}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#FFDD00] px-5 text-sm font-extrabold text-neutral-950 transition-[background-color,transform] hover:bg-[#F5D000] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
          >
            <img src={bmcLogo} alt="" aria-hidden="true" className="h-5 w-auto" />
            Buy me a coffee
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </div>
      </aside>
    );
  }

  return (
    <a
      ref={compactLinkRef}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => trackOutbound("button")}
      className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-40 inline-flex min-h-12 items-center gap-2 rounded-full border border-neutral-950/10 bg-[#FFDD00] px-4 text-sm font-extrabold tracking-tight text-neutral-950 shadow-[0_14px_32px_-16px_rgba(15,23,42,0.65)] transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-[#F5D000] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 active:translate-y-0 motion-reduce:transform-none motion-reduce:transition-none print:hidden"
    >
      <img
        src={bmcLogo}
        alt=""
        aria-hidden="true"
        className="h-6 w-auto shrink-0"
      />
      <span>Buy me a coffee</span>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
};

export default BuyMeACoffeeCard;
