import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMemoryRouter,
  type RouteObject,
  useOutletContext,
} from "react-router";
import { RouterProvider } from "react-router/dom";
import * as Counterscale from "@counterscale/tracker";
import { comparisonPath, comparisons } from "@/content/comparisons";
import type { ReportOutletContext } from "@/lib/report-context";
import Analytics from "./Analytics";
import { SUPPORT_CARD_DELAY_MS } from "./BuyMeACoffeeCard";

vi.mock("@counterscale/tracker", () => ({
  init: vi.fn(),
  isInitialized: vi.fn(),
  trackPageview: vi.fn(),
}));

const ReportHarness = () => {
  const { markReportReady } = useOutletContext<ReportOutletContext>();

  return <button onClick={markReportReady}>Finish report</button>;
};

const routes: RouteObject[] = [
  {
    element: <Analytics />,
    children: [
      { path: "/", element: <div>Home</div> },
      { path: "/compare/:comparisonSlug", element: <div>Comparison</div> },
      { path: "/playlist/:playlistId", element: <ReportHarness /> },
      { path: "/events/*", element: <div>Reserved event</div> },
    ],
  },
];

describe("Analytics", () => {
  beforeEach(() => {
    vi.stubEnv(
      "VITE_COUNTERSCALE_REPORTER_URL",
      "https://ytpr-data.example.workers.dev/collect"
    );
    vi.stubEnv("VITE_COUNTERSCALE_SITE_ID", "ytpr-production");
    vi.mocked(Counterscale.isInitialized).mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it("captures an allowlisted campaign source for later conversion events", async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: [
        "/?utm_source=producthunt&utm_medium=referral&playlist=PLprivate_123",
      ],
    });

    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(window.sessionStorage.getItem("ytpr:acquisition-source")).toBe(
        "producthunt"
      );
      expect(Counterscale.trackPageview).toHaveBeenCalledWith({
        url: "/?utm_source=producthunt",
        referrer: window.location.origin,
      });
    });
    expect(JSON.stringify(vi.mocked(Counterscale.trackPageview).mock.calls)).not.toContain(
      "PLprivate_123"
    );
    expect(JSON.stringify(vi.mocked(Counterscale.trackPageview).mock.calls)).not.toContain(
      "utm_medium"
    );
  });

  it("tracks an ordinary page through the configured Counterscale deployment", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });

    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(Counterscale.init).toHaveBeenCalledWith({
        autoTrackPageviews: false,
        reporterUrl: "https://ytpr-data.example.workers.dev/collect",
        siteId: "ytpr-production",
      });
      expect(Counterscale.trackPageview).toHaveBeenCalledWith({
        url: "/",
        referrer: window.location.origin,
      });
    });
  });

  it("does not record a playlist route before its report succeeds", async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ["/playlist/PLabc_123"],
    });

    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(Counterscale.trackPageview).not.toHaveBeenCalledWith({
        url: "/playlist/PLabc_123",
      });
    });
  });

  it("shows the support card only after the report signals success", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.stubEnv("VITE_BMC_USERNAME", "handshek");
    const router = createMemoryRouter(routes, {
      initialEntries: ["/playlist/PLabc_123"],
    });
    const cardName = "Hey there 👋";

    render(<RouterProvider router={router} />);
    await act(async () => {
      vi.advanceTimersByTime(SUPPORT_CARD_DELAY_MS);
    });

    expect(screen.queryByRole("complementary", { name: cardName })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Finish report" }));
    await act(async () => {
      vi.advanceTimersByTime(SUPPORT_CARD_DELAY_MS);
    });

    expect(
      await screen.findByRole("complementary", { name: cardName })
    ).toBeTruthy();
  });

  it("tracks comparison pages as ordinary pageviews", async () => {
    const path = comparisonPath(comparisons[0]);
    const router = createMemoryRouter(routes, {
      initialEntries: [path],
    });

    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(Counterscale.trackPageview).toHaveBeenCalledWith({
        url: path,
        referrer: window.location.origin,
      });
    });
  });

  it("does not count reserved event paths as ordinary pageviews", async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ["/events/report-success"],
    });

    render(<RouterProvider router={router} />);

    expect(await screen.findByText("Reserved event")).toBeTruthy();
    expect(Counterscale.trackPageview).not.toHaveBeenCalled();
  });

  it("stays disabled when public analytics configuration is missing", async () => {
    vi.unstubAllEnvs();
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });

    render(<RouterProvider router={router} />);

    expect(await screen.findByText("Home")).toBeTruthy();
    expect(Counterscale.init).not.toHaveBeenCalled();
    expect(Counterscale.trackPageview).not.toHaveBeenCalled();
  });

  it("does not disrupt navigation when the tracker fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.mocked(Counterscale.init).mockImplementation(() => {
      throw new Error("tracker unavailable");
    });
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });

    render(<RouterProvider router={router} />);

    expect(await screen.findByText("Home")).toBeTruthy();
    expect(Counterscale.trackPageview).not.toHaveBeenCalled();
  });

  it("renders Buy Me a Coffee support only on landing and report routes", async () => {
    vi.stubEnv("VITE_BMC_USERNAME", "handshek");
    const router = createMemoryRouter(routes, { initialEntries: ["/"] });
    const buttonName = "Support YTPR";

    render(<RouterProvider router={router} />);

    expect(await screen.findByRole("button", { name: buttonName })).toBeTruthy();

    await router.navigate(comparisonPath(comparisons[0]));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: buttonName })).toBeNull();
    });

    await router.navigate("/playlist/PLabc_123");
    expect(await screen.findByRole("button", { name: buttonName })).toBeTruthy();
  });
});
