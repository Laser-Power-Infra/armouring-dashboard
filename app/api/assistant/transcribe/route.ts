import { db } from "@/lib/db";
import { asker } from "@/lib/assistant/ask";
import { plantToday } from "@/lib/club/load";
import { checkAudio, transcribe, vocabulary, VOICE_PER_DAY, VoiceError } from "@/lib/assistant/voice";

// Speech to text: the recording goes to OpenAI and the words stream back as plain text into the composer, where the user
// reads and corrects them before pressing Send. Nothing is asked or answered here. Signed-in users only, with a daily cap.

export async function POST(req: Request) {
  const user = await asker();
  if (!user) return Response.json({ reply: "Sign in to use voice." }, { status: 401 });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return Response.json({ reply: "Voice is not set up: OPENAI_API_KEY is missing." }, { status: 503 });
  const used = await db.assistantLog.count({ where: { userId: user.id, matched: "dictation", at: { gte: new Date(`${plantToday()}T00:00:00+05:30`) } } });
  if (used >= VOICE_PER_DAY) return Response.json({ reply: `Voice limit of ${VOICE_PER_DAY} recordings a day reached. Type instead.` }, { status: 429 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob)) return Response.json({ reply: "No recording received." }, { status: 400 });
  const lang = String(form?.get("lang") ?? "") || undefined;
  const path = String(form?.get("path") ?? "").slice(0, 300);
  let words: AsyncGenerator<string>;
  let first: IteratorResult<string>;
  try {
    const ext = checkAudio(file);
    const machines = (await db.c5Machine.findMany({ select: { machine: true }, orderBy: { seq: "asc" } })).map((m) => m.machine);
    words = transcribe(file, ext, { lang, prompt: vocabulary(machines), key });
    first = await words.next(); // OpenAI's refusal surfaces here, while a proper status can still be sent
  } catch (e) {
    if (e instanceof VoiceError) return Response.json({ reply: e.message }, { status: e.status });
    console.error("assistant voice failed", e);
    return Response.json({ reply: "Could not read the recording now. Try again or type." }, { status: 500 });
  }
  if (first.done) return Response.json({ reply: "I did not hear anything. Try again." });

  const enc = new TextEncoder();
  let text = "";
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      try {
        for (let r: IteratorResult<string> = first; !r.done; r = await words.next()) {
          text += r.value;
          c.enqueue(enc.encode(r.value));
        }
      } catch (e) {
        console.error("assistant voice stream failed", e);
      }
      c.close();
      // Counts toward the daily cap; "dictation" keeps it off the unanswered list.
      await db.assistantLog
        .create({ data: { userId: user.id, role: user.role, path, question: text.trim().slice(0, 500) || "(empty)", matched: "dictation", source: "voice", lang: lang ?? null } })
        .catch((e) => console.error("assistant voice log failed", e));
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
