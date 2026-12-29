/* =========================================================
   WA Plus Local — Content Script (src/content.js)
   Orquesta caché local anti-borrado, modo privacidad y
   comunicación con el popup de la extensión.
   ========================================================= */

(function () {
  "use strict";

  const DEFAULT_SETTINGS = {
    antiDelete: true,
    highlightViewOnce: true,
    autoTranslateEn: true,
    blurMessages: false,
    blurPreviews: false,
    blurNames: false,
    blurPhotos: false
  };

  let settings = { ...DEFAULT_SETTINGS };
  let hasGeminiKey = false;
  const memoryCache = new Map();
  const previewTranslationCache = new Map();
  const inFlightTranslations = new Set();
  const inFlightPreviews = new Set();
  const failedCooldown = new Map();
  const FAILED_COOLDOWN_MS = 30000;
  const translationQueue = [];
  let translating = false;
  let scanTimer = null;
  let observer = null;
  let lastMenuMessageNode = null;
  let contextDead = false;

  function normalizeKey(text) {
    return String(text || "").replace(/\u00a0/g, " ").replace(/\r\n/g, "\n").trim();
  }

  function isOnCooldown(key) {
    const until = failedCooldown.get(key);
    if (!until) return false;
    if (Date.now() >= until) {
      failedCooldown.delete(key);
      return false;
    }
    return true;
  }

  function handleContextError(err) {
    const msg = String(err?.message || err || "");
    if (msg.includes("Extension context invalidated")) {
      contextDead = true;
      if (observer) observer.disconnect();
      translationQueue.length = 0;
    }
  }

  function trackLastMenuMessage(event) {
    const target = event.target;
    if (!target || !target.closest) return;
    const msg = target.closest('#main [data-id^="true_"], #main [data-id^="false_"], #main [role="row"]');
    if (msg) {
      lastMenuMessageNode = msg;
    }
  }

  function tryInjectIntoOpenMenu() {
    if (!lastMenuMessageNode || !settings.autoTranslateEn) return;
    const menus = Array.from(document.querySelectorAll('[role="menu"], [role="application"]'));
    for (const menu of menus) {
      const items = menu.querySelectorAll('[role="menuitem"]');
      if (items.length >= 2) {
        window.WAAdapter.injectContextMenuToggle(menu, lastMenuMessageNode);
      }
    }
  }

  function shouldTranslateText(text) {
    if (!text) return false;
    const clean = text.trim();
    if (clean.length < 2) return false;
    // Ignora mensajes que solo son URLs, números o emojis/símbolos
    if (/^https?:\/\/\S+$/i.test(clean)) return false;
    if (!/\p{L}/u.test(clean)) return false;
    return true;
  }

  async function processTranslationQueue() {
    if (translating) return;
    translating = true;

    const BATCH_SIZE = 15;

    while (translationQueue.length > 0 && !contextDead) {
      if (!settings.autoTranslateEn || !hasGeminiKey) {
        translationQueue.length = 0;
        break;
      }

      // Prioriza los mensajes del chat abierto sobre vistas previas / citas
      translationQueue.sort((a, b) => {
        const pa = a.kind === "message" ? 0 : 1;
        const pb = b.kind === "message" ? 0 : 1;
        return pa - pb;
      });

      const batch = translationQueue.splice(0, BATCH_SIZE);

      // Deduplica textos idénticos dentro del mismo lote para ahorrar llamadas
      const uniqueTexts = [];
      const textToIdx = new Map();
      const taskTextIndices = batch.map((task) => {
        const key = normalizeKey(task.text);
        if (textToIdx.has(key)) return textToIdx.get(key);
        const idx = uniqueTexts.length;
        uniqueTexts.push(key);
        textToIdx.set(key, idx);
        return idx;
      });

      try {
        const res = await chrome.runtime.sendMessage({
          type: "TRANSLATE_BATCH",
          payload: { texts: uniqueTexts, targetLang: "en" }
        });

        if (res && res.error === "MISSING_KEY") {
          hasGeminiKey = false;
          translationQueue.length = 0;
          break;
        }

        if (res && res.ok && Array.isArray(res.results)) {
          for (let i = 0; i < batch.length; i++) {
            const task = batch[i];
            const itemRes = res.results[taskTextIndices[i]];
            const normKey = normalizeKey(task.text);

            if (!itemRes || !itemRes.ok || !itemRes.translated) {
              failedCooldown.set(normKey, Date.now() + FAILED_COOLDOWN_MS);
              continue;
            }

            const { kind = "message", id, text, fullText, prefix = "", el } = task;
            const sameText = normalizeKey(itemRes.translated).toLowerCase() === normKey.toLowerCase();
            const alreadyEn = itemRes.detectedLang === "en";
            const finalText = alreadyEn || sameText ? "" : itemRes.translated;

            // Caché persistente compartida entre chat, vistas previas y citas
            previewTranslationCache.set(normKey, finalText);
            await window.WAPlusDB.saveTranslation(normKey, finalText).catch(() => {});

            if (kind === "preview") {
              if (finalText && settings.autoTranslateEn && el && el.isConnected) {
                window.WAAdapter.applyPreviewTranslation(el, fullText || text, prefix + finalText);
              }
            } else {
              const current = memoryCache.get(id) || { id, text };
              const updated = {
                ...current,
                translatedFromText: text,
                translationEn: finalText,
                translationSourceLang: itemRes.detectedLang || "",
                updatedAt: Date.now()
              };
              memoryCache.set(id, updated);
              await window.WAPlusDB.saveMessage(updated).catch(() => {});

              if (finalText && settings.autoTranslateEn) {
                const liveNode = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
                if (liveNode) {
                  window.WAAdapter.renderTranslationCard(
                    liveNode,
                    id,
                    finalText,
                    itemRes.detectedLang || ""
                  );
                }
              }
            }
          }
        } else {
          // Aplica cooldown al lote para no entrar en bucle de reintentos (ej. 429)
          const until = Date.now() + FAILED_COOLDOWN_MS;
          for (const key of uniqueTexts) {
            failedCooldown.set(key, until);
          }
        }
      } catch (err) {
        handleContextError(err);
        const until = Date.now() + FAILED_COOLDOWN_MS;
        for (const key of uniqueTexts) {
          failedCooldown.set(key, until);
        }
      } finally {
        for (const task of batch) {
          if (task.kind === "preview") {
            inFlightPreviews.delete(normalizeKey(task.text));
          } else {
            inFlightTranslations.delete(task.id);
          }
        }
      }
    }

    translating = false;
  }

  function enqueueTranslation(node, data, cachedRecord) {
    if (!settings.autoTranslateEn || !hasGeminiKey || data.isOutgoing || data.deleted) return;
    if (!shouldTranslateText(data.text)) return;

    const normKey = normalizeKey(data.text);

    // 1. Si ya tenemos traducción para exactamente este texto en el registro del mensaje
    if (cachedRecord && normalizeKey(cachedRecord.translatedFromText) === normKey) {
      if (cachedRecord.translationEn) {
        previewTranslationCache.set(normKey, cachedRecord.translationEn);
        window.WAAdapter.renderTranslationCard(
          node,
          data.id,
          cachedRecord.translationEn,
          cachedRecord.translationSourceLang || ""
        );
      }
      return;
    }

    // 2. Si la vista previa o cita ya tradujo exactamente este texto, reutiliza la misma traducción
    if (previewTranslationCache.has(normKey)) {
      const shared = previewTranslationCache.get(normKey);
      if (shared) {
        window.WAAdapter.renderTranslationCard(node, data.id, shared, "");
      }
      return;
    }

    if (inFlightTranslations.has(data.id) || isOnCooldown(normKey)) return;
    inFlightTranslations.add(data.id);
    translationQueue.push({ kind: "message", id: data.id, text: data.text });
    processTranslationQueue();
  }

  function applyPrivacyClasses() {
    const root = document.documentElement;
    root.classList.toggle("waplus-blur-messages", Boolean(settings.blurMessages));
    root.classList.toggle("waplus-blur-previews", Boolean(settings.blurPreviews));
    root.classList.toggle("waplus-blur-names", Boolean(settings.blurNames));
    root.classList.toggle("waplus-blur-photos", Boolean(settings.blurPhotos));
  }

  async function loadSettings() {
    try {
      const stored = await chrome.storage.local.get({ ...DEFAULT_SETTINGS, geminiApiKey: "" });
      settings = { ...DEFAULT_SETTINGS };
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (key in stored) settings[key] = stored[key];
      }
      hasGeminiKey = Boolean(String(stored.geminiApiKey || "").trim());
    } catch {
      settings = { ...DEFAULT_SETTINGS };
      hasGeminiKey = false;
    }
    applyPrivacyClasses();
  }

  async function processMessageNode(node) {
    const data = window.WAAdapter.extractMessageData(node);
    if (!data || !data.id) return;

    if (data.viewOnceHint && settings.highlightViewOnce) {
      window.WAAdapter.injectViewOnceNotice(node);
    }

    if (data.deleted) {
      if (!settings.antiDelete) return;

      let cached = memoryCache.get(data.id);
      if (!cached) {
        cached = await window.WAPlusDB.getMessage(data.id);
        if (cached) memoryCache.set(data.id, cached);
      }

      if (cached && (cached.text || cached.imageDataUrl || cached.mediaHint)) {
        const updated = await window.WAPlusDB.markDeleted(data.id);
        if (updated) memoryCache.set(data.id, updated);
        window.WAAdapter.injectDeletedBanner(node, updated || cached);
      }
      return;
    }

    // Solo guarda si hay contenido útil (texto, imagen, media o aviso view-once)
    if (!data.text && !data.imageDataUrl && !data.mediaHint && !data.viewOnceHint) return;

    let prev = memoryCache.get(data.id);
    if (!prev) {
      prev = await window.WAPlusDB.getMessage(data.id).catch(() => null);
      if (prev) memoryCache.set(data.id, prev);
    }

    const nodeMarkedEdited = window.WAAdapter.isEditedMessageNode(node);
    const notOurTranslation = !(prev && prev.translationEn && data.text === prev.translationEn);
    const textEdited = Boolean(
      prev &&
      prev.text &&
      data.text &&
      prev.text !== data.text &&
      notOurTranslation &&
      nodeMarkedEdited
    );
    const gotNewImage = Boolean(data.imageDataUrl && (!prev || !prev.imageDataUrl));
    const hasChanged =
      !prev ||
      textEdited ||
      gotNewImage ||
      prev.text !== data.text ||
      prev.mediaHint !== data.mediaHint ||
      prev.viewOnceHint !== data.viewOnceHint;

    if (hasChanged) {
      const editHistory = Array.isArray(prev?.editHistory) ? [...prev.editHistory] : [];
      let lastEditedAt = prev?.lastEditedAt || null;

      if (textEdited) {
        editHistory.push({ text: prev.text, at: Date.now() });
        if (editHistory.length > 8) editHistory.shift();
        lastEditedAt = Date.now();
      }

      const sameTextAsTranslated = prev && prev.translatedFromText === data.text;
      const record = {
        ...prev,
        ...data,
        imageDataUrl: data.imageDataUrl || prev?.imageDataUrl || "",
        editHistory,
        lastEditedAt,
        translatedFromText: sameTextAsTranslated ? prev.translatedFromText : "",
        translationEn: sameTextAsTranslated ? prev.translationEn : "",
        translationSourceLang: sameTextAsTranslated ? prev.translationSourceLang : "",
        deleted: prev?.deleted || false,
        deletedAt: prev?.deletedAt || null
      };
      memoryCache.set(data.id, record);
      try {
        await window.WAPlusDB.saveMessage(record);
      } catch (err) {
        console.warn("[WA Plus Local] No se pudo guardar el mensaje:", err);
      }

      if (settings.antiDelete && record.editHistory.length > 0) {
        window.WAAdapter.injectEditedBanner(node, record);
      }
      enqueueTranslation(node, data, record);
    } else {
      if (settings.antiDelete && prev && Array.isArray(prev.editHistory) && prev.editHistory.length > 0) {
        window.WAAdapter.injectEditedBanner(node, prev);
      }
      enqueueTranslation(node, data, prev);
    }
  }

  function splitSenderPrefix(text) {
    // Separa el prefijo de remitente en vistas previas de grupos (ej. "Adriana: mensaje...")
    // Admite nombres largos (hasta 80 caracteres) sin confundir URLs (http:) ni horas (12:30)
    const match = text.match(/^([^:\n]{1,80}:\s+)([\s\S]+)$/);
    if (!match) return { prefix: "", body: text };
    const candidatePrefix = match[1];
    if (/^https?:$/i.test(candidatePrefix.trim())) return { prefix: "", body: text };
    if (/^\d{1,2}:$/i.test(candidatePrefix.trim())) return { prefix: "", body: text };
    return { prefix: candidatePrefix, body: match[2].trim() };
  }

  function scanSidebarPreviews() {
    if (!settings.autoTranslateEn || !hasGeminiKey) return;
    const items = [
      ...window.WAAdapter.getSidebarPreviewElements(),
      ...window.WAAdapter.getQuotedTextElements()
    ];
    for (const { el, text } of items) {
      if (!shouldTranslateText(text)) continue;

      const { prefix, body } = splitSenderPrefix(text);
      const cacheKey = normalizeKey(body);
      if (!shouldTranslateText(cacheKey)) continue;

      if (previewTranslationCache.has(cacheKey)) {
        const cached = previewTranslationCache.get(cacheKey);
        if (cached) {
          window.WAAdapter.applyPreviewTranslation(el, text, prefix + cached);
        }
        continue;
      }

      if (inFlightPreviews.has(cacheKey) || isOnCooldown(cacheKey)) continue;
      inFlightPreviews.add(cacheKey);
      translationQueue.push({ kind: "preview", text: cacheKey, fullText: text, prefix, el });
      processTranslationQueue();
    }
  }

  async function scanVisibleMessages() {
    const nodes = window.WAAdapter.getMessageNodes(document);
    for (const node of nodes) {
      await processMessageNode(node);
    }
    scanSidebarPreviews();
  }

  function scheduleScan() {
    if (contextDead || scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      if (!contextDead) scanVisibleMessages();
    }, 40);
  }

  function startObserver() {
    if (observer) observer.disconnect();

    observer = new MutationObserver(() => {
      tryInjectIntoOpenMenu();
      scheduleScan();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    let shouldRescan = false;
    for (const key of Object.keys(changes)) {
      if (key === "geminiApiKey" || key === "geminiModel") {
        if (key === "geminiApiKey") {
          hasGeminiKey = Boolean(String(changes[key].newValue || "").trim());
        }
        previewTranslationCache.clear();
        if (hasGeminiKey && settings.autoTranslateEn) {
          shouldRescan = true;
        }
      }
      if (key in DEFAULT_SETTINGS) {
        settings[key] = changes[key].newValue;
        if (key === "antiDelete" || key === "highlightViewOnce" || key === "autoTranslateEn") {
          shouldRescan = true;
        }
      }
    }

    applyPrivacyClasses();

    if (!settings.highlightViewOnce) {
      window.WAAdapter.removeViewOnceNotices();
    }
    if (!settings.autoTranslateEn) {
      window.WAAdapter.removeTranslationCards();
    }
    if (!settings.antiDelete) {
      document.querySelectorAll(".waplus-deleted-card, .waplus-edited-card").forEach((el) => el.remove());
    }
    if (shouldRescan) {
      scanVisibleMessages();
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === "GET_STATS") {
      window.WAPlusDB.getStats()
        .then((stats) => sendResponse({ ok: true, stats, active: Boolean(window.WAAdapter.getMainContainer()) }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (message.type === "GET_DELETED") {
      window.WAPlusDB.getDeletedMessages(message.limit || 20)
        .then((items) => sendResponse({ ok: true, items }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (message.type === "CLEAR_DB") {
      memoryCache.clear();
      previewTranslationCache.clear();
      document.querySelectorAll(".waplus-deleted-card, .waplus-edited-card").forEach((el) => el.remove());
      window.WAAdapter.removeTranslationCards();
      window.WAPlusDB.clearAll()
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (message.type === "RESCAN") {
      scanVisibleMessages()
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (message.type === "PUBLISH_STATUS") {
      window.WAAdapter.publishStatus(message.payload || {})
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (message.type === "INSERT_QUICK_REPLY") {
      const res = window.WAAdapter.insertQuickReplyIntoChat(message.text);
      sendResponse(res);
      return true;
    }
  });

  async function loadTranslationCache() {
    try {
      const entries = await window.WAPlusDB.getAllTranslations();
      for (const entry of entries) {
        if (entry && typeof entry.text === "string") {
          previewTranslationCache.set(entry.text, String(entry.translated ?? ""));
        }
      }
    } catch {
      // Ignora si no hay registros previos
    }
  }

  async function init() {
    await window.WAPlusDB.openDB();
    window.WAPlusDB.pruneOldTranslations(3000, 45).catch(() => {});
    await loadTranslationCache();
    await loadSettings();
    document.addEventListener("mousedown", trackLastMenuMessage, true);
    document.addEventListener("click", () => setTimeout(tryInjectIntoOpenMenu, 30), true);
    startObserver();
    scheduleScan();
  }

  init();
})();
