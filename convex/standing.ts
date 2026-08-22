import { v } from "convex/values";

export const MAX_STANDING_BLOCKS = 8;

export const standingBlockValidator = v.object({
  days: v.array(v.number()),
  startMin: v.number(),
  endMin: v.number(),
});

export type StandingBlock = {
  days: number[];
  startMin: number;
  endMin: number;
};

export type Interval = { start: number; end: number };

const DEFAULT_TIME_ZONE = "America/Los_Angeles";
/** Safety cap while walking local calendar days (prev-day wrap + window). */
const MAX_EXPAND_DAYS = 400;

export function resolveTimeZone(timeZone: string | undefined): string {
  if (timeZone === undefined || timeZone === "") {
    return DEFAULT_TIME_ZONE;
  }
  try {
    Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

export function sanitizeStandingBusy(
  blocks: StandingBlock[] | undefined,
): StandingBlock[] {
  if (blocks === undefined) {
    return [];
  }
  const out: StandingBlock[] = [];
  for (const block of blocks) {
    if (out.length >= MAX_STANDING_BLOCKS) {
      break;
    }
    const days = uniqueDays(block.days);
    if (days.length === 0) {
      continue;
    }
    const startMin = truncMin(block.startMin);
    const endMin = truncMin(block.endMin);
    if (startMin === null || startMin < 0 || startMin > 1439) {
      continue;
    }
    if (endMin === null || endMin < 1 || endMin > 1440) {
      continue;
    }
    if (startMin === endMin) {
      continue;
    }
    out.push({ days, startMin, endMin });
  }
  return out;
}

export function expandStandingBusy(
  blocks: StandingBlock[] | undefined,
  windowStart: number,
  windowEnd: number,
  timeZone: string,
): Interval[] {
  const clean = sanitizeStandingBusy(blocks);
  if (
    clean.length === 0 ||
    !Number.isFinite(windowStart) ||
    !Number.isFinite(windowEnd) ||
    !(windowEnd > windowStart)
  ) {
    return [];
  }
  const tz = resolveTimeZone(timeZone);
  const intervals: Interval[] = [];
  const startParts = zonedParts(windowStart, tz);
  // Walk the local day before the window so overnight wraps that spill
  // into windowStart are not dropped.
  const prev = addCalendarDays(
    startParts.year,
    startParts.month,
    startParts.day,
    -1,
  );
  let year = prev.year;
  let month = prev.month;
  let day = prev.day;
  for (let i = 0; i < MAX_EXPAND_DAYS; i++) {
    const dayStart = zonedLocalMs(year, month, day, 0, 0, 0, tz);
    if (dayStart >= windowEnd) {
      break;
    }
    const weekday = weekdayOf(year, month, day);
    for (const block of clean) {
      if (!block.days.includes(weekday)) {
        continue;
      }
      const start = localMsFromMinutes(year, month, day, block.startMin, tz);
      const endDay =
        block.endMin > block.startMin
          ? { year, month, day }
          : addCalendarDays(year, month, day, 1);
      const end = localMsFromMinutes(
        endDay.year,
        endDay.month,
        endDay.day,
        block.endMin,
        tz,
      );
      const clipped = clipInterval(
        { start, end },
        { start: windowStart, end: windowEnd },
      );
      if (clipped !== null) {
        intervals.push(clipped);
      }
    }
    const next = addCalendarDays(year, month, day, 1);
    year = next.year;
    month = next.month;
    day = next.day;
  }
  return mergeIntervals(intervals);
}

export function subtractBusy(free: Interval[], busy: Interval[]): Interval[] {
  if (free.length === 0) {
    return [];
  }
  if (busy.length === 0) {
    return mergeIntervals(free);
  }
  const blocked = mergeIntervals(busy);
  const out: Interval[] = [];
  for (const window of mergeIntervals(free)) {
    let cursor = window.start;
    for (const block of blocked) {
      if (block.end <= cursor) {
        continue;
      }
      if (block.start >= window.end) {
        break;
      }
      const cutStart = Math.max(block.start, cursor);
      const cutEnd = Math.min(block.end, window.end);
      if (cutStart > cursor) {
        out.push({ start: cursor, end: cutStart });
      }
      cursor = Math.max(cursor, cutEnd);
      if (cursor >= window.end) {
        break;
      }
    }
    if (cursor < window.end) {
      out.push({ start: cursor, end: window.end });
    }
  }
  return mergeIntervals(out);
}

export function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) {
    return [];
  }
  const sorted = [...intervals].sort((a, b) =>
    a.start === b.start ? a.end - b.end : a.start - b.start,
  );
  const out: Interval[] = [{ start: sorted[0].start, end: sorted[0].end }];
  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i];
    const last = out[out.length - 1];
    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      out.push({ start: current.start, end: current.end });
    }
  }
  return out;
}

function uniqueDays(days: number[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const raw of days) {
    if (!Number.isFinite(raw)) {
      continue;
    }
    const day = Math.trunc(raw);
    if (day < 0 || day > 6 || seen.has(day)) {
      continue;
    }
    seen.add(day);
    out.push(day);
  }
  return out.sort((a, b) => a - b);
}

function truncMin(value: number): number | null {
  if (!Number.isFinite(value)) {
    return null;
  }
  return Math.trunc(value);
}

function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function localMsFromMinutes(
  year: number,
  month: number,
  day: number,
  minutes: number,
  timeZone: string,
): number {
  if (minutes >= 1440) {
    const next = addCalendarDays(year, month, day, 1);
    return zonedLocalMs(next.year, next.month, next.day, 0, 0, 0, timeZone);
  }
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return zonedLocalMs(year, month, day, hour, minute, 0, timeZone);
}

function clipInterval(
  interval: Interval,
  window: Interval,
): Interval | null {
  const start = Math.max(interval.start, window.start);
  const end = Math.min(interval.end, window.end);
  if (!(end > start)) {
    return null;
  }
  return { start, end };
}

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function zonedParts(ms: number, timeZone: string): ZonedParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const part of dtf.formatToParts(new Date(ms))) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  let hour = Number(map.hour);
  if (hour === 24) {
    hour = 0;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function zonedLocalMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const got = zonedParts(utcGuess, timeZone);
  const gotAsUtc = Date.UTC(
    got.year,
    got.month - 1,
    got.day,
    got.hour,
    got.minute,
    got.second,
  );
  const adjusted = utcGuess + (utcGuess - gotAsUtc);
  const got2 = zonedParts(adjusted, timeZone);
  const got2AsUtc = Date.UTC(
    got2.year,
    got2.month - 1,
    got2.day,
    got2.hour,
    got2.minute,
    got2.second,
  );
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return adjusted + (targetAsUtc - got2AsUtc);
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  delta: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}
