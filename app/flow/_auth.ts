import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { onlyPath } from "@/lib/access/roles";

/** Business Flow shows commercial figures (rates, values, margins): signed-in readers only. Back to `path` after sign-in. */
export async function requireFlowUser(path: string) {
  const session = await auth();
  if (!session?.user) redirect(`/login?callbackUrl=${encodeURIComponent(path)}`);
  // laser-tender proxy.ts:11-13: an asset user opening any other signed-in page goes to the Asset pages.
  const only = onlyPath(session.user.role);
  if (only && path !== only && !path.startsWith(`${only}/`)) redirect(only);
  return session.user;
}
