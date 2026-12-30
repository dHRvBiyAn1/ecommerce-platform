import { z } from "zod";
import { me } from "@/api/auth";
import type { UserProfile } from "@/api/types";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";

/** Starts a login in this browser: loads the profile and brings the guest cart along. */
export async function signIn(accessToken: string): Promise<UserProfile> {
  auth.setAccessToken(accessToken);
  const profile = await me();
  auth.setUser(profile);
  await cart.merge();
  return profile;
}

/** Six digits from the app, or a backup code. */
export const CodeSchema = z.object({ code: z.string().trim().min(6, "Enter the 6-digit code").max(40) });
