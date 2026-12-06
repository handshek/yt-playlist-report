import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useLocation } from "react-router";
import { X } from "lucide-react";
import bmcLogo from "@/assets/bmc-logo.svg";
import { trackPageview } from "@/lib/counterscale";

type SupportSource = "landing" | "report";
type OpenTrigger = "auto" | "button";

interface BuyMeACoffeeCardProps {
  reportReady?: boolean;
}

const PLAYLIST_REPORT_PATH = /^\/playlist\/[^/]+\/?$/;
const BMC_USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;
export const SUPPORT_CARD_LAST_AUTO_OPEN_KEY =
  "ytpr.supportCard.lastAutoOpen.v1";
// Let visitors read their report before the card slides in.
export const SUPPORT_CARD_DELAY_MS = 2_500;
// After an automatic open, wait this long before opening on its own again.
export const SUPPORT_CARD_AUTO_OPEN_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1_000;

const isAutoOpenDue = (now: number) => {
  try {
    const lastOpen = Number(
      window.localStorage.getItem(SUPPORT_CARD_LAST_AUTO_OPEN_KEY)
    );

    return (
      !Number.isFinite(lastOpen) ||
      lastOpen <= 0 ||
      now - lastOpen >= SUPPORT_CARD_AUTO_OPEN_COOLDOWN_MS
    );
  } catch {
    // Without storage we cannot enforce the cooldown, so stay quiet.
    return false;
  }
};

const rememberAutoOpen = (now: number) => {
  try {
    window.localStorage.setItem(SUPPORT_CARD_LAST_AUTO_OPEN_KEY, String(now));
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
  const [openCard, setOpenCard] = useState<{
    routeKey: string;
    trigger: OpenTrigger;
  } | null>(null);
  const activeRouteKey = useRef<string | null>(null);
  const lastTrackedExposure = useRef<string | null>(null);
  const lastAutoOpenCheck = useRef<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const cardId = useId();
  const titleId = useId();
  const isOpen = Boolean(source) && openCard?.routeKey === location.key;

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
    lastAutoOpenCheck.current = null;
    setOpenCard(null);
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
      lastAutoOpenCheck.current === location.key
    ) {
      return;
    }

    const routeKey = location.key;
    const timeoutId = window.setTimeout(() => {
      lastAutoOpenCheck.current = routeKey;
      const now = Date.now();

      if (!isAutoOpenDue(now)) {
        return;
      }

      rememberAutoOpen(now);
      setOpenCard((current) => current ?? { routeKey, trigger: "auto" });
      trackPageview("/support/bmc/card?source=report");
    }, SUPPORT_CARD_DELAY_MS);

    return () => window.clearTimeout(timeoutId);
  }, [hasValidUsername, location.key, reportReady, source]);

  useEffect(() => {
    // Only a visitor who asked for the card gets focus moved into it.
    if (isOpen && openCard?.trigger === "button") {
      titleRef.current?.focus();
    }
  }, [isOpen, openCard?.trigger]);

  if (!source || !username || !hasValidUsername) {
    return null;
  }

  const href = supportUrl(username, source);

  const openFromButton = () => {
    setOpenCard({ routeKey: location.key, trigger: "button" });
    trackPageview(`/support/bmc/open?source=${source}`);
  };

  const closeCard = () => {
    const focusWasInCard = Boolean(
      cardRef.current?.contains(document.activeElement)
    );

    setOpenCard(null);
    trackPageview(`/support/bmc/dismiss?source=${source}`);

    if (focusWasInCard) {
      buttonRef.current?.focus();
    }
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      closeCard();
    }
  };

  return (
    <div className="print:hidden">
      {isOpen && (
        <aside
          ref={cardRef}
          id={cardId}
          aria-labelledby={titleId}
          onKeyDown={handleCardKeyDown}
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-neutral-200 bg-white text-left shadow-[0_24px_60px_-24px_rgba(15,23,42,0.55)] animate-in fade-in-0 slide-in-from-bottom-4 duration-300 motion-reduce:animate-none"
        >
          <button
            type="button"
            aria-label="Hide this message"
            onClick={closeCard}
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
              ref={titleRef}
              id={titleId}
              tabIndex={-1}
              className="mt-4 pr-8 text-lg font-black leading-snug tracking-tight text-neutral-950 outline-none"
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
              onClick={() => trackPageview(`/outbound/bmc/card?source=${source}`)}
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#FFDD00] px-5 text-sm font-extrabold text-neutral-950 transition-[background-color,transform] hover:bg-[#F5D000] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
            >
              <img src={bmcLogo} alt="" aria-hidden="true" className="h-5 w-auto" />
              Buy me a coffee
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
        </aside>
      )}
      <button
        ref={buttonRef}
        type="button"
        aria-label="Support YTPR"
        title="Support YTPR"
        aria-expanded={isOpen}
        aria-controls={isOpen ? cardId : undefined}
        onClick={isOpen ? closeCard : openFromButton}
        className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-40 grid size-14 place-items-center rounded-full border border-neutral-950/10 bg-[#FFDD00] shadow-[0_14px_32px_-16px_rgba(15,23,42,0.65)] transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-[#F5D000] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 active:translate-y-0 motion-reduce:transform-none motion-reduce:transition-none"
      >
        <img src={bmcLogo} alt="" aria-hidden="true" className="h-7 w-auto" />
      </button>
    </div>
  );
};

export default BuyMeACoffeeCard;
