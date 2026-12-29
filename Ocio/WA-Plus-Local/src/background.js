/* =========================================================
   WA Plus Local — Service Worker (src/background.js)
   Gestiona alarmas locales para estados programados
   de texto e imágenes.
   ========================================================= */

"use strict";

importScripts("status-db.js");

const ALARM_PREFIX = "waplus-status-";
const STORAGE_KEY = "scheduledStatuses";

async function getScheduled() {
  const data = await chrome.storage.local.get({ [STORAGE_KEY]: [] });
  return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
}

async function setScheduled(list) {
  await chrome.storage.local.set({ [STORAGE_KEY]: list });
}

function notify(title, message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#00a884"/><text x="32" y="41" font-family="Arial,sans-serif" font-size="28" font-weight="700" text-anchor="middle" fill="#111b21">WA</text></svg>'
    ),
    title,
    message
  });
}

async function scheduleAlarmForItem(item) {
  const alarmName = ALARM_PREFIX + item.id;
  await chrome.alarms.clear(alarmName);
  if (item.status === "pending" && item.scheduledAt > Date.now() - 60000) {
    const when = Math.max(Date.now() + 1000, item.scheduledAt);
    chrome.alarms.create(alarmName, { when });
  }
}

async function syncAlarms() {
  const list = await getScheduled();
  const pendingIds = new Set(
    list.filter((i) => i.status === "pending").map((i) => ALARM_PREFIX + i.id)
  );
  const existing = await chrome.alarms.getAll();
  for (const alarm of existing) {
    if (alarm.name.startsWith(ALARM_PREFIX) && !pendingIds.has(alarm.name)) {
      await chrome.alarms.clear(alarm.name);
    }
  }
  for (const item of list) {
    if (item.status === "pending") {
      await scheduleAlarmForItem(item);
    }
  }
}

async function updateItem(id, patch) {
  const list = await getScheduled();
  const idx = list.findIndex((i) => i.id === id);
  if (idx === -1) return null;
  list[idx] = { ...list[idx], ...patch, updatedAt: Date.now() };
  await setScheduled(list);
  return list[idx];
}

async function executeScheduledStatus(id) {
  const list = await getScheduled();
  const item = list.find((i) => i.id === id);
  if (!item) return { ok: false, error: "Estado no encontrado." };

  await updateItem(id, { status: "publishing", lastError: "" });

  const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
  if (!tabs || tabs.length === 0) {
    await updateItem(id, {
      status: "failed",
      lastError: "WhatsApp Web no estaba abierto en el navegador."
    });
    notify(
      "WA Plus Local — Estado pendiente",
      "Abre WhatsApp Web para publicar el estado programado."
    );
    return { ok: false, error: "Abre WhatsApp Web primero." };
  }

  let image = null;
  if (item.hasImage) {
    try {
      const media = await self.WAStatusMediaDB.getMedia(item.id);
      if (media && media.dataUrl) {
        image = {
          dataUrl: media.dataUrl,
          fileName: media.fileName || "estado.jpg",
          mimeType: media.mimeType || "image/jpeg"
        };
      }
    } catch {
      image = null;
    }

    if (!image) {
      const errMsg = "No se encontró la imagen guardada para este estado.";
      await updateItem(id, { status: "failed", lastError: errMsg });
      notify("WA Plus Local — Error de imagen", errMsg);
      return { ok: false, error: errMsg };
    }
  }

  const targetTab = tabs[0];
  try {
    const res = await chrome.tabs.sendMessage(targetTab.id, {
      type: "PUBLISH_STATUS",
      payload: {
        id: item.id,
        text: item.text || "",
        autoSend: Boolean(item.autoSend),
        image
      }
    });

    if (res && res.ok) {
      const nextStatus = res.sent ? "sent" : "prepared";
      await updateItem(id, {
        status: nextStatus,
        publishedAt: Date.now(),
        lastError: res.note || ""
      });
      notify(
        "WA Plus Local",
        res.sent
          ? "Estado publicado automáticamente."
          : "Estado preparado en WhatsApp Web. Revísalo y pulsa enviar."
      );
      return { ok: true, sent: res.sent, note: res.note || "" };
    }

    const errMsg = res?.error || "No se pudo completar la automatización en WA Web.";
    await updateItem(id, { status: "failed", lastError: errMsg });
    notify("WA Plus Local — No se pudo publicar", errMsg);
    return { ok: false, error: errMsg };
  } catch (err) {
    const errMsg = "Recarga WhatsApp Web e inténtalo de nuevo.";
    await updateItem(id, { status: "failed", lastError: errMsg });
    notify("WA Plus Local — Estado pendiente", errMsg);
    return { ok: false, error: String(err?.message || errMsg) };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  syncAlarms();
});

