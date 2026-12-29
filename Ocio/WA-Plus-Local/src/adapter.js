/* =========================================================
   WA Plus Local — Adaptador del DOM de WhatsApp Web
   Aísla los selectores y heurísticas en un solo archivo.
   Si WhatsApp Web cambia su HTML, solo se actualiza este módulo.
   ========================================================= */

(function () {
  "use strict";

  const DELETED_PATTERNS = [
    /se elimin[oó] este mensaje/i,
    /eliminaste este mensaje/i,
    /este mensaje fue eliminado/i,
    /eliminado por (un )?admin/i,
    /this message was deleted/i,
    /this message was deleted by admin/i,
    /you deleted this message/i
  ];

  const VIEW_ONCE_PATTERNS = [
    /ver una sola vez/i,
    /una sola vez/i,
    /solo puede verse en el tel[eé]fono/i,
    /solo puedes ver este mensaje en tu tel[eé]fono/i,
    /view once/i,
    /open it on your phone/i,
    /only be viewed on your phone/i
  ];

  function getMainContainer() {
    return document.querySelector("#main");
  }

  function getActiveChatName() {
    const headerTitle = document.querySelector(
      '#main header span[dir="auto"][title], #main header span[dir="auto"]'
    );
    if (!headerTitle) return "Chat desconocido";
    return (headerTitle.getAttribute("title") || headerTitle.textContent || "").trim() || "Chat desconocido";
  }

  function getMessageNodes(root = document) {
    const scope = root.querySelector?.("#main") || root;
    if (!scope || !scope.querySelectorAll) return [];
    const seen = new Set();
    return Array.from(scope.querySelectorAll("[data-id]")).filter((el) => {
      if (seen.has(el)) return false;
      const id = el.getAttribute("data-id");
      if (!id) return false;
      const isMsg = id.startsWith("true_") || id.startsWith("false_");
      if (!isMsg && !el.closest("#main")) return false;
      // Evita procesar nodos [data-id] internos anidados dentro de un mensaje true_/false_
      const parentMsg = el.parentElement?.closest('[data-id^="true_"], [data-id^="false_"]');
      if (parentMsg) return false;
      seen.add(el);
      return true;
    });
  }

  function isDeletedText(text) {
    if (!text) return false;
    return DELETED_PATTERNS.some((re) => re.test(text));
  }

  function isViewOnceText(text) {
    if (!text) return false;
    return VIEW_ONCE_PATTERNS.some((re) => re.test(text));
  }

  function detectMediaHint(node) {
    if (node.querySelector('audio, [data-testid="audio-play"], [data-icon="audio-play"]')) {
      return "Audio / Nota de voz";
    }
    if (node.querySelector('video, [data-testid="media-state-duration"]')) {
      return "Video";
    }
    if (node.querySelector('img[src^="blob:"], [data-testid="image-thumb"]')) {
      return "Imagen";
    }
    if (node.querySelector('[data-testid="document-thumb"], [data-icon="document-PDF-icon"]')) {
      return "Documento";
    }
    if (node.querySelector('[data-testid="sticker"]')) {
      return "Sticker";
    }
    return "";
  }

  function detectIsOutgoing(node, id) {
    if (id && id.startsWith("true_")) return true;
    if (node.classList?.contains("message-out") || node.closest?.(".message-out")) return true;
    if (node.querySelector?.('[data-testid="msg-dblcheck"], [data-testid="msg-check"], [data-icon="msg-dblcheck"], [data-icon="msg-check"], [data-icon="msg-time"], [data-icon="msg-dblcheck-ack"]')) {
      return true;
    }
    return false;
  }

  function extractAuthor(node, id) {
    if (detectIsOutgoing(node, id)) return "Tú";

    const copyable = node.querySelector(".copyable-text[data-pre-plain-text]");
    if (copyable) {
      const pre = copyable.getAttribute("data-pre-plain-text") || "";
      // Formato típico: "[12:30, 29/12/2026] Nombre: "
      const match = pre.match(/\]\s*([^:]+):\s*$/);
      if (match && match[1]) {
        return match[1].trim();
      }
    }

    const authorSpan = node.querySelector('span[dir="auto"][aria-label]');
    if (authorSpan && authorSpan.textContent) {
      return authorSpan.textContent.trim();
    }

    return getActiveChatName();
  }

  function extractTime(node) {
    const copyable = node.querySelector(".copyable-text[data-pre-plain-text]");
    if (copyable) {
      const pre = copyable.getAttribute("data-pre-plain-text") || "";
      const match = pre.match(/^\[([^\]]+)\]/);
      if (match && match[1]) return match[1].trim();
    }
    const timeEl = node.querySelector('[data-testid="msg-meta"] span');
    return timeEl ? (timeEl.textContent || "").trim() : "";
  }

  function pickOutermostCandidate(candidates) {
    if (candidates.length === 0) return null;
    const set = new Set(candidates);
    const topLevel = candidates.filter((el) => {
      let parent = el.parentElement;
      while (parent) {
        if (set.has(parent)) return false;
        parent = parent.parentElement;
      }
      return true;
    });
    return topLevel.length > 0 ? topLevel[topLevel.length - 1] : candidates[0];
  }

  function getMainTextElement(node) {
    if (!node || !node.querySelectorAll) return null;

    const isValid = (el) => {
      if (el.classList.contains("waplus-translated-inline") || el.classList.contains("waplus-preview-translated")) {
        return false;
      }
      if (el.closest('[data-testid="quoted-message"], [aria-label*="citado" i], [aria-label*="quoted" i]')) {
        return false;
      }
      return true;
    };

    // 1. Prioriza el texto dentro de .copyable-text, tomando el span contenedor más externo
    //    (evita quedarse solo con una mención @usuario, negrita o fragmento anidado)
    const copyableCandidates = Array.from(
      node.querySelectorAll('.copyable-text span.selectable-text, .copyable-text [data-testid="msg-text"]')
    ).filter(isValid);

    const bestCopyable = pickOutermostCandidate(copyableCandidates);
    if (bestCopyable) return bestCopyable;

    // 2. Respaldo: cualquier selectable-text fuera de un bloque de mensaje citado
    const fallbackCandidates = Array.from(
      node.querySelectorAll('span.selectable-text, [data-testid="msg-text"]')
    ).filter(isValid);

    return pickOutermostCandidate(fallbackCandidates);
  }

  function readNodeTextWithEmojis(el) {
    if (!el) return "";
    let out = "";
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === Node.TEXT_NODE) {
        out += node.nodeValue || "";
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (
        node.classList?.contains("waplus-translated-inline") ||
        node.classList?.contains("waplus-preview-translated")
      ) {
        return;
      }
      if (node.tagName === "IMG") {
        const alt = node.getAttribute("alt");
        if (alt) out += alt;
        return;
      }
      if (node.tagName === "BR") {
        out += "\n";
        return;
      }
      for (const child of node.childNodes) {
        walk(child);
      }
    };
    walk(el);
    return out.trim();
  }

  function collectOriginalMentions(textEl) {
    if (!textEl || !textEl.querySelectorAll) return [];
    const seen = new Set();
    const mentions = [];
    const candidates = textEl.querySelectorAll(
      '[data-mention-jid], [data-testid="mention"], span.matched-mention, [role="button"], span[aria-label^="@"], a[href^="mailto:"]'
    );
    for (const el of candidates) {
      const label = (el.textContent || "").trim();
      if (!label.startsWith("@") || label.length < 2) continue;
      if (seen.has(label)) continue;
      seen.add(label);
      mentions.push({ label, origEl: el });
    }
    // Ordena de más largo a más corto para evitar coincidencias parciales (ej. "@Carlos Arroyo" antes que "@Carlos")
    mentions.sort((a, b) => b.label.length - a.label.length);
    return mentions;
  }

  function renderTextWithLinksAndMentions(container, text, origTextEl) {
    container.textContent = "";
    const mentions = collectOriginalMentions(origTextEl);
    const escapedMentions = mentions.map((m) =>
      m.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    );

    const parts = ['https?:\\/\\/[^\\s<>"{}|\\\\^`[\\]]+'];
    if (escapedMentions.length > 0) {
      parts.push(...escapedMentions);
    }
    const tokenRegex = new RegExp(`(${parts.join("|")})`, "gi");
    const mentionMap = new Map(mentions.map((m) => [m.label.toLowerCase(), m.origEl]));

    let lastIndex = 0;
    let match;
    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const token = match[0];
      if (/^https?:\/\//i.test(token)) {
        const link = document.createElement("a");
        link.href = token;
        link.textContent = token;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "waplus-translated-link";
        container.appendChild(link);
      } else {
        const origEl = mentionMap.get(token.toLowerCase());
        if (origEl) {
          const btn = document.createElement("span");
          btn.className = "waplus-mention-link";
          btn.setAttribute("role", "button");
          btn.tabIndex = 0;
          btn.textContent = token;
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            e.preventDefault();
            origEl.click();
          });
          btn.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.stopPropagation();
              e.preventDefault();
              origEl.click();
            }
          });
          container.appendChild(btn);
        } else {
          container.appendChild(document.createTextNode(token));
        }
      }
      lastIndex = match.index + token.length;
    }
    if (lastIndex < text.length) {
      container.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function extractMessageText(node) {
    const textEl = getMainTextElement(node);

    if (textEl) {
      const liveText = readNodeTextWithEmojis(textEl);
      const original = textEl.getAttribute("data-waplus-orig-text");
      // Si el mensaje fue editado o se expandió con "Leer más", usa el texto vivo
      if (original !== null) {
        if (liveText && liveText !== original && (isEditedMessageNode(node) || liveText.length > original.length)) {
          return liveText;
        }
        return original.trim();
      }
      return liveText;
    }
    return "";
  }

  function captureImageThumbnail(node, maxSide = 640, quality = 0.78) {
    try {
      const img = node.querySelector('img[src^="blob:"], img[src^="data:image/"]');
      if (!img || !img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) {
        return "";
      }
      // Ignora iconos o avatares diminutos
      if (img.naturalWidth < 40 && img.naturalHeight < 40) return "";

      const ratio = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const width = Math.max(1, Math.round(img.naturalWidth * ratio));
      const height = Math.max(1, Math.round(img.naturalHeight * ratio));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      return canvas.toDataURL("image/jpeg", quality);
    } catch {
      return "";
    }
  }

  function extractMessageData(node) {
    const id = node.getAttribute("data-id");
    if (!id) return null;

    const rawText = (node.innerText || node.textContent || "").trim();
    const msgText = extractMessageText(node);
    const deleted = isDeletedText(rawText) && !msgText;
    const viewOnceHint =
      isViewOnceText(rawText) ||
      Boolean(node.querySelector('[data-icon*="view-once"], [data-testid*="view-once"]'));
    const mediaHint = detectMediaHint(node);
    const imageDataUrl = !deleted ? captureImageThumbnail(node) : "";

    return {
      id,
      chatName: getActiveChatName(),
      author: extractAuthor(node, id),
      time: extractTime(node),
      text: msgText,
      mediaHint,
      imageDataUrl,
      isOutgoing: detectIsOutgoing(node, id),
      deleted,
      viewOnceHint,
      updatedAt: Date.now()
    };
  }

  function getBubbleMountTarget(node) {
    return (
      node.querySelector('[data-testid="msg-container"]') ||
      node.querySelector(".copyable-text")?.parentElement ||
      node
    );
  }

  function formatShortTime(ms) {
    if (!ms) return "";
    try {
      return new Date(ms).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  }

  function injectDeletedBanner(node, record) {
    if (!node || !record) return;
    if (node.querySelector('.waplus-deleted-card[data-waplus-id="' + CSS.escape(record.id) + '"]')) {
      return;
    }

    // Al borrarse el mensaje, restaura/limpia cualquier span traducido que hubiera quedado
    node.querySelectorAll(".waplus-hidden-orig").forEach((el) => el.classList.remove("waplus-hidden-orig"));
    node.querySelectorAll(".waplus-translated-inline, .waplus-translate-wrap, .waplus-translate-card").forEach((el) => el.remove());

    const target = getInnerBubbleTarget(node) || getBubbleMountTarget(node);
    const card = document.createElement("div");
    card.className = "waplus-deleted-card";
    card.setAttribute("data-waplus-id", record.id);

    const header = document.createElement("div");
    header.className = "waplus-deleted-header";

    const title = document.createElement("span");
    title.textContent = record.imageDataUrl
      ? "Imagen eliminada"
      : "Mensaje eliminado";
    header.appendChild(title);

    const deletedWhen = formatShortTime(record.deletedAt);
    const metaText = [record.author, record.time || "", deletedWhen ? `borrado ${deletedWhen}` : ""]
      .filter(Boolean)
      .join(" · ");
    if (metaText) {
      const meta = document.createElement("span");
      meta.className = "waplus-deleted-meta";
      meta.textContent = metaText;
      header.appendChild(meta);
    }

    card.appendChild(header);

    if (record.imageDataUrl) {
      const img = document.createElement("img");
      img.className = "waplus-deleted-img";
      img.src = record.imageDataUrl;
      img.alt = "Imagen eliminada recuperada";
      card.appendChild(img);
    }

    const body = document.createElement("div");
    body.className = "waplus-deleted-body";

    if (record.text) {
      body.textContent = record.text;
    } else if (record.imageDataUrl) {
      body.classList.add("waplus-deleted-hint");
      body.textContent = "Vista previa guardada antes de eliminarse.";
    } else if (record.mediaHint) {
      body.classList.add("waplus-deleted-hint");
      body.textContent = `Contenido multimedia previo: ${record.mediaHint}.`;
    } else {
      body.classList.add("waplus-deleted-hint");
      body.textContent = "Se detectó el borrado, pero no había contenido legible guardado.";
    }

    card.appendChild(body);
    target.appendChild(card);
  }

  function isEditedMessageNode(node) {
    if (!node) return false;
    const raw = (node.innerText || node.textContent || "");
    return /\b(editado|edited)\b/i.test(raw);
  }

  function injectEditedBanner(node, record) {
    if (!node || !record || !Array.isArray(record.editHistory) || record.editHistory.length === 0) {
      return;
    }
    if (!isEditedMessageNode(node)) {
      return;
    }

    const existing = node.querySelector('.waplus-edited-card[data-waplus-id="' + CSS.escape(record.id) + '"]');
    if (existing) existing.remove();

    const target = getInnerBubbleTarget(node) || getBubbleMountTarget(node);
    const card = document.createElement("div");
    card.className = "waplus-edited-card";
    card.setAttribute("data-waplus-id", record.id);

    const header = document.createElement("div");
    header.className = "waplus-edited-header";

    const title = document.createElement("span");
    title.textContent = "Actualizado / Editado";
    header.appendChild(title);

    const when = formatShortTime(record.lastEditedAt);
    if (when) {
      const meta = document.createElement("span");
      meta.className = "waplus-deleted-meta";
      meta.textContent = `a las ${when}`;
      header.appendChild(meta);
    }

    card.appendChild(header);

    const prev = record.editHistory[record.editHistory.length - 1];
    const body = document.createElement("div");
    body.className = "waplus-deleted-body";
    body.textContent = `Antes: ${prev.text}`;
    card.appendChild(body);

    target.appendChild(card);
  }

  function removeDeletedBanner(node) {
    const existing = node.querySelectorAll(".waplus-deleted-card, .waplus-edited-card");
    existing.forEach((el) => el.remove());
  }

  function injectViewOnceNotice(node) {
    if (!node || node.querySelector(".waplus-viewonce-pill")) return;

    const target = getBubbleMountTarget(node);
    const pill = document.createElement("div");
    pill.className = "waplus-viewonce-pill";
    pill.textContent = "1x detectado · WA Web suele bloquear la descarga aquí";
    target.appendChild(pill);
  }

  function removeViewOnceNotices() {
    document.querySelectorAll(".waplus-viewonce-pill").forEach((el) => el.remove());
  }

  function getInnerBubbleTarget(node) {
    const copyable = node.querySelector(".copyable-text");
    if (copyable && copyable.parentElement) {
      return copyable.parentElement;
    }
    const selectable = node.querySelector("span.selectable-text");
    if (selectable && selectable.parentElement) {
      return selectable.parentElement;
    }
    return (
      node.querySelector('[data-testid="msg-container"]') ||
      node.querySelector(".message-in, .message-out") ||
      node
    );
  }

  function renderTranslationCard(node, id, translatedText, sourceLang = "") {
    if (!node || !id || !translatedText) return;
    const msgRoot = node.closest('[data-id^="true_"], [data-id^="false_"], [role="row"]') || node;
    const textEl = getMainTextElement(msgRoot);
    if (!textEl || !textEl.parentElement) return;

    // Guarda metadatos sin mutar los nodos internos de React
    const liveOriginal = readNodeTextWithEmojis(textEl);
    const savedOriginal = textEl.getAttribute("data-waplus-orig-text");
    if (
      savedOriginal === null ||
      (liveOriginal && liveOriginal !== savedOriginal && (isEditedMessageNode(msgRoot) || liveOriginal.length > savedOriginal.length))
    ) {
      textEl.setAttribute("data-waplus-orig-text", liveOriginal);
    }

    textEl.setAttribute("data-waplus-trans-text", translatedText);
    textEl.setAttribute(
      "data-waplus-source-lang",
      sourceLang && sourceLang !== "en" ? sourceLang.toUpperCase() : "ORIGINAL"
    );

    const existingSpan = msgRoot.querySelector('.waplus-translated-inline[data-waplus-id="' + CSS.escape(id) + '"]');
    let transSpan = existingSpan;
    if (!transSpan) {
      transSpan = document.createElement("span");
      transSpan.className = "waplus-translated-inline";
      transSpan.setAttribute("data-waplus-id", id);
      transSpan.setAttribute("dir", "auto");
      textEl.insertAdjacentElement("afterend", transSpan);
    }

    if (transSpan.getAttribute("data-waplus-rendered") !== translatedText) {
      renderTextWithLinksAndMentions(transSpan, translatedText, textEl);
      transSpan.setAttribute("data-waplus-rendered", translatedText);
    }

    textEl.classList.remove("waplus-translating-pending");
    const mode = textEl.getAttribute("data-waplus-showing") || "translated";
    if (mode === "translated") {
      textEl.classList.add("waplus-hidden-orig");
      transSpan.hidden = false;
      textEl.setAttribute("data-waplus-showing", "translated");
    } else {
      textEl.classList.remove("waplus-hidden-orig");
      transSpan.hidden = true;
    }

    msgRoot.querySelectorAll(".waplus-translate-wrap, .waplus-translate-card").forEach((el) => el.remove());
  }

  function toggleMessageLanguage(msgRoot) {
    if (!msgRoot) return false;
    const textEl = msgRoot.querySelector("[data-waplus-orig-text]");
    const transSpan = msgRoot.querySelector(".waplus-translated-inline");
    if (!textEl || !transSpan) return false;

    const currentMode = textEl.getAttribute("data-waplus-showing") || "translated";
    if (currentMode === "translated") {
      textEl.classList.remove("waplus-hidden-orig");
      transSpan.hidden = true;
      textEl.setAttribute("data-waplus-showing", "original");
    } else {
      textEl.classList.add("waplus-hidden-orig");
      transSpan.hidden = false;
      textEl.setAttribute("data-waplus-showing", "translated");
    }
    return true;
  }

  function isMessageContextMenu(menuEl) {
    if (!menuEl) return false;
    const items = Array.from(menuEl.querySelectorAll('[role="menuitem"]'));
    if (items.length < 2) return false;
    return items.some((el) => {
      const txt = (el.innerText || el.textContent || "").trim().toLowerCase();
      return (
        txt === "reply" ||
        txt === "responder" ||
        txt === "copy" ||
        txt === "copiar" ||
        txt === "forward" ||
        txt === "reenviar" ||
        txt === "delete" ||
        txt === "eliminar"
      );
    });
  }

  function injectContextMenuToggle(menuEl, msgRoot) {
    if (!menuEl || !msgRoot) return;
    if (!isMessageContextMenu(menuEl)) return;
    if (menuEl.querySelector(".waplus-menu-toggle")) return;

    const textEl = msgRoot.querySelector("[data-waplus-orig-text]");
    if (!textEl) return;

    const currentMode = textEl.getAttribute("data-waplus-showing") || "translated";
    const langLabel = textEl.getAttribute("data-waplus-source-lang") || "ORIGINAL";

    const menuItems = Array.from(menuEl.querySelectorAll('[role="menuitem"]'));
    const deleteItem = menuItems.find((el) => {
      const txt = (el.innerText || el.textContent || "").trim().toLowerCase();
      return txt === "eliminar" || txt === "delete";
    });
    const anchorItem = deleteItem || menuItems[menuItems.length - 1] || null;
    const listContainer =
      (anchorItem && anchorItem.parentElement) ||
      menuEl.querySelector("ul") ||
      menuEl;

    const item = document.createElement(listContainer.tagName === "UL" ? "li" : "div");
    item.className = "waplus-menu-toggle";
    item.setAttribute("role", "menuitem");
    item.tabIndex = 0;

    const icon = document.createElement("span");
    icon.className = "waplus-menu-icon";
    icon.textContent = "⇄";

    const label = document.createElement("span");
    label.textContent =
      currentMode === "translated"
        ? `Ver original (${langLabel})`
        : "Ver traducción (EN)";

    item.appendChild(icon);
    item.appendChild(label);

    item.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault();
      toggleMessageLanguage(msgRoot);
      const escapeEvent = new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        keyCode: 27,
        which: 27,
        bubbles: true
      });
      document.dispatchEvent(escapeEvent);
    });

    if (deleteItem && deleteItem.parentElement === listContainer) {
      listContainer.insertBefore(item, deleteItem);
    } else {
      listContainer.appendChild(item);
    }
  }

  function restorePreviewInRow(row) {
    if (!row) return;
    row.querySelectorAll("[data-waplus-preview-orig]").forEach((el) => {
      el.classList.remove("waplus-hidden-orig");
      el.removeAttribute("data-waplus-preview-orig");
    });
    row.querySelectorAll(".waplus-preview-translated").forEach((el) => el.remove());
  }

  function getSidebarPreviewElements() {
    const side = document.querySelector("#pane-side");
    if (!side) return [];

    const rows = Array.from(side.querySelectorAll('[role="listitem"], [role="row"]'));
    const results = [];

    for (const row of rows) {
      // Si el último mensaje ahora es propio (tiene check ✓ / ✓✓), restaurar la vista previa original
      const isOutgoingRow = Boolean(
        row.querySelector(
          '[data-testid="msg-check"], [data-testid="msg-dblcheck"], [data-icon="status-check"], [data-icon="status-dblcheck"], [data-icon="msg-check"], [data-icon="msg-dblcheck"], [data-icon="msg-time"], [data-icon="msg-dblcheck-ack"]'
        )
      );
      if (isOutgoingRow) {
        restorePreviewInRow(row);
        continue;
      }

      // Buscar el span de vista previa (suele estar dentro del segundo gridcell / última línea con title)
      const candidates = Array.from(
        row.querySelectorAll('[data-testid="last-msg-status"] ~ span[title], span[dir="ltr"][title], span[dir="ltr"]')
      ).filter((el) => {
        if (el.closest("header")) return false;
        if (el.classList.contains("waplus-preview-translated")) return false;
        // Evita el nombre del chat, contadores no leídos ("12", "99+") y horas/fechas
        const txt = (el.textContent || "").trim();
        if (!txt || txt.length < 2) return false;
        if (!/\p{L}/u.test(txt)) return false;
        if (/^\d{1,2}:\d{2}(\s*[ap]\.?\s*m\.?)?$/i.test(txt)) return false;
        if (/^(ayer|yesterday|hoy|today|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)$/i.test(txt)) return false;
        // Evita el nodo del título del chat (primer span con title dentro de la celda superior)
        const isFirstTitle = el.closest('[data-testid="cell-frame-title"]') !== null;
        if (isFirstTitle) return false;
        return true;
      });

      if (candidates.length === 0) continue;

      // Tomamos el span contenedor más externo (evita quedarse solo con una mención @usuario o fragmento anidado)
      const targetEl = pickOutermostCandidate(candidates);
      if (!targetEl) continue;
      const liveText = readNodeTextWithEmojis(targetEl) || (targetEl.getAttribute("title") || "").trim();
      if (!liveText || liveText.length < 2) continue;

      const prevOrig = targetEl.getAttribute("data-waplus-preview-orig");
      if (prevOrig !== null && prevOrig !== liveText) {
        // React reutilizó el mismo <span> para un mensaje nuevo (enviado o recibido): limpia la traducción vieja
        restorePreviewInRow(row);
      }

      results.push({ el: targetEl, text: liveText });
    }

    return results;
  }

  function markPendingTranslation(node) {
    const el = getMainTextElement(node);
    if (!el) return null;
    if (!el.getAttribute("data-waplus-orig-text")) {
      el.classList.add("waplus-translating-pending");
      setTimeout(() => {
        el.classList.remove("waplus-translating-pending");
      }, 3500);
    }
    return el;
  }

  function clearPendingTranslation(node) {
    const el = node?.classList?.contains("waplus-translating-pending")
      ? node
      : getMainTextElement(node);
    if (el) {
      el.classList.remove("waplus-translating-pending");
    }
  }

  function getQuotedTextElements() {
    const main = document.querySelector("#main");
    if (!main) return [];

    const quotedBlocks = Array.from(
      main.querySelectorAll('[data-testid="quoted-message"], [aria-label*="citado" i], [aria-label*="quoted" i]')
    );
    const results = [];

    for (const block of quotedBlocks) {
      const candidates = Array.from(
        block.querySelectorAll('span.selectable-text, [data-testid="quoted-message-text"], span[dir="auto"]')
      ).filter((el) => {
        if (el.classList.contains("waplus-translated-inline") || el.classList.contains("waplus-preview-translated")) {
          return false;
        }
        // Evita el nombre del autor de la cita ("You", "Tú", nombre de contacto)
        if (el.closest('[data-testid="quoted-message-header"]')) return false;
        const txt = (el.getAttribute("data-waplus-preview-orig") || el.innerText || el.textContent || "").trim();
        if (!txt || txt.length < 2) return false;
        if (/^(you|t[uú])$/i.test(txt)) return false;
        return true;
      });

      if (candidates.length === 0) continue;
      // Tomamos el span contenedor más externo dentro de la cita
      const targetEl = pickOutermostCandidate(candidates);
      if (!targetEl) continue;
      const original = targetEl.getAttribute("data-waplus-preview-orig");
      const text = (original !== null ? original : readNodeTextWithEmojis(targetEl)).trim();
      if (!text || text.length < 2) continue;

      results.push({ el: targetEl, text });
    }

    return results;
  }

  function applyPreviewTranslation(el, originalText, translatedText) {
    if (!el || !translatedText || !el.parentElement) return;
    // Evita aplicar una traducción vieja si mientras tanto llegó un mensaje nuevo (enviado o recibido)
    const currentLive = readNodeTextWithEmojis(el) || (el.getAttribute("title") || "").trim();
    if (currentLive && currentLive !== originalText) {
      restorePreviewInRow(el.closest('[role="listitem"], [role="row"]') || el.parentElement);
      return;
    }
    el.classList.remove("waplus-translating-pending");
    if (el.getAttribute("data-waplus-preview-orig") === null) {
      el.setAttribute("data-waplus-preview-orig", originalText);
    }

    const parent = el.parentElement;
    let transSpan = parent.querySelector(".waplus-preview-translated");
    if (!transSpan) {
      transSpan = document.createElement("span");
      transSpan.className = "waplus-preview-translated";
      transSpan.setAttribute("dir", "auto");
      el.insertAdjacentElement("afterend", transSpan);
    }
    if (transSpan.textContent !== translatedText) {
      transSpan.textContent = translatedText;
      transSpan.setAttribute("title", translatedText);
    }
    el.classList.add("waplus-hidden-orig");
  }

  function restorePreviewTranslations() {
    document.querySelectorAll("[data-waplus-preview-orig]").forEach((el) => {
      el.classList.remove("waplus-hidden-orig");
      el.removeAttribute("data-waplus-preview-orig");
    });
    document.querySelectorAll(".waplus-preview-translated").forEach((el) => el.remove());
  }

  function removeTranslationCards() {
    document.querySelectorAll(".waplus-translating-pending").forEach((el) => {
      el.classList.remove("waplus-translating-pending");
    });
    document.querySelectorAll("[data-waplus-orig-text]").forEach((el) => {
      el.classList.remove("waplus-hidden-orig");
      el.removeAttribute("data-waplus-orig-text");
      el.removeAttribute("data-waplus-trans-text");
      el.removeAttribute("data-waplus-source-lang");
      el.removeAttribute("data-waplus-showing");
    });
    document.querySelectorAll(".waplus-translated-inline, .waplus-translate-wrap, .waplus-translate-card, .waplus-menu-toggle").forEach((el) => el.remove());
    restorePreviewTranslations();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function waitForElement(selectorFn, timeoutMs = 4500, intervalMs = 150) {
    return new Promise((resolve) => {
      const start = Date.now();
      const check = () => {
        const el = selectorFn();
        if (el) return resolve(el);
        if (Date.now() - start >= timeoutMs) return resolve(null);
        setTimeout(check, intervalMs);
      };
      check();
    });
  }

  function setEditableText(el, text) {
    el.focus();
    try {
      document.execCommand("selectAll", false, null);
      document.execCommand("insertText", false, text);
    } catch {
      el.textContent = text;
    }
    el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  }

  function findStatusNavButton() {
    return (
      document.querySelector('[aria-label="Estados"], [aria-label="Status"]') ||
      document.querySelector('[data-testid="status-v3-unread"], [data-testid="status-v3"]') ||
      document.querySelector('button[aria-label*="Estado" i], button[aria-label*="Status" i]') ||
      document.querySelector('[data-icon="status-outline"], [data-icon="status-filled"]')?.closest("button, [role='button']")
    );
  }

  function findNewStatusButton() {
    return (
      document.querySelector('[aria-label="Nuevo estado"], [aria-label="New status"], [aria-label="Añadir estado"], [aria-label="Add status"]') ||
      document.querySelector('[data-testid="status-v3-add"]') ||
      document.querySelector('button[aria-label*="estado" i], button[aria-label*="status" i]')
    );
  }

  function findTextStatusOption() {
    const items = Array.from(document.querySelectorAll('[role="menuitem"], [role="button"], button, li'));
    return items.find((el) => {
      const label = (el.getAttribute("aria-label") || el.innerText || el.textContent || "").trim();
      return /^(texto|text)$/i.test(label) || /estado de texto|text status/i.test(label);
    }) || null;
  }

  function findStatusComposerInput() {
    const candidates = Array.from(document.querySelectorAll('[contenteditable="true"]'));
    return (
      candidates.find((el) => {
        const label = (el.getAttribute("aria-label") || el.getAttribute("data-placeholder") || "").toLowerCase();
        return label.includes("estado") || label.includes("status") || label.includes("escribe") || label.includes("type");
      }) ||
      candidates.find((el) => !el.closest("#main footer")) ||
      null
    );
  }

  function findImageStatusOption() {
    const items = Array.from(document.querySelectorAll('[role="menuitem"], [role="button"], button, li'));
    return items.find((el) => {
      const label = (el.getAttribute("aria-label") || el.innerText || el.textContent || "").trim();
      return /fotos y videos|fotos|photos|images|imagen/i.test(label);
    }) || null;
  }

  function findImageFileInput() {
    const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
    return (
      inputs.find((el) => (el.getAttribute("accept") || "").includes("image")) ||
      inputs[0] ||
      null
    );
  }

  function dataUrlToFile(dataUrl, fileName, mimeType) {
    const parts = dataUrl.split(",");
    const header = parts[0] || "";
    const base64 = parts[1] || "";
    const matchedMime = header.match(/data:([^;]+);/);
    const finalMime = mimeType || (matchedMime ? matchedMime[1] : "image/jpeg");
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], fileName || "estado.jpg", { type: finalMime });
  }

  function findStatusCaptionInput() {
    const candidates = Array.from(document.querySelectorAll('[contenteditable="true"]'));
    return (
      candidates.find((el) => {
        const label = (el.getAttribute("aria-label") || el.getAttribute("data-placeholder") || "").toLowerCase();
        return (
          label.includes("comentario") ||
          label.includes("caption") ||
          label.includes("mensaje") ||
          label.includes("estado") ||
          label.includes("status") ||
          label.includes("escribe")
        );
      }) ||
      candidates.find((el) => !el.closest("#main footer")) ||
      null
    );
  }

  function findStatusSendButton() {
    return (
      document.querySelector('[data-testid="send"], [aria-label="Enviar"], [aria-label="Send"]') ||
      document.querySelector('[data-icon="send"]')?.closest("button, [role='button']")
    );
  }

  async function publishImageStatus(image, captionText = "", autoSend = false) {
    // 1. Abrir pestaña de Estados
    const statusNav = findStatusNavButton();
    if (statusNav) {
      statusNav.click();
      await sleep(500);
    }

    // 2. Intentar abrir menú de Nuevo estado
    const addBtn = await waitForElement(findNewStatusButton, 2000);
    if (addBtn && addBtn !== statusNav) {
      addBtn.click();
      await sleep(400);
    }

    // 3. Buscar input de archivo (puede existir ya en el DOM o aparecer al abrir el menú)
    let fileInput = findImageFileInput();
    if (!fileInput) {
      const photoOpt = await waitForElement(findImageStatusOption, 1600);
      if (photoOpt) {
        // Evitar abrir el diálogo nativo del SO si no hace falta: buscamos el input antes/después
        fileInput = findImageFileInput();
        if (!fileInput) {
          photoOpt.click();
          await sleep(400);
          fileInput = await waitForElement(findImageFileInput, 2000);
        }
      }
    }

    if (!fileInput) {
      return {
        ok: false,
        error: "WhatsApp Web no expuso un input de imagen en el flujo de estados. Ábrelo manualmente e inténtalo de nuevo."
      };
    }

    // 4. Inyectar archivo vía DataTransfer
    try {
      const file = dataUrlToFile(image.dataUrl, image.fileName, image.mimeType);
      const dt = new DataTransfer();
      dt.items.add(file);
      fileInput.files = dt.files;
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
      fileInput.dispatchEvent(new Event("input", { bubbles: true }));
    } catch {
      return {
        ok: false,
        error: "El navegador bloqueó la asignación automática de la imagen."
      };
    }

    // 5. Esperar vista previa y agregar texto opcional (caption)
    await sleep(900);
    const cleanCaption = String(captionText || "").trim();
    if (cleanCaption) {
      const captionInput = await waitForElement(findStatusCaptionInput, 3500);
      if (captionInput) {
        setEditableText(captionInput, cleanCaption);
        await sleep(300);
      }
    }

    if (!autoSend) {
      return {
        ok: true,
        sent: false,
        note: "Imagen cargada en el compositor de estado. Revísala y pulsa enviar."
      };
    }

    const sendBtn = await waitForElement(findStatusSendButton, 3000);
    if (!sendBtn) {
      return {
        ok: true,
        sent: false,
        note: "Imagen cargada, pero no se encontró el botón Enviar. Pulsa enviar manualmente."
      };
    }

    sendBtn.click();
    await sleep(500);
    return { ok: true, sent: true, note: "Estado con imagen enviado." };
  }

  async function publishStatus(payload) {
    const { text = "", autoSend = false, image = null } = payload || {};
    if (image && image.dataUrl) {
      return publishImageStatus(image, text, autoSend);
    }
    return publishTextStatus(text, autoSend);
  }

  async function publishTextStatus(text, autoSend = false) {
    const cleanText = String(text || "").trim();
    if (!cleanText) return { ok: false, error: "Texto vacío." };

    // 1. Abrir pestaña de Estados si está disponible
    const statusNav = findStatusNavButton();
    if (statusNav) {
      statusNav.click();
      await sleep(500);
    }

    // 2. Intentar abrir el botón de nuevo estado (si la UI lo muestra)
    const addBtn = await waitForElement(findNewStatusButton, 2000);
    if (addBtn && addBtn !== statusNav) {
      addBtn.click();
      await sleep(400);
    }

    // 3. Elegir opción "Texto" si aparece un menú desplegable
    const textOpt = await waitForElement(findTextStatusOption, 1800);
    if (textOpt) {
      textOpt.click();
      await sleep(400);
    }

    // 4. Localizar editor de texto de estado
    const composer = await waitForElement(findStatusComposerInput, 3500);
    if (!composer) {
      try {
        await navigator.clipboard.writeText(cleanText);
      } catch {
        // Ignora si el navegador bloquea clipboard sin gesto directo
      }
      return {
        ok: false,
        error: "WhatsApp Web cambió el selector del editor de estados. Se copió el texto al portapapeles si estaba permitido."
      };
    }

    setEditableText(composer, cleanText);
    await sleep(300);

    if (!autoSend) {
      return {
        ok: true,
        sent: false,
        note: "Texto listo en el compositor. Revisa y pulsa enviar."
      };
    }

    const sendBtn = await waitForElement(findStatusSendButton, 2000);
    if (!sendBtn) {
      return {
        ok: true,
        sent: false,
        note: "Texto insertado, pero no se encontró el botón Enviar. Pulsa enviar manualmente."
      };
    }

    sendBtn.click();
    await sleep(400);
    return { ok: true, sent: true, note: "Estado enviado." };
  }

  function insertQuickReplyIntoChat(text) {
    const cleanText = String(text || "").trim();
    if (!cleanText) return { ok: false, error: "Plantilla vacía." };

    const input = document.querySelector('#main footer [contenteditable="true"]');
    if (!input) {
      return { ok: false, error: "Abre primero un chat en WhatsApp Web." };
    }

    setEditableText(input, cleanText);
    return { ok: true };
  }

  window.WAAdapter = {
    getMainContainer,
    getActiveChatName,
    getMessageNodes,
    extractMessageData,
    injectDeletedBanner,
    injectEditedBanner,
    isEditedMessageNode,
    removeDeletedBanner,
    injectViewOnceNotice,
    removeViewOnceNotices,
    getSidebarPreviewElements,
    getQuotedTextElements,
    applyPreviewTranslation,
    restorePreviewTranslations,
    renderTranslationCard,
    markPendingTranslation,
    clearPendingTranslation,
    toggleMessageLanguage,
    injectContextMenuToggle,
    removeTranslationCards,
    publishTextStatus,
    publishImageStatus,
    publishStatus,
    insertQuickReplyIntoChat
  };
})();
