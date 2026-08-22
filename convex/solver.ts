import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { query } from "./_generated/server";
import {
  expandStandingBusy,
  resolveTimeZone as resolveStandingTimeZone,
  subtractBusy,
} from "./standing";

const DEFAULT_TIME_ZONE = "America/Los_Angeles";
const DEFAULT_DURATION_MIN = 120;
const MAX_SLOTS = 5;
const MAX_PARTICIPANTS = 64;
const slotValidator = v.object({
  start: v.number(),
  end: v.number(),
});

type Interval = { start: number; end: number };

const ELIGIBLE_RSVP = new Set(["briefed", "agreed"]);

export const slotsForPlot = query({
  args: { plotId: v.id("plots") },
  returns: v.array(slotValidator),
  handler: async (ctx, { plotId }) => {
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }

    const callerId = await requireCallerUserId(ctx);

    const participants = await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(MAX_PARTICIPANTS);

    const isParticipant = participants.some(
      (row) => row.userId !== undefined && row.userId === callerId,
    );
    if (!isParticipant) {
      throw new Error("Not a participant");
    }

    return await computeSlotsForPlot(ctx, plotId);
  },
});

/** Auth-free slot math for Convoy tools. Callers must already authorize. */
export async function computeSlotsForPlot(
  ctx: QueryCtx | MutationCtx,
  plotId: Id<"plots">,
): Promise<Interval[]> {
  const plot = await ctx.db.get(plotId);
  if (plot === null) {
    throw new Error("Plot not found");
  }

  const participants = await ctx.db
    .query("plotParticipants")
    .withIndex("by_plot", (q) => q.eq("plotId", plotId))
    .take(MAX_PARTICIPANTS);

  const eligible = participants.filter(
    (row) => row.userId !== undefined && ELIGIBLE_RSVP.has(row.rsvp),
  );
  if (eligible.length === 0) {
    return [];
  }

  const window: Interval = {
    start: plot.windowStart,
    end: plot.windowEnd,
  };
  if (window.end <= window.start) {
    return [];
  }

  const freeGroups: Interval[][] = [];
  const morningTimeZones: string[] = [];

  for (const row of eligible) {
    const userId = row.userId as Id<"users">;
    const brief = await ctx.db
      .query("briefs")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (brief === null) {
      return [];
    }
    const user = await ctx.db.get(userId);
    let free = freeWindowsForBrief(brief, window);
    const standing = expandStandingBusy(
      user?.standingBusy,
      window.start,
      window.end,
      resolveStandingTimeZone(user?.timeZone),
    );
    if (standing.length > 0) {
      free = subtractBusy(free, standing);
    }
    if (free.length === 0) {
      return [];
    }
    freeGroups.push(free);
    if (brief.constraints.noMornings === true) {
      morningTimeZones.push(resolveTimeZone(user?.timeZone));
    }
  }

  let overlap = intersectAll(freeGroups);
  for (const timeZone of morningTimeZones) {
    overlap = mergeIntervals(stripMornings(overlap, timeZone));
    if (overlap.length === 0) {
      return [];
    }
  }

  const durationMin =
    typeof plot.durationMin === "number" &&
    Number.isFinite(plot.durationMin) &&
    plot.durationMin > 0
      ? plot.durationMin
      : DEFAULT_DURATION_MIN;
  const durationMs = durationMin * 60 * 1000;

  return packSlots(overlap, durationMs, MAX_SLOTS);
}

async function requireCallerUserId(ctx: QueryCtx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new Error("Unauthenticated");
  }
  const user = await ctx.db.get(userId);
  if (user === null) {
    throw new Error("User not found");
  }
  return user._id;
}

function freeWindowsForBrief(
  brief: { free: Interval[]; busy: Interval[] },
  window: Interval,
): Interval[] {
  if (brief.free.length > 0) {
    return clipAndMerge(brief.free, window);
  }
  return complementBusy(brief.busy, window);
}

function clipAndMerge(intervals: Interval[], window: Interval): Interval[] {
  const clipped: Interval[] = [];
  for (const interval of intervals) {
    const next = clipInterval(interval, window);
    if (next !== null) {
      clipped.push(next);
    }
  }
  return mergeIntervals(clipped);
}

function clipInterval(interval: Interval, window: Interval): Interval | null {
  const start = Math.max(interval.start, window.start);
  const end = Math.min(interval.end, window.end);
  if (!(end > start)) {
    return null;
  }
  return { start, end };
}

function mergeIntervals(intervals: Interval[]): Interval[] {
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

function complementBusy(busy: Interval[], window: Interval): Interval[] {
  const blocked = clipAndMerge(busy, window);
  const free: Interval[] = [];
  let cursor = window.start;
  for (const block of blocked) {
    if (cursor < block.start) {
      free.push({ start: cursor, end: block.start });
    }
    cursor = Math.max(cursor, block.end);
  }
  if (cursor < window.end) {
    free.push({ start: cursor, end: window.end });
  }
  return free;
}

function intersectTwo(a: Interval[], b: Interval[]): Interval[] {
  const left = mergeIntervals(a);
  const right = mergeIntervals(b);
  const out: Interval[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    const start = Math.max(left[i].start, right[j].start);
    const end = Math.min(left[i].end, right[j].end);
    if (end > start) {
      out.push({ start, end });
    }
    if (left[i].end < right[j].end) {
      i++;
    } else {
      j++;
    }
  }
  return out;
}

function intersectAll(groups: Interval[][]): Interval[] {
  if (groups.length === 0) {
    return [];
  }
  let acc = mergeIntervals(groups[0]);
  for (let i = 1; i < groups.length; i++) {
    acc = intersectTwo(acc, groups[i]);
    if (acc.length === 0) {
      return [];
    }
  }
  return acc;
}

function stripMornings(intervals: Interval[], timeZone: string): Interval[] {
  const out: Interval[] = [];
  for (const interval of intervals) {
    let t = interval.start;
    let guard = 0;
    while (t < interval.end && guard < 400) {
      guard++;
      const parts = zonedParts(t, timeZone);
      const noon = zonedLocalMs(
        parts.year,
        parts.month,
        parts.day,
        12,
        0,
        0,
        timeZone,
      );
      const nextDay = addCalendarDays(parts.year, parts.month, parts.day, 1);
      const nextMidnight = zonedLocalMs(
        nextDay.year,
        nextDay.month,
        nextDay.day,
        0,
        0,
        0,
        timeZone,
      );
      if (!(nextMidnight > t)) {
        t += 60 * 60 * 1000;
        continue;
      }
      const start = Math.max(t, noon);
      const end = Math.min(interval.end, nextMidnight);
      if (end > start) {
        out.push({ start, end });
      }
      t = nextMidnight;
    }
  }
  return out;
}

type SlotCandidate = Interval & { remaining: number };

function packSlots(
  intervals: Interval[],
  durationMs: number,
  limit: number,
): Interval[] {
  if (!(durationMs > 0)) {
    return [];
  }
  const candidates: SlotCandidate[] = [];
  for (const interval of mergeIntervals(intervals)) {
    let start = interval.start;
    while (start + durationMs <= interval.end) {
      candidates.push({
        start,
        end: start + durationMs,
        remaining: interval.end - start,
      });
      start += durationMs;
    }
  }
  candidates.sort((a, b) =>
    a.start === b.start ? b.remaining - a.remaining : a.start - b.start,
  );
  return candidates.slice(0, limit).map(({ start, end }) => ({ start, end }));
}

function resolveTimeZone(timeZone: string | undefined): string {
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
