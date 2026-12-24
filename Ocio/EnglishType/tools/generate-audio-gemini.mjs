// Genera audios MP3 con Gemini TTS (Google AI Studio) + ffmpeg para las frases de js/phrases.js.
// Uso (PowerShell, desde la carpeta EnglishType):
//   $env:GEMINI_API_KEYS = "clave1,clave2,clave3"  # o GEMINI_API_KEY="clave"
//   node tools/generate-audio-gemini.mjs            # solo las frases que aún no tienen .mp3
//   node tools/generate-audio-gemini.mjs --all      # regenera todas en .mp3
//   node tools/generate-audio-gemini.mjs --voice Kore
//   node tools/generate-audio-gemini.mjs --delay 1500
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rawKeys = process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || "";
const keys = rawKeys.split(/[,\s]+/).map(k => k.trim()).filter(Boolean);
if (!keys.length) { console.error("Falta la variable de entorno GEMINI_API_KEY o GEMINI_API_KEYS."); process.exit(1); }

const args = process.argv.slice(2);
const all = args.includes("--all");
const vi = args.indexOf("--voice");
const fixedVoice = vi >= 0 ? args[vi + 1] : null;
const di = args.indexOf("--delay");
const delayMs = di >= 0 ? Math.max(0, Number(args[di + 1]) || 0) : 1500;
const MODEL = "gemini-2.5-flash-preview-tts";
const VOICES = ["Kore", "Puck", "Aoede", "Charon", "Fenrir"];

const phrasesJs = readFileSync(join(root, "js", "phrases.js"), "utf8");
const base = phrasesJs.slice(phrasesJs.indexOf("var BASE=["), phrasesJs.indexOf("];", phrasesJs.indexOf("var BASE=[")));
const phrases = [...base.matchAll(/\["(?:A1|A2|B1|B2)",\s*"([^"]+)"\]/g)].map(m => m[1]);
const ci = args.indexOf("--custom");
if (ci >= 0) {
  readFileSync(args[ci + 1], "utf8").split(/\r?\n/).map(l => l.replace(/^\s*(A1|A2|B1|B2|C1|C2)\s*\|/i, "").trim()).filter(Boolean).forEach(l => phrases.push(l));
}
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function writeMp3(pcm, outMp3) {
  const res = spawnSync("ffmpeg", [
    "-loglevel", "error",
    "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", "pipe:0",
    "-codec:a", "libmp3lame", "-q:a", "2", "-y", outMp3
  ], { input: pcm });
  if (res.status !== 0) {
    throw new Error("ffmpeg falló: " + (res.stderr ? res.stderr.toString() : res.status));
  }
}

const keyState = keys.map((k, idx) => ({ k, idx: idx + 1, blockedUntil: 0, exhausted: false }));
let keyCursor = 0;

function pickKey() {
  const now = Date.now();
  for (let i = 0; i < keyState.length; i++) {
    const ks = keyState[(keyCursor + i) % keyState.length];
    if (!ks.exhausted && ks.blockedUntil <= now) {
      keyCursor = (keyCursor + i + 1) % keyState.length;
      return ks;
    }
  }
  return null;
}

async function tts(text, voice) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  const body = {
    contents: [{ parts: [{ text: `Read this sentence aloud naturally, warmly, and clearly like a real speaker in a conversation: ${text}` }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  };
  for (let attempt = 1; attempt <= keyState.length * 2; attempt++) {
    const ks = pickKey();
    if (!ks) {
      const active = keyState.filter(x => !x.exhausted);
      if (!active.length) throw new Error("ALL_KEYS_EXHAUSTED");
      const waitMs = Math.max(1000, Math.min(...active.map(x => x.blockedUntil)) - Date.now());
      console.warn(`Todas las claves activas en pausa RPM, esperando ${Math.ceil(waitMs / 1000)}s...`);
      await new Promise(s => setTimeout(s, waitMs));
      continue;
    }
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": ks.k }, body: JSON.stringify(body) });
    if (r.status === 429) {
      const msg = await r.text();
      if (/PerDay|FreeTier/i.test(msg)) {
        ks.exhausted = true;
        console.warn(`Clave #${ks.idx} agotó su cuota diaria (429). Rotando...`);
      } else {
        ks.blockedUntil = Date.now() + 20000;
        console.warn(`Clave #${ks.idx} en límite RPM (429), pausa 20s y rotando...`);
      }
      continue;
    }
    if (r.status >= 500) {
      await new Promise(s => setTimeout(s, 3000));
      continue;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
    const j = await r.json();
    const b64 = j?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!b64) throw new Error("Respuesta sin audio: " + JSON.stringify(j).slice(0, 300));
    return Buffer.from(b64, "base64");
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
  const voice = fixedVoice || VOICES[item.i % VOICES.length];
  try {
    writeMp3(await tts(item.p, voice), item.outMp3);
    done++;
    if (done % 5 === 0 || done === queue.length) console.log(`[${done}/${queue.length}] OK (${voice}) ${item.p}`);
  } catch (e) {
    if (e.message === "ALL_KEYS_EXHAUSTED") {
      console.error("Todas las claves agotaron su cuota diaria.");
      break;
    }
    failed++;
    console.error(`FALLÓ: ${item.p} - ${e.message}`);
  }
  if (delayMs > 0) await new Promise(s => setTimeout(s, delayMs));
}
console.log(`Listo: ${done} generados, ${skipped} ya existían, ${failed} fallidos.`);
