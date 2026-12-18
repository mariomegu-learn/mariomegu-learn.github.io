// Genera audios con Gemini TTS (Google AI Studio) para las frases de js/phrases.js.
// Uso (PowerShell, desde la carpeta EnglishType):
//   $env:GEMINI_API_KEY = "tu-clave"      # la clave NO se guarda en ningún archivo
//   node tools/generate-audio-gemini.mjs            # solo las frases que aún no tienen audio
//   node tools/generate-audio-gemini.mjs --all      # regenera todas con la voz Gemini
//   node tools/generate-audio-gemini.mjs --voice Puck
//   node tools/generate-audio-gemini.mjs --custom mis-frases.txt   # una frase por línea (admite "B1|texto")
// Genera audio/<frase>.wav (la página prueba .mp3 y luego .wav).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const key = process.env.GEMINI_API_KEY;
if (!key) { console.error("Falta la variable de entorno GEMINI_API_KEY."); process.exit(1); }

const args = process.argv.slice(2);
const all = args.includes("--all");
const vi = args.indexOf("--voice");
const voice = vi >= 0 ? args[vi + 1] : "Kore";
const MODEL = "gemini-2.5-flash-preview-tts";

const phrasesJs = readFileSync(join(root, "js", "phrases.js"), "utf8");
const base = phrasesJs.slice(phrasesJs.indexOf("var BASE=["), phrasesJs.indexOf("];", phrasesJs.indexOf("var BASE=[")));
const phrases = [...base.matchAll(/\["(?:A1|A2|B1|B2)","([^"]+)"\]/g)].map(m => m[1]);
const ci = args.indexOf("--custom");
if (ci >= 0) {
  readFileSync(args[ci + 1], "utf8").split(/\r?\n/).map(l => l.replace(/^\s*(A1|A2|B1|B2|C1|C2)\s*\|/i, "").trim()).filter(Boolean).forEach(l => phrases.push(l));
}
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function wav(pcm) { // PCM 16 bit, 24 kHz, mono
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function tts(text) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  const body = {
    contents: [{ parts: [{ text: `Say clearly and naturally, at a calm pace: ${text}` }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  };
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) });
    if (r.status === 429 || r.status >= 500) { await new Promise(s => setTimeout(s, 15000 * attempt)); continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
    const j = await r.json();
    const b64 = j?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) throw new Error("Respuesta sin audio: " + JSON.stringify(j).slice(0, 300));
    return Buffer.from(b64, "base64");
  }
  throw new Error("Demasiados reintentos (límite de peticiones).");
}

mkdirSync(join(root, "audio"), { recursive: true });
let done = 0, skipped = 0;
for (const p of phrases) {
  const s = slug(p), mp3 = join(root, "audio", s + ".mp3"), out = join(root, "audio", s + ".wav");
  if (!all && (existsSync(mp3) || existsSync(out))) { skipped++; continue; }
  try {
    writeFileSync(out, wav(await tts(p)));
    done++; console.log("OK  ", p);
  } catch (e) { console.error("FALLÓ", p, "-", e.message); }
  await new Promise(s => setTimeout(s, 7000)); // respeta el límite por minuto del plan gratuito
}
console.log(`Listo: ${done} generados, ${skipped} ya existían.`);
