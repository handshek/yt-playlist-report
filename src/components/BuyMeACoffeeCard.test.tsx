import * as Counterscale from "@counterscale/tracker";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrictMode } from "react";
import { createMemoryRouter, MemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import BuyMeACoffeeCard, {
  SUPPORT_CARD_AUTO_OPEN_COOLDOWN_MS,
  SUPPORT_CARD_DELAY_MS,
  SUPPORT_CARD_LAST_AUTO_OPEN_KEY,
} from "./BuyMeACoffeeCard";

vi.mock("@counterscale/tracker", () => ({
  init: vi.fn(),
  isInitialized: vi.fn(),
  trackPageview: vi.fn(),
}));

const CARD_NAME = "Hey there 👋";
const BUTTON_NAME = "Support YTPR";
const DAY_MS = 24 * 60 * 60 * 1_000;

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

const supportButton = () => screen.getByRole("button", { name: BUTTON_NAME });
const queryCard = () => screen.queryByRole("complementary", { name: CARD_NAME });

describe("BuyMeACoffeeCard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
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

  it("shows an icon-only support button that opens the message, not a link", async () => {
    renderAt("/");
    await waitForCardDelay();

    const button = supportButton();
    expect(button.textContent).toBe("");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link")).toBeNull();
    expect(queryCard()).toBeNull();

    fireEvent.click(button);

    const card = screen.getByRole("complementary", { name: CARD_NAME });
    expect(card.textContent).toContain("your support would mean a lot");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: CARD_NAME })
    );

    const cta = screen.getByRole("link", { name: /Buy me a coffee/ });
    const destination = new URL(cta.getAttribute("href")!);
    expect(destination.origin).toBe("https://buymeacoffee.com");
    expect(destination.pathname).toBe("/handshek");
    expect(destination.searchParams.get("utm_content")).toBe("landing");
    expect(cta.getAttribute("target")).toBe("_blank");
    expect(cta.getAttribute("rel")).toBe("noopener noreferrer");

    fireEvent.click(cta);
    expect(trackedUrls()).toEqual([
      "/support/bmc/widget?source=landing",
      "/support/bmc/open?source=landing",
      "/outbound/bmc/card?source=landing",
    ]);
  });

  it("toggles the message closed from the button", async () => {
    renderAt("/");
    fireEvent.click(supportButton());
    fireEvent.click(supportButton());

    expect(queryCard()).toBeNull();
    expect(supportButton().getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the message automatically after a first report", async () => {
    renderAt("/playlist/PLprivate-id", true);

    expect(queryCard()).toBeNull();
    await waitForCardDelay();

    expect(queryCard()).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
    expect(
      screen.getByRole("link", { name: /Buy me a coffee/ }).getAttribute("href")
    ).not.toContain("PLprivate-id");
    expect(window.localStorage.getItem(SUPPORT_CARD_LAST_AUTO_OPEN_KEY)).toBe(
      String(Date.now())
    );
    expect(trackedUrls()).toEqual([
      "/support/bmc/widget?source=report",
      "/support/bmc/card?source=report",
    ]);
  });

  it("waits for the report before opening automatically", async () => {
    renderAt("/playlist/PLprivate-id");
    await waitForCardDelay();

    expect(queryCard()).toBeNull();
  });

  it("does not open automatically again within the cooldown", async () => {
    window.localStorage.setItem(
      SUPPORT_CARD_LAST_AUTO_OPEN_KEY,
      String(Date.now() - 13 * DAY_MS)
    );

    renderAt("/playlist/PLprivate-id", true);
    await waitForCardDelay();

    expect(queryCard()).toBeNull();
    expect(trackedUrls()).not.toContain("/support/bmc/card?source=report");

    fireEvent.click(supportButton());
    expect(queryCard()).toBeTruthy();
  });

  it("opens automatically again once the cooldown has passed", async () => {
    window.localStorage.setItem(
      SUPPORT_CARD_LAST_AUTO_OPEN_KEY,
      String(Date.now() - SUPPORT_CARD_AUTO_OPEN_COOLDOWN_MS)
    );

    renderAt("/playlist/PLprivate-id", true);
    await waitForCardDelay();

    expect(queryCard()).toBeTruthy();
  });

  it("opens automatically only once across reports", async () => {
    renderAt("/playlist/PLfirst", true);
    await waitForCardDelay();
    expect(queryCard()).toBeTruthy();

    cleanup();
    renderAt("/playlist/PLsecond", true);
    await waitForCardDelay();

    expect(queryCard()).toBeNull();
  });

  it("closes from the card and returns focus to the button", async () => {
    renderAt("/");
    fireEvent.click(supportButton());

    fireEvent.click(screen.getByRole("button", { name: "Hide this message" }));

    expect(queryCard()).toBeNull();
    expect(document.activeElement).toBe(supportButton());
    expect(trackedUrls()).toContain("/support/bmc/dismiss?source=landing");
  });

  it("closes with Escape while focus is in the card", async () => {
    renderAt("/");
    fireEvent.click(supportButton());

    fireEvent.keyDown(screen.getByRole("heading", { name: CARD_NAME }), {
      key: "Escape",
    });

    expect(queryCard()).toBeNull();
    expect(document.activeElement).toBe(supportButton());
  });

  it("keeps a focused button in place when the message opens on its own", async () => {
    renderAt("/playlist/PLprivate-id", true);
    supportButton().focus();
    await waitForCardDelay();

    expect(queryCard()).toBeTruthy();
    expect(document.activeElement).toBe(supportButton());
  });

  it("renders nothing without a valid username", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubEnv("VITE_BMC_USERNAME", "not a username");

    renderAt("/playlist/PLprivate-id", true);
    await waitForCardDelay();

    expect(screen.queryByRole("button")).toBeNull();
    expect(queryCard()).toBeNull();
    expect(Counterscale.trackPageview).not.toHaveBeenCalled();
  });

  it("stays off pages other than the landing and report pages", async () => {
    renderAt("/compare/");
    await waitForCardDelay();

    expect(screen.queryByRole("button")).toBeNull();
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
    expect(screen.queryByRole("button", { name: BUTTON_NAME })).toBeNull();

    await act(async () => {
      await router.navigate(-1);
    });

    expect(supportButton()).toBeTruthy();
    expect(trackedUrls()).toEqual([
      "/support/bmc/widget?source=landing",
      "/support/bmc/widget?source=landing",
    ]);
  });

  it("closes the message when the visitor moves to another page", async () => {
    const router = createMemoryRouter(
      [{ path: "*", element: <BuyMeACoffeeCard reportReady /> }],
      { initialEntries: ["/playlist/PLfirst"] }
    );

    render(<RouterProvider router={router} />);
    await waitForCardDelay();
    expect(queryCard()).toBeTruthy();

    await act(async () => {
      await router.navigate("/");
    });

    expect(queryCard()).toBeNull();
    expect(supportButton()).toBeTruthy();
  });
});
