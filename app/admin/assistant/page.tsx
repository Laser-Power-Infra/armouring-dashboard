import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { dateTime } from "@/lib/format";

// Ask-admin list (concept §3.1): questions the assistant could not answer, newest first. proxy.ts already keeps /admin
// to signed-in admins; the check below is the same rule at the data.
export const metadata = { title: "Assistant questions" };

// Signed-in admin page reading live data: rendered per request, never prerendered.
export const instant = false;

export default async function AssistantQuestionsPage() {
  await connection();
  if ((await auth())?.user?.role !== "admin") notFound();
  const rows = await db.assistantLog.findMany({ where: { matched: null }, orderBy: { at: "desc" }, take: 200 });
  const users = new Map((await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
  const cell = "border-b border-line-2 px-3 py-2 align-top";
  return (
    <>
      <h1 className="mb-3 text-body font-semibold">Questions the assistant could not answer</h1>
        {rows.length === 0 ? (
          <p className="text-label text-ink-2">No unanswered questions.</p>
        ) : (
          <table className="w-full border-collapse text-label">
            <thead>
              <tr className="text-left text-caption text-ink-2">
                {["When", "Who", "Role", "Page", "Spoken / typed", "Question"].map((h) => (
                  <th key={h} className={`${cell} font-normal whitespace-nowrap`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.id)}>
                  <td className={`${cell} whitespace-nowrap`}>{dateTime(r.at)}</td>
                  <td className={cell}>{users.get(r.userId) ?? r.userId}</td>
                  <td className={cell}>{r.role}</td>
                  <td className={cell}>{r.path}</td>
                  <td className={cell}>{r.source}{r.lang ? ` (${r.lang})` : ""}</td>
                  <td className={cell}>{r.question}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </>
  );
}
