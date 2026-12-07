# Order-copy mails: setup (Factory, phase 1b)

The app reads order copies from one mailbox, **read-only**: it never sends, moves, labels or deletes mail.

## 1. Workspace admin: allow read-only Gmail access (once)

1. Google Admin console → **Security → Access and data control → API controls → Manage domain-wide delegation**.
2. **Add new**:
   - Client ID: the numeric client ID of the app's service account (the one in `GOOGLE_SERVICE_ACCOUNT_EMAIL`; Google Cloud console → IAM → Service accounts → the account → *Unique ID*).
   - OAuth scope: `https://www.googleapis.com/auth/gmail.readonly` (this scope only).
3. In Google Cloud console, for the same project: **APIs & Services → Enable APIs → Gmail API → Enable**.

The app then reads only the mailbox named in `ORDER_MAILBOX`.

## 2. App settings (Vercel → Settings → Environment Variables)

| Name | Value |
| --- | --- |
| `ORDER_MAILBOX` | the mailbox the order copies arrive at |
| `ORDER_MAIL_QUERY` | optional. Gmail search words that pick out order copies, e.g. `has:attachment from:(@customer1.com OR @customer2.com)`. Default: an attachment and order / PO / purchase order / LOA / work order in the subject |
| `CLAUDE_API_KEY` | already set for the assistant; the same key reads the order copies. Their cost counts against the assistant's monthly AI limit |

## 3. Database

Apply the migration (additive: two new tables) to Kharagpur's schema:

```
npx prisma migrate deploy
PLANT_SCHEMA=dhulagori npx prisma migrate deploy
```

## 4. Schedule (n8n)

`POST /api/jobs/order-mail` with `Authorization: Bearer <JOB_SECRET>`, e.g. every 30 minutes. `GET` on the same path checks the secret without reading anything. Each run reads at most 25 new mails; the first run looks back 180 days.

## How a mail is traced to an order

1. Contract or PO no. on the order copy = a contract no. of the order's SFG lines → firm match.
2. Without one: same customer (M/s, Ltd, Pvt ignored) and an item of the same size and cores → weaker match, marked "check" on the order page.
3. Anything else stays **Unmatched** on Factory → Order mails, where an admin can link it by hand. Hand links are kept; automatic links are worked out again on every run.
