import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import {
  convexAuth,
  createAccount,
  type GenericActionCtxWithAuthConfig,
} from "@convex-dev/auth/server";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import type { DataModel } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { DEFAULT_TIME_ZONE, productUserFields } from "./users";

const APPLE_ISSUER = "https://appleid.apple.com";
const APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys";
const APPLE_AUDIENCES = [
  "com.plottingwithfriends.app",
  "com.plottingwithfriends.app.MessagesExtension",
] as const;

const appleJwks = createRemoteJWKSet(new URL(APPLE_JWKS_URL));

async function verifyAppleIdentityToken(identityToken: string): Promise<{
  sub: string;
  email?: string;
}> {
  const { payload } = await jwtVerify(identityToken, appleJwks, {
    issuer: APPLE_ISSUER,
    audience: [...APPLE_AUDIENCES],
    clockTolerance: 60,
  });
  const sub = payload.sub;
  if (typeof sub !== "string" || sub.length === 0) {
    throw new Error("Apple token missing sub");
  }
  return {
    sub,
    email: optionalEmail(payload),
  };
}

function optionalEmail(payload: JWTPayload): string | undefined {
  if (typeof payload.email !== "string" || payload.email.length === 0) {
    return undefined;
  }
  return payload.email;
}

async function authorizeApple(
  credentials: Record<string, unknown>,
  ctx: GenericActionCtxWithAuthConfig<DataModel>,
) {
  const identityToken = credentials.identityToken;
  if (typeof identityToken !== "string" || identityToken.length === 0) {
    throw new Error("Missing Apple identity token");
  }

  const apple = await verifyAppleIdentityToken(identityToken);
  const displayName =
    typeof credentials.displayName === "string" ? credentials.displayName : "friend";
  const timeZone =
    typeof credentials.timeZone === "string" && credentials.timeZone.length > 0
      ? credentials.timeZone
      : DEFAULT_TIME_ZONE;

  const profile = productUserFields({
    authSubject: apple.sub,
    displayName,
    email: apple.email,
    timeZone,
  });

  const { user } = await createAccount(ctx, {
    provider: "apple",
    account: { id: apple.sub },
    profile,
  });
  return { userId: user._id };
}

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    ConvexCredentials({
      id: "apple",
      authorize: authorizeApple,
    }),
  ],
  callbacks: {
    createOrUpdateUser: async (ctx, args) => {
      const db = (ctx as unknown as MutationCtx).db;
      const authSubject =
        typeof args.profile.authSubject === "string" &&
        args.profile.authSubject.length > 0
          ? args.profile.authSubject
          : null;
      const displayName =
        typeof args.profile.displayName === "string" &&
        args.profile.displayName.trim().length > 0
          ? args.profile.displayName.trim()
          : "friend";
      const email =
        typeof args.profile.email === "string" ? args.profile.email : undefined;
      const timeZone =
        typeof args.profile.timeZone === "string" &&
        args.profile.timeZone.length > 0
          ? args.profile.timeZone
          : DEFAULT_TIME_ZONE;

      if (args.existingUserId !== null) {
        const existing = await db.get(args.existingUserId);
        if (existing === null) {
          throw new Error("Existing user missing");
        }
        if (existing.authSubject.length === 0 && authSubject !== null) {
          await db.patch(args.existingUserId, {
            ...productUserFields({
              authSubject,
              displayName,
              email,
              timeZone,
            }),
            createdAt: existing.createdAt,
          });
        } else if (
          existing.displayName === "friend" &&
          displayName !== "friend"
        ) {
          await db.patch(args.existingUserId, {
            displayName,
            name: displayName,
          });
        }
        return args.existingUserId;
      }

      if (authSubject === null) {
        throw new Error("Missing authSubject");
      }

      const bySubject = await db
        .query("users")
        .withIndex("by_authSubject", (q) => q.eq("authSubject", authSubject))
        .unique();
      if (bySubject !== null) {
        return bySubject._id;
      }

      return await db.insert(
        "users",
        productUserFields({
          authSubject,
          displayName,
          email,
          timeZone,
        }),
      );
    },
  },
});
