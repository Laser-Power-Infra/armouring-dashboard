import type { NextRequest } from "next/server";
import { getTableEnv } from "@/lib/dashboard/data";
import { handleFacets } from "@/lib/tables/handlers";
import { fetchFacet, fetchRows } from "@/lib/tables/query";
import { readerRole } from "@/lib/tables/reader";
import { sfgFor } from "@/lib/tables/sfg-access";

/** The choices for one column's filter, with counts. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/tables/[table]/facets">) {
  const { table } = await ctx.params;
  const env = () => getTableEnv(req.nextUrl.searchParams.get("machine") ?? undefined);
  return handleFacets(table, req.nextUrl.searchParams, { env, fetchRows, fetchFacet, extra: sfgFor(env), role: readerRole });
}
