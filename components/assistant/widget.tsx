"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isPlant } from "@/lib/plants";
import { useEffect, useRef, useState } from "react";
import { Glyph } from "@/components/dash/glyph";
import { Button, buttonClass } from "@/components/ui/button";

// The in-app assistant on every page (root layout). Ask: a chat thread answered by /api/assistant (fixed questions) or,
// typed or spoken questions go to /api/assistant/ai (the LLM; AI mode also allows general knowledge). Speech streams into the composer as text; nothing is sent until Send.
// Report: a bug, change or feature for the admin to approve.

type Answer = { title: string; view: "issued" | "live" | "rule"; asOf: string; warn: string | null; columns: string[]; rows: (string | number)[][]; note?: string };
type Result = { reply?: string; answer?: Answer; ai?: { model: string } };
type Msg = { id: number; from: "you"; text: string; spoken: boolean } | { id: number; from: "bot"; result: Result };
type Question = { id: string; label: string };
type Report = { id: number; at: string; kind: string; text: string; status: string; reason: string | null; target: string | null; mergedInto: number | null };

const VIEW = {
  issued: { label: "Issued card", tone: "bg-primary-tint text-primary" },
  live: { label: "Current status", tone: "bg-secondary-tint text-secondary" },
  rule: { label: "Rule list", tone: "bg-ground text-ink-2" },
} as const;
const STATUS: Record<string, string> = { new: "Waiting for the admin", need_detail: "More detail asked", rejected: "Rejected", merged: "Same as another report", approved: "Accepted", in_progress: "In progress", in_test: "In test", released: "Released" };
const KINDS = [
  { id: "bug", label: "Something is wrong" },
  { id: "change", label: "Change something" },
  { id: "feature", label: "New feature" },
] as const;
const SPEECH_LANG = { en: "en-IN", hi: "hi-IN", bn: "bn-IN" } as const;
type Lang = keyof typeof SPEECH_LANG;
const MAX_MS = 30_000;
const SUGGESTED = 4;
/** The questions put first on each page; the rest stay under "All questions". */
const PAGE_FIRST: [string, string[]][] = [
  ["/club-run", ["lots_waiting", "orders_no_lot", "changed_since", "lot_check"]],
  ["/cards", ["bottleneck", "low_load", "not_planned", "feed_missing"]],
];
const field = "w-full rounded-control border border-line bg-surface px-3 text-body hover:border-ink-3";

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};

