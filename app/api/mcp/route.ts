import { after } from "next/server";
import { db } from "@/lib/db";
import { changedOutside } from "@/lib/cached";
import { CLAUDE_WHO, isMcpWrite } from "@/lib/access/usage";
import { logUsage } from "@/lib/access/usage-log";
import { originOf, verify } from "@/lib/mcp/oauth";
import { handleRpc } from "@/lib/mcp/server";

// generate_cards syncs every source and plans the cards: as long as the scheduled sync.
export const maxDuration = 300;

/** MCP endpoint for MD sir's rules. Claude connects here; sign-in is the OAuth flow under /oauth. */
export async function POST(req: Request) {
  const claims = verify(req.headers.get("authorization")?.replace(/^Bearer /i, ""), "access");
  // Looked up on every call, so taking away the admin role cuts the connection at once.
  const user = claims && (await db.user.findUnique({ where: { id: claims.sub }, select: { id: true, role: true, email: true } }));
  if (user?.role !== "admin") {
    return new Response(null, {
      status: 401,
      headers: { "WWW-Authenticate": `Bearer resource_metadata="${originOf(req)}/.well-known/oauth-protected-resource"` },
    });
  }

  let msg: unknown;
  try {
    msg = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const reply = await handleRpc(msg, db, `MCP ${user.email}`);
  // Tools can change lots, orders and rules; calls are few, so any call clears the pages' cached reads.
  changedOutside();
  // A change made through Claude goes to the usage log as "Claude (draft)", with the admin whose connection it used.
  const call = msg as { method?: unknown; params?: { name?: unknown; arguments?: unknown } } | null;
  const result = (reply as { result?: { isError?: boolean } } | null)?.result;
  const tool = call?.params?.name;
  if (call?.method === "tools/call" && isMcpWrite(tool) && result && !result.isError) {
    after(() => logUsage({ id: user.id, email: user.email, name: CLAUDE_WHO }, { kind: "edit", screen: "/api/mcp", what: `mcp:${tool}`, field: "arguments", new: call.params?.arguments }));
  }
  return reply ? Response.json(reply) : new Response(null, { status: 202 });
}

// No server-to-client stream: the spec lets a server answer GET with 405.
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
