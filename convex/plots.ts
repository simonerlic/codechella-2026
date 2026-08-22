import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { createPlotThread } from "./convoy";
import { upsertFriendshipsWithBound } from "./friendships";

const PLACE_MAX = 80;
const DEFAULT_DURATION_MIN = 120;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PARTICIPANTS = 64;
const LIST_MINE_CAP = 50;
const CREATE_FROM_MESSAGE_RECENT_MS = 5 * 60 * 1000;
const MAX_PLOTS_PER_CONVERSATION_SCAN = 16;

const intervalValidator = v.object({
  start: v.number(),
  end: v.number(),
});

const countsValidator = v.object({
  invited: v.number(),
  briefed: v.number(),
  agreed: v.number(),
  declined: v.number(),
});

const plotViewValidator = v.object({
  _id: v.id("plots"),
  _creationTime: v.number(),
  prompt: v.string(),
  title: v.optional(v.string()),
  status: v.union(
    v.literal("plotting"),
    v.literal("locked"),
    v.literal("cancelled"),
  ),
  createdBy: v.id("users"),
  conversationKey: v.optional(v.string()),
  windowStart: v.number(),
  windowEnd: v.number(),
  durationMin: v.number(),
  proposedSlot: v.optional(intervalValidator),
  lockedSlot: v.optional(intervalValidator),
  lockedActivity: v.optional(v.string()),
  place: v.optional(v.string()),
  threadId: v.optional(v.string()),
  createdAt: v.number(),
  counts: countsValidator,
});

type PlotView = {
  _id: Id<"plots">;
  _creationTime: number;
  prompt: string;
  title?: string;
  status: "plotting" | "locked" | "cancelled";
  createdBy: Id<"users">;
  conversationKey?: string;
  windowStart: number;
  windowEnd: number;
  durationMin: number;
  proposedSlot?: { start: number; end: number };
  lockedSlot?: { start: number; end: number };
  lockedActivity?: string;
  place?: string;
  threadId?: string;
  createdAt: number;
  counts: {
    invited: number;
    briefed: number;
    agreed: number;
    declined: number;
  };
};

export const createFromApp = mutation({
  args: {
    prompt: v.string(),
    place: v.optional(v.string()),
    windowStart: v.optional(v.number()),
    windowEnd: v.optional(v.number()),
    durationMin: v.optional(v.number()),
  },
  returns: v.id("plots"),
  handler: async (ctx, args) => {
    const callerId = await requireCallerUserId(ctx);
    const prompt = requirePrompt(args.prompt);
    const window = resolveWindow(args.windowStart, args.windowEnd);
    const durationMin = resolveDurationMin(args.durationMin);
    const place = sanitizePlace(args.place);
    const now = Date.now();

    const plotId = await ctx.db.insert("plots", {
      prompt,
      title: titleFromPrompt(prompt),
      status: "plotting",
      createdBy: callerId,
      windowStart: window.start,
      windowEnd: window.end,
      durationMin,
      ...(place !== undefined ? { place } : {}),
      createdAt: now,
    });

    await ctx.db.insert("plotParticipants", {
      plotId,
      userId: callerId,
      rsvp: "invited",
      createdAt: now,
    });
    await upsertFriendshipsWithBound(ctx, { plotId, userId: callerId });
    await createPlotThread(ctx, {
      plotId,
      createdBy: callerId,
      title: titleFromPrompt(prompt),
    });
    return plotId;
  },
});

