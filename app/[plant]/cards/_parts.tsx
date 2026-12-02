import { cachedIssues } from "@/lib/cached";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ddMonYy } from "@/lib/cards/calendar";
import { addDays, type CalCell } from "@/lib/cards/calendar";
import { issueName, versionLabel, type Issue } from "@/lib/cards/data";
import { MainNav } from "@/components/dash/main-nav";
import { buttonClass } from "@/components/ui/button";
import { AccountMenu } from "@/components/dash/account-menu";
import { ConfirmButton, IssuePicker, RegenerateButton } from "./_controls";
import { DEMO_LABEL, PLANTS, type PlantId } from "@/lib/plants";

export const CARD_TABS = [
  { path: "/production", label: "Production", title: "KGP Machine Production Cards", file: "KGP_Machine_Production_Cards" },
  { path: "/labour", label: "Labour", title: "KGP Labour Allocation Card", file: "KGP_Labour_Allocation_Card" },
  { path: "/drum-requirement", label: "Drum requirement", title: "KGP Finished Goods Drum Requirement Card", file: "KGP_Finished_Goods_Drum_Requirement_Card" },
  { path: "/drum-assembly", label: "Drum assembly", title: "KGP Drum Assembly Card", file: "KGP_Drum_Assembly_Cards" },
] as const;

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** PDF file name of the build spec 2.1: <card>_<DD>-<DD+14><Mon>_V<DDMon>-R<n>. */
export function pdfName(file: string, i: Pick<Issue, "d0" | "issueDate" | "rev">) {
  const end = addDays(i.d0, 14);
  return `${file}_${i.d0.slice(8)}-${end.slice(8)}${MON[+end.slice(5, 7) - 1]}_V${i.issueDate.slice(8)}${MON[+i.issueDate.slice(5, 7) - 1]}-R${i.rev}`;
}

type Search = Promise<Record<string, string | string[] | undefined>>;

/** The issue to show: the one asked for in ?issue=, else the newest. Null when nothing has been stored yet. */
export async function pickIssue(plant: PlantId, searchParams: Search): Promise<{ issue: Issue; issues: Issue[] } | null> {
  const asked = (await searchParams).issue;
  const issues = await cachedIssues(plant);
  if (!issues.length) return null;
  if (asked === undefined) return { issue: issues[0], issues };
  const issue = issues.find((i) => String(i.id) === asked);
  if (!issue) notFound();
  return { issue, issues };
}

/** When the sheet's data was stored, in plant time. */
export const loadedText = (issue: Issue) =>
  `${ddMonYy(new Date(issue.loadedAt.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10))} ${new Date(issue.loadedAt.getTime() + 5.5 * 3_600_000).toISOString().slice(11, 16)} IST`;

