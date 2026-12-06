import * as Counterscale from "@counterscale/tracker";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { createMemoryRouter, MemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import BuyMeACoffeeCard, {
  SUPPORT_CARD_DELAY_MS,
  SUPPORT_CARD_DISMISSED_KEY,
} from "./BuyMeACoffeeCard";

vi.mock("@counterscale/tracker", () => ({
  init: vi.fn(),
  isInitialized: vi.fn(),
  trackPageview: vi.fn(),
}));

const CARD_NAME = "Hey there 👋";
const BUTTON_NAME = /Buy me a coffee/;

const trackedUrls = () =>
  vi.mocked(Counterscale.trackPageview).mock.calls.map(
    ([event]) => event?.url ?? ""
  );

const renderAt = (path: string, reportReady = false) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <BuyMeACoffeeCard reportReady={reportReady} />
    </MemoryRouter>
  );

const waitForCardDelay = () =>
  act(async () => {
    vi.advanceTimersByTime(SUPPORT_CARD_DELAY_MS);
  });

describe("BuyMeACoffeeCard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    vi.stubEnv("VITE_BMC_USERNAME", "handshek");
    vi.stubEnv(
      "VITE_COUNTERSCALE_REPORTER_URL",
      "https://ytpr-data.example.workers.dev/collect"
    );
    vi.stubEnv("VITE_COUNTERSCALE_SITE_ID", "ytpr-production");
    vi.mocked(Counterscale.isInitialized).mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("shows a compact Buy Me a Coffee link on the landing page", async () => {
    renderAt("/");
    await waitForCardDelay();

    const link = screen.getByRole("link", { name: BUTTON_NAME });
    const destination = new URL(link.getAttribute("href")!);

    expect(destination.origin).toBe("https://buymeacoffee.com");
    expect(destination.pathname).toBe("/handshek");
    expect(destination.searchParams.get("utm_content")).toBe("landing");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(trackedUrls()).toEqual(["/support/bmc/widget?source=landing"]);
  });

  it("slides in a kind thank-you card a moment after a report is ready", async () => {
    renderAt("/playlist/PLprivate-id", true);

    expect(screen.queryByRole("complementary")).toBeNull();
    await waitForCardDelay();

    const card = screen.getByRole("complementary", { name: CARD_NAME });
    expect(card.textContent).toContain("your support would mean a lot");
    expect(document.activeElement).toBe(document.body);

    const cta = screen.getByRole("link", { name: BUTTON_NAME });
    expect(cta.getAttribute("href")).toContain("utm_content=report");
    expect(cta.getAttribute("href")).not.toContain("PLprivate-id");

    fireEvent.click(cta);
    expect(trackedUrls()).toEqual([
      "/support/bmc/widget?source=report",
      "/support/bmc/card?source=report",
      "/outbound/bmc/card?source=report",
    ]);
  });

  it("waits for the report before showing the card", async () => {
    renderAt("/playlist/PLprivate-id");
    await waitForCardDelay();

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("link", { name: BUTTON_NAME })).toBeTruthy();
  });

  it("collapses to the button and stays collapsed once dismissed", async () => {
    renderAt("/playlist/PLprivate-id", true);
    await waitForCardDelay();

    fireEvent.click(screen.getByRole("button", { name: "Hide this message" }));

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("link", { name: BUTTON_NAME })).toBeTruthy();
    expect(window.localStorage.getItem(SUPPORT_CARD_DISMISSED_KEY)).toBe(
      "true"
    );
    expect(trackedUrls()).toContain("/support/bmc/dismiss?source=report");

    cleanup();
    renderAt("/playlist/PLanother-id", true);
    await waitForCardDelay();

    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("renders nothing without a valid username", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubEnv("VITE_BMC_USERNAME", "not a username");

    renderAt("/playlist/PLprivate-id", true);
    await waitForCardDelay();

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(Counterscale.trackPageview).not.toHaveBeenCalled();
  });

  it("stays off pages other than the landing and report pages", async () => {
    renderAt("/compare/");
    await waitForCardDelay();

    expect(screen.queryByRole("link")).toBeNull();
    expect(Counterscale.trackPageview).not.toHaveBeenCalled();
  });

  it("does not duplicate tracking under React Strict Mode", async () => {
    render(
      <StrictMode>
        <MemoryRouter initialEntries={["/playlist/PLprivate-id"]}>
          <BuyMeACoffeeCard reportReady />
        </MemoryRouter>
      </StrictMode>
    );
    await waitForCardDelay();

    expect(trackedUrls()).toEqual([
      "/support/bmc/widget?source=report",
      "/support/bmc/card?source=report",
    ]);
  });

  it("records a fresh exposure when Back returns to an earlier page", async () => {
    const router = createMemoryRouter(
      [{ path: "*", element: <BuyMeACoffeeCard /> }],
      { initialEntries: ["/"] }
    );

    render(<RouterProvider router={router} />);
    await act(async () => {
      await router.navigate("/compare/");
    });
    expect(screen.queryByRole("link", { name: BUTTON_NAME })).toBeNull();

    await act(async () => {
      await router.navigate(-1);
    });

    expect(screen.getByRole("link", { name: BUTTON_NAME })).toBeTruthy();
    expect(trackedUrls()).toEqual([
      "/support/bmc/widget?source=landing",
      "/support/bmc/widget?source=landing",
    ]);
  });

  it("keeps keyboard focus on the button instead of expanding under it", async () => {
    renderAt("/playlist/PLprivate-id", true);
    const link = screen.getByRole("link", { name: BUTTON_NAME });

    link.focus();
    await waitForCardDelay();

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.activeElement).toBe(link);
    expect(trackedUrls()).not.toContain("/support/bmc/card?source=report");
  });

  it("returns focus to the button after the card is closed from the keyboard", async () => {
    renderAt("/playlist/PLprivate-id", true);
    await waitForCardDelay();

    const close = screen.getByRole("button", { name: "Hide this message" });
    close.focus();
    fireEvent.click(close);

    expect(document.activeElement).toBe(
      screen.getByRole("link", { name: BUTTON_NAME })
    );
  });

  it("hides the card when the visitor moves to another report", async () => {
    const router = createMemoryRouter(
      [{ path: "*", element: <BuyMeACoffeeCard reportReady /> }],
      { initialEntries: ["/playlist/PLfirst"] }
    );

    render(<RouterProvider router={router} />);
    await waitForCardDelay();
    expect(screen.getByRole("complementary", { name: CARD_NAME })).toBeTruthy();

    await act(async () => {
      await router.navigate("/");
    });

    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("link", { name: BUTTON_NAME })).toBeTruthy();
  });
});