export const createFromMessage = mutation({
  args: {
    prompt: v.string(),
    place: v.optional(v.string()),
    conversationKey: v.string(),
    localParticipantId: v.string(),
    remoteParticipantIds: v.array(v.string()),
    windowStart: v.optional(v.number()),
    windowEnd: v.optional(v.number()),
    durationMin: v.optional(v.number()),
  },
  returns: v.id("plots"),
  handler: async (ctx, args) => {
    const callerId = await requireCallerUserId(ctx);
    const prompt = requirePrompt(args.prompt);
    const conversationKey = requireNonEmpty(
      args.conversationKey,
      "conversationKey required",
    );
    const localParticipantId = requireNonEmpty(
      args.localParticipantId,
      "localParticipantId required",
    );
    const window = resolveWindow(args.windowStart, args.windowEnd);
    const durationMin = resolveDurationMin(args.durationMin);
    const place = sanitizePlace(args.place);
    const now = Date.now();

    // Reuse a plotting plot with the same conversationKey, creator, and prompt
    // if created in the last 5 minutes. Otherwise insert a new plot.
    const recent = await ctx.db
      .query("plots")
      .withIndex("by_conversationKey", (q) =>
        q.eq("conversationKey", conversationKey),
      )
      .order("desc")
      .take(MAX_PLOTS_PER_CONVERSATION_SCAN);
    const reuse = recent.find(
      (plot) =>
        plot.status === "plotting" &&
        plot.createdBy === callerId &&
        plot.prompt === prompt &&
        now - plot.createdAt < CREATE_FROM_MESSAGE_RECENT_MS,
    );
    if (reuse !== undefined) {
      return reuse._id;
    }

    const remotes = uniqueRemotes(args.remoteParticipantIds, localParticipantId);
    if (1 + remotes.length > MAX_PARTICIPANTS) {
      throw new Error("Too many participants");
    }

    const plotId = await ctx.db.insert("plots", {
      prompt,
      title: titleFromPrompt(prompt),
      status: "plotting",
      createdBy: callerId,
      conversationKey,
      windowStart: window.start,
      windowEnd: window.end,
      durationMin,
      ...(place !== undefined ? { place } : {}),
      createdAt: now,
    });

    await ctx.db.insert("plotParticipants", {
      plotId,
      userId: callerId,
      conversationKey,
      imessageParticipantId: localParticipantId,
      rsvp: "invited",
      createdAt: now,
    });
    for (const imessageParticipantId of remotes) {
      await ctx.db.insert("plotParticipants", {
        plotId,
        conversationKey,
        imessageParticipantId,
        rsvp: "invited",
        createdAt: now,
      });
    }
    await upsertFriendshipsWithBound(ctx, { plotId, userId: callerId });
    await createPlotThread(ctx, {
      plotId,
      createdBy: callerId,
      title: titleFromPrompt(prompt),
    });
    return plotId;
  },
});

export const get = query({
  args: { plotId: v.id("plots") },
  returns: plotViewValidator,
  handler: async (ctx, { plotId }) => {
    const callerId = await requireCallerUserId(ctx);
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    const participants = await participantsForPlot(ctx, plotId);
    const isParticipant = participants.some(
      (row) => row.userId !== undefined && row.userId === callerId,
    );
    if (!isParticipant) {
      throw new Error("Not a participant");
    }
    return toPlotView(plot, participants);
  },
});

