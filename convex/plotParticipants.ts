import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { scheduleTick } from "./convoy";
import { upsertFriendshipsWithBound } from "./friendships";
import { avatarColor } from "./schema";
import { resolveImageUrl } from "./users";

const MAX_PARTICIPANTS = 64;

export const bindMe = mutation({
  args: {
    plotId: v.id("plots"),
    conversationKey: v.string(),
    imessageParticipantId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const callerId = await requireCallerUserId(ctx);
    const conversationKey = requireNonEmpty(
      args.conversationKey,
      "conversationKey required",
    );
    const imessageParticipantId = requireNonEmpty(
      args.imessageParticipantId,
      "imessageParticipantId required",
    );

    const plot = await ctx.db.get(args.plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    if (plot.conversationKey !== conversationKey) {
      throw new Error("Participant not found");
    }

    const rows = await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", args.plotId))
      .take(MAX_PARTICIPANTS);

    const row = rows.find(
      (r) =>
        r.conversationKey === conversationKey &&
        r.imessageParticipantId === imessageParticipantId,
    );
    if (row === undefined) {
      throw new Error("Participant not found");
    }
    if (row.userId !== undefined && row.userId !== callerId) {
      throw new Error("Already bound to another user");
    }
    const already = rows.find((r) => r.userId === callerId);
    if (already !== undefined && already._id !== row._id) {
      throw new Error("Already a participant");
    }

    if (row.userId === undefined) {
      await ctx.db.patch(row._id, { userId: callerId });
    }
    await upsertFriendshipsWithBound(ctx, {
      plotId: args.plotId,
      userId: callerId,
    });
    await scheduleTick(ctx, args.plotId);
    return null;
  },
});

const rsvpHuman = v.union(v.literal("agreed"), v.literal("declined"));

const participantViewValidator = v.object({
  _id: v.id("plotParticipants"),
  userId: v.optional(v.id("users")),
  rsvp: v.union(
    v.literal("invited"),
    v.literal("briefed"),
    v.literal("agreed"),
    v.literal("declined"),
  ),
  displayName: v.optional(v.string()),
  avatarColor: v.optional(avatarColor),
  imageUrl: v.optional(v.string()),
});

/** Caller-only agree/decline while the Plot is plotting. Does not rewrite bindMe. */
export const setRsvp = mutation({
  args: {
    plotId: v.id("plots"),
    rsvp: rsvpHuman,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const callerId = await requireCallerUserId(ctx);
    const plot = await ctx.db.get(args.plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    if (plot.status !== "plotting") {
      throw new Error("Plot is not plotting");
    }
    if (args.rsvp === "agreed" && plot.proposedSlot === undefined) {
      throw new Error("No proposed slot");
    }

    const rows = await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", args.plotId))
      .take(MAX_PARTICIPANTS);
    const row = rows.find((r) => r.userId === callerId);
    if (row === undefined) {
      throw new Error("Not a participant");
    }
    if (row.rsvp === args.rsvp) {
      return null;
    }
    await ctx.db.patch(row._id, { rsvp: args.rsvp });
    await scheduleTick(ctx, args.plotId);
    return null;
  },
});

export const listForPlot = query({
  args: { plotId: v.id("plots") },
  returns: v.array(participantViewValidator),
  handler: async (ctx, { plotId }) => {
    const callerId = await requireCallerUserId(ctx);
    const plot = await ctx.db.get(plotId);
    if (plot === null) {
      throw new Error("Plot not found");
    }
    const rows = await ctx.db
      .query("plotParticipants")
      .withIndex("by_plot", (q) => q.eq("plotId", plotId))
      .take(MAX_PARTICIPANTS);
    const isParticipant = rows.some(
      (row) => row.userId !== undefined && row.userId === callerId,
    );
    if (!isParticipant) {
      throw new Error("Not a participant");
    }

    const out: Array<{
      _id: Id<"plotParticipants">;
      userId?: Id<"users">;
      rsvp: Doc<"plotParticipants">["rsvp"];
      displayName?: string;
      avatarColor?: Doc<"users">["avatarColor"];
      imageUrl?: string;
    }> = [];
    for (const row of rows) {
      const item: (typeof out)[number] = {
        _id: row._id,
        rsvp: row.rsvp,
      };
      if (row.userId !== undefined) {
        item.userId = row.userId;
        const user = await ctx.db.get(row.userId);
        if (user !== null) {
          item.displayName = user.displayName;
          item.avatarColor = user.avatarColor;
          const imageUrl = await resolveImageUrl(ctx, user.image);
          if (imageUrl !== undefined) {
            item.imageUrl = imageUrl;
          }
        }
      }
      out.push(item);
    }
    return out;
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

function requireNonEmpty(value: string, message: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new Error(message);
  }
  return trimmed;
}
