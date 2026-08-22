import { getAuthUserId } from "@convex-dev/auth/server";
import {
  createThread,
  extractText,
  listMessages,
  saveMessage,
} from "@convex-dev/agent";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { DEFAULT_TIME_ZONE } from "./users";
import { computeSlotsForPlot } from "./solver";

const MAX_PARTICIPANTS = 64;
const LIST_THREAD_PAGE = 50;
const TICK_DEBOUNCE_MS = 5000;
const MAX_USER_PLOTS_TO_TICK = 50;
const MAX_TICK_IMPS = 8;
const TITLE_MAX = 24;

const intervalValidator = v.object({
  start: v.number(),
  end: v.number(),
});

const threadMessageValidator = v.object({
  id: v.string(),
  role: v.union(
    v.literal("system"),
    v.literal("user"),
    v.literal("assistant"),
  ),
  text: v.string(),
  agentName: v.optional(v.string()),
  createdAt: v.number(),
  order: v.number(),
});

type Interval = { start: number; end: number };

export async function createPlotThread(
  ctx: MutationCtx,
  args: {
    plotId: Id<"plots">;
    createdBy: Id<"users">;
    title: string;
  },
): Promise<string> {
  const plot = await ctx.db.get(args.plotId);
  if (plot === null) {
    throw new Error("Plot not found");
  }
  if (plot.threadId !== undefined && plot.threadId.length > 0) {
    return plot.threadId;
  }
  const threadId = await createThread(ctx, components.agent, {
    userId: args.createdBy,
    title: args.title.slice(0, TITLE_MAX),
  });
  await ctx.db.patch(args.plotId, { threadId });
  return threadId;
}

export async function scheduleTick(
  ctx: MutationCtx,
  plotId: Id<"plots">,
): Promise<void> {
  const plot = await ctx.db.get(plotId);
  if (plot === null || plot.status !== "plotting") {
    return;
  }
  await ctx.scheduler.runAfter(TICK_DEBOUNCE_MS, internal.convoyTick.tick, {
    plotId,
  });
}

/** Call from `briefs.upsert` when that mutation lands (PWF-021). */
export async function scheduleTickForUserPlots(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  const memberships = await ctx.db
    .query("plotParticipants")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(MAX_USER_PLOTS_TO_TICK);
  const seen = new Set<string>();
  for (const row of memberships) {
    if (seen.has(row.plotId)) {
      continue;
    }
    seen.add(row.plotId);
    await scheduleTick(ctx, row.plotId);
  }
}

export const listThread = query({
  args: { plotId: v.id("plots") },
  returns: v.object({
    threadId: v.union(v.string(), v.null()),
    messages: v.array(threadMessageValidator),
  }),
  handler: async (ctx, { plotId }) => {
    const callerId = await requireCallerUserId(ctx);
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    await requireParticipant(ctx, plotId, callerId);
    const threadId = plot.threadId;
    if (threadId === undefined || threadId.length === 0) {
      return { threadId: null, messages: [] };
    }
    const page = await listMessages(ctx, components.agent, {
      threadId,
      paginationOpts: { cursor: null, numItems: LIST_THREAD_PAGE },
      excludeToolMessages: true,
    });
    const messages = page.page
      .filter((doc) => {
        const role = doc.message?.role;
        return role === "system" || role === "user" || role === "assistant";
      })
      .map((doc) => {
        const role = doc.message?.role as "system" | "user" | "assistant";
        const text =
          doc.text ??
          (doc.message !== undefined ? extractText(doc.message) : undefined) ??
          "";
        return {
          id: doc._id,
          role,
          text,
          agentName: doc.agentName,
          createdAt: doc._creationTime,
          order: doc.order,
        };
      });
    messages.reverse();
    return { threadId, messages };
  },
});

export const getSolverSlots = internalQuery({
  args: { plotId: v.id("plots") },
  returns: v.array(intervalValidator),
  handler: async (ctx, { plotId }) => {
    return await computeSlotsForPlot(ctx, plotId);
  },
});

