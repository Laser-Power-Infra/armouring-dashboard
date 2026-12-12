// PGlite with the laser-tender copy tables (migrations 20261211120000 + 20261212100000) and our settings table, for the costing tests.
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "../../../lib/tender/costing/run.ts";

const mig = (name: string) => fs.readFileSync(new URL(`../../../prisma/migrations/${name}/migration.sql`, import.meta.url), "utf8");
export const schemaSql = () =>
  mig("20261211120000_laser_tender_enquiry") + mig("20261212100000_laser_tender_price_draft_costing_input") +
  `CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL, description text, updated_by text, updated_at timestamptz NOT NULL DEFAULT now());`;

let pglite: PGlite | undefined;
/** One PGlite per file, schema reset per test (as laser-tender's tests). */
export async function freshDb(): Promise<Db> {
  pglite ??= new PGlite();
  await pglite.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;" + schemaSql());
  return pglite as unknown as Db;
}
