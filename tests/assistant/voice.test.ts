import { describe, expect, it, vi } from "vitest";
import { checkAudio, MAX_AUDIO_BYTES, transcribe, TRANSCRIBE_MODEL, TRANSCRIBE_URL, vocabulary, VoiceError } from "../../lib/assistant/voice";

describe("assistant voice", () => {
  it("accepts browser recordings and names the file by type", () => {
    expect(checkAudio({ size: 10, type: "audio/webm;codecs=opus" })).toBe("webm");
    expect(checkAudio({ size: 10, type: "audio/mp4" })).toBe("mp4");
  });
  it.each([
    [{ size: 10, type: "video/webm" }, 415],
    [{ size: 0, type: "audio/webm" }, 400],
    [{ size: MAX_AUDIO_BYTES + 1, type: "audio/webm" }, 413],
  ])("refuses %o with %i", (file, status) => {
    expect(() => checkAudio(file)).toThrow(VoiceError);
    try {
      checkAudio(file);
    } catch (e) {
      expect((e as VoiceError).status).toBe(status);
    }
  });
  // Each piece split across reads on purpose: the parser must join a server-sent event cut in two.
  const sse = (...deltas: string[]) => {
    const body = deltas.map((d) => `data: ${JSON.stringify({ type: "transcript.text.delta", delta: d })}\n\n`).join("") + `data: {"type":"transcript.text.done","text":"x"}\n\n`;
    const enc = new TextEncoder();
    return new Response(new ReadableStream({ start(c) { for (let i = 0; i < body.length; i += 7) c.enqueue(enc.encode(body.slice(i, i + 7))); c.close(); } }));
  };
  const all = async (g: AsyncGenerator<string>) => { let t = ""; for await (const d of g) t += d; return t; };

  it("streams the text from OpenAI, sending model, language, prompt and key", async () => {
    const f = vi.fn(async () => sse("एक्सट्रूडर 52", " पर अगला काम"));
    const text = await all(transcribe(new Blob(["x"], { type: "audio/webm" }), "webm", { lang: "hi", prompt: vocabulary(["Extruder 52"]), key: "k" }, f as unknown as typeof fetch));
    expect(text).toBe("एक्सट्रूडर 52 पर अगला काम");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(TRANSCRIBE_URL);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k");
    const form = init.body as FormData;
    expect(form.get("model")).toBe(TRANSCRIBE_MODEL);
    expect(form.get("stream")).toBe("true");
    expect(form.get("language")).toBe("hi");
    expect(String(form.get("prompt"))).toContain("Extruder 52");
    expect((form.get("file") as File).name).toBe("voice.webm");
  });
  it("drops a language it does not know, and fails cleanly when OpenAI fails", async () => {
    const ok = vi.fn(async () => sse("hi"));
    await all(transcribe(new Blob(["x"]), "webm", { lang: "xx", prompt: "", key: "k" }, ok as unknown as typeof fetch));
    expect(((ok.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData).has("language")).toBe(false);
    const bad = vi.fn(async () => new Response("quota", { status: 429 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(all(transcribe(new Blob(["x"]), "webm", { prompt: "", key: "k" }, bad as unknown as typeof fetch))).rejects.toMatchObject({ status: 502 });
  });
});
