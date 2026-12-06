import { trackPageview } from "./counterscale";
import {
  ACQUISITION_SOURCES,
  isAcquisitionSource,
  type AcquisitionSource,
} from "./acquisition";

export { ACQUISITION_SOURCES, isAcquisitionSource };
export type { AcquisitionSource };

export const SEO_CONTENT_SLUGS = [
  "yt-playlist-report-vs-ytpla",
  "yt-playlist-report-vs-youtube-playlist-analyzer",
  "yt-playlist-report-vs-playlistlength-app",
  "yt-playlist-report-vs-youtubeplaylistlength-org",
  "yt-playlist-report-vs-tunepocket",
  "youtube-playlist-length-playback-speed",
  "youtube-playlist-statistics",
  "sort-youtube-playlist-by-length",
] as const;

export type SeoContentSlug = (typeof SEO_CONTENT_SLUGS)[number];

export type SeoEvent =
  | { name: "report_submit" }
  | { name: "report_success" }
  | {
      name: "report_error";
      reason: "invalid_url" | "fetch_failed";
    }
  | {
      name: "content_cta_click";
      slug: SeoContentSlug;
    };

const contentSlugs = new Set<string>(SEO_CONTENT_SLUGS);
const ACQUISITION_SOURCE_KEY = "ytpr:acquisition-source";
const EVENT_DEDUP_PREFIX = "ytpr:analytics-event:";

export const isSeoContentSlug = (value: string): value is SeoContentSlug =>
  contentSlugs.has(value);

export const getAcquisitionSource = (): AcquisitionSource | null => {
  try {
    if (typeof window === "undefined") return null;
    const source = window.sessionStorage.getItem(ACQUISITION_SOURCE_KEY);
    return source && isAcquisitionSource(source) ? source : null;
  } catch {
    return null;
  }
};

export const captureAcquisitionSource = (search: string) => {
  try {
    if (typeof window === "undefined" || getAcquisitionSource()) return;
    const source = new URLSearchParams(search).get("utm_source");
    if (source && isAcquisitionSource(source)) {
      // First-touch session attribution prevents later internal URLs rewriting it.
      window.sessionStorage.setItem(ACQUISITION_SOURCE_KEY, source);
    }
  } catch {
    // Storage and malformed query strings must never affect report generation.
  }
};

const trackEventPath = (path: string) => {
  const source = getAcquisitionSource();
  const attributedPath = source ? `${path}/source/${source}` : path;

  try {
    const key = `${EVENT_DEDUP_PREFIX}${attributedPath}`;
    if (window.sessionStorage.getItem(key)) return;
    trackPageview(attributedPath);
    window.sessionStorage.setItem(key, "true");
  } catch {
    // Analytics remains non-blocking when browser storage is unavailable.
    trackPageview(attributedPath);
  }
};

export const trackSeoEvent = (event: SeoEvent) => {
  // The reserved namespace keeps funnel signals out of ordinary page totals.
  switch (event.name) {
    case "report_submit":
      trackEventPath("/events/report-submit");
      break;
    case "report_success":
      trackEventPath("/events/report-success");
      break;
    case "report_error":
      trackEventPath(`/events/report-error/${event.reason.replace("_", "-")}`);
      break;
    case "content_cta_click":
      if (isSeoContentSlug(event.slug)) {
        trackEventPath(`/events/content-cta/${event.slug}`);
      }
      break;
  }
};
