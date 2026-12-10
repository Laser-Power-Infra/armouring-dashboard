import { notFound } from "next/navigation";
import { connection } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { buttonClass } from "@/components/ui/button";
import { STATUS_LABEL } from "@/lib/assistant/feedback";
import { db } from "@/lib/db";
import { dateTime } from "@/lib/format";
import { decideFeedback } from "./actions";
import { AdminPage } from "../_page";
import { Empty } from "@/components/ui/feedback";
import type { SideItem } from "@/lib/nav";

// Admin approval queue for developer feedback (concept §6). New reports first; approved ones are the developer's backlog.
export const metadata = { title: "Feedback" };

const input = "h-8 rounded-control border border-line bg-surface px-2 text-label";
const NEXT: Record<string, string> = { approved: "in_progress", in_progress: "in_test", in_test: "released" };
const PRIORITY = ["high", "medium", "low"];

// Signed-in admin page reading live data: rendered per request, never prerendered.
export const instant = false;

export default async function FeedbackPage({ searchParams }: PageProps<"/admin/feedback">) {
  await connection();
  if (!can((await auth())?.user, "edit.users")) notFound();
  const { err, view: asked } = await searchParams;
  const rows = await db.feedback.findMany({ orderBy: { at: "desc" }, take: 300 });
  const users = new Map((await db.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]));
  const groups = [
    { key: "decide", title: "To decide", rows: rows.filter((r) => r.status === "new" || r.status === "need_detail") },
    { key: "backlog", title: "Backlog (approved)", rows: rows.filter((r) => r.status in NEXT).sort((a, b) => PRIORITY.indexOf(a.priority ?? "low") - PRIORITY.indexOf(b.priority ?? "low")) },
    { key: "closed", title: "Closed", rows: rows.filter((r) => ["released", "rejected", "merged"].includes(r.status)) },
  ];
  // One group at a time, picked in the sidebar under Feedback (user, 10-Dec-26); to decide needs no query.
  const g = groups.find((x) => x.key === asked) ?? groups[0];
  const views: SideItem[] = groups.map((x) => ({ label: x.title, path: "/admin/feedback", abs: true, href: `/admin/feedback${x.key === "decide" ? "" : `?view=${x.key}`}`, current: x === g, count: x.rows.length }));

  return (
    <AdminPage title="Feedback" subtitle="Reports sent from the app. New reports first; approved ones are the developer's backlog." side={{ "/admin/feedback": { children: views, current: false } }}>
      {err && <p role="alert" className="rounded-control border border-critical px-3 py-2 text-label text-critical">{String(err)}</p>}
        <section aria-label={g.title} className="flex flex-col gap-2">
          {!g.rows.length && <Empty>Nothing here.</Empty>}
          {g.rows.map((r) => (
            <article key={r.id} className="flex flex-col gap-2 rounded-panel border border-line-2 p-3 text-label">
              <div className="flex flex-wrap gap-x-3 text-caption text-ink-2">
                <b className="text-ink">#{r.id}</b>
                <span className="capitalize">{r.kind}</span>
                <span>{STATUS_LABEL[r.status] ?? r.status}</span>
                {r.priority && <span>priority {r.priority}</span>}
                {r.target && <span>target {r.target.toISOString().slice(0, 10)}</span>}
                {r.needsMd && <span className="font-medium text-critical">Needs MD decision</span>}
                <span>{dateTime(r.at)}</span>
                <span>
                  {users.get(r.userId) ?? r.userId} ({r.role})
                </span>
                <span>
                  {r.path}
                  {r.machine ? ` · ${r.machine}` : ""}
                  {r.issueId ? ` · issue ${r.issueId}` : ""}
                </span>
                {r.mergedInto && <span>same as #{r.mergedInto}</span>}
              </div>
              <p className="whitespace-pre-wrap">{r.text}</p>
              {(r.expected || r.actual) && (
                <p className="text-caption text-ink-2">
                  {r.expected && <>Expected: {r.expected}. </>}
                  {r.actual && <>Actual: {r.actual}.</>}
                </p>
              )}
              {r.reason && <p className="text-caption text-ink-2">Note: {r.reason}</p>}
              {(r.status === "new" || r.status === "need_detail") && (
                <div className="flex flex-wrap gap-2">
                  <form action={decideFeedback} className="flex flex-wrap items-center gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="action" value="approve" />
                    <select name="priority" required defaultValue="" aria-label="Priority" className={input}>
                      <option value="" disabled>
                        Priority
                      </option>
                      {PRIORITY.map((p) => (
                        <option key={p} value={p} className="capitalize">
                          {p}
                        </option>
                      ))}
                    </select>
                    <input type="date" name="target" aria-label="Target date" className={input} />
                    <button className={buttonClass("primary")}>Approve</button>
                  </form>
                  <form action={decideFeedback} className="flex flex-wrap items-center gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <input name="reason" placeholder="Reason / detail needed" aria-label="Reason" className={`${input} w-56`} />
                    <button name="action" value="reject" className={buttonClass()}>
                      Reject
                    </button>
                    <button name="action" value="need_detail" className={buttonClass()}>
                      Ask for detail
                    </button>
                  </form>
                  <form action={decideFeedback} className="flex items-center gap-1.5">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="action" value="merge" />
                    <input name="mergedInto" inputMode="numeric" placeholder="Report #" aria-label="Same as report number" className={`${input} w-24`} />
                    <button className={buttonClass()}>Merge</button>
                  </form>
                </div>
              )}
              {NEXT[r.status] && (
                <form action={decideFeedback}>
                  <input type="hidden" name="id" value={r.id} />
                  <button name="action" value={NEXT[r.status]} className={buttonClass()}>
                    Mark {STATUS_LABEL[NEXT[r.status]].toLowerCase()}
                  </button>
                </form>
              )}
            </article>
          ))}
        </section>
    </AdminPage>
  );
}
