import { after } from "next/server";
import { auth } from "@/auth";
import { isLoggedView, screenPath } from "@/lib/access/usage";
import { logUsage } from "@/lib/access/usage-log";

// Page views for the usage log (/admin/usage): components/usage-beacon.tsx sends the path on every page a signed-in
// reader opens. One row each, written after the answer; signed-out readers and anything that is not a page are not logged.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { path?: unknown } | null;
  const path = screenPath(typeof body?.path === "string" ? body.path : "");
  if (isLoggedView(path)) {
    const user = (await auth())?.user;
    if (user?.email) after(() => logUsage({ id: user.id, email: user.email, name: user.name }, { kind: "view", screen: path }));
  }
  return new Response(null, { status: 204 });
}