/** The app bar with the four card tabs, then the card itself. `variant` picks the card's calendar sizes. */
export function CardShell({ plant, active, picked, variant = "", children }: { plant: PlantId; active: (typeof CARD_TABS)[number]["path"]; picked: { issue: Issue; issues: Issue[] } | null; variant?: "" | "labour" | "drums"; children?: ReactNode }) {
  const demo = PLANTS[plant].status === "demo";
  const query = picked && picked.issue.id !== picked.issues[0].id ? `?issue=${picked.issue.id}` : "";
  // The footer of every printed page (guides, "PDF"): card name, version, page x of y.
  const footer = picked && `${CARD_TABS.find((t) => t.path === active)!.title} · ${versionLabel(picked.issue)} · page `;
  return (
    <>
      {footer && <style>{`@page card { @bottom-right { content: ${JSON.stringify(footer)} counter(page) " of " counter(pages); font: 7pt Arial, sans-serif; color: #555; } }`}</style>}
      <header className="no-print sticky top-(--bar,0px) z-20 border-b border-line-2 bg-surface">
        <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:px-6">
          <MainNav plant={plant} active="/cards" query={query} />
          <AccountMenu />
        </div>
        {/* Second row: the four cards, then what can be done with the card shown. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2 sm:px-6">
          <nav aria-label="Cards" className="flex min-w-0 gap-1 overflow-x-auto">
            {CARD_TABS.map((t) => (
              <Link
                key={t.path}
                href={`/${plant}/cards${t.path}${query}`}
                aria-current={t.path === active ? "page" : undefined}
                className={`inline-flex h-8 shrink-0 items-center rounded-control px-2.5 text-label ${t.path === active ? "bg-primary-tint font-medium text-primary" : "text-ink-2 hover:bg-ground hover:text-ink"}`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {picked && <IssuePicker current={picked.issue.id} issues={picked.issues.map((i) => ({ id: i.id, name: issueName(i) }))} />}
            {active === "/production" && <RegenerateButton />}
            {active === "/production" && <Link href={`/${plant}/cards/rules`} className={buttonClass()}>Card 1 rules</Link>}
            {picked?.issue.review && !demo && <ConfirmButton id={picked.issue.id} />}
            {picked && active !== "/production" && (
              // Production has its own download button, by card (production/page.tsx). The server prints the card with headless Chrome (app/cards/pdf) and sends it as a file.
              <a
                className={buttonClass()}
                href={`/${plant}/cards/pdf?${new URLSearchParams({ card: active.slice(1), issue: String(picked.issue.id), name: pdfName(CARD_TABS.find((t) => t.path === active)!.file, picked.issue) })}`}
                download
              >
                Download PDF
              </a>
            )}
          </div>
        </div>
      </header>
      <main className="kgp-stage flex-1">
        {picked ? (
          <div className={`kgp-card ${variant}`}>
            {(demo || picked.issue.review) && <div className="kgp-review" aria-hidden>{demo ? DEMO_LABEL : "FOR REVIEW PURPOSE ONLY"}</div>}
            {children}
          </div>
        ) : (
          <div className="mx-auto mt-16 max-w-md rounded-panel border border-line bg-surface p-6 text-center">
            <h1 className="text-title font-semibold">No cards have been issued yet</h1>
            <p className="mt-2 text-label text-ink-2">Cards appear here after the card data sheet is loaded.</p>
          </div>
        )}
      </main>
    </>
  );
}

/** One printed page. */
export const Sheet = ({ children }: { children: ReactNode }) => <section className="kgp-sheet">{children}</section>;

/** Words that need attention (orange). */
export const Sec = ({ children }: { children: ReactNode }) => <span className="sec">{children}</span>;

export function Facts({ rows }: { rows: (readonly [string, ReactNode] | null | false | undefined)[] }) {
  return (
    <table className="facts">
      <tbody>
        {rows.map(
          (r) =>
            r && (
              <tr key={r[0]}>
                <td className="fl">{r[0]}</td>
                <td>{r[1]}</td>
              </tr>
            ),
        )}
      </tbody>
    </table>
  );
}

/** The header of every card page: version box, group line, title and facts on the left; `right` beside them. */
export function Top({ version, group, title, facts, right }: { version: string; group: string; title: string; facts: Parameters<typeof Facts>[0]["rows"]; right: ReactNode }) {
  return (
    <div className="top">
      <div className="left">
        <div className="ver">{version}</div>
        <div className="grp">{group}</div>
        <h1>{title}</h1>
        <Facts rows={facts} />
      </div>
      <div className="right">{right}</div>
    </div>
  );
}

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Monday-to-Sunday calendar. `cell` gives each day inside the card its colour and content; days outside are grey. */
export function Calendar<T extends CalCell>({ title, weeks, cell }: { title: string; weeks: T[][]; cell: (c: T) => { tone: string; mark?: ReactNode; body?: ReactNode } }) {
  return (
    <>
      <div className="caltitle">{title}</div>
      <table className="cal">
        <thead>
          <tr>
            {WEEK.map((d) => (
              <th key={d}>{d}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].day}>
              {week.map((c) => {
                const { tone, mark, body } = c.index === null ? { tone: "out" } : cell(c);
                return (
                  <td key={c.day} className={tone}>
                    <div className="cd">
                      {c.label}
                      {mark}
                    </div>
                    {body}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export const Swatch = ({ tone, children }: { tone: string; children?: ReactNode }) => <span className={`sw ${tone}`}>{children}</span>;

/** A highlighted heading for the part of a card someone must act on, with whose card it is. */
export const ActionHead = ({ title, cardFor }: { title: string; cardFor: string }) => (
  <h3 className="act">
    {title} · Card for {cardFor}
  </h3>
);

export const How = ({ children }: { children: ReactNode }) => <div className="how">{children}</div>;

/** Column widths of a card table, in percent, as on the approved card. */
export const Cols = ({ widths }: { widths: number[] }) => (
  <colgroup>
    {widths.map((w, i) => (
      <col key={i} style={{ width: `${w}%` }} />
    ))}
  </colgroup>
);