export const listMine = query({
  args: {},
  returns: v.array(plotViewValidator),
  handler: async (ctx) => {
    const callerId = await requireCallerUserId(ctx);
    const memberships = await ctx.db
      .query("plotParticipants")
      .withIndex("by_user", (q) => q.eq("userId", callerId))
      .order("desc")
      .take(LIST_MINE_CAP);

    const out: PlotView[] = [];
    const seen = new Set<string>();
    for (const membership of memberships) {
      if (membership.dismissedAt !== undefined) {
        continue;
      }
      if (seen.has(membership.plotId)) {
        continue;
      }
      seen.add(membership.plotId);
      const plot = await ctx.db.get(membership.plotId);
      if (plot === null) {
        continue;
      }
      const participants = await participantsForPlot(ctx, membership.plotId);
      out.push(toPlotView(plot, participants));
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out;
  },
});

export const setPlace = mutation({
  args: {
    plotId: v.id("plots"),
    place: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const callerId = await requireCallerUserId(ctx);
    const plot = await ctx.db.get(args.plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    if (plot.createdBy !== callerId) {
      throw new Error("Only the creator can set place");
    }
    if (plot.status !== "plotting") {
      throw new Error("Plot is not plotting");
    }
    const place = sanitizePlace(args.place);
    await ctx.db.patch(args.plotId, { place: place ?? "" });
    return null;
  },
});

export const cancel = mutation({
  args: { plotId: v.id("plots") },
  returns: v.null(),
  handler: async (ctx, { plotId }) => {
    const callerId = await requireCallerUserId(ctx);
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    if (plot.createdBy !== callerId) {
      throw new Error("Only the creator can cancel");
    }
    if (plot.status !== "plotting") {
      throw new Error("Plot is not plotting");
    }
    await ctx.db.patch(plotId, { status: "cancelled" });
    return null;
  },
});

export const dismissMine = mutation({
  args: { plotId: v.id("plots") },
  returns: v.null(),
  handler: async (ctx, { plotId }) => {
    const callerId = await requireCallerUserId(ctx);
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    const participants = await participantsForPlot(ctx, plotId);
    const mine = participants.find(
      (row) => row.userId !== undefined && row.userId === callerId,
    );
    if (mine === undefined) {
      throw new Error("Not a participant");
    }
    if (plot.status === "plotting") {
      throw new Error("Plot is still plotting");
    }
    if (mine.dismissedAt !== undefined) {
      return null;
    }
    await ctx.db.patch(mine._id, { dismissedAt: Date.now() });
    return null;
  },
});

export const lock = internalMutation({
  args: { plotId: v.id("plots") },
  returns: v.null(),
  handler: async (ctx, { plotId }) => {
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
    const participants = await participantsForPlot(ctx, plotId);
    const considered = participants.filter((row) => row.rsvp !== "declined");
    if (considered.length === 0) {
      throw new Error("Not all non-declined participants agreed");
    }
    const allAgreed = considered.every(
      (row) => row.userId !== undefined && row.rsvp === "agreed",
    );
    if (!allAgreed) {
      throw new Error("Not all non-declined participants agreed");
    }
    await ctx.db.patch(plotId, {
      status: "locked",
      lockedSlot: slot,
    });
    return null;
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

async function participantsForPlot(
  ctx: QueryCtx | MutationCtx,
  plotId: Id<"plots">,
) {
  return await ctx.db
    .query("plotParticipants")
    .withIndex("by_plot", (q) => q.eq("plotId", plotId))
    .take(MAX_PARTICIPANTS);
}

function toPlotView(
  plot: Doc<"plots">,
  participants: Array<{ rsvp: Doc<"plotParticipants">["rsvp"] }>,
): PlotView {
  return {
    _id: plot._id,
    _creationTime: plot._creationTime,
    prompt: plot.prompt,
    title: plot.prompt,
    status: plot.status,
    createdBy: plot.createdBy,
    conversationKey: plot.conversationKey,
    windowStart: plot.windowStart,
    windowEnd: plot.windowEnd,
    durationMin: plot.durationMin,
    proposedSlot: plot.proposedSlot,
    lockedSlot: plot.lockedSlot,
    lockedActivity: plot.lockedActivity,
    place:
      plot.place !== undefined && plot.place.length > 0
        ? plot.place
        : undefined,
    threadId: plot.threadId,
    createdAt: plot.createdAt,
    counts: countRsvps(participants),
  };
}

function countRsvps(
  participants: Array<{ rsvp: Doc<"plotParticipants">["rsvp"] }>,
) {
  const counts = { invited: 0, briefed: 0, agreed: 0, declined: 0 };
  for (const row of participants) {
    counts[row.rsvp] += 1;
  }
  return counts;
}

function titleFromPrompt(prompt: string): string {
  return prompt;
}

function sanitizePlace(place: string | undefined): string | undefined {
  if (place === undefined) {
    return undefined;
  }
  const trimmed = place.trim().slice(0, PLACE_MAX);
  return trimmed.length === 0 ? undefined : trimmed;
}

function requirePrompt(prompt: string): string {
  const trimmed = prompt.trim();
  if (trimmed.length === 0) {
    throw new Error("prompt required");
  }
  return trimmed;
}

function requireNonEmpty(value: string, message: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new Error(message);
  }
  return trimmed;
}

function resolveWindow(
  windowStart: number | undefined,
  windowEnd: number | undefined,
): { start: number; end: number } {
  const start = windowStart ?? Date.now();
  const end = windowEnd ?? start + WEEK_MS;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    !(end > start)
  ) {
    throw new Error("Invalid window");
  }
  return { start, end };
}

function resolveDurationMin(durationMin: number | undefined): number {
  const value = durationMin ?? DEFAULT_DURATION_MIN;
  if (!Number.isFinite(value) || !(value > 0)) {
    throw new Error("Invalid durationMin");
  }
  return value;
}

function uniqueRemotes(
  remoteParticipantIds: string[],
  localParticipantId: string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of remoteParticipantIds) {
    const id = raw.trim();
    if (id.length === 0 || id === localParticipantId || seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push(id);
  }
  return out;
}
