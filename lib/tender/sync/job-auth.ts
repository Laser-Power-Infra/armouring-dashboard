import { createHash, timingSafeEqual } from "node:crypto";

const hash = (s: string) => createHash("sha256").update(s).digest();

/** Bearer JOB_SECRET, compared in constant time (as app/api/jobs/master-sheets). No secret set = the job is closed. */
export function jobAuthorized(req: Request) {
  const secret = process.env.JOB_SECRET;
  const given = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  return !!secret && !!given && timingSafeEqual(hash(given), hash(secret));
}

export const unauthorized = () => Response.json({ ok: false, error: "unauthorized" }, { status: 401 });

/** Credential probe for the scheduler: checks the secret, runs nothing. */
export const probe = (req: Request) => (jobAuthorized(req) ? Response.json({ ok: true, auth: "ok" }) : unauthorized());
