import { redirect } from "next/navigation";
import { auth } from "@/auth";

/** Business Flow shows commercial figures (rates, values, margins): signed-in readers only. Back to `path` after sign-in. */
export async function requireFlowUser(path: string) {
  const session = await auth();
  if (!session?.user) redirect(`/login?callbackUrl=${encodeURIComponent(path)}`);
  return session.user;
}