export const tickSnapshot = internalQuery({
  args: { plotId: v.id("plots") },
  returns: v.union(
    v.null(),
    v.object({
      plotId: v.id("plots"),
      threadId: v.string(),
      prompt: v.string(),
      proposedSlot: v.optional(intervalValidator),
      slots: v.array(intervalValidator),
      imps: v.array(
        v.object({
          userId: v.id("users"),
          displayName: v.string(),
          impPersona: v.string(),
          vibeTags: v.array(v.string()),
          timeZone: v.string(),
          free: v.array(intervalValidator),
          noMornings: v.optional(v.boolean()),
        }),
      ),
    }),
  ),
  handler: async (ctx, { plotId }) => {
    const plot = await ctx.db.get(plotId);
    if (plot === null || plot.status !== "plotting") {
      return null;
    }
    const threadId = plot.threadId;
    if (threadId === undefined || threadId.length === 0) {
      return null;
    }
    const slots = await computeSlotsForPlot(ctx, plotId);
    const participants = await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(MAX_PARTICIPANTS);
    const window: Interval = {
      start: plot.windowStart,
      end: plot.windowEnd,
    };
    const imps: Array<{
      userId: Id<"users">;
      displayName: string;
      impPersona: string;
      vibeTags: string[];
      timeZone: string;
      free: Interval[];
      noMornings?: boolean;
    }> = [];
    for (const row of participants) {
      const userId = row.userId;
      if (userId === undefined || row.rsvp === "declined") {
        continue;
      }
      if (imps.length >= MAX_TICK_IMPS) {
        break;
      }
      const user = await ctx.db.get(userId);
      if (user === null) {
        continue;
      }
      const brief = await ctx.db
        .query("briefs")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique();
      const free =
        brief === null
          ? []
          : freeWindowsForBrief(brief, window);
      imps.push({
        userId: user._id,
        displayName: user.displayName,
        impPersona: user.impPersona,
        vibeTags: user.vibeTags,
        timeZone: user.timeZone,
        free,
        noMornings: brief?.constraints.noMornings,
      });
    }
    return {
      plotId,
      threadId,
      prompt: plot.prompt,
      proposedSlot: plot.proposedSlot,
      slots,
      imps,
    };
  },
});

export const ensureThread = internalMutation({
  args: { plotId: v.id("plots") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { plotId }) => {
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      return null;
    }
    const title = plot.title ?? plot.prompt.slice(0, TITLE_MAX);
    return await createPlotThread(ctx, {
      plotId,
      createdBy: plot.createdBy,
      title,
    });
  },
});

export const enqueueTick = internalMutation({
  args: { plotId: v.id("plots") },
  returns: v.null(),
  handler: async (ctx, { plotId }) => {
    await scheduleTick(ctx, plotId);
    return null;
  },
});

