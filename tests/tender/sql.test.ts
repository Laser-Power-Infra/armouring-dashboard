import { expect, test } from "vitest";
import { inTransaction, prismaDb } from "../../lib/tender/sql.ts";

// prismaDb: queries inside inTransaction go to the Prisma transaction, outside to the client; a failure rolls back (throws out of $transaction).
test("prismaDb routes queries to the open Prisma transaction", async () => {
  const seen: string[] = [];
  const raw = (who: string) => async (sql: string, ...args: unknown[]) => (seen.push(`${who}:${sql}:${args.join(",")}`), [{ ok: who }]);
  const client = {
    $queryRawUnsafe: raw("client"),
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ $queryRawUnsafe: raw("tx") }),
  };
  const db = prismaDb(client as never);
  expect((await db.query("A", [1])).rows).toEqual([{ ok: "client" }]);
  await inTransaction(db, async () => {
    await db.query("B", [2]);
    await inTransaction(db, () => db.query("C")); // nested: same transaction
  });
  await db.query("D");
  expect(seen).toEqual(["client:A:1", "tx:B:2", "tx:C:", "client:D:"]);
  await expect(inTransaction(db, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
  expect(seen.some((s) => /BEGIN|COMMIT|ROLLBACK/.test(s))).toBe(false);
});
