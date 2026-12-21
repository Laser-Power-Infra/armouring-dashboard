// The Gmail side of the inbox review: lists the mails carrying the review label and checks each thread for an answer from the mailbox owner.
import { listMailIds, readMail, threadMessages } from "../mail/gmail.ts";
import type { InboxMail } from "./inbox-review.ts";

export async function readInboxReview(mailbox: string, query: string, limit = 30): Promise<InboxMail[]> {
  const out: InboxMail[] = [];
  for (const id of await listMailIds(mailbox, query, null, limit)) {
    const m = await readMail(mailbox, id, { files: false });
    const sent = await threadMessages(mailbox, m.threadId);
    out.push({ threadId: m.threadId, messageId: m.gmailId, sender: m.sender, subject: m.subject, receivedAt: m.receivedAt, snippet: m.text.slice(0, 600),
      repliedByPuja: sent.some((x) => x.from.toLowerCase().includes(mailbox) && x.at > m.receivedAt) });
  }
  return out;
}
