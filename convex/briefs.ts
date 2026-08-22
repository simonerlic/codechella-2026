import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { vibeTag } from "./schema";
import {
  expandStandingBusy,
  resolveTimeZone,
  subtractBusy,
} from "./standing";

const MAX_INTERVALS = 256;
const MAX_NOTES_CHARS = 500;
const MAX_EXISTING = 8;

const intervalValidator = v.object({
  start: v.number(),
  end: v.number(),
});

const constraintsValidator = v.object({
  noMornings: v.optional(v.boolean()),
  notes: v.optional(v.string()),
});

const sourceValidator = v.union(
  v.literal("deviceImp"),
  v.literal("manual"),
);

const briefValidator = v.object({
  _id: v.id("briefs"),
  _creationTime: v.number(),
  userId: v.id("users"),
  windowStart: v.number(),
  windowEnd: v.number(),
  busy: v.array(intervalValidator),
  free: v.array(intervalValidator),
  constraints: constraintsValidator,
  vibeTags: v.array(vibeTag),
  source: sourceValidator,
  updatedAt: v.number(),
});

type Interval = { start: number; end: number };

export const upsert = mutation({
  args: {
    windowStart: v.number(),
    windowEnd: v.number(),
    busy: v.array(intervalValidator),
    free: v.array(intervalValidator),
    constraints: constraintsValidator,
    vibeTags: v.array(vibeTag),
    source: sourceValidator,
  },
  returns: briefValidator,
  handler: async (ctx, args) => {
    const userId = await requireCallerUserId(ctx);
    const windowStart = requireFinite(args.windowStart, "windowStart");
    const windowEnd = requireFinite(args.windowEnd, "windowEnd");
    if (!(windowEnd > windowStart)) {
      throw new Error("windowEnd must be after windowStart");
    }

    const user = await ctx.db.get(userId);
    if (user === null) {
      throw new Error("Not authenticated");
    }
    const standing = expandStandingBusy(
      user.standingBusy,
      windowStart,
      windowEnd,
      resolveTimeZone(user.timeZone),
    );
    const busy = sanitizeIntervals([...args.busy, ...standing]);
    const free = subtractBusy(sanitizeIntervals(args.free), standing);
    const vibeTags = uniqueVibeTags(args.vibeTags);
    const notes = sanitizeNotes(args.constraints.notes);
    const constraints: {
      noMornings?: boolean;
      notes?: string;
    } = {};
    if (args.constraints.noMornings === true) {
      constraints.noMornings = true;
    } else if (args.constraints.noMornings === false) {
      constraints.noMornings = false;
    }
    if (notes !== undefined) {
      constraints.notes = notes;
    }

    const now = Date.now();
    const fields = {
      userId,
      windowStart,
      windowEnd,
      busy,
      free,
      constraints,
      vibeTags,
      source: args.source,
      updatedAt: now,
    };

    const existing = await briefsForUser(ctx, userId);
    const keep = existing[0];
    if (keep !== undefined) {
      await ctx.db.patch(keep._id, fields);
      for (let i = 1; i < existing.length; i++) {
        await ctx.db.delete(existing[i]._id);
      }
    } else {
      await ctx.db.insert("briefs", fields);
    }

    const row = await briefForUser(ctx, userId);
    if (row === null) {
      throw new Error("brief did not save");
    }
    return row;
  },
});

export const getMine = query({
  args: {},
  returns: v.union(v.null(), briefValidator),
  handler: async (ctx) => {
    const userId = await requireCallerUserId(ctx);
    return await briefForUser(ctx, userId);
  },
});

async function requireCallerUserId(
  ctx: QueryCtx | MutationCtx,
): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new Error("Not authenticated");
  }
  const user = await ctx.db.get(userId);
  if (user === null) {
    throw new Error("Not authenticated");
  }
  return userId;
}

async function briefsForUser(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  return await ctx.db
    .query("briefs")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(MAX_EXISTING);
}

async function briefForUser(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  const rows = await briefsForUser(ctx, userId);
  return rows[0] ?? null;
}

function requireFinite(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} invalid`);
  }
  return value;
}

function sanitizeIntervals(intervals: Interval[]): Interval[] {
  const valid: Interval[] = [];
  for (const interval of intervals) {
    if (!Number.isFinite(interval.start) || !Number.isFinite(interval.end)) {
      continue;
    }
    if (!(interval.end > interval.start)) {
      continue;
    }
    valid.push({ start: interval.start, end: interval.end });
    if (valid.length >= MAX_INTERVALS) {
      break;
    }
  }
  return mergeIntervals(valid);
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
  return out.slice(0, MAX_INTERVALS);
}

function sanitizeNotes(notes: string | undefined): string | undefined {
  if (notes === undefined) {
    return undefined;
  }
  const trimmed = notes.replace(/\s+/g, " ").trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  return trimmed.slice(0, MAX_NOTES_CHARS);
}

function uniqueVibeTags(
  tags: Array<
    | "food"
    | "walk"
    | "outside"
    | "inside"
    | "late"
    | "daytime"
    | "cheap"
    | "anything"
    | "small-group"
    | "active"
  >,
) {
  const seen = new Set<string>();
  const unique: typeof tags = [];
  for (const tag of tags) {
    if (seen.has(tag)) {
      continue;
    }
    seen.add(tag);
    unique.push(tag);
  }
  return unique;
}
