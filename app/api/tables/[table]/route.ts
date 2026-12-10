import type { NextRequest } from "next/server";
import { getTableEnv } from "@/lib/dashboard/data";
import { handleRows } from "@/lib/tables/handlers";
import { fetchFacet, fetchRows } from "@/lib/tables/query";
import { readerRole } from "@/lib/tables/reader";
import { sfgFor } from "@/lib/tables/sfg-access";

/** One page of a dashboard table: paged, sorted, searched and filtered on the server. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/tables/[table]">) {
  const { table } = await ctx.params;
  const env = () => getTableEnv(req.nextUrl.searchParams.get("machine") ?? undefined);
  return handleRows(table, req.nextUrl.searchParams, { env, fetchRows, fetchFacet, extra: sfgFor(env), role: readerRole });
}
