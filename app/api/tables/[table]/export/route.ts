import type { NextRequest } from "next/server";
import { getTableEnv } from "@/lib/dashboard/data";
import { handleExport } from "@/lib/tables/handlers";
import { fetchFacet, fetchRows } from "@/lib/tables/query";
import { readerRole } from "@/lib/tables/reader";
import { sfgFor } from "@/lib/tables/sfg-access";

/** Every row of a table under the reader's search, filters and sort, as a file for Excel. Same access as the list. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/tables/[table]/export">) {
  const { table } = await ctx.params;
  const env = () => getTableEnv(req.nextUrl.searchParams.get("machine") ?? undefined);
  return handleExport(table, req.nextUrl.searchParams, { env, fetchRows, fetchFacet, extra: sfgFor(env), role: readerRole });
}
