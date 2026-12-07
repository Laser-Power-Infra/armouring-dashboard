"use server";

import { changed } from "@/lib/cached";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { syncOrderMails } from "@/lib/mail/sync";
import { actionPlant } from "@/lib/plant-request";
import { dbFor } from "@/lib/db";

// Order mails are Kharagpur's (the mailbox is Kharagpur's). Needs the "mails" right: these change what every order page shows.
async function mayEdit() {
  const me = await factoryMe();
  if (!me) return { error: "Sign in first." } as const;
  if (!me.can("mails")) return { error: NO_RIGHT("mails") } as const;
  if ((await actionPlant()) !== "kgp") return { error: "Order mails are read for Kharagpur only." } as const;
  return { me, db: dbFor("kgp") } as const;
}

/** Reads new order mails now, as the scheduled job does. Returns a one-line summary, or the reason it failed. */
export async function readMailsNow(): Promise<{ ok: boolean; text: string }> {
  const a = await mayEdit();
  if ("error" in a) return { ok: false, text: a.error! };
  try {
    const r = await syncOrderMails(a.db);
    changed();
    if (r.problem && !r.read) return { ok: false, text: r.problem };
    return { ok: true, text: `${r.read} read, ${r.waiting} waiting, ${r.failed} could not be read. ${r.linked} automatic links.${r.problem ? ` Note: ${r.problem}` : ""}` };
  } catch (e) {
    return { ok: false, text: `Could not read the mailbox: ${(e as Error).message}` };
  }
}

/** Links a mail to an order by hand (for one the matcher could not place). Kept across syncs. */
export async function linkMail(mailId: number, prodOrder: string): Promise<string | null> {
  const a = await mayEdit();
  if ("error" in a) return a.error!;
  const order = String(prodOrder ?? "").trim().toUpperCase();
  if (!order) return "Type the production order no.";
  const [mail, o] = await Promise.all([a.db.orderMail.findUnique({ where: { id: Number(mailId) } }), a.db.kgpOrder.findUnique({ where: { prodOrder: order } })]);
  if (!mail) return "This mail is no longer in the list.";
  if (!o) return `No order ${order} in Club & Run.`;
  await a.db.$transaction(async (tx) => {
    await tx.orderMailLink.upsert({
      where: { mailId_prodOrder: { mailId: mail.id, prodOrder: order } },
      create: { mailId: mail.id, prodOrder: order, matchedOn: "person", key: order, by: a.me.email },
      update: { matchedOn: "person", key: order, by: a.me.email, at: new Date() },
    });
    await tx.factoryChange.create({ data: { by: a.me.email, tbl: "order_mail", key: String(mail.id), action: "add", detail: { prodOrder: order } } });
  });
  changed();
  return null;
}

/** Removes a link. An automatic one comes back on the next sync unless the mail's fields change, so only hand links are removed. */
export async function unlinkMail(linkId: number): Promise<string | null> {
  const a = await mayEdit();
  if ("error" in a) return a.error!;
  const l = await a.db.orderMailLink.findUnique({ where: { id: Number(linkId) } });
  if (!l) return "This link was already removed.";
  if (l.by === "job") return "An automatic link is worked out from the mail; it cannot be removed by hand.";
  await a.db.$transaction(async (tx) => {
    await tx.orderMailLink.delete({ where: { id: l.id } });
    await tx.factoryChange.create({ data: { by: a.me.email, tbl: "order_mail", key: String(l.mailId), action: "remove", detail: { prodOrder: l.prodOrder } } });
  });
  changed();
  return null;
}

/** A mail that could not be read is tried again on the next run. */
export async function readAgain(mailId: number): Promise<string | null> {
  const a = await mayEdit();
  if ("error" in a) return a.error!;
  const r = await a.db.orderMail.updateMany({ where: { id: Number(mailId), status: "failed" }, data: { status: "waiting", error: "Asked to read again." } });
  if (!r.count) return "Only a mail that could not be read can be read again.";
  changed();
  return null;
}