export const recordSolverFeed = internalMutation({
  args: {
    threadId: v.string(),
    slots: v.array(intervalValidator),
    proposedSlot: v.optional(intervalValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const lines = [
      args.slots.length === 0
        ? "Solver returned no overlapping slots. Do not Lock. The briefs do not overlap."
        : `Solver slots (unix ms): ${JSON.stringify(args.slots)}`,
    ];
    if (args.proposedSlot !== undefined) {
      lines.push(`Current proposed slot: ${JSON.stringify(args.proposedSlot)}`);
    } else {
      lines.push("No slot is currently proposed.");
    }
    lines.push("Never propose a slot that is not in the latest solver result.");
    await saveMessage(ctx, components.agent, {
      threadId: args.threadId,
      message: { role: "system", content: lines.join("\n") },
      agentName: "solver",
    });
    return null;
  },
});

export const recordThreadError = internalMutation({
  args: { threadId: v.string(), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { threadId, text }) => {
    await saveMessage(ctx, components.agent, {
      threadId,
      message: { role: "system", content: text },
      agentName: "system",
    });
    return null;
  },
});

export const proposeSlot = internalMutation({
  args: {
    plotId: v.id("plots"),
    start: v.number(),
    end: v.number(),
  },
  returns: v.object({ start: v.number(), end: v.number() }),
  handler: async (ctx, { plotId, start, end }) => {
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    if (plot.status !== "plotting") {
      throw new Error("Plot is not plotting");
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || !(end > start)) {
      throw new Error("Invalid slot");
    }
    const slots = await computeSlotsForPlot(ctx, plotId);
    const legal = slots.some(
      (slot) => slot.start === start && slot.end === end,
    );
    if (!legal) {
      throw new Error("Slot is not in the latest solver result");
    }
    const previous = plot.proposedSlot;
    const changed =
      previous === undefined ||
      previous.start !== start ||
      previous.end !== end;
    if (changed) {
      const participants = await ctx.db
        .query("plotParticipants")
        .withIndex("by_plot", (q) => q.eq("plotId", plotId))
        .take(MAX_PARTICIPANTS);
      for (const row of participants) {
        if (row.rsvp === "agreed") {
          await ctx.db.patch(row._id, { rsvp: "briefed" });
        }
      }
    }
    await ctx.db.patch(plotId, { proposedSlot: { start, end } });
    return { start, end };
  },
});

export const agree = internalMutation({
  args: {
    plotId: v.id("plots"),
    userId: v.id("users"),
  },
  returns: v.null(),
  handler: async (ctx, { plotId, userId }) => {
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    if (plot.status !== "plotting") {
      throw new Error("Plot is not plotting");
    }
    const slot = plot.proposedSlot;
    if (slot === undefined) {
      throw new Error("No proposed slot");
    }
    const row = await participantRow(ctx, plotId, userId);
    if (row.rsvp === "declined") {
      throw new Error("Participant declined");
    }
    if (row.rsvp === "agreed") {
      return null;
    }
    const brief = await ctx.db
      .query("briefs")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (brief === null) {
      throw new Error("Slot is not inside free windows");
    }
    const window: Interval = {
      start: plot.windowStart,
      end: plot.windowEnd,
    };
    if (!slotInsideFree(slot, brief, window)) {
      throw new Error("Slot is not inside free windows");
    }
    const user = await ctx.db.get(userId);
    const timeZone = resolveTimeZone(user?.timeZone);
    if (brief.constraints.noMornings === true && startsInMorning(slot.start, timeZone)) {
      throw new Error("Slot is not inside free windows");
    }
    await ctx.db.patch(row._id, { rsvp: "agreed" });
    return null;
  },
});

export const decline = internalMutation({
  args: {
    plotId: v.id("plots"),
    userId: v.id("users"),
  },
  returns: v.null(),
  handler: async (ctx, { plotId, userId }) => {
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    if (plot.status !== "plotting") {
      throw new Error("Plot is not plotting");
    }
    const row = await participantRow(ctx, plotId, userId);
    await ctx.db.patch(row._id, { rsvp: "declined" });
    return null;
  },
});

export const lockPlot = internalMutation({
  args: { plotId: v.id("plots") },
  returns: v.null(),
  handler: async (ctx, { plotId }) => {
    await ctx.runMutation(internal.plots.lock, { plotId });
    return null;
  },
});

export const suggestActivity = internalMutation({
  args: {
    plotId: v.id("plots"),
    suggestion: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, { plotId, suggestion }) => {
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    const text = suggestion.trim();
    if (text.length === 0) {
      throw new Error("suggestion required");
    }
    const threadId = plot.threadId;
    if (threadId !== undefined && threadId.length > 0) {
      await saveMessage(ctx, components.agent, {
        threadId,
        message: { role: "assistant", content: text },
        agentName: "imp",
      });
    }
    return text;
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

async function requireParticipant(
  ctx: QueryCtx | MutationCtx,
  plotId: Id<"plots">,
  userId: Id<"users">,
): Promise<Doc<"plotParticipants">> {
  return await participantRow(ctx, plotId, userId);
}

async function participantRow(
  ctx: QueryCtx | MutationCtx,
  plotId: Id<"plots">,
  userId: Id<"users">,
): Promise<Doc<"plotParticipants">> {
  const rows = await ctx.db
    .query("plotParticipants")
    .withIndex("by_plot", (q) => q.eq("plotId", plotId))
    .take(MAX_PARTICIPANTS);
  const row = rows.find((r) => r.userId === userId);
  if (row === undefined) {
    throw new Error("Not a participant");
  }
  return row;
}

function slotInsideFree(
  slot: Interval,
  brief: { free: Interval[]; busy: Interval[] },
  window: Interval,
): boolean {
  const free = freeWindowsForBrief(brief, window);
  return free.some((w) => w.start <= slot.start && slot.end <= w.end);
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
    const start = Math.max(interval.start, window.start);
    const end = Math.min(interval.end, window.end);
    if (end > start) {
      clipped.push({ start, end });
    }
  }
  return mergeIntervals(clipped);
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

function startsInMorning(ms: number, timeZone: string): boolean {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(ms))
      .find((part) => part.type === "hour")?.value ?? "24",
  );
  return hour < 12;
}
