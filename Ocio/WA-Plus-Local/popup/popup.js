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

  const STATUS_KEY = "scheduledStatuses";
  const REPLIES_KEY = "quickReplies";

  let clearArmed = false;
  let clearTimer = null;

  const statusBadge = document.getElementById("statusBadge");
  const statCaptured = document.getElementById("statCaptured");
  const statDeleted = document.getElementById("statDeleted");
  const statViewOnce = document.getElementById("statViewOnce");
  const btnRefresh = document.getElementById("btnRefresh");
  const btnClear = document.getElementById("btnClear");
  const feedback = document.getElementById("feedback");

  const statusForm = document.getElementById("statusForm");
  const statusText = document.getElementById("statusText");
  const statusImage = document.getElementById("statusImage");
  const statusImageLabel = document.getElementById("statusImageLabel");
  const statusImagePreviewBox = document.getElementById("statusImagePreviewBox");
  const statusImagePreviewSlot = document.getElementById("statusImagePreviewSlot");
  const btnRemoveImage = document.getElementById("btnRemoveImage");
  const statusDateTime = document.getElementById("statusDateTime");
  const statusAutoSend = document.getElementById("statusAutoSend");
  const statusList = document.getElementById("statusList");
  const statusCount = document.getElementById("statusCount");

  let selectedImage = null;

  const directChatForm = document.getElementById("directChatForm");
  const directPhone = document.getElementById("directPhone");
  const directMsg = document.getElementById("directMsg");

  const geminiForm = document.getElementById("geminiForm");
  const geminiApiKey = document.getElementById("geminiApiKey");
  const geminiModel = document.getElementById("geminiModel");
  const geminiKeyBadge = document.getElementById("geminiKeyBadge");
  const btnToggleKey = document.getElementById("btnToggleKey");
  const btnTestGeminiKey = document.getElementById("btnTestGeminiKey");
  const btnClearGeminiKey = document.getElementById("btnClearGeminiKey");
  const geminiErrorNote = document.getElementById("geminiErrorNote");

  const replyForm = document.getElementById("replyForm");
  const replyTitle = document.getElementById("replyTitle");
  const replyText = document.getElementById("replyText");
  const replyList = document.getElementById("replyList");

  function setFeedback(text) {
    feedback.textContent = text;
    if (text) {
      setTimeout(() => {
        if (feedback.textContent === text) feedback.textContent = "";
      }, 2800);
    }
  }

  function toLocalInputValue(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatDateTime(ms) {
    try {
      return new Date(ms).toLocaleString("es-CO", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return "";
    }
  }

  function initTabs() {
    const buttons = document.querySelectorAll(".tab-btn");
    const panels = document.querySelectorAll(".tab-panel");

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        buttons.forEach((b) => b.classList.toggle("active", b === btn));
        panels.forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
      });
    });
  }

  async function getActiveWhatsAppTab() {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (tab && tab.url && tab.url.startsWith("https://web.whatsapp.com/")) {
      return tab;
    }
    return null;
  }

  async function sendToWA(message) {
    const tab = await getActiveWhatsAppTab();
    if (!tab) return null;
    try {
      return await chrome.tabs.sendMessage(tab.id, message);
    } catch {
      return null;
    }
  }

  /* ---------- Tab Panel ---------- */

  async function refreshStatus() {
    const tab = await getActiveWhatsAppTab();
    if (!tab) {
      statusBadge.textContent = "Sin pestaña WA";
      statusBadge.className = "badge badge-off";
      return;
    }

    const res = await sendToWA({ type: "GET_STATS" });
    if (!res || !res.ok) {
      statusBadge.textContent = "Recargar pestaña";
      statusBadge.className = "badge badge-off";
      return;
    }

    statusBadge.textContent = "Activo";
    statusBadge.className = "badge badge-on";
    statCaptured.textContent = String(res.stats.totalCaptured || 0);
    statDeleted.textContent = String((res.stats.deletedRecovered || 0) + (res.stats.editedCaptured || 0));
    statViewOnce.textContent = String(res.stats.viewOnceSeen || 0);
  }

  async function initSettings() {
    const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
    document.querySelectorAll("input[data-setting]").forEach((input) => {
      const key = input.dataset.setting;
      input.checked = Boolean(stored[key]);
      input.addEventListener("change", async () => {
        await chrome.storage.local.set({ [key]: input.checked });
        setFeedback("Configuración guardada");
      });
    });
  }

  /* ---------- Tab Estados ---------- */

  function labelForStatusState(state) {
    switch (state) {
      case "pending":
        return "Programado";
      case "publishing":
        return "Publicando…";
      case "sent":
        return "Enviado";
      case "prepared":
        return "Preparado";
      case "failed":
        return "Pendiente / Error";
      default:
        return state || "Programado";
    }
  }

  function clearSelectedImage() {
    selectedImage = null;
    statusImage.value = "";
    statusImageLabel.textContent = "Seleccionar imagen…";
    statusImagePreviewSlot.innerHTML = "";
    statusImagePreviewBox.classList.add("hidden");
  }

  function compressImageFile(file, maxSide = 1280, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Formato de imagen no válido."));
        img.onload = () => {
          const ratio = Math.min(1, maxSide / Math.max(img.width, img.height));
          const width = Math.max(1, Math.round(img.width * ratio));
          const height = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
          const dataUrl =
            mimeType === "image/png"
              ? canvas.toDataURL("image/png")
              : canvas.toDataURL("image/jpeg", quality);
          resolve({
            dataUrl,
            mimeType,
            fileName: file.name || (mimeType === "image/png" ? "estado.png" : "estado.jpg")
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  statusImage.addEventListener("change", async () => {
    const file = statusImage.files && statusImage.files[0];
    if (!file) {
      clearSelectedImage();
      return;
    }
    try {
      const compressed = await compressImageFile(file);
      selectedImage = compressed;
      statusImageLabel.textContent = compressed.fileName;
      statusImagePreviewSlot.innerHTML = "";
      const previewImg = document.createElement("img");
      previewImg.src = compressed.dataUrl;
      previewImg.alt = compressed.fileName || "Vista previa del estado";
      statusImagePreviewSlot.appendChild(previewImg);
      statusImagePreviewBox.classList.remove("hidden");
    } catch (err) {
      clearSelectedImage();
      setFeedback(err.message || "Error al cargar la imagen");
    }
  });

  btnRemoveImage.addEventListener("click", () => {
    clearSelectedImage();
  });

  async function renderScheduledStatuses() {
    const data = await chrome.storage.local.get({ [STATUS_KEY]: [] });
    const list = Array.isArray(data[STATUS_KEY]) ? data[STATUS_KEY] : [];
    statusCount.textContent = String(list.length);
    statusList.innerHTML = "";

    if (list.length === 0) {
      statusList.innerHTML = '<p class="empty">No hay estados programados.</p>';
      return;
    }

    for (const item of list) {
      const card = document.createElement("div");
      card.className = "queue-item";

      const meta = document.createElement("div");
      meta.className = "item-meta";

      const dateSpan = document.createElement("span");
      dateSpan.textContent = formatDateTime(item.scheduledAt);

      const pill = document.createElement("span");
      pill.className = `state-pill state-${item.status || "pending"}`;
      pill.textContent = labelForStatusState(item.status);

      meta.appendChild(dateSpan);
      meta.appendChild(pill);
      card.appendChild(meta);

      if (item.hasImage && window.WAStatusMediaDB) {
        const media = await window.WAStatusMediaDB.getMedia(item.id).catch(() => null);
        if (media && media.dataUrl) {
          const thumb = document.createElement("img");
          thumb.className = "queue-thumb";
          thumb.src = media.dataUrl;
          thumb.alt = item.imageName || "Imagen de estado";
          card.appendChild(thumb);
        }
      }

      if (item.text) {
        const body = document.createElement("div");
        body.className = "item-text";
        body.textContent = item.text;
        card.appendChild(body);
      } else if (item.hasImage) {
        const note = document.createElement("div");
        note.className = "item-note";
        note.textContent = item.imageName || "Imagen sin texto";
        card.appendChild(note);
      }

      if (item.lastError) {
        const note = document.createElement("div");
        note.className = "item-note";
        note.textContent = item.lastError;
        card.appendChild(note);
      }

      const actions = document.createElement("div");
      actions.className = "item-actions";

      const runBtn = document.createElement("button");
      runBtn.type = "button";
      runBtn.className = "mini-btn";
      runBtn.textContent = "Probar ahora";
      runBtn.addEventListener("click", async () => {
        runBtn.disabled = true;
        const res = await chrome.runtime.sendMessage({ type: "RUN_STATUS_NOW", id: item.id });
        setFeedback(res?.ok ? (res.sent ? "Estado enviado" : "Estado preparado en WA") : (res?.error || "Error"));
        await renderScheduledStatuses();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-btn mini-btn-danger";
      delBtn.textContent = "Eliminar";
      delBtn.addEventListener("click", async () => {
        await chrome.runtime.sendMessage({ type: "CANCEL_STATUS", id: item.id });
        setFeedback("Estado eliminado");
        await renderScheduledStatuses();
      });

      actions.appendChild(runBtn);
      actions.appendChild(delBtn);
      card.appendChild(actions);

      statusList.appendChild(card);
    }
  }

  statusForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = statusText.value.trim();
    const dtValue = statusDateTime.value;
    if (!text && !selectedImage) {
      setFeedback("Escribe un texto o selecciona una imagen");
      return;
    }
    const scheduledAt = new Date(dtValue).getTime();
    if (!Number.isFinite(scheduledAt) || scheduledAt <= Date.now()) {
      setFeedback("Elige una fecha y hora futura");
      return;
    }

    const res = await chrome.runtime.sendMessage({
      type: "SCHEDULE_STATUS",
      payload: {
        text,
        scheduledAt,
        autoSend: statusAutoSend.checked,
        image: selectedImage
      }
    });

    if (res && res.ok) {
      statusText.value = "";
      clearSelectedImage();
      statusDateTime.value = toLocalInputValue(Date.now() + 30 * 60 * 1000);
      setFeedback("Estado programado");
      await renderScheduledStatuses();
    } else {
      setFeedback(res?.error || "No se pudo programar");
    }
  });

  /* ---------- Tab Extras ---------- */

  async function initGeminiSettings() {
    const stored = await chrome.storage.local.get({
      geminiApiKey: "",
      geminiModel: "gemini-3.5-flash-lite",
      lastTranslateError: ""
    });
    const model = stored.geminiModel === "gemini-2.5-flash-lite"
      ? "gemini-3.5-flash-lite"
      : (stored.geminiModel || "gemini-3.5-flash-lite");
    geminiApiKey.value = stored.geminiApiKey || "";
    geminiModel.value = model;
    if (model !== stored.geminiModel) {
      await chrome.storage.local.set({ geminiModel: model });
    }
    updateGeminiBadge(Boolean(stored.geminiApiKey));
    geminiErrorNote.textContent = stored.lastTranslateError
      ? `Último error: ${stored.lastTranslateError}`
      : "";
  }

  function updateGeminiBadge(hasKey) {
    geminiKeyBadge.textContent = hasKey ? "Configurada" : "Sin clave";
    geminiKeyBadge.className = hasKey ? "state-pill state-pending" : "state-pill";
  }

  btnToggleKey.addEventListener("click", () => {
    const isPassword = geminiApiKey.type === "password";
    geminiApiKey.type = isPassword ? "text" : "password";
    btnToggleKey.textContent = isPassword ? "Ocultar" : "Ver";
  });

  geminiForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const key = geminiApiKey.value.trim();
    const model = geminiModel.value;
    await chrome.storage.local.set({
      geminiApiKey: key,
      geminiModel: model,
      lastTranslateError: ""
    });
    geminiErrorNote.textContent = "";
    updateGeminiBadge(Boolean(key));
    if (key) {
      await sendToWA({ type: "RESCAN" });
    }
    setFeedback(key ? "API Key de Gemini guardada" : "Clave vacía");
  });

  btnTestGeminiKey.addEventListener("click", async () => {
    const key = geminiApiKey.value.trim();
    const model = geminiModel.value;
    await chrome.storage.local.set({
      geminiApiKey: key,
      geminiModel: model,
      lastTranslateError: ""
    });
    updateGeminiBadge(Boolean(key));
    if (!key) {
      geminiErrorNote.textContent = "Primero pega tu API Key.";
      return;
    }
    btnTestGeminiKey.disabled = true;
    geminiErrorNote.textContent = "Probando conexión con Gemini…";
    try {
      const res = await chrome.runtime.sendMessage({ type: "TEST_GEMINI_KEY" });
      if (res && res.ok) {
        geminiErrorNote.textContent = `OK → "${res.translated}"`;
        setFeedback("Gemini funciona correctamente");
      } else {
        geminiErrorNote.textContent = `Error: ${res?.error || "Sin respuesta"}`;
        setFeedback("Revisa el error en Extras");
      }
    } finally {
      btnTestGeminiKey.disabled = false;
    }
  });

  btnClearGeminiKey.addEventListener("click", async () => {
    geminiApiKey.value = "";
    geminiErrorNote.textContent = "";
    await chrome.storage.local.set({ geminiApiKey: "", lastTranslateError: "" });
    updateGeminiBadge(false);
    setFeedback("API Key eliminada");
  });

  directChatForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const phone = directPhone.value.replace(/\D/g, "");
    if (phone.length < 7) {
      setFeedback("Ingresa un número válido con código de país");
      return;
    }
    const params = new URLSearchParams({ phone });
    const msg = directMsg.value.trim();
    if (msg) params.set("text", msg);

    const url = `https://web.whatsapp.com/send?${params.toString()}`;
    const waTab = await getActiveWhatsAppTab();
    if (waTab) {
      await chrome.tabs.update(waTab.id, { url });
    } else {
      await chrome.tabs.create({ url });
    }
    setFeedback("Abriendo chat directo…");
  });

  async function getQuickReplies() {
    const data = await chrome.storage.local.get({ [REPLIES_KEY]: [] });
    return Array.isArray(data[REPLIES_KEY]) ? data[REPLIES_KEY] : [];
  }

  async function renderQuickReplies() {
    const list = await getQuickReplies();
    replyList.innerHTML = "";

    if (list.length === 0) {
      replyList.innerHTML = '<p class="empty">Aún no tienes respuestas rápidas.</p>';
      return;
    }

    for (const item of list) {
      const card = document.createElement("div");
      card.className = "reply-item";

      const meta = document.createElement("div");
      meta.className = "item-meta";

      const title = document.createElement("strong");
      title.textContent = item.title;

      meta.appendChild(title);

      const text = document.createElement("div");
      text.className = "item-text";
      text.textContent = item.text;

      const actions = document.createElement("div");
      actions.className = "item-actions";

      const insertBtn = document.createElement("button");
      insertBtn.type = "button";
      insertBtn.className = "mini-btn";
      insertBtn.textContent = "Insertar en chat";
      insertBtn.addEventListener("click", async () => {
        const res = await sendToWA({ type: "INSERT_QUICK_REPLY", text: item.text });
        if (res && res.ok) {
          setFeedback("Insertado en el chat");
        } else {
          await navigator.clipboard.writeText(item.text).catch(() => {});
          setFeedback(res?.error || "Copiado al portapapeles");
        }
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-btn mini-btn-danger";
      delBtn.textContent = "Borrar";
      delBtn.addEventListener("click", async () => {
        const current = await getQuickReplies();
        const next = current.filter((r) => r.id !== item.id);
        await chrome.storage.local.set({ [REPLIES_KEY]: next });
        setFeedback("Plantilla borrada");
        await renderQuickReplies();
      });

      actions.appendChild(insertBtn);
      actions.appendChild(delBtn);

      card.appendChild(meta);
      card.appendChild(text);
      card.appendChild(actions);
      replyList.appendChild(card);
    }
  }

  replyForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = replyTitle.value.trim();
    const text = replyText.value.trim();
    if (!title || !text) return;

    const list = await getQuickReplies();
    list.unshift({
      id: "qr_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      title,
      text
    });
    await chrome.storage.local.set({ [REPLIES_KEY]: list });
    replyTitle.value = "";
    replyText.value = "";
    setFeedback("Plantilla guardada");
    await renderQuickReplies();
  });

  /* ---------- Actions Panel ---------- */

  btnRefresh.addEventListener("click", async () => {
    await sendToWA({ type: "RESCAN" });
    await refreshStatus();
    setFeedback("Actualizado");
  });

  btnClear.addEventListener("click", async () => {
    if (!clearArmed) {
      clearArmed = true;
      btnClear.textContent = "Confirmar borrado de caché";
      clearTimer = setTimeout(() => {
        clearArmed = false;
        btnClear.textContent = "Limpiar caché local";
      }, 4000);
      return;
    }

    clearTimeout(clearTimer);
    clearArmed = false;
    btnClear.textContent = "Limpiar caché local";

    const res = await sendToWA({ type: "CLEAR_DB" });
    if (res && res.ok) {
      await refreshStatus();
      setFeedback("Caché eliminada");
    } else {
      setFeedback("Abre WhatsApp Web para limpiar la caché");
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[STATUS_KEY]) {
      renderScheduledStatuses();
    }
  });

  // Inicialización
  initTabs();
  statusDateTime.value = toLocalInputValue(Date.now() + 30 * 60 * 1000);
  initSettings();
  initGeminiSettings();
  refreshStatus();
  renderScheduledStatuses();
  renderQuickReplies();
})();
