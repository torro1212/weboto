import { describe, expect, it } from "vitest";

import {
  formatCountdownHe,
  isSameJerusalemDay,
  jerusalemHour,
  jerusalemOffsetMinutes,
  nextScheduledRun,
} from "@/lib/schedule";

/**
 * The 10:00 Asia/Jerusalem schedule has to survive the twice-yearly clock
 * change, which is exactly where a hard-coded UTC hour would silently drift by
 * an hour for half the year.
 */
describe("Jerusalem offset", () => {
  it("is UTC+2 in winter", () => {
    expect(jerusalemOffsetMinutes(new Date("2026-01-15T12:00:00Z"))).toBe(120);
  });

  it("is UTC+3 in summer", () => {
    expect(jerusalemOffsetMinutes(new Date("2026-07-15T12:00:00Z"))).toBe(180);
  });

  it("reports the local hour", () => {
    expect(jerusalemHour(new Date("2026-01-15T08:30:00Z"))).toBe(10);
    expect(jerusalemHour(new Date("2026-07-15T07:30:00Z"))).toBe(10);
  });
});

describe("next scheduled run", () => {
  it("targets 08:00 UTC in winter", () => {
    const next = nextScheduledRun(new Date("2026-01-15T06:00:00Z"));
    expect(next.toISOString()).toBe("2026-01-15T08:00:00.000Z");
  });

  it("targets 07:00 UTC in summer", () => {
    const next = nextScheduledRun(new Date("2026-07-15T05:00:00Z"));
    expect(next.toISOString()).toBe("2026-07-15T07:00:00.000Z");
  });

  it("rolls to tomorrow once today's run has passed", () => {
    const next = nextScheduledRun(new Date("2026-07-15T09:00:00Z"));
    expect(next.toISOString()).toBe("2026-07-16T07:00:00.000Z");
  });

  it("stays at 10:00 local across the spring clock change", () => {
    // 2026-03-27 is the Israeli DST switch; the day after is UTC+3.
    const next = nextScheduledRun(new Date("2026-03-28T09:00:00Z"));
    expect(jerusalemHour(next)).toBe(10);
  });

  it("stays at 10:00 local across the autumn clock change", () => {
    // 2026-10-25 is the return to UTC+2.
    const next = nextScheduledRun(new Date("2026-10-25T09:00:00Z"));
    expect(jerusalemHour(next)).toBe(10);
  });

  it("always returns an instant in the future", () => {
    for (const iso of [
      "2026-01-01T09:59:00Z",
      "2026-06-30T23:59:00Z",
      "2026-10-25T07:00:00Z",
      "2026-12-31T22:00:00Z",
    ]) {
      const now = new Date(iso);
      const next = nextScheduledRun(now);
      expect(next.getTime()).toBeGreaterThan(now.getTime());
      expect(jerusalemHour(next)).toBe(10);
    }
  });
});

describe("same Jerusalem day", () => {
  it("groups instants by local date, not UTC date", () => {
    // 22:30 UTC in summer is already the next day in Jerusalem.
    expect(
      isSameJerusalemDay(new Date("2026-07-15T22:30:00Z"), new Date("2026-07-16T05:00:00Z")),
    ).toBe(true);
    expect(
      isSameJerusalemDay(new Date("2026-07-15T05:00:00Z"), new Date("2026-07-16T05:00:00Z")),
    ).toBe(false);
  });
});

describe("countdown wording", () => {
  it("renders Hebrew durations", () => {
    expect(formatCountdownHe(0)).toBe("כעת");
    expect(formatCountdownHe(25 * 60_000)).toBe("בעוד 25 דקות");
    expect(formatCountdownHe(60 * 60_000)).toBe("בעוד שעה");
    expect(formatCountdownHe(4 * 60 * 60_000)).toBe("בעוד 4 שעות");
    expect(formatCountdownHe((4 * 60 + 12) * 60_000)).toBe("בעוד 4 שעות ו-12 דקות");
    expect(formatCountdownHe((60 + 5) * 60_000)).toBe("בעוד שעה ו-5 דקות");
  });
});
