import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { avatarColor, vibeTag } from "./schema";
import {
  sanitizeStandingBusy,
  standingBlockValidator,
  type StandingBlock,
} from "./standing";

export const DEFAULT_TIME_ZONE = "America/Los_Angeles";
const DISPLAY_NAME_MAX = 40;

const AVATAR_COLORS = ["lime", "hot", "blue"] as const;

export function assignAvatarColor(
  authSubject: string,
): (typeof AVATAR_COLORS)[number] {
  let n = 0;
  for (let i = 0; i < authSubject.length; i++) {
    n = (n + authSubject.charCodeAt(i) * (i + 1)) % AVATAR_COLORS.length;
  }
  return AVATAR_COLORS[n]!;
}

export function productUserFields(args: {
  authSubject: string;
  displayName: string;
  email?: string;
  timeZone?: string;
}) {
  const displayName =
    args.displayName.trim().length > 0 ? args.displayName.trim() : "friend";
  const timeZone =
    args.timeZone !== undefined && args.timeZone.length > 0
      ? args.timeZone
      : DEFAULT_TIME_ZONE;
  return {
    name: displayName,
    ...(args.email !== undefined ? { email: args.email } : {}),
    authSubject: args.authSubject,
    displayName,
    impPersona: "",
    vibeTags: [] as Array<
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
    shareEventNames: false,
    timeZone,
    avatarColor: assignAvatarColor(args.authSubject),
    setupComplete: false,
    createdAt: Date.now(),
  };
}

const userValidator = v.object({
  _id: v.id("users"),
  _creationTime: v.number(),
  name: v.optional(v.string()),
  image: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
  email: v.optional(v.string()),
  emailVerificationTime: v.optional(v.number()),
  phone: v.optional(v.string()),
  phoneVerificationTime: v.optional(v.number()),
  isAnonymous: v.optional(v.boolean()),
  authSubject: v.string(),
  displayName: v.string(),
  impPersona: v.string(),
  vibeTags: v.array(vibeTag),
  shareEventNames: v.boolean(),
  timeZone: v.string(),
  avatarColor,
  setupComplete: v.boolean(),
  standingBusy: v.optional(v.array(standingBlockValidator)),
  createdAt: v.number(),
});

export const getMe = mutation({
  args: {},
  returns: userValidator,
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    const identity = await ctx.auth.getUserIdentity();
    if (userId === null || identity === null) {
      throw new Error("Not authenticated");
    }

    const existing = await ctx.db.get(userId);
    if (existing !== null && existing.authSubject.length > 0) {
      return await toUserView(ctx, existing);
    }
    if (existing === null) {
      throw new Error("Not authenticated");
    }

    const fields = productUserFields({
      authSubject: userId,
      displayName:
        existing.displayName.length > 0
          ? existing.displayName
          : (identity.name ?? "friend"),
      email: existing.email ?? identity.email ?? undefined,
      timeZone: existing.timeZone || identity.timezone || DEFAULT_TIME_ZONE,
    });
    await ctx.db.patch(userId, fields);
    const patched = await ctx.db.get(userId);
    if (patched === null) {
      throw new Error("Not authenticated");
    }
    return await toUserView(ctx, patched);
  },
});

async function requireAuthedUser(ctx: MutationCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) {
    throw new Error("Not authenticated");
  }
  const user = await ctx.db.get(userId);
  if (user === null) {
    throw new Error("Not authenticated");
  }
  return { userId, user };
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
  if (unique.length === 0) {
    throw new Error("pick at least one vibe");
  }
  return unique;
}

export const completeSetup = mutation({
  args: {
    persona: v.string(),
    vibeTags: v.array(vibeTag),
  },
  returns: userValidator,
  handler: async (ctx, args) => {
    const { userId } = await requireAuthedUser(ctx);
    const vibeTags = uniqueVibeTags(args.vibeTags);
    await ctx.db.patch(userId, {
      impPersona: args.persona.trim(),
      vibeTags,
      setupComplete: true,
    });
    const patched = await ctx.db.get(userId);
    if (patched === null) {
      throw new Error("Not authenticated");
    }
    return await toUserView(ctx, patched);
  },
});

export const updateImp = mutation({
  args: {
    persona: v.optional(v.string()),
    vibeTags: v.optional(v.array(vibeTag)),
    standingBusy: v.optional(v.array(standingBlockValidator)),
    displayName: v.optional(v.string()),
  },
  returns: userValidator,
  handler: async (ctx, args) => {
    const { userId } = await requireAuthedUser(ctx);
    const patch: {
      impPersona?: string;
      vibeTags?: ReturnType<typeof uniqueVibeTags>;
      standingBusy?: StandingBlock[];
      displayName?: string;
      name?: string;
    } = {};
    if (args.persona !== undefined) {
      patch.impPersona = args.persona.trim();
    }
    if (args.vibeTags !== undefined) {
      patch.vibeTags = uniqueVibeTags(args.vibeTags);
    }
    if (args.standingBusy !== undefined) {
      patch.standingBusy = sanitizeStandingBusy(args.standingBusy);
    }
    if (args.displayName !== undefined) {
      const displayName = sanitizeDisplayName(args.displayName);
      patch.displayName = displayName;
      patch.name = displayName;
    }
    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(userId, patch);
    }
    const user = await ctx.db.get(userId);
    if (user === null) {
      throw new Error("Not authenticated");
    }
    return await toUserView(ctx, user);
  },
});

export const generateAvatarUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requireAuthedUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

export const setAvatar = mutation({
  args: { storageId: v.id("_storage") },
  returns: userValidator,
  handler: async (ctx, args) => {
    const { userId, user } = await requireAuthedUser(ctx);
    if (
      user.image !== undefined &&
      user.image.length > 0 &&
      user.image !== args.storageId
    ) {
      try {
        await ctx.storage.delete(user.image as Id<"_storage">);
      } catch {
        // previous value may not be a storage id
      }
    }
    await ctx.db.patch(userId, { image: args.storageId });
    const patched = await ctx.db.get(userId);
    if (patched === null) {
      throw new Error("Not authenticated");
    }
    return await toUserView(ctx, patched);
  },
});

export async function resolveImageUrl(
  ctx: { storage: QueryCtx["storage"] },
  image: string | undefined,
): Promise<string | undefined> {
  if (image === undefined || image.length === 0) {
    return undefined;
  }
  try {
    const url = await ctx.storage.getUrl(image as Id<"_storage">);
    return url ?? undefined;
  } catch {
    return undefined;
  }
}

async function toUserView(ctx: MutationCtx, user: Doc<"users">) {
  return {
    ...user,
    imageUrl: await resolveImageUrl(ctx, user.image),
  };
}

function sanitizeDisplayName(raw: string): string {
  const trimmed = raw.trim().slice(0, DISPLAY_NAME_MAX);
  if (trimmed.length === 0) {
    throw new Error("name required");
  }
  return trimmed;
}
