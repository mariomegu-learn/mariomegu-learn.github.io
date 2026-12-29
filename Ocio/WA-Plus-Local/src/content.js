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
  const translationQueue = [];
  let translating = false;
  let scanTimer = null;
  let observer = null;
  let lastMenuMessageNode = null;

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

    while (translationQueue.length > 0) {
      if (!settings.autoTranslateEn) {
        translationQueue.length = 0;
        break;
      }

      const task = translationQueue.shift();
      const { kind = "message", id, text, el } = task;

      try {
        const res = await chrome.runtime.sendMessage({
          type: "TRANSLATE_TEXT",
          payload: { text, targetLang: "en" }
        });

        if (kind === "preview") {
          if (res && res.ok && res.translated) {
            const sameText = res.translated.trim().toLowerCase() === text.trim().toLowerCase();
            const alreadyEn = res.detectedLang === "en";
            const finalText = alreadyEn || sameText ? "" : res.translated;
            previewTranslationCache.set(text, finalText);
            if (el && el.isConnected) {
              if (finalText && settings.autoTranslateEn) {
                window.WAAdapter.applyPreviewTranslation(el, text, finalText);
              } else {
                el.classList.remove("waplus-translating-pending");
              }
            }
          } else if (el && el.isConnected) {
            el.classList.remove("waplus-translating-pending");
          }
        } else if (res && res.ok && res.translated) {
          const sameText = res.translated.trim().toLowerCase() === text.trim().toLowerCase();
          const alreadyEn = res.detectedLang === "en";
          const current = memoryCache.get(id) || { id, text };

          const updated = {
            ...current,
            translatedFromText: text,
            translationEn: alreadyEn || sameText ? "" : res.translated,
            translationSourceLang: res.detectedLang || "",
            updatedAt: Date.now()
          };
          memoryCache.set(id, updated);
          await window.WAPlusDB.saveMessage(updated).catch(() => {});

          const liveNode = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
          if (liveNode) {
            if (!alreadyEn && !sameText && settings.autoTranslateEn) {
              window.WAAdapter.renderTranslationCard(
                liveNode,
                id,
                res.translated,
                res.detectedLang || ""
              );
            } else {
              window.WAAdapter.clearPendingTranslation(liveNode);
            }
          }
        } else {
          if (res && res.error === "MISSING_KEY") {
            hasGeminiKey = false;
            translationQueue.length = 0;
            document.querySelectorAll(".waplus-translating-pending").forEach((n) => {
              n.classList.remove("waplus-translating-pending");
            });
          } else {
            const liveNode = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
            if (liveNode) window.WAAdapter.clearPendingTranslation(liveNode);
          }
        }
      } catch {
        if (kind === "preview" && el && el.isConnected) {
          el.classList.remove("waplus-translating-pending");
        } else if (id) {
          const liveNode = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
          if (liveNode) window.WAAdapter.clearPendingTranslation(liveNode);
        }
      } finally {
        if (kind === "preview") {
          inFlightPreviews.delete(text);
        } else {
          inFlightTranslations.delete(id);
        }
      }

      // Pequeña pausa para evitar saturar el endpoint
      if (translationQueue.length > 0) {
        await new Promise((r) => setTimeout(r, 80));
      }
    }

    translating = false;
  }

  function enqueueTranslation(node, data, cachedRecord) {
    if (!settings.autoTranslateEn || !hasGeminiKey || data.isOutgoing || data.deleted) return;
    if (!shouldTranslateText(data.text)) return;

    // Si ya tenemos traducción para exactamente este texto, renderízala al instante
    if (cachedRecord && cachedRecord.translatedFromText === data.text) {
      if (cachedRecord.translationEn) {
        window.WAAdapter.renderTranslationCard(
          node,
          data.id,
          cachedRecord.translationEn,
          cachedRecord.translationSourceLang || ""
        );
      }
      return;
    }

    if (inFlightTranslations.has(data.id)) return;
    inFlightTranslations.add(data.id);
    translationQueue.push({ id: data.id, text: data.text });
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

  function scanSidebarPreviews() {
    if (!settings.autoTranslateEn || !hasGeminiKey) return;
    const items = [
      ...window.WAAdapter.getSidebarPreviewElements(),
      ...window.WAAdapter.getQuotedTextElements()
    ];
    for (const { el, text } of items) {
      if (!shouldTranslateText(text)) continue;

      if (previewTranslationCache.has(text)) {
        const cached = previewTranslationCache.get(text);
        if (cached) {
          window.WAAdapter.applyPreviewTranslation(el, text, cached);
        }
        continue;
      }

      if (inFlightPreviews.has(text)) continue;
      inFlightPreviews.add(text);
      translationQueue.push({ kind: "preview", text, el });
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
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanVisibleMessages();
    }, 60);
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
      document.querySelectorAll(".waplus-deleted-card, .waplus-edited-card").forEach((el) => el.remove());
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

  async function init() {
    await window.WAPlusDB.openDB();
    await loadSettings();
    document.addEventListener("mousedown", trackLastMenuMessage, true);
    document.addEventListener("click", () => setTimeout(tryInjectIntoOpenMenu, 30), true);
    startObserver();
    scheduleScan();
  }

  init();
})();
