(() => {
  "use strict";

  const WHEEL_COLORS = [
    "#0066FF", // GMS Blue
    "#06B6D4", // Cyan
    "#10B981", // Emerald
    "#F59E0B", // Amber
    "#F43F5E", // Coral
    "#8B5CF6", // Violet
    "#14B8A6", // Teal
    "#F97316", // Orange
    "#4F46E5", // Indigo
    "#EC4899"  // Pink
  ];

  const SAMPLE_NAMES = [
    "Ana García",
    "Carlos López",
    "María Rodríguez",
    "Juan Martínez",
    "Laura Fernández",
    "Diego Sánchez",
    "Valentina Torres",
    "Andrés Ramírez",
    "Camila Morales",
    "Santiago Herrera"
  ];

  const HISTORY_STORAGE_KEY = "ruleta_gms_history_v1";
  const CURSOR_STORAGE_KEY = "ruleta_gms_cursor_v1";

  // State
  let allParticipants = []; // { id, number (1..N), name, color, wonRank: number | null, onWheel: boolean }
  let winnersRanking = [];  // { rank, number, name, color, isDiscard?: boolean }
  let winnersHistory = [];  // { drawNumber, rankLabel, modeLabel, number, name, date, time }
  let currentDrawNumber = 0;
  let drawMode = "ranking"; // "ranking" | "third" | "fifth"
  let targetWinners = 1;
  let currentRotation = 0;
  let isSpinning = false;
  let autoSpinTimer = null;
  let soundEnabled = true;
  let audioCtx = null;
  let lastSliceIndexUnderPointer = -1;
  let splashCursorInstance = null;
  let lastFocusedBeforeModal = null;
  let clearHistoryArmed = false;
  let clearHistoryTimer = null;

  // DOM
  const wheelCanvas = document.getElementById("wheelCanvas");
  const ctx = wheelCanvas.getContext("2d");
  const confettiCanvas = document.getElementById("confettiCanvas");
  const confettiCtx = confettiCanvas.getContext("2d");
  const wheelPointer = document.getElementById("wheelPointer");
  const wheelCenterBtn = document.getElementById("wheelCenterBtn");

  const btnSpin = document.getElementById("btnSpin");
  const btnSpinText = document.getElementById("btnSpinText");
  const btnResetDraw = document.getElementById("btnResetDraw");
  const btnPresentation = document.getElementById("btnPresentation");
  const btnFluidCursor = document.getElementById("btnFluidCursor");
  const btnSound = document.getElementById("btnSound");
  const iconSoundOn = document.getElementById("iconSoundOn");
  const iconSoundOff = document.getElementById("iconSoundOff");

  const pointerTicker = document.getElementById("pointerTicker");
  const tickerNum = document.getElementById("tickerNum");
  const tickerName = document.getElementById("tickerName");

  const drawStatusPill = document.getElementById("drawStatusPill");
  const rangePill = document.getElementById("rangePill");
  const roundIndicator = document.getElementById("roundIndicator");

  const winnerBanner = document.getElementById("winnerBanner");
  const winnerRankBadge = document.getElementById("winnerRankBadge");
  const winnerNumber = document.getElementById("winnerNumber");
  const winnerName = document.getElementById("winnerName");
  const winnerSub = document.getElementById("winnerSub");

  const modeTabs = document.querySelectorAll(".mode-tab");
  const rankingConfigWrap = document.getElementById("rankingConfigWrap");
  const thirdModeHint = document.getElementById("thirdModeHint");
  const rankingCardTitle = document.getElementById("rankingCardTitle");
  const rankingModalTitle = document.getElementById("rankingModalTitle");
  const winnerCountBtns = document.querySelectorAll(".winner-count-btn");
  const chkAutoSpin = document.getElementById("chkAutoSpin");
  const chkRemoveWinners = document.getElementById("chkRemoveWinners");

  const rankingList = document.getElementById("rankingList");
  const btnCopyRanking = document.getElementById("btnCopyRanking");
  const btnExpandRanking = document.getElementById("btnExpandRanking");
  const rankingModal = document.getElementById("rankingModal");
  const rankingModalList = document.getElementById("rankingModalList");
  const rankingModalSubtitle = document.getElementById("rankingModalSubtitle");
  const btnCloseRankingModal = document.getElementById("btnCloseRankingModal");
  const btnModalFinishDraw = document.getElementById("btnModalFinishDraw");
  const btnModalNextWinner = document.getElementById("btnModalNextWinner");
  const btnModalCopyRanking = document.getElementById("btnModalCopyRanking");
  const modalWinnerSpotlight = document.getElementById("modalWinnerSpotlight");
  const modalWinnerBadge = document.getElementById("modalWinnerBadge");
  const modalWinnerNumber = document.getElementById("modalWinnerNumber");
  const modalWinnerName = document.getElementById("modalWinnerName");

  const inputTabs = document.querySelectorAll(".input-tab");
  const panelPaste = document.getElementById("panelPaste");
  const panelImport = document.getElementById("panelImport");
  const namesTextarea = document.getElementById("namesTextarea");
  const fileDropzone = document.getElementById("fileDropzone");
  const fileInput = document.getElementById("fileInput");
  const chkSkipHeader = document.getElementById("chkSkipHeader");
  const duplicatesAlert = document.getElementById("duplicatesAlert");
  const duplicatesText = document.getElementById("duplicatesText");
  const btnDedupe = document.getElementById("btnDedupe");

  const participantCount = document.getElementById("participantCount");
  const totalLoadedNum = document.getElementById("totalLoadedNum");
  const remainingNum = document.getElementById("remainingNum");
  const participantsList = document.getElementById("participantsList");

  const btnRemoveWinners = document.getElementById("btnRemoveWinners");
  const btnHistory = document.getElementById("btnHistory");
  const historyCount = document.getElementById("historyCount");
  const historyModal = document.getElementById("historyModal");
  const historyModalList = document.getElementById("historyModalList");
  const historyModalSubtitle = document.getElementById("historyModalSubtitle");
  const btnCloseHistoryModal = document.getElementById("btnCloseHistoryModal");
  const btnCloseHistoryFooter = document.getElementById("btnCloseHistoryFooter");
  const btnCopyHistory = document.getElementById("btnCopyHistory");
  const btnExportHistoryCsv = document.getElementById("btnExportHistoryCsv");
  const btnClearHistory = document.getElementById("btnClearHistory");
  const btnSample = document.getElementById("btnSample");
  const btnShuffle = document.getElementById("btnShuffle");
  const btnClear = document.getElementById("btnClear");
  const toastEl = document.getElementById("toast");

  // ---------------------------------------------------------------------------
  // Cryptographically secure unbiased random integer in [0, max - 1]
  // ---------------------------------------------------------------------------
  function randomInt(max) {
    if (max <= 1) return 0;
    const uint32Max = 0x100000000;
    const limit = Math.floor(uint32Max / max) * max;
    const buf = new Uint32Array(1);
    let rand;
    do {
      window.crypto.getRandomValues(buf);
      rand = buf[0];
    } while (rand >= limit);
    return rand % max;
  }

  function randomFloat(min, max) {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    return min + (buf[0] / 0x100000000) * (max - min);
  }

  // ---------------------------------------------------------------------------
  // Web Audio API (tick & victory chime)
  // ---------------------------------------------------------------------------
  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTick() {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.035);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  function playWinChime() {
    const ac = ensureAudio();
    if (!ac) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const start = ac.currentTime + idx * 0.08;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  // ---------------------------------------------------------------------------
  // Toast notifications
  // ---------------------------------------------------------------------------
  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2600);
  }

  // ---------------------------------------------------------------------------
  // Parsing & Color Assignment
  // ---------------------------------------------------------------------------
  function parseNames(rawText) {
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let items = [];

    if (lines.length === 1 && /[,;]/.test(lines[0])) {
      items = lines[0].split(/[,;]/);
    } else {
      items = lines.map((line) => {
        // If CSV with multiple columns, take the first non-empty cell
        if (line.includes(",") || line.includes(";")) {
          const sep = line.includes(";") ? ";" : ",";
          const parts = line.split(sep).map((p) => p.replace(/^["']|["']$/g, "").trim());
          return parts.find(Boolean) || "";
        }
        return line.replace(/^["']|["']$/g, "").trim();
      });
    }

    let result = items.map((s) => s.trim()).filter(Boolean);
    if (chkSkipHeader.checked && result.length > 0) {
      result = result.slice(1);
    }
    return result;
  }

  function assignColors(items) {
    const total = items.length;
    return items.map((item, idx) => {
      let colorIdx = idx % WHEEL_COLORS.length;
      // Avoid last slice matching first slice when wrapping around
      if (idx === total - 1 && total > 1 && colorIdx === 0) {
        colorIdx = 1;
      }
      return {
        ...item,
        color: WHEEL_COLORS[colorIdx]
      };
    });
  }

  function loadParticipantsFromText(rawText, resetWinners = true) {
    cancelAutoSpin();
    const names = parseNames(rawText);

    const mapped = names.map((name, i) => ({
      id: `p-${i + 1}`,
      number: i + 1,
      name,
      wonRank: null,
      onWheel: true
    }));

    allParticipants = assignColors(mapped);

    if (resetWinners) {
      winnersRanking = [];
      winnerBanner.classList.add("hidden");
    }

    renderAll();
  }

  function getActivePool() {
    return allParticipants.filter((p) => p.wonRank === null);
  }

  function getWheelPool() {
    return allParticipants.filter((p) => p.onWheel);
  }

  // ---------------------------------------------------------------------------
  // Wheel Canvas Rendering
  // ---------------------------------------------------------------------------
  function resizeWheelCanvas() {
    const rect = wheelCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.max(300, Math.round(rect.width * dpr));
    if (wheelCanvas.width !== size || wheelCanvas.height !== size) {
      wheelCanvas.width = size;
      wheelCanvas.height = size;
    }
  }

  function drawWheel() {
    resizeWheelCanvas();
    const w = wheelCanvas.width;
    const h = wheelCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(cx, cy) - 4;

    ctx.clearRect(0, 0, w, h);

    const pool = getWheelPool();
    const count = pool.length;
    updatePointerTicker(getSliceIndexAtPointer(currentRotation, count), pool);

    if (count === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#e2e8f0";
      ctx.fill();
      ctx.fillStyle = "#64748b";
      ctx.font = `600 ${Math.round(w * 0.036)}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        allParticipants.length > 0 ? "Sorteo finalizado" : "Agrega participantes",
        cx,
        cy - radius * 0.42
      );
      return;
    }

    const sliceAngle = (Math.PI * 2) / count;
    const showFullNames = count <= 42;
    const fontSize = Math.max(
      10,
      Math.min(20, Math.round((w * 0.034) * (count > 16 ? 16 / count : 1) + (count <= 16 ? 2 : 5)))
    );

    for (let i = 0; i < count; i++) {
      const start = currentRotation + i * sliceAngle;
      const end = start + sliceAngle;
      const participant = pool[i];

      // Slice fill
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = participant.color;
      ctx.fill();

      // Crisp divider
      ctx.lineWidth = count > 80 ? 0.8 : 2;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.stroke();

      // Label
      if (count <= 120) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(start + sliceAngle / 2);

        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${fontSize}px Inter, sans-serif`;
        ctx.shadowColor = "rgba(15, 23, 42, 0.35)";
        ctx.shadowBlur = 3;

        const maxTextWidth = radius * 0.62;
        const label = showFullNames
          ? truncateText(ctx, `#${participant.number} ${participant.name}`, maxTextWidth)
          : `#${participant.number}`;

        ctx.fillText(label, radius - 16, 0);
        ctx.restore();
      }
    }
  }

  function truncateText(context, text, maxWidth) {
    if (context.measureText(text).width <= maxWidth) return text;
    let trimmed = text;
    while (trimmed.length > 3 && context.measureText(trimmed + "…").width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    return trimmed + "…";
  }

  // ---------------------------------------------------------------------------
  // Spin Physics & CSPRNG Winner Selection
  // ---------------------------------------------------------------------------
  function updatePointerTicker(sliceIdx, pool) {
    if (!pool || pool.length === 0 || sliceIdx < 0 || sliceIdx >= pool.length) {
      pointerTicker.classList.add("hidden");
      return;
    }
    const item = pool[sliceIdx];
    tickerNum.textContent = `#${item.number}`;
    tickerName.textContent = item.name;
    pointerTicker.classList.remove("hidden");
  }

  function getSliceIndexAtPointer(rotation, count) {
    if (count === 0) return -1;
    const twoPi = Math.PI * 2;
    const pointerAngle = -Math.PI / 2;
    const rel = (((pointerAngle - rotation) % twoPi) + twoPi) % twoPi;
    const sliceAngle = twoPi / count;
    return Math.floor(rel / sliceAngle) % count;
  }

  function triggerPointerTick() {
    wheelPointer.classList.add("tick");
    setTimeout(() => wheelPointer.classList.remove("tick"), 65);
    playTick();
  }

  function cancelAutoSpin() {
    if (autoSpinTimer) {
      clearTimeout(autoSpinTimer);
      autoSpinTimer = null;
    }
  }

  function isNthMode() {
    return drawMode === "third" || drawMode === "fifth";
  }

  function getNthTarget() {
    return drawMode === "fifth" ? 5 : 3;
  }

  function getRequiredSpins() {
    return isNthMode() ? getNthTarget() : targetWinners;
  }

  function spinWheel() {
    if (isSpinning) return;
    cancelAutoSpin();

    const activePool = getActivePool();
    const requiredSpins = getRequiredSpins();

    if (activePool.length === 0) {
      showToast("No hay participantes disponibles en la ruleta.");
      return;
    }

    if (isNthMode() && winnersRanking.length === 0 && activePool.length < requiredSpins) {
      showToast(`Se necesitan al menos ${requiredSpins} participantes para la modalidad Gana el ${requiredSpins}°.`);
      return;
    }

    if (winnersRanking.length >= requiredSpins) {
      showToast("El sorteo ya finalizó. Reinicia para realizar uno nuevo.");
      return;
    }

    // Increment draw counter on the first spin of a new draw
    if (winnersRanking.length === 0) {
      currentDrawNumber++;
    }

    // Remove previously drawn winners from the wheel when starting the next spin
    allParticipants.forEach((p) => {
      if (p.wonRank !== null) p.onWheel = false;
    });

    // When drawing multiple spins (2..5 or Gana el 3°), shuffle participants automatically on every spin
    if (requiredSpins > 1 && activePool.length > 1) {
      for (let i = allParticipants.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [allParticipants[i], allParticipants[j]] = [allParticipants[j], allParticipants[i]];
      }
      allParticipants = assignColors(allParticipants);
      namesTextarea.value = allParticipants.map((p) => p.name).join("\n");
      renderParticipantsList();
    }

    const pool = getWheelPool();

    ensureAudio();
    isSpinning = true;
    updateControlsState();

    // 100% random selection using CSPRNG across [0, pool.length - 1]
    const winningPoolIndex = randomInt(pool.length);
    const chosenWinner = pool[winningPoolIndex];

    const twoPi = Math.PI * 2;
    const sliceAngle = twoPi / pool.length;
    const safeOffsetInSlice = randomFloat(0.22, 0.78);
    const desiredFinalAngle = -Math.PI / 2 - (winningPoolIndex + safeOffsetInSlice) * sliceAngle;

    const currentNormalized = ((currentRotation % twoPi) + twoPi) % twoPi;
    const desiredNormalized = ((desiredFinalAngle % twoPi) + twoPi) % twoPi;
    const deltaToTarget = ((desiredNormalized - currentNormalized) % twoPi + twoPi) % twoPi;

    const extraSpins = 6 + randomInt(3); // 6 to 8 full spins
    const totalDelta = extraSpins * twoPi + deltaToTarget;
    const startRotation = currentRotation;
    const duration = 4400 + randomInt(700); // 4.4s - 5.1s
    const startTime = performance.now();

    lastSliceIndexUnderPointer = getSliceIndexAtPointer(currentRotation, pool.length);

    function easeOutQuart(t) {
      return 1 - Math.pow(1 - t, 4);
    }

    function step(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = easeOutQuart(progress);

      currentRotation = startRotation + totalDelta * eased;
      drawWheel();

      const currentSliceIdx = getSliceIndexAtPointer(currentRotation, pool.length);
      updatePointerTicker(currentSliceIdx, pool);
      if (currentSliceIdx !== lastSliceIndexUnderPointer) {
        lastSliceIndexUnderPointer = currentSliceIdx;
        triggerPointerTick();
      }

      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        currentRotation = (startRotation + totalDelta) % twoPi;
        isSpinning = false;
        handleWin(chosenWinner);
      }
    }

    requestAnimationFrame(step);
  }

  function handleWin(winner) {
    const rank = winnersRanking.length + 1;
    const requiredSpins = getRequiredSpins();
    const nthMode = isNthMode();
    const isDiscard = nthMode && rank < requiredSpins;

    const targetObj = allParticipants.find((p) => p.id === winner.id);
    if (targetObj) {
      targetObj.wonRank = rank;
    }

    winnersRanking.push({
      rank,
      number: winner.number,
      name: winner.name,
      color: winner.color,
      isDiscard
    });

    // Show banner
    winnerNumber.textContent = `#${winner.number}`;
    winnerName.textContent = winner.name;

    if (nthMode) {
      if (isDiscard) {
        winnerBanner.classList.add("discarded");
        winnerRankBadge.textContent = `Intento ${rank} de ${requiredSpins} — Descartado`;
        winnerSub.textContent = "No gana; queda fuera para el siguiente giro";
        playTick();
      } else {
        winnerBanner.classList.remove("discarded");
        winnerRankBadge.textContent = `¡GANADOR! (${requiredSpins}° seleccionado)`;
        winnerSub.textContent = `Ganador oficial al ${requiredSpins}° giro`;
        playWinChime();
        launchConfetti();
      }
    } else {
      winnerBanner.classList.remove("discarded");
      winnerRankBadge.textContent = `${rank}° Lugar`;
      winnerSub.textContent =
        winnersRanking.length >= requiredSpins
          ? "Sorteo de ranking completado"
          : `Posicionado en el ${rank}° puesto del ranking`;
      playWinChime();
      launchConfetti();
    }
    winnerBanner.classList.remove("hidden");

    if (!isDiscard) {
      const now = new Date();
      const nowDate = now.toLocaleDateString("es-ES");
      const nowTime = now.toLocaleTimeString("es-ES", {
        hour: "2-digit",
        minute: "2-digit"
      });
      const modeLabel = nthMode ? `Gana el ${requiredSpins}°` : "Ranking";
      const rankLabel = nthMode ? `Ganador (${requiredSpins}°)` : `${rank}° Lugar`;
      winnersHistory.push({
        drawNumber: currentDrawNumber,
        rankLabel,
        modeLabel,
        number: winner.number,
        name: winner.name,
        date: nowDate,
        time: nowTime
      });
      saveHistory();
      renderHistory();
    }

    if (chkRemoveWinners.checked && !isDiscard) {
      allParticipants = assignColors(allParticipants.filter((p) => p.id !== winner.id));
      namesTextarea.value = allParticipants.map((p) => p.name).join("\n");
      renderParticipantsList();
      renderRanking();
      updateControlsState();
    } else {
      renderAll();
    }

    // Auto-open enlarged winner modal when draw completes or in manual spin mode
    const isDrawComplete = winnersRanking.length >= requiredSpins || getActivePool().length === 0;
    if (!isDiscard && (isDrawComplete || !chkAutoSpin.checked)) {
      openRankingModal();
    }

    // Auto-continue if more spins are needed
    const remainingPool = getActivePool();
    if (
      winnersRanking.length < requiredSpins &&
      remainingPool.length > 0 &&
      chkAutoSpin.checked
    ) {
      const nextRank = winnersRanking.length + 1;
      drawStatusPill.textContent = nthMode
        ? `Preparando giro ${nextRank} de ${requiredSpins}…`
        : `Preparando ${nextRank}° lugar…`;
      autoSpinTimer = setTimeout(() => {
        spinWheel();
      }, 1650);
    }
  }

  // ---------------------------------------------------------------------------
  // Confetti & Fireworks Celebration
  // ---------------------------------------------------------------------------
  let confettiParticles = [];
  let fireworkRockets = [];
  let fireworkSparks = [];
  let celebrationTimers = [];
  let pendingRockets = 0;
  let confettiAnimId = null;

  function spawnFireworkRocket(w, h, colors) {
    const startX = w * (0.18 + Math.random() * 0.64);
    const targetY = h * (0.16 + Math.random() * 0.24);
    const color = colors[Math.floor(Math.random() * colors.length)];
    fireworkRockets.push({
      x: startX,
      y: h * 0.92,
      vx: (Math.random() - 0.5) * 2.2,
      vy: -(11 + Math.random() * 4.5),
      targetY,
      color,
      trail: []
    });
  }

  function explodeFirework(rocket, colors) {
    const sparkCount = 68;
    const secondaryColor = colors[Math.floor(Math.random() * colors.length)];
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.16;
      const speed = 3.2 + Math.random() * 6.4;
      fireworkSparks.push({
        x: rocket.x,
        y: rocket.y,
        prevX: rocket.x,
        prevY: rocket.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: i % 3 === 0 ? secondaryColor : rocket.color,
        radius: 2.4 + Math.random() * 2.4,
        life: 1,
        decay: 0.01 + Math.random() * 0.01
      });
    }
  }

  function launchConfetti() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
    const w = confettiCanvas.width;
    const h = confettiCanvas.height;

    const colors = ["#0066FF", "#06B6D4", "#10B981", "#F59E0B", "#F43F5E", "#8B5CF6", "#EC4899"];
    const shapes = ["rect", "ribbon", "circle"];

    // Multi-point confetti cannons (5 origins + second wave)
    const origins = [
      { x: w * 0.1, y: h * 0.55, vxBias: 4.5 },
      { x: w * 0.3, y: h * 0.42, vxBias: 2 },
      { x: w * 0.5, y: h * 0.34, vxBias: 0 },
      { x: w * 0.7, y: h * 0.42, vxBias: -2 },
      { x: w * 0.9, y: h * 0.55, vxBias: -4.5 }
    ];

    function spawnConfettiBurst(perOrigin) {
      origins.forEach((origin) => {
        for (let i = 0; i < perOrigin; i++) {
          confettiParticles.push({
            x: origin.x + (Math.random() - 0.5) * 50,
            y: origin.y + (Math.random() - 0.5) * 35,
            vx: origin.vxBias + (Math.random() - 0.5) * 15,
            vy: -Math.random() * 13 - 4.5,
            size: 7 + Math.random() * 8,
            shape: shapes[i % shapes.length],
            color: colors[Math.floor(Math.random() * colors.length)],
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 0.28,
            wobble: Math.random() * Math.PI * 2,
            life: 1
          });
        }
      });
    }

    confettiParticles = [];
    spawnConfettiBurst(75);

    // Staggered fireworks rockets & second confetti wave
    celebrationTimers.forEach((t) => clearTimeout(t));
    celebrationTimers = [];
    fireworkRockets = [];
    fireworkSparks = [];

    const delays = [0, 140, 280, 440, 620, 820, 1020, 1240, 1480, 1720];
    pendingRockets = delays.length;
    delays.forEach((delay) => {
      const t = setTimeout(() => {
        pendingRockets--;
        spawnFireworkRocket(w, h, colors);
      }, delay);
      celebrationTimers.push(t);
    });

    celebrationTimers.push(
      setTimeout(() => {
        spawnConfettiBurst(40);
      }, 450)
    );

    if (confettiAnimId) cancelAnimationFrame(confettiAnimId);

    function animateCelebration() {
      confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      let alive = 0;

      // Confetti
      confettiParticles.forEach((p) => {
        if (p.life <= 0) return;
        alive++;
        p.wobble += 0.12;
        p.x += p.vx + Math.sin(p.wobble) * 0.8;
        p.y += p.vy;
        p.vy += 0.3;
        p.vx *= 0.985;
        p.rot += p.vRot;
        p.life -= 0.0065;

        confettiCtx.save();
        confettiCtx.globalAlpha = Math.max(0, p.life);
        confettiCtx.translate(p.x, p.y);
        confettiCtx.rotate(p.rot);
        confettiCtx.fillStyle = p.color;
        if (p.shape === "circle") {
          confettiCtx.beginPath();
          confettiCtx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          confettiCtx.fill();
        } else if (p.shape === "ribbon") {
          confettiCtx.fillRect(-p.size * 0.75, -p.size * 0.18, p.size * 1.5, p.size * 0.36);
        } else {
          confettiCtx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        }
        confettiCtx.restore();
      });

      // Ascending firework rockets
      for (let i = fireworkRockets.length - 1; i >= 0; i--) {
        const r = fireworkRockets[i];
        alive++;
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 8) r.trail.shift();

        r.x += r.vx;
        r.y += r.vy;
        r.vy += 0.14;

        // Draw rocket trail
        for (let t = 0; t < r.trail.length; t++) {
          const pt = r.trail[t];
          confettiCtx.save();
          confettiCtx.globalAlpha = (t + 1) / r.trail.length * 0.7;
          confettiCtx.fillStyle = r.color;
          confettiCtx.beginPath();
          confettiCtx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
          confettiCtx.fill();
          confettiCtx.restore();
        }

        if (r.y <= r.targetY || r.vy >= -1.2) {
          explodeFirework(r, colors);
          fireworkRockets.splice(i, 1);
        }
      }

      // Exploded firework sparks
      fireworkSparks.forEach((s) => {
        if (s.life <= 0) return;
        alive++;
        s.prevX = s.x;
        s.prevY = s.y;
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.11;
        s.vx *= 0.965;
        s.vy *= 0.965;
        s.life -= s.decay;

        confettiCtx.save();
        confettiCtx.globalAlpha = Math.max(0, s.life);
        confettiCtx.strokeStyle = s.color;
        confettiCtx.lineWidth = s.radius;
        confettiCtx.lineCap = "round";
        confettiCtx.beginPath();
        confettiCtx.moveTo(s.prevX, s.prevY);
        confettiCtx.lineTo(s.x, s.y);
        confettiCtx.stroke();

        confettiCtx.fillStyle = "#ffffff";
        confettiCtx.beginPath();
        confettiCtx.arc(s.x, s.y, s.radius * 0.55, 0, Math.PI * 2);
        confettiCtx.fill();
        confettiCtx.restore();
      });

      if (alive > 0 || pendingRockets > 0) {
        confettiAnimId = requestAnimationFrame(animateCelebration);
      } else {
        celebrationTimers = [];
        confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      }
    }

    confettiAnimId = requestAnimationFrame(animateCelebration);
  }

  // ---------------------------------------------------------------------------
  // UI Rendering
  // ---------------------------------------------------------------------------
  function renderAll() {
    drawWheel();
    renderParticipantsList();
    renderRanking();
    updateControlsState();
  }

  function updateDuplicatesAlert() {
    const seen = new Set();
    let dupCount = 0;
    allParticipants.forEach((p) => {
      const key = p.name.trim().toLowerCase();
      if (seen.has(key)) {
        dupCount++;
      } else {
        seen.add(key);
      }
    });

    if (dupCount > 0) {
      duplicatesText.textContent = `Se detectaron ${dupCount} nombre${dupCount === 1 ? "" : "s"} repetido${dupCount === 1 ? "" : "s"}.`;
      duplicatesAlert.classList.remove("hidden");
    } else {
      duplicatesAlert.classList.add("hidden");
    }
  }

  function renderParticipantsList() {
    const total = allParticipants.length;
    const active = getActivePool().length;

    participantCount.textContent = total;
    totalLoadedNum.textContent = total;
    remainingNum.textContent = `${active} en ruleta`;
    rangePill.textContent = total > 0 ? `Rango: 1 – ${total}` : "Rango: 0";
    updateDuplicatesAlert();

    participantsList.innerHTML = "";
    if (total === 0) {
      const empty = document.createElement("li");
      empty.className = "ranking-empty";
      empty.textContent = "Aún no hay participantes cargados.";
      participantsList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    allParticipants.forEach((p) => {
      const li = document.createElement("li");
      li.className = `participant-item${p.wonRank ? " won" : ""}`;

      const left = document.createElement("div");
      left.className = "participant-left";

      const dot = document.createElement("span");
      dot.className = "participant-dot";
      dot.style.background = p.color;

      const num = document.createElement("span");
      num.className = "participant-num";
      num.textContent = `#${p.number}`;

      const name = document.createElement("span");
      name.className = "participant-name";
      name.textContent = p.name;

      left.append(dot, num, name);
      li.appendChild(left);

      const actions = document.createElement("div");
      actions.className = "participant-actions";

      if (p.wonRank) {
        const tag = document.createElement("span");
        tag.className = "participant-won-tag";
        if (isNthMode()) {
          const nth = getNthTarget();
          tag.textContent = p.wonRank < nth ? `Intento ${p.wonRank} (Desc.)` : `Ganador (${nth}°)`;
        } else {
          tag.textContent = `${p.wonRank}° Lugar`;
        }
        actions.appendChild(tag);
      }

      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "btn-remove-participant";
      btnDel.title = `Eliminar a ${p.name} del listado`;
      btnDel.setAttribute("aria-label", `Eliminar a ${p.name}`);
      btnDel.textContent = "×";
      btnDel.disabled = isSpinning;
      btnDel.addEventListener("click", () => {
        if (isSpinning) return;
        allParticipants = assignColors(allParticipants.filter((item) => item.id !== p.id));
        namesTextarea.value = allParticipants.map((item) => item.name).join("\n");
        renderAll();
        showToast(`${p.name} eliminado del listado`);
      });
      actions.appendChild(btnDel);

      li.appendChild(actions);

      fragment.appendChild(li);
    });

    participantsList.appendChild(fragment);
  }

  function buildRankingFragment() {
    const fragment = document.createDocumentFragment();

    const nthMode = isNthMode();
    const nthTarget = getNthTarget();

    winnersRanking.forEach((w) => {
      const li = document.createElement("li");
      let itemClass = "ranking-item";
      if (nthMode) {
        itemClass += w.isDiscard ? " is-discarded" : " is-winner-highlight";
      }
      li.className = itemClass;

      const left = document.createElement("div");
      left.className = "ranking-item-left";

      const pos = document.createElement("span");
      if (nthMode) {
        pos.className = `rank-pos ${w.isDiscard ? "pos-discard" : "pos-winner"}`;
        pos.textContent = w.isDiscard ? `${w.rank}°` : `${nthTarget}°`;
      } else {
        const posClass = w.rank <= 3 ? `pos-${w.rank}` : "pos-other";
        pos.className = `rank-pos ${posClass}`;
        pos.textContent = `${w.rank}°`;
      }

      const name = document.createElement("span");
      name.className = "rank-name";
      name.textContent = nthMode
        ? w.isDiscard
          ? `${w.name} (Descartado)`
          : `${w.name} — Ganador`
        : w.name;

      const num = document.createElement("span");
      num.className = "rank-num";
      num.textContent = `#${w.number}`;

      left.append(pos, name);
      li.append(left, num);
      fragment.appendChild(li);
    });

    return fragment;
  }

  function renderRanking() {
    rankingList.innerHTML = "";
    rankingModalList.innerHTML = "";

    const nthMode = isNthMode();
    const nthTarget = getNthTarget();
    const titleText = nthMode ? `Resultados (Gana el ${nthTarget}°)` : "Ranking de ganadores";
    rankingCardTitle.textContent = titleText;
    rankingModalTitle.textContent = titleText;

    if (winnersRanking.length === 0) {
      btnCopyRanking.classList.add("hidden");
      btnExpandRanking.classList.add("hidden");
      const li = document.createElement("li");
      li.className = "ranking-empty";
      li.textContent = nthMode
        ? `Gira la ruleta ${nthTarget} veces: el ${nthTarget}° seleccionado será el ganador.`
        : "Gira la ruleta para generar el ranking de ganadores.";
      rankingList.appendChild(li);
      return;
    }

    btnCopyRanking.classList.remove("hidden");
    btnExpandRanking.classList.remove("hidden");
    const requiredSpins = getRequiredSpins();
    rankingModalSubtitle.textContent = nthMode
      ? `Giro ${winnersRanking.length} de ${nthTarget} • ${allParticipants.length} participantes`
      : `${winnersRanking.length} de ${requiredSpins} ganador${requiredSpins === 1 ? "" : "es"} • ${allParticipants.length} participantes`;

    rankingList.appendChild(buildRankingFragment());
    rankingModalList.appendChild(buildRankingFragment());

    const featured = nthMode
      ? winnersRanking.find((w) => !w.isDiscard)
      : winnersRanking[winnersRanking.length - 1];

    if (featured) {
      modalWinnerSpotlight.classList.remove("hidden");
      modalWinnerBadge.textContent = nthMode
        ? `¡GANADOR! (${nthTarget}° seleccionado)`
        : `${featured.rank}° Lugar`;
      modalWinnerNumber.textContent = `#${featured.number}`;
      modalWinnerName.textContent = featured.name;
    } else {
      modalWinnerSpotlight.classList.add("hidden");
    }

    const activePoolCount = getActivePool().length;
    const canContinueNext =
      !isSpinning &&
      (nthMode ? activePoolCount >= nthTarget : activePoolCount >= 1);
    btnModalNextWinner.disabled = !canContinueNext;
  }

  function updateControlsState() {
    const pool = getActivePool();
    const drawn = winnersRanking.length;
    const requiredSpins = getRequiredSpins();
    const isFinished = drawn >= requiredSpins || (allParticipants.length > 0 && pool.length === 0);

    const nthMode = isNthMode();
    const nthTarget = getNthTarget();

    // Mode tabs visibility & lock
    modeTabs.forEach((tab) => {
      const active = tab.dataset.mode === drawMode;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.disabled = isSpinning;
    });
    rankingConfigWrap.classList.toggle("hidden", nthMode);
    thirdModeHint.classList.toggle("hidden", !nthMode);
    if (nthMode) {
      thirdModeHint.innerHTML = `Se realizan ${nthTarget} giros: los ${nthTarget - 1} primeros quedan descartados y el <strong>${nthTarget}° seleccionado</strong> es el ganador real.`;
    }

    // Status pill
    drawStatusPill.classList.remove("spinning", "finished");
    if (isSpinning) {
      drawStatusPill.textContent = nthMode
        ? `Girando intento ${drawn + 1} de ${nthTarget}…`
        : `Sorteando ${drawn + 1}° lugar…`;
      drawStatusPill.classList.add("spinning");
    } else if (isFinished && drawn > 0) {
      drawStatusPill.textContent = "Sorteo completado";
      drawStatusPill.classList.add("finished");
    } else {
      drawStatusPill.textContent = "Listo para sortear";
    }

    // Round indicator
    if (allParticipants.length > 0) {
      roundIndicator.textContent = nthMode
        ? `Giros: ${drawn} / ${nthTarget}`
        : `Ganadores: ${drawn} / ${targetWinners}`;
    } else {
      roundIndicator.textContent = "";
    }

    // Spin buttons
    const canSpin =
      !isSpinning &&
      pool.length > 0 &&
      drawn < requiredSpins &&
      !(nthMode && drawn === 0 && pool.length < nthTarget);
    btnSpin.disabled = !canSpin;
    wheelCenterBtn.disabled = !canSpin;

    if (isSpinning) {
      btnSpinText.textContent = "Girando…";
    } else if (isFinished && drawn > 0) {
      btnSpinText.textContent = nthMode ? "Sorteo finalizado" : "Ranking completo";
    } else if (nthMode) {
      btnSpinText.textContent =
        drawn > 0 ? `Girar intento ${drawn + 1} de ${nthTarget}` : `Sortear (Gana el ${nthTarget}°)`;
    } else if (targetWinners > 1 && drawn > 0) {
      btnSpinText.textContent = `Girar para ${drawn + 1}° lugar`;
    } else if (targetWinners > 1) {
      btnSpinText.textContent = `Sortear ${targetWinners} ganadores`;
    } else {
      btnSpinText.textContent = "Girar ruleta";
    }

    // Manual remove winners button visibility
    const hasWinnersInList = allParticipants.some(
      (p) => p.wonRank !== null && (!nthMode || p.wonRank === nthTarget)
    );
    btnRemoveWinners.classList.toggle("hidden", !hasWinnersInList);
    btnRemoveWinners.disabled = isSpinning;

    // Lock winner count buttons while drawing or mid-ranking
    modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      if (isSpinning) return;
      const nextMode = tab.dataset.mode;
      if (nextMode === drawMode) return;
      cancelAutoSpin();
      drawMode = nextMode;
      winnersRanking = [];
      allParticipants.forEach((p) => {
        p.wonRank = null;
        p.onWheel = true;
      });
      allParticipants.sort((a, b) => a.number - b.number);
      allParticipants = assignColors(allParticipants);
      namesTextarea.value = allParticipants.map((p) => p.name).join("\n");
      winnerBanner.classList.add("hidden");
      renderAll();
    });
  });

  winnerCountBtns.forEach((btn) => {
      const val = Number(btn.dataset.count);
      btn.disabled = isSpinning || (drawn > 0 && val < drawn);
      btn.classList.toggle("active", val === targetWinners);
      btn.setAttribute("aria-checked", String(val === targetWinners));
    });
  }

  // ---------------------------------------------------------------------------
  // Event Listeners
  // ---------------------------------------------------------------------------
  btnSpin.addEventListener("click", spinWheel);
  wheelCenterBtn.addEventListener("click", spinWheel);

  btnResetDraw.addEventListener("click", () => {
    cancelAutoSpin();
    if (isSpinning) return;
    winnersRanking = [];
    allParticipants.forEach((p) => {
      p.wonRank = null;
      p.onWheel = true;
    });
    allParticipants.sort((a, b) => a.number - b.number);
    allParticipants = assignColors(allParticipants);
    namesTextarea.value = allParticipants.map((p) => p.name).join("\n");
    winnerBanner.classList.add("hidden");
    renderAll();
    showToast("Sorteo reiniciado. Todos los participantes están en la ruleta.");
  });

  btnSound.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    btnSound.setAttribute("aria-pressed", String(soundEnabled));
    iconSoundOn.classList.toggle("hidden", !soundEnabled);
    iconSoundOff.classList.toggle("hidden", soundEnabled);
    showToast(soundEnabled ? "Sonido activado" : "Sonido silenciado");
  });

  modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      if (isSpinning) return;
      const nextMode = tab.dataset.mode;
      if (nextMode === drawMode) return;
      cancelAutoSpin();
      drawMode = nextMode;
      winnersRanking = [];
      allParticipants.forEach((p) => {
        p.wonRank = null;
        p.onWheel = true;
      });
      allParticipants.sort((a, b) => a.number - b.number);
      allParticipants = assignColors(allParticipants);
      namesTextarea.value = allParticipants.map((p) => p.name).join("\n");
      winnerBanner.classList.add("hidden");
      renderAll();
    });
  });

  winnerCountBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isSpinning) return;
      const count = Number(btn.dataset.count);
      if (allParticipants.length > 0 && count > allParticipants.length) {
        showToast(`Solo hay ${allParticipants.length} participantes cargados.`);
      }
      targetWinners = count;
      updateControlsState();
    });
  });

  // Input tabs (Paste vs Import)
  inputTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const mode = tab.dataset.mode;
      inputTabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", String(active));
      });
      panelPaste.classList.toggle("active", mode === "paste");
      panelImport.classList.toggle("active", mode === "import");
    });
  });

  // Textarea live update & header skip toggle
  namesTextarea.addEventListener("input", () => {
    loadParticipantsFromText(namesTextarea.value, true);
  });

  chkSkipHeader.addEventListener("change", () => {
    loadParticipantsFromText(namesTextarea.value, true);
  });

  btnDedupe.addEventListener("click", () => {
    if (isSpinning) return;
    const seen = new Set();
    const unique = [];
    allParticipants.forEach((p) => {
      const key = p.name.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(p.name);
      }
    });
    const removed = allParticipants.length - unique.length;
    if (removed > 0) {
      chkSkipHeader.checked = false;
      const text = unique.join("\n");
      namesTextarea.value = text;
      loadParticipantsFromText(text, true);
      showToast(
        removed === 1
          ? "Se eliminó 1 nombre duplicado."
          : `Se eliminaron ${removed} nombres duplicados.`
      );
    }
  });

  // File import & drag-and-drop (.TXT, .CSV, .XLSX, .XLS)
  function finishImportedText(content, fileName) {
    namesTextarea.value = content;
    loadParticipantsFromText(content, true);
    showToast(`Importados ${allParticipants.length} participantes desde ${fileName}`);
    inputTabs[0].click();
  }

  function handleFileImport(file) {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const isExcel = lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls");

    if (isExcel) {
      if (typeof window.XLSX === "undefined") {
        showToast("Librería de Excel no disponible. Usa un archivo .CSV o .TXT.");
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = window.XLSX.read(data, { type: "array" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const rows = window.XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: "" });
          const names = rows
            .map((row) => {
              if (!Array.isArray(row)) return "";
              const cell = row.find((c) => String(c).trim() !== "");
              return cell !== undefined ? String(cell).trim() : "";
            })
            .filter(Boolean);
          finishImportedText(names.join("\n"), file.name);
        } catch {
          showToast("No se pudo procesar el archivo de Excel.");
        }
      };
      reader.onerror = () => {
        showToast("No se pudo leer el archivo de Excel.");
      };
      reader.readAsArrayBuffer(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = String(e.target?.result || "");
      finishImportedText(content, file.name);
    };
    reader.onerror = () => {
      showToast("No se pudo leer el archivo seleccionado.");
    };
    reader.readAsText(file, "UTF-8");
  }

  fileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileImport(file);
    fileInput.value = "";
  });

  ["dragenter", "dragover"].forEach((evt) => {
    fileDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      fileDropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    fileDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      fileDropzone.classList.remove("dragover");
    });
  });

  fileDropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileImport(file);
  });

  // Quick actions
  btnRemoveWinners.addEventListener("click", () => {
    if (isSpinning) return;
    const nthMode = isNthMode();
    const nthTarget = getNthTarget();
    const before = allParticipants.length;
    allParticipants = assignColors(
      allParticipants.filter((p) => p.wonRank === null || (nthMode && p.wonRank < nthTarget))
    );
    const removed = before - allParticipants.length;
    if (removed > 0) {
      namesTextarea.value = allParticipants.map((p) => p.name).join("\n");
      renderAll();
      showToast(`Se eliminaron ${removed} ganador${removed === 1 ? "" : "es"} del listado`);
    }
  });

  btnSample.addEventListener("click", () => {
    if (isSpinning) return;
    const text = SAMPLE_NAMES.join("\n");
    namesTextarea.value = text;
    loadParticipantsFromText(text, true);
    showToast("Lista de ejemplo cargada");
  });

  btnShuffle.addEventListener("click", () => {
    if (isSpinning || allParticipants.length < 2) return;
    // Fisher-Yates shuffle using CSPRNG
    const arr = [...allParticipants];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    // Re-number 1..N after shuffle and update textarea
    const newText = arr.map((p) => p.name).join("\n");
    namesTextarea.value = newText;
    loadParticipantsFromText(newText, true);
    showToast("Participantes mezclados aleatoriamente");
  });

  btnClear.addEventListener("click", () => {
    if (isSpinning) return;
    namesTextarea.value = "";
    loadParticipantsFromText("", true);
    showToast("Lista vaciada");
  });

  async function copyRankingToClipboard() {
    if (winnersRanking.length === 0) return;
    const text = winnersRanking
      .map((w) => {
        if (isNthMode()) {
          return w.isDiscard
            ? `Intento ${w.rank} (Descartado): ${w.name} (#${w.number})`
            : `Ganador (${getNthTarget()}° seleccionado): ${w.name} (#${w.number})`;
        }
        return `${w.rank}° Lugar: ${w.name} (#${w.number})`;
      })
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast("Ranking copiado al portapapeles");
    } catch {
      showToast("No se pudo copiar automáticamente");
    }
  }

  function openRankingModal() {
    if (winnersRanking.length === 0) return;
    lastFocusedBeforeModal = document.activeElement;
    rankingModal.classList.remove("hidden");
    btnCloseRankingModal.focus();
  }

  function closeRankingModal() {
    rankingModal.classList.add("hidden");
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
      lastFocusedBeforeModal = null;
    }
  }

  btnCopyRanking.addEventListener("click", copyRankingToClipboard);
  btnModalCopyRanking.addEventListener("click", copyRankingToClipboard);
  btnExpandRanking.addEventListener("click", openRankingModal);
  btnCloseRankingModal.addEventListener("click", closeRankingModal);

  btnModalFinishDraw.addEventListener("click", () => {
    cancelAutoSpin();
    closeRankingModal();
    drawStatusPill.textContent = "Sorteo finalizado";
    drawStatusPill.classList.remove("spinning");
    drawStatusPill.classList.add("finished");
    showToast("Sorteo finalizado.");
  });

  btnModalNextWinner.addEventListener("click", () => {
    if (isSpinning) return;
    cancelAutoSpin();

    const nthMode = isNthMode();
    const nthTarget = getNthTarget();

    // Remove any previous winners still in the participant list
    allParticipants = assignColors(
      allParticipants.filter((p) => p.wonRank === null || (nthMode && p.wonRank < nthTarget))
    );
    namesTextarea.value = allParticipants.map((p) => p.name).join("\n");

    const activePool = getActivePool();
    if (nthMode) {
      if (activePool.length < nthTarget) {
        showToast(`Se necesitan al menos ${nthTarget} participantes restantes.`);
        return;
      }
      winnersRanking = [];
      allParticipants.forEach((p) => {
        p.wonRank = null;
        p.onWheel = true;
      });
    } else {
      if (activePool.length === 0) {
        showToast("No quedan participantes disponibles.");
        return;
      }
      if (winnersRanking.length >= targetWinners) {
        winnersRanking = [];
        allParticipants.forEach((p) => {
          p.wonRank = null;
          p.onWheel = true;
        });
      }
    }

    closeRankingModal();
    renderAll();
    showToast("Lista actualizada sin ganadores anteriores. Pulsa Girar para iniciar.");
  });

  rankingModal.addEventListener("click", (e) => {
    if (e.target === rankingModal) closeRankingModal();
  });

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        winnersHistory = parsed;
        currentDrawNumber = parsed.reduce((max, item) => Math.max(max, item.drawNumber || 0), 0);
      }
    } catch {
      winnersHistory = [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(winnersHistory));
    } catch {
      // Ignore storage quota errors
    }
  }

  function renderHistory() {
    historyCount.textContent = winnersHistory.length;
    historyModalList.innerHTML = "";

    if (winnersHistory.length === 0) {
      historyModalSubtitle.textContent = "Aún no se han registrado ganadores.";
      btnCopyHistory.disabled = true;
      btnExportHistoryCsv.disabled = true;
      btnClearHistory.disabled = true;
      const li = document.createElement("li");
      li.className = "ranking-empty";
      li.textContent = "Los ganadores aparecerán aquí con su número de sorteo.";
      historyModalList.appendChild(li);
      return;
    }

    btnCopyHistory.disabled = false;
    btnExportHistoryCsv.disabled = false;
    btnClearHistory.disabled = false;
    historyModalSubtitle.textContent = `${winnersHistory.length} ganador${winnersHistory.length === 1 ? "" : "es"} registrado${winnersHistory.length === 1 ? "" : "s"}`;

    const fragment = document.createDocumentFragment();
    // Show most recent draws first
    [...winnersHistory].reverse().forEach((item) => {
      const li = document.createElement("li");
      li.className = "ranking-item";

      const left = document.createElement("div");
      left.className = "ranking-item-left";

      const drawTag = document.createElement("span");
      drawTag.className = "history-draw-tag";
      drawTag.textContent = `Sorteo #${item.drawNumber}`;

      const textWrap = document.createElement("div");
      textWrap.style.minWidth = "0";

      const name = document.createElement("span");
      name.className = "rank-name";
      name.textContent = item.name;

      const meta = document.createElement("span");
      meta.className = "history-meta";
      meta.textContent = `${item.rankLabel} • ${item.modeLabel}${item.time ? ` • ${item.time}` : ""}`;

      textWrap.append(name, meta);
      left.append(drawTag, textWrap);

      const num = document.createElement("span");
      num.className = "rank-num";
      num.textContent = `#${item.number}`;

      li.append(left, num);
      fragment.appendChild(li);
    });

    historyModalList.appendChild(fragment);
  }

  function openHistoryModal() {
    lastFocusedBeforeModal = document.activeElement;
    renderHistory();
    historyModal.classList.remove("hidden");
    btnCloseHistoryModal.focus();
  }

  function closeHistoryModal() {
    historyModal.classList.add("hidden");
    clearHistoryArmed = false;
    clearTimeout(clearHistoryTimer);
    btnClearHistory.textContent = "Limpiar historial";
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus();
      lastFocusedBeforeModal = null;
    }
  }

  function trapModalFocus(e, modalEl) {
    if (e.key !== "Tab") return;
    const focusables = Array.from(
      modalEl.querySelectorAll(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  btnHistory.addEventListener("click", openHistoryModal);
  btnCloseHistoryModal.addEventListener("click", closeHistoryModal);
  btnCloseHistoryFooter.addEventListener("click", closeHistoryModal);

  historyModal.addEventListener("click", (e) => {
    if (e.target === historyModal) closeHistoryModal();
  });

  btnCopyHistory.addEventListener("click", async () => {
    if (winnersHistory.length === 0) return;
    const text = winnersHistory
      .map((item) => `Sorteo #${item.drawNumber} | ${item.rankLabel} (${item.modeLabel}): ${item.name} (#${item.number})`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast("Historial de ganadores copiado");
    } catch {
      showToast("No se pudo copiar automáticamente");
    }
  });

  function escapeCsvCell(value) {
    const str = String(value ?? "");
    return `"${str.replace(/"/g, '""')}"`;
  }

  btnExportHistoryCsv.addEventListener("click", () => {
    if (winnersHistory.length === 0) return;
    const header = ["Sorteo", "Fecha", "Hora", "Modalidad", "Puesto", "Numero", "Participante"];
    const rows = winnersHistory.map((item) =>
      [
        `#${item.drawNumber}`,
        item.date || "",
        item.time || "",
        item.modeLabel,
        item.rankLabel,
        `#${item.number}`,
        item.name
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    const csvContent = "\uFEFF" + [header.join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "historial-ganadores-gms.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Historial exportado en CSV");
  });

  btnClearHistory.addEventListener("click", () => {
    if (winnersHistory.length === 0) return;
    if (!clearHistoryArmed) {
      clearHistoryArmed = true;
      btnClearHistory.textContent = "¿Confirmar borrado?";
      showToast("Pulsa nuevamente para confirmar el borrado del historial");
      clearTimeout(clearHistoryTimer);
      clearHistoryTimer = setTimeout(() => {
        clearHistoryArmed = false;
        btnClearHistory.textContent = "Limpiar historial";
      }, 4000);
      return;
    }

    clearHistoryArmed = false;
    clearTimeout(clearHistoryTimer);
    btnClearHistory.textContent = "Limpiar historial";
    winnersHistory = [];
    currentDrawNumber = 0;
    saveHistory();
    renderHistory();
    showToast("Historial de ganadores limpiado");
  });

  // Presentation / Fullscreen mode
  function setPresentationMode(enabled) {
    document.body.classList.toggle("presentation-mode", enabled);
    btnPresentation.setAttribute("aria-pressed", String(enabled));
    if (enabled) {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      showToast("Modo presentación activado");
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
    setTimeout(() => drawWheel(), 60);
  }

  btnPresentation.addEventListener("click", () => {
    const isActive = document.body.classList.contains("presentation-mode");
    setPresentationMode(!isActive);
  });

  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && document.body.classList.contains("presentation-mode")) {
      document.body.classList.remove("presentation-mode");
      btnPresentation.setAttribute("aria-pressed", "false");
      setTimeout(() => drawWheel(), 60);
    }
  });

  // Fluid cursor toggle
  function enableFluidCursor() {
    if (
      splashCursorInstance ||
      typeof SplashCursor !== "function" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    try {
      splashCursorInstance = new SplashCursor({
        SPLAT_RADIUS: 0.18,
        DENSITY_DISSIPATION: 3.8
      });
    } catch {
      splashCursorInstance = null;
    }
  }

  function disableFluidCursor() {
    if (splashCursorInstance && typeof splashCursorInstance.destroy === "function") {
      splashCursorInstance.destroy();
    }
    splashCursorInstance = null;
  }

  btnFluidCursor.addEventListener("click", () => {
    const nextEnabled = btnFluidCursor.getAttribute("aria-pressed") !== "true";
    btnFluidCursor.setAttribute("aria-pressed", String(nextEnabled));
    try {
      localStorage.setItem(CURSOR_STORAGE_KEY, String(nextEnabled));
    } catch {}
    if (nextEnabled) {
      enableFluidCursor();
      showToast("Efecto de cursor activado");
    } else {
      disableFluidCursor();
      showToast("Efecto de cursor desactivado");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!historyModal.classList.contains("hidden")) {
        closeHistoryModal();
        return;
      }
      if (!rankingModal.classList.contains("hidden")) {
        closeRankingModal();
        return;
      }
      if (document.body.classList.contains("presentation-mode")) {
        setPresentationMode(false);
        return;
      }
    }
    if (!historyModal.classList.contains("hidden")) {
      trapModalFocus(e, historyModal);
    } else if (!rankingModal.classList.contains("hidden")) {
      trapModalFocus(e, rankingModal);
    }
  });

  window.addEventListener("resize", () => {
    drawWheel();
  });

  // Initialize fluid splash cursor based on saved preference
  let cursorPref = true;
  try {
    const savedCursor = localStorage.getItem(CURSOR_STORAGE_KEY);
    if (savedCursor === "false") cursorPref = false;
  } catch {}
  btnFluidCursor.setAttribute("aria-pressed", String(cursorPref));
  if (cursorPref) {
    enableFluidCursor();
  }

  // Initialize history & sample list
  loadHistory();
  renderHistory();
  namesTextarea.value = SAMPLE_NAMES.join("\n");
  loadParticipantsFromText(namesTextarea.value, true);
})();