chrome.runtime.onStartup.addListener(() => {
  syncAlarms();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;
  const id = alarm.name.slice(ALARM_PREFIX.length);
  executeScheduledStatus(id);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return;

  if (message.type === "SCHEDULE_STATUS") {
    (async () => {
      const { text, scheduledAt, autoSend, image } = message.payload || {};
      const cleanText = String(text || "").trim();
      const hasImage = Boolean(image && image.dataUrl);

      if (!cleanText && !hasImage) {
        sendResponse({ ok: false, error: "Escribe un texto o adjunta una imagen." });
        return;
      }

      const ts = Number(scheduledAt);
      if (!Number.isFinite(ts) || ts <= Date.now()) {
        sendResponse({ ok: false, error: "Elige una fecha y hora futura." });
        return;
      }

      const id = "st_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);

      if (hasImage) {
        try {
          await self.WAStatusMediaDB.saveMedia(
            id,
            image.dataUrl,
            image.fileName,
            image.mimeType
          );
        } catch (err) {
          sendResponse({ ok: false, error: "No se pudo guardar la imagen local." });
          return;
        }
      }

      const item = {
        id,
        text: cleanText,
        hasImage,
        imageName: hasImage ? (image.fileName || "imagen.jpg") : "",
        scheduledAt: ts,
        autoSend: Boolean(autoSend),
        status: "pending",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        lastError: ""
      };

      const list = await getScheduled();
      list.unshift(item);
      await setScheduled(list);
      await scheduleAlarmForItem(item);
      sendResponse({ ok: true, item });
    })();
    return true;
  }

  if (message.type === "CANCEL_STATUS") {
    (async () => {
      const id = message.id;
      await chrome.alarms.clear(ALARM_PREFIX + id);
      await self.WAStatusMediaDB.deleteMedia(id).catch(() => {});
      const list = await getScheduled();
      const filtered = list.filter((i) => i.id !== id);
      await setScheduled(filtered);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (message.type === "RUN_STATUS_NOW") {
    executeScheduledStatus(message.id).then((res) => sendResponse(res));
    return true;
  }

  if (message.type === "SYNC_ALARMS") {
    syncAlarms().then(() => sendResponse({ ok: true }));
    return true;
  }

  async function callGeminiTranslate(cleanText, targetLang = "en") {
    const stored = await chrome.storage.local.get({
      geminiApiKey: "",
      geminiModel: "gemini-3.5-flash-lite"
    });
    const apiKey = String(stored.geminiApiKey || "").trim();
    let model = String(stored.geminiModel || "gemini-3.5-flash-lite").trim();
    if (model === "gemini-2.5-flash-lite") {
      model = "gemini-3.5-flash-lite";
      await chrome.storage.local.set({ geminiModel: model });
    }

    if (!apiKey) {
      return { ok: false, error: "MISSING_KEY" };
    }

    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent` +
      `?key=${encodeURIComponent(apiKey)}`;

    const prompt =
      targetLang === "en"
        ? `Translate the following WhatsApp message naturally into English. Preserve emojis, URLs, mentions (@name), acronyms, and line breaks. If the message mixes Spanish/another language with English (Spanglish), translate the non-English parts so the full output is natural English. ONLY reply __ALREADY_EN__ if 100% of the message is already natural English. Reply ONLY with the translation (no quotes, no explanations).\n\n${cleanText}`
        : `Translate the following WhatsApp message naturally into ${targetLang}. Reply ONLY with the translation.\n\n${cleanText}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0
          }
        })
      });
      clearTimeout(timeoutId);

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msg = data?.error?.message || `HTTP ${resp.status}`;
        await chrome.storage.local.set({ lastTranslateError: `${model}: ${msg}` });
        return { ok: false, error: msg };
      }

      const rawOut = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim();

      await chrome.storage.local.set({ lastTranslateError: "" });

      if (!rawOut || rawOut === "__ALREADY_EN__") {
        return {
          ok: true,
          translated: cleanText,
          detectedLang: "en"
        };
      }

      return {
        ok: true,
        translated: rawOut,
        detectedLang: ""
      };
    } catch {
      const msg = "Error de red al conectar con Gemini API.";
      await chrome.storage.local.set({ lastTranslateError: msg });
      return { ok: false, error: msg };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function callGeminiTranslateBatch(texts, targetLang = "en") {
    const cleanList = (Array.isArray(texts) ? texts : []).map((t) => String(t || "").trim());
    if (cleanList.length === 0) return { ok: true, results: [] };
    if (cleanList.length === 1) {
      const single = await callGeminiTranslate(cleanList[0], targetLang);
      if (!single.ok) return single;
      return { ok: true, results: [single] };
    }

    const stored = await chrome.storage.local.get({
      geminiApiKey: "",
      geminiModel: "gemini-3.5-flash-lite"
    });
    const apiKey = String(stored.geminiApiKey || "").trim();
    let model = String(stored.geminiModel || "gemini-3.5-flash-lite").trim();
    if (model === "gemini-2.5-flash-lite") {
      model = "gemini-3.5-flash-lite";
      await chrome.storage.local.set({ geminiModel: model });
    }

    if (!apiKey) {
      return { ok: false, error: "MISSING_KEY" };
    }

    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent` +
      `?key=${encodeURIComponent(apiKey)}`;

    const prompt =
      `Translate each string in the following JSON array naturally into ${targetLang === "en" ? "English" : targetLang}. ` +
      `Preserve emojis, URLs, mentions (@name), acronyms, and line breaks. If an item mixes Spanish/another language with English (Spanglish), translate the non-English parts so the full output is natural English. ` +
      `Put "__ALREADY_EN__" in that position ONLY if 100% of the item is already natural English. ` +
      `Return ONLY a valid JSON array of strings with the EXACT same length (${cleanList.length}), no markdown fences or extra text.\n\n` +
      JSON.stringify(cleanList);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json"
          }
        })
      });
      clearTimeout(timeoutId);

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msg = data?.error?.message || `HTTP ${resp.status}`;
        await chrome.storage.local.set({ lastTranslateError: `${model}: ${msg}` });
        return { ok: false, error: msg };
      }

      const rawText = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/, "");

      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }

      if (!Array.isArray(parsed) || parsed.length !== cleanList.length) {
        // Respaldo individual paralelo si el JSON no coincidió en longitud
        const results = await Promise.all(cleanList.map((t) => callGeminiTranslate(t, targetLang)));
        return { ok: true, results };
      }

      await chrome.storage.local.set({ lastTranslateError: "" });
      const results = parsed.map((out, idx) => {
        const val = String(out ?? "").trim();
        if (!val || val === "__ALREADY_EN__") {
          return { ok: true, translated: cleanList[idx], detectedLang: "en" };
        }
        return { ok: true, translated: val, detectedLang: "" };
      });
      return { ok: true, results };
    } catch {
      const msg = "Error de red al conectar con Gemini API.";
      await chrome.storage.local.set({ lastTranslateError: msg });
      return { ok: false, error: msg };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  if (message.type === "TEST_GEMINI_KEY") {
    callGeminiTranslate("Hola, ¿cómo estás?", "en").then((res) => sendResponse(res));
    return true;
  }

  if (message.type === "TRANSLATE_BATCH") {
    const { texts, targetLang = "en" } = message.payload || {};
    callGeminiTranslateBatch(texts, targetLang).then((res) => sendResponse(res));
    return true;
  }

  if (message.type === "TRANSLATE_TEXT") {
    const { text, targetLang = "en" } = message.payload || {};
    const cleanText = String(text || "").trim();
    if (!cleanText) {
      sendResponse({ ok: false, error: "Texto vacío." });
      return true;
    }
    callGeminiTranslate(cleanText, targetLang).then((res) => sendResponse(res));
    return true;
  }
});
