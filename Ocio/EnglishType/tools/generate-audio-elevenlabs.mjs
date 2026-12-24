// Genera audios MP3 con ElevenLabs TTS para las frases de js/phrases.js.
// Uso (PowerShell, desde la carpeta EnglishType):
//   $env:ELEVENLABS_API_KEY = "tu-clave"   # la clave NO se guarda en ningún archivo
//   node tools/generate-audio-elevenlabs.mjs            # solo las frases que aún no tienen .mp3
//   node tools/generate-audio-elevenlabs.mjs --all      # regenera todas en .mp3
//   node tools/generate-audio-elevenlabs.mjs --voice <voice_id>
//   node tools/generate-audio-elevenlabs.mjs --delay 400
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const key = process.env.ELEVENLABS_API_KEY || "";
if (!key) {
  console.error("Falta la variable de entorno ELEVENLABS_API_KEY.");
  process.exit(1);
}

const args = process.argv.slice(2);
const all = args.includes("--all");
const vi = args.indexOf("--voice");
const fixedVoice = vi >= 0 ? args[vi + 1] : null;
const di = args.indexOf("--delay");
const delayMs = di >= 0 ? Math.max(0, Number(args[di + 1]) || 0) : 400;
const MODEL_ID = "eleven_turbo_v2_5";

// Voces naturales premade de ElevenLabs (compatibles con Free Tier)
const VOICES = [
  { name: "Sarah", id: "EXAVITQu4vr4xnSDxMaL" },
  { name: "Roger", id: "CwhRBWXzGAHq8TQ4Fs17" },
  { name: "Alice", id: "Xb7hH8MSUJpSbSDYk0k2" },
  { name: "Eric", id: "cjVigY5qzO86Huf0OWal" },
  { name: "Matilda", id: "XrExE9yKIg1WjnnlVkGX" }
];

const phrasesJs = readFileSync(join(root, "js", "phrases.js"), "utf8");
const base = phrasesJs.slice(phrasesJs.indexOf("var BASE=["), phrasesJs.indexOf("];", phrasesJs.indexOf("var BASE=[")));
const phrases = [...base.matchAll(/\["(?:A1|A2|B1|B2)",\s*"([^"]+)"\]/g)].map(m => m[1]);
const ci = args.indexOf("--custom");
if (ci >= 0) {
  readFileSync(args[ci + 1], "utf8").split(/\r?\n/).map(l => l.replace(/^\s*(A1|A2|B1|B2|C1|C2)\s*\|/i, "").trim()).filter(Boolean).forEach(l => phrases.push(l));
}
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function tts(text, voiceId) {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`;
  const body = {
    text,
    model_id: MODEL_ID,
    voice_settings: {
      stability: 0.55,
      similarity_boost: 0.78,
      style: 0.15,
      use_speaker_boost: true
    }
  };
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": key
      },
      body: JSON.stringify(body)
    });
    if (r.status === 429 || r.status >= 500) {
      const wait = 5000 * attempt;
      console.warn(`Rate/server ${r.status}, esperando ${wait / 1000}s...`);
      await new Promise(s => setTimeout(s, wait));
      continue;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
    return Buffer.from(await r.arrayBuffer());
  }
  throw new Error("Demasiados reintentos.");
}

mkdirSync(join(root, "audio"), { recursive: true });
let done = 0, skipped = 0, failed = 0;
const queue = phrases.map((p, i) => ({ p, i, outMp3: join(root, "audio", slug(p) + ".mp3") }))
  .filter(item => {
    if (!all && existsSync(item.outMp3)) { skipped++; return false; }
    return true;
  });

for (const item of queue) {
  const v = fixedVoice ? { name: fixedVoice, id: fixedVoice } : VOICES[item.i % VOICES.length];
  try {
    writeFileSync(item.outMp3, await tts(item.p, v.id));
    done++;
    if (done % 10 === 0 || done === queue.length) console.log(`[${done}/${queue.length}] OK (${v.name}) ${item.p}`);
  } catch (e) {
    failed++;
    console.error(`FALLÓ: ${item.p} - ${e.message}`);
    if (/quota|401|402/i.test(e.message)) break;
  }
  if (delayMs > 0) await new Promise(s => setTimeout(s, delayMs));
}
console.log(`Listo: ${done} generados, ${skipped} ya existían, ${failed} fallidos.`);