/** Spoken answers name the party, never order numbers, links or email IDs (concept §3.1). */
function speak(r: Result, lang: Lang) {
  if (!("speechSynthesis" in window)) return;
  const a = r.answer;
  const text = (a ? `${a.title}. ${a.rows.length ? `${a.rows.length} lines.` : (a.note ?? "")} ${a.warn ?? ""}` : (r.reply ?? ""))
    .replace(/\bP\d{3}[A-Z]-\d{5}\b/gi, "")
    .replace(/https?:\/\/\S+|\S+@\S+/g, "");
  const u = new SpeechSynthesisUtterance(text);
  u.lang = SPEECH_LANG[lang];
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

const where = () => ({ path: location.pathname, search: location.search });
const json = (res: Response | null): Promise<Result> => (res ? res.json().catch(() => ({ reply: "Something went wrong. Try again." })) : Promise.resolve({ reply: "No connection. Try again." }));

function suggestions(all: Question[]) {
  const first = PAGE_FIRST.find(([p]) => location.pathname.startsWith(`/kgp${p}`))?.[1] ?? [];
  return [...all].sort((a, b) => (first.indexOf(a.id) + 1 || 99) - (first.indexOf(b.id) + 1 || 99)).slice(0, SUGGESTED);
}

function Switch({ on, onChange, label, hideLabel = false }: { on: boolean; onChange: (v: boolean) => void; label: string; hideLabel?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="group inline-flex items-center gap-2 rounded-control py-1 text-label font-medium text-ink-2">
      <span className={hideLabel ? "sr-only" : ""}>{label}</span>
      <span className={`relative h-5 w-9 rounded-control transition-colors duration-150 ${on ? "bg-secondary" : "bg-line"}`}>
        <span className={`absolute top-0.5 left-0.5 size-4 rounded-[4px] bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-transform duration-150 ease-out motion-reduce:transition-none ${on ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}

function Widget() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"ask" | "report">("ask");
  const [menu, setMenu] = useState<{ signedIn: boolean; questions: Question[]; ai?: boolean } | null>(null);
  // AI mode (MD only) is off at every new page load: concept §3.2 "resets to off at every new session".
  const [aiOn, setAiOn] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [voice, setVoice] = useState<{ state: "idle" | "listening" | "writing"; secs: number; error: string }>({ state: "idle", secs: 0, error: "" });
  const [lang, setLang] = useState<Lang>(() => ((typeof window !== "undefined" && (store.get("assistant.lang") as Lang)) || "en"));
  const [fb, setFb] = useState({ kind: "bug", text: "", expected: "", actual: "", needsMd: false });
  const [fbReply, setFbReply] = useState<{ ok: boolean; text: string } | null>(null);
  const [reports, setReports] = useState<Report[] | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const spoken = useRef(false);
  const meter = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);
  const canRecord = typeof window !== "undefined" && "MediaRecorder" in window && !!navigator.mediaDevices?.getUserMedia;
  const listening = voice.state === "listening";

  // Braces matter: newer Chrome returns a Promise from scrollIntoView, and an effect may only return a cleanup function.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs, busy]);

  const toggle = async () => {
    setOpen(!open);
    if (!open && !menu) setMenu(await fetch("/api/assistant").then((r) => r.json()).catch(() => ({ signedIn: false, questions: [] })));
  };
  const loadReports = async () => setReports((await fetch("/api/assistant/feedback").then((r) => r.json()).catch(() => ({ items: [] }))).items);
  const add = (m: { from: "you"; text: string; spoken: boolean } | { from: "bot"; result: Result }) => setMsgs((list) => [...list, { ...m, id: nextId.current++ } as Msg]);

  const ask = async (body: { text?: string; id?: string }, shown: string) => {
    if (busy) return;
    const source = body.id ? "button" : spoken.current ? "voice" : "text";
    spoken.current = false;
    setShowAll(false);
    add({ from: "you", text: shown, spoken: source === "voice" });
    setBusy(true);
    // Typed or spoken: the LLM (app data only; AI mode adds general knowledge). Quick buttons: the fixed query, no LLM.
    const url = body.text ? "/api/assistant/ai" : "/api/assistant";
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, source, open: aiOn, ...where() }) }).catch(() => null);
    add({ from: "bot", result: await json(res) });
    setBusy(false);
  };
  const submit = () => {
    const t = text.trim();
    if (!t || busy || voice.state !== "idle") return;
    setText("");
    ask({ text: t }, t);
  };

  const sendReport = async () => {
    setBusy(true);
    const res = await fetch("/api/assistant/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...fb, ...where() }) }).catch(() => null);
    const r = await json(res);
    setFbReply({ ok: !!res?.ok, text: r.reply ?? "" });
    if (res?.ok) {
      setFb({ kind: "bug", text: "", expected: "", actual: "", needsMd: false });
      await loadReports();
    }
    setBusy(false);
  };

  /** Records, then streams the words into the Ask box or the report text. The user reads them and presses Send. */
  const record = async () => {
    if (listening) return rec.current?.stop();
    const put = tab === "ask" ? setText : (f: (t: string) => string) => setFb((x) => ({ ...x, text: f(x.text) }));
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setVoice({ state: "idle", secs: 0, error: "Microphone not allowed. Allow it in the browser, or type instead." });
    }
    // Level meter: shows the microphone is hearing the user.
    const ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    let raf = 0;
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      meter.current?.style.setProperty("--lvl", Math.min(1, Math.sqrt(sum / buf.length) * 5).toFixed(2));
      raf = requestAnimationFrame(tick);
    };
    tick();
    const started = Date.now();
    const clock = setInterval(() => setVoice((v) => ({ ...v, secs: Math.floor((Date.now() - started) / 1000) })), 250);

    const r = new MediaRecorder(stream);
    const parts: Blob[] = [];
    r.ondataavailable = (e) => parts.push(e.data);
    r.onstop = async () => {
      clearInterval(clock);
      cancelAnimationFrame(raf);
      ctx.close();
      stream.getTracks().forEach((t) => t.stop());
      setVoice({ state: "writing", secs: 0, error: "" });
      const form = new FormData();
      form.append("file", new Blob(parts, { type: r.mimeType }));
      form.append("lang", lang);
      form.append("path", where().path);
      const res = await fetch("/api/assistant/transcribe", { method: "POST", body: form }).catch(() => null);
      if (!res?.ok || !res.body || !res.headers.get("content-type")?.startsWith("text/plain")) {
        return setVoice({ state: "idle", secs: 0, error: (await json(res)).reply ?? "Could not read the recording." });
      }
      spoken.current = true;
      put((t) => (t && !t.endsWith(" ") ? `${t} ` : t));
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let c = await reader.read(); !c.done; c = await reader.read()) put((t) => t + c.value);
      // On silence the speech model can repeat its vocabulary prompt back (lib/assistant/voice.ts); drop that echo.
      put((t) => t.replace(/Kharagpur cable plant\.\s*Machines:[\s\S]*?km\.?/g, "").trim());
      setVoice({ state: "idle", secs: 0, error: "" });
    };
    rec.current = r;
    r.start();
    setVoice({ state: "listening", secs: 0, error: "" });
    setTimeout(() => r.state === "recording" && r.stop(), MAX_MS);
  };

  const langPick = (
    <select
      value={lang}
      aria-label="Spoken language"
      title="Spoken language"
      onChange={(e) => {
        setLang(e.target.value as Lang);
        store.set("assistant.lang", e.target.value);
      }}
      className="h-9 rounded-control border border-transparent bg-transparent px-1.5 text-label font-medium text-ink-2 hover:border-line"
    >
      <option value="en">EN</option>
      <option value="hi">हिं</option>
      <option value="bn">বাং</option>
    </select>
  );

  const micButton = canRecord && (
    <button
      type="button"
      onClick={record}
      disabled={busy || voice.state === "writing"}
      aria-label={listening ? "Stop recording" : "Speak"}
      title={listening ? "Stop recording" : "Speak"}
      className={`grid size-9 shrink-0 place-items-center rounded-control transition-colors disabled:opacity-50 ${listening ? "bg-critical text-white" : "text-ink-2 hover:bg-ground hover:text-ink"}`}
    >
      <Glyph name={listening ? "stop" : "mic"} size={18} />
    </button>
  );

  /** While recording: the live level and the time, in place of the text. While writing: the words stream into the box. */
  const voiceBar = listening ? (
    <div className="flex h-10 items-center gap-3 px-1" aria-live="polite">
      <span className="inline-flex items-center gap-1.5 text-label font-medium text-critical">
        <span className="size-2 rounded-full bg-critical motion-safe:animate-pulse" aria-hidden />
        Listening
      </span>
      <div ref={meter} className="flex h-6 items-center gap-[3px]" style={{ "--lvl": 0 } as React.CSSProperties} aria-hidden>
        {[0.5, 0.8, 1, 0.7, 0.9, 0.6, 0.4].map((w, i) => (
          <span key={i} className="h-6 w-[3px] origin-center bg-critical transition-transform duration-75" style={{ transform: `scaleY(calc(0.12 + var(--lvl) * ${w}))` }} />
        ))}
      </div>
      <span className="num text-label text-ink-2">0:{String(voice.secs).padStart(2, "0")} / 0:30</span>
      <span className="ml-auto text-caption text-ink-2">Press stop when done</span>
    </div>
  ) : null;
  const voiceNote =
    voice.state === "writing" ? (
      <p className="px-1 text-caption text-ink-2" aria-live="polite">
        Writing what you said… check it, then press Send.
      </p>
    ) : voice.error ? (
      <p className="px-1 text-caption text-critical" role="alert">
        {voice.error}
      </p>
    ) : null;

  const tabButton = (t: typeof tab, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === t}
      onClick={() => {
        setTab(t);
        if (t === "report" && !reports) loadReports();
      }}
      className={`-mb-px border-b-2 px-1 pb-2 text-label transition-colors ${tab === t ? "border-primary font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"}`}
    >
      {label}
    </button>
  );

  const top = menu?.questions.length ? suggestions(menu.questions) : [];

  return (
    <div className="no-print fixed right-4 bottom-4 z-40 flex flex-col items-end gap-3" onKeyDown={(e) => e.key === "Escape" && open && setOpen(false)}>
      {open && (
        <section aria-label="Assistant" className="flex h-[min(660px,calc(100dvh-96px))] w-[min(calc(100vw-32px),420px)] flex-col overflow-hidden rounded-panel border border-line bg-surface text-ink shadow-[0_8px_28px_rgb(0_0_0/0.14)]">
          <header className="border-b border-line-2 px-4 pt-3">
            <div className="flex items-center gap-3">
              <span className={`grid size-8 place-items-center rounded-control text-white transition-colors ${aiOn ? "bg-secondary" : "bg-primary"}`} aria-hidden>
                <Glyph name="chat" size={17} />
              </span>
              <div className="min-w-0">
                <h2 className="text-body font-semibold">Assistant</h2>
                <p className="truncate text-caption font-normal text-ink-2">{aiOn ? "AI mode: plan data and general knowledge" : "Answers from the plan data only"}</p>
              </div>
              <div className="ml-auto flex items-center gap-1">
                {menu?.ai && tab === "ask" && <Switch on={aiOn} onChange={setAiOn} label="AI" />}
                <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" title="Close" className="grid size-9 place-items-center rounded-control text-ink-2 hover:bg-ground hover:text-ink">
                  <Glyph name="close" size={18} />
                </button>
              </div>
            </div>
            {menu?.signedIn && (
              <div role="tablist" className="mt-2 flex gap-5">
                {tabButton("ask", "Ask")}
                {tabButton("report", "Report a problem")}
              </div>
            )}
          </header>

          {!menu ? (
            <p className="p-4 text-label text-ink-2">Loading…</p>
          ) : !menu.signedIn ? (
            <div className="flex flex-1 flex-col items-start justify-center gap-3 p-6">
              <p className="text-body">Sign in to ask about the plan, the cards and the rules.</p>
              <Link href="/login" className={buttonClass("primary")}>
                Sign in
              </Link>
            </div>
          ) : tab === "ask" ? (
            <>
              <div className="flex-1 overflow-y-auto bg-ground px-4 py-4">
                {msgs.length === 0 ? (
                  <div className="flex flex-col gap-4">
                    <div>
                      <p className="text-title font-semibold">What do you want to know?</p>
                      <p className="mt-1 text-label text-ink-2">
                        Ask in your words, or speak in English, Hindi or Bengali. Every answer says whether it is from the issued card or the current status, and how old the data is.
                      </p>
                    </div>
                    <div className="flex flex-col gap-2">
                      {top.map((q) => (
                        <button key={q.id} type="button" onClick={() => ask({ id: q.id }, q.label)} className="rounded-control border border-line-2 bg-surface px-3 py-2.5 text-left text-label hover:border-primary hover:text-primary">
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <ol className="flex flex-col gap-3" aria-live="polite">
                    {msgs.map((m) =>
                      m.from === "you" ? (
                        <li key={m.id} className="ml-auto max-w-[85%] rounded-panel bg-primary px-3 py-2 text-label whitespace-pre-wrap text-white">
                          {m.text}
                          {m.spoken && <span className="mt-0.5 block text-caption font-normal text-white/80">Spoken</span>}
                        </li>
                      ) : (
                        <li key={m.id}>
                          <AnswerCard result={m.result} onSpeak={() => speak(m.result, lang)} />
                        </li>
                      ),
                    )}
                    {busy && (
                      <li className="self-start rounded-panel border border-line-2 bg-surface px-3 py-2 text-label text-ink-2">
                        <span className="motion-safe:animate-pulse">{aiOn ? "The AI is looking it up…" : "Looking it up…"}</span>
                      </li>
                    )}
                  </ol>
                )}
                <div ref={end} />
              </div>

              <div className="relative border-t border-line-2 bg-surface p-3">
                {showAll && (
                  <div className="absolute inset-x-3 bottom-[calc(100%+8px)] max-h-72 overflow-y-auto rounded-panel border border-line bg-surface p-1 shadow-[0_8px_28px_rgb(0_0_0/0.14)]" role="menu" aria-label="All questions">
                    {menu.questions.map((q) => (
                      <button key={q.id} type="button" role="menuitem" onClick={() => ask({ id: q.id }, q.label)} className="flex min-h-8 w-full items-center rounded-control px-2 py-1.5 text-left text-label hover:bg-ground">
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
                {voiceBar ?? (
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submit();
                      }
                    }}
                    rows={2}
                    maxLength={aiOn ? 1000 : 500}
                    readOnly={voice.state === "writing"}
                    placeholder={aiOn ? "Ask the AI about the plan, cards or rules" : "Ask, e.g. next job on Extruder 52"}
                    aria-label="Question"
                    className="block max-h-32 w-full resize-none bg-transparent px-1 py-1 text-body placeholder:text-ink-3 focus-visible:outline-none"
                  />
                )}
                {voiceNote}
                <div className="mt-2 flex items-center gap-1">
                  <button type="button" onClick={() => setShowAll(!showAll)} aria-expanded={showAll} className="h-8 rounded-control px-2 text-label font-medium text-primary hover:bg-primary-tint">
                    All questions
                  </button>
                  <div className="ml-auto flex items-center gap-1">
                    {canRecord && langPick}
                    {micButton}
                    <button
                      type="button"
                      onClick={submit}
                      disabled={!text.trim() || busy || voice.state !== "idle"}
                      aria-label="Send"
                      title="Send"
                      className={`grid size-9 place-items-center rounded-control text-white transition-[background-color,opacity] disabled:opacity-40 ${aiOn ? "bg-secondary" : "bg-primary"}`}
                    >
                      <Glyph name="send" size={18} />
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <form
              className="flex flex-1 flex-col gap-4 overflow-y-auto p-4"
              onSubmit={(e) => {
                e.preventDefault();
                sendReport();
              }}
            >
              <fieldset>
                <legend className="mb-1.5 text-label font-medium text-ink-2">What kind?</legend>
                <div className="grid grid-cols-3 gap-1 rounded-control bg-ground p-1">
                  {KINDS.map((k) => (
                    <button key={k.id} type="button" aria-pressed={fb.kind === k.id} onClick={() => setFb({ ...fb, kind: k.id })} className={`rounded-[4px] px-1 py-1.5 text-caption ${fb.kind === k.id ? "bg-surface font-medium text-primary shadow-[0_1px_2px_rgb(0_0_0/0.12)]" : "text-ink-2 hover:text-ink"}`}>
                      {k.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="flex flex-col gap-1.5">
                <span className="flex items-center text-label font-medium text-ink-2">
                  What happened, or what you need
                  <span className="ml-auto flex items-center">
                    {canRecord && langPick}
                    {micButton}
                  </span>
                </span>
                {voiceBar ?? <textarea value={fb.text} onChange={(e) => setFb({ ...fb, text: e.target.value })} readOnly={voice.state === "writing"} required minLength={3} maxLength={2000} rows={4} className={`${field} py-2`} />}
                {voiceNote}
              </label>
              {fb.kind === "bug" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-label font-medium text-ink-2">What you expected</span>
                    <input value={fb.expected} onChange={(e) => setFb({ ...fb, expected: e.target.value })} maxLength={1000} className={`${field} h-9`} />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-label font-medium text-ink-2">What you saw</span>
                    <input value={fb.actual} onChange={(e) => setFb({ ...fb, actual: e.target.value })} maxLength={1000} className={`${field} h-9`} />
                  </label>
                </div>
              )}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-label font-medium">Needs the MD&apos;s decision</div>
                  <div className="text-caption font-normal text-ink-2">It changes a rule or a card format.</div>
                </div>
                <Switch on={fb.needsMd} onChange={(v) => setFb({ ...fb, needsMd: v })} label="Needs the MD’s decision" hideLabel />
              </div>
              <div className="flex items-center gap-3">
                <Button type="submit" variant="primary" loading={busy} disabled={voice.state !== "idle"}>
                  Send report
                </Button>
                <span className="text-caption font-normal text-ink-2">The page you are on is sent with it.</span>
              </div>
              {fbReply && (
                <p className={`text-label ${fbReply.ok ? "text-ink" : "text-critical"}`} role="status">
                  {fbReply.text}
                </p>
              )}
              {reports && reports.length > 0 && (
                <section className="border-t border-line-2 pt-3">
                  <h3 className="mb-1 text-label font-semibold">My reports</h3>
                  <ul>
                    {reports.map((r) => (
                      <li key={r.id} className="border-b border-line-2 py-2 last:border-0">
                        <div className="flex items-baseline gap-2 text-caption">
                          <span className="num font-medium">#{r.id}</span>
                          <span className={r.status === "rejected" ? "text-critical" : "font-normal text-ink-2"}>{STATUS[r.status] ?? r.status}</span>
                          {r.target && <span className="num font-normal text-ink-2">target {r.target.slice(0, 10)}</span>}
                          {r.mergedInto && <span className="font-normal text-ink-2">see #{r.mergedInto}</span>}
                        </div>
                        <div className="truncate text-label">{r.text}</div>
                        {r.reason && <div className="text-caption font-normal text-ink-2">{r.reason}</div>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </form>
          )}
        </section>
      )}
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={open ? "Close assistant" : "Open assistant"}
        className="inline-flex h-11 items-center gap-2 rounded-panel bg-primary px-4 text-label font-medium text-white shadow-[0_8px_28px_rgb(0_0_0/0.18)] transition-[background-color,transform] duration-150 ease-out hover:bg-[color-mix(in_srgb,var(--primary),black_12%)] active:scale-[0.97] motion-reduce:transition-none"
      >
        <Glyph name={open ? "close" : "chat"} size={18} />
        {open ? "Close" : "Ask"}
      </button>
    </div>
  );
}

function AnswerCard({ result, onSpeak }: { result: Result; onSpeak: () => void }) {
  const a = result.answer;
  return (
    <article className="rounded-panel border border-line-2 bg-surface p-3 text-label">
      {result.ai && <div className="mb-1.5 text-caption text-secondary">AI answer</div>}
      {result.reply && <p className="whitespace-pre-wrap">{result.reply}</p>}
      {a && (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`rounded-control px-1.5 py-0.5 text-caption whitespace-nowrap ${VIEW[a.view].tone}`}>{VIEW[a.view].label}</span>
            <span className="num text-caption font-normal text-ink-2">{a.asOf}</span>
          </div>
          <h3 className="mt-1.5 font-semibold">{a.title}</h3>
          {a.warn && <p className="mt-1.5 rounded-control bg-critical-bg px-2 py-1 text-caption text-critical">{a.warn}</p>}
          {a.rows.length > 0 && (
            <div className="mt-2 max-h-72 overflow-auto border-t border-line-2">
              <table className="w-full border-collapse text-caption">
                <thead className="sticky top-0 bg-surface">
                  <tr>
                    {a.columns.map((c) => (
                      <th key={c} className="border-b border-line-2 px-1.5 py-1.5 text-left font-medium whitespace-nowrap text-ink-2">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.rows.map((r, i) => (
                    <tr key={i} className="hover:bg-ground">
                      {r.map((c, j) => (
                        <td key={j} className={`border-b border-line-2 px-1.5 py-1.5 align-top font-normal ${typeof c === "number" ? "num text-right" : ""}`}>
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {a.note && <p className="mt-2 text-caption font-normal text-ink-2">{a.note}</p>}
        </>
      )}
      <div className="mt-2 flex items-center gap-3">
        <button type="button" onClick={onSpeak} className="-ml-1 inline-flex h-7 items-center gap-1.5 rounded-control px-1 text-caption text-primary hover:bg-primary-tint">
          <Glyph name="speaker" size={15} />
          Read out
        </button>
      </div>
    </article>
  );
}

/** The assistant answers from Kharagpur's data only, so it is not offered on another plant's pages. */
export function AssistantWidget() {
  const plant = usePathname().split("/")[1];
  return isPlant(plant) && plant !== "kgp" ? null : <Widget />;
}
