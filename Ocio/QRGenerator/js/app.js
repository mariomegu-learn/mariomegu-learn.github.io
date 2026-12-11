(function () {
  "use strict";

  const PREVIEW_SIZE = 300;
  const DEFAULT_PRESET = {
    tab: "url",
    logo: "assets/gms-isologo.png",
    logoLabel: "Isologo GMS",
    logoSize: 36,
    logoMargin: 12,
    hideBgDots: true,
    colorMode: "single",
    fgColor1: "#000000",
    fgColor2: "#0066ff",
    bgColor: "#ffffff",
    transparentBg: false,
    gradientType: "linear",
    gradientRotation: 45,
    dotsType: "dots",
    cornersSquareType: "square",
    cornersDotType: "square",
    errorCorrection: "H",
    exportSize: 1000
  };

  const state = { ...DEFAULT_PRESET };
  let qrInstance = null;

  const $ = (id) => document.getElementById(id);

  function readFields() {
    return {
      url: $("inputUrl").value,
      text: $("inputText").value,
      wifiSsid: $("wifiSsid").value,
      wifiEncryption: $("wifiEncryption").value,
      wifiPassword: $("wifiPassword").value,
      wifiHidden: $("wifiHidden").checked,
      vcardFirst: $("vcardFirst").value,
      vcardLast: $("vcardLast").value,
      vcardPhone: $("vcardPhone").value,
      vcardEmail: $("vcardEmail").value,
      vcardOrg: $("vcardOrg").value,
      vcardTitle: $("vcardTitle").value,
      vcardUrl: $("vcardUrl").value,
      emailTo: $("emailTo").value,
      emailSubject: $("emailSubject").value,
      emailBody: $("emailBody").value,
      waPhone: $("waPhone").value,
      waMessage: $("waMessage").value
    };
  }

  function hexToRgb(hex) {
    const clean = hex.replace("#", "");
    if (clean.length !== 6) return { r: 0, g: 0, b: 0 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }

  function relativeLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const [rs, gs, bs] = [r, g, b].map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
  }

  function updateContrastBadge() {
    const badge = $("contrastBadge");
    if (state.transparentBg) {
      badge.textContent = "Fondo transparente";
      badge.className = "status-pill";
      return;
    }
    const l1 = relativeLuminance(state.fgColor1);
    const l2 = relativeLuminance(state.bgColor);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    if (ratio < 3) {
      badge.textContent = "Bajo contraste";
      badge.className = "status-pill warn";
    } else {
      badge.textContent = "Contraste óptimo";
      badge.className = "status-pill";
    }
  }

  function buildQrOptions(size) {
    const data = window.QRPayloads.buildPayload(state.tab, readFields());
    $("payloadPreview").textContent = data;

    const fgGradient =
      state.colorMode === "gradient"
        ? {
            type: state.gradientType,
            rotation: (state.gradientRotation * Math.PI) / 180,
            colorStops: [
              { offset: 0, color: state.fgColor1 },
              { offset: 1, color: state.fgColor2 }
            ]
          }
        : undefined;

    const colorProps = fgGradient
      ? { gradient: fgGradient }
      : { color: state.fgColor1 };

    const options = {
      width: size,
      height: size,
      type: "canvas",
      data,
      margin: Math.round(size * 0.03),
      qrOptions: {
        errorCorrectionLevel: state.errorCorrection
      },
      dotsOptions: {
        type: state.dotsType,
        ...colorProps
      },
      cornersSquareOptions: {
        type: state.cornersSquareType,
        ...colorProps
      },
      cornersDotOptions: {
        type: state.cornersDotType,
        ...colorProps
      },
      backgroundOptions: {
        color: state.transparentBg ? "transparent" : state.bgColor
      },
      imageOptions: {
        hideBackgroundDots: state.hideBgDots,
        imageSize: state.logoSize / 100,
        margin: Math.round((state.logoMargin * size) / PREVIEW_SIZE),
        crossOrigin: "anonymous"
      }
    };

    if (state.logo) {
      options.image = state.logo;
    } else {
      options.image = undefined;
    }

    return options;
  }

  function renderPreview() {
    if (typeof window.QRCodeStyling !== "function") {
      $("qrContainer").innerHTML =
        '<p class="muted-text">No se pudo cargar la librería QRCodeStyling. Verifica tu conexión a internet.</p>';
      return;
    }

    const opts = buildQrOptions(PREVIEW_SIZE);
    if (!qrInstance) {
      qrInstance = new window.QRCodeStyling(opts);
      $("qrContainer").innerHTML = "";
      qrInstance.append($("qrContainer"));
    } else {
      qrInstance.update(opts);
    }

    $("qrStage").classList.toggle("transparent-grid", state.transparentBg);
    updateContrastBadge();
    updateBadges();
  }

  function updateBadges() {
    $("badgeLogo").textContent = state.logoLabel;
    $("badgeColor").textContent =
      state.colorMode === "gradient" ? "Degradado" : `Sólido ${state.fgColor1}`;
    const dotNames = {
      dots: "Puntos",
      square: "Cuadrado",
      rounded: "Redondo",
      "extra-rounded": "Fluido",
      classy: "Clásico",
      "classy-rounded": "Suave"
    };
    $("badgeShape").textContent = dotNames[state.dotsType] || state.dotsType;
  }

  function syncColorInputs(colorInputId, hexInputId, stateKey) {
    const colorEl = $(colorInputId);
    const hexEl = $(hexInputId);

    colorEl.addEventListener("input", () => {
      state[stateKey] = colorEl.value;
      hexEl.value = colorEl.value;
      renderPreview();
    });

    hexEl.addEventListener("input", () => {
      const val = hexEl.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(val)) {
        state[stateKey] = val;
        colorEl.value = val;
        renderPreview();
      }
    });
  }

  function bindTabs() {
    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => {
          b.classList.remove("active");
          b.setAttribute("aria-selected", "false");
        });
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));

        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");
        state.tab = btn.dataset.tab;
        const panel = document.querySelector(`.tab-panel[data-panel="${state.tab}"]`);
        if (panel) panel.classList.add("active");
        renderPreview();
      });
    });

    document.querySelectorAll(".tab-panels input, .tab-panels textarea, .tab-panels select").forEach((el) => {
      el.addEventListener("input", renderPreview);
      el.addEventListener("change", renderPreview);
    });
  }

  function bindLogoControls() {
    document.querySelectorAll(".logo-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".logo-preset-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.logo = btn.dataset.logo;
        state.logoLabel = btn.dataset.label;
        $("uploadFileName").textContent = "";
        renderPreview();
      });
    });

    $("logoUpload").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        state.logo = reader.result;
        state.logoLabel = file.name;
        $("uploadFileName").textContent = file.name;
        document.querySelectorAll(".logo-preset-btn").forEach((b) => b.classList.remove("active"));
        renderPreview();
      };
      reader.readAsDataURL(file);
    });

    $("logoSize").addEventListener("input", (e) => {
      state.logoSize = Number(e.target.value);
      $("logoSizeVal").textContent = `${state.logoSize}%`;
      renderPreview();
    });

    $("logoMargin").addEventListener("input", (e) => {
      state.logoMargin = Number(e.target.value);
      $("logoMarginVal").textContent = `${state.logoMargin} px`;
      renderPreview();
    });

    $("hideBgDots").addEventListener("change", (e) => {
      state.hideBgDots = e.target.checked;
      renderPreview();
    });
  }

  function bindColorControls() {
    document.querySelectorAll("[data-color-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-color-mode]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.colorMode = btn.dataset.colorMode;
        const isGrad = state.colorMode === "gradient";
        $("gradientColor2Wrap").classList.toggle("hidden", !isGrad);
        $("gradientOptionsWrap").classList.toggle("hidden", !isGrad);
        renderPreview();
      });
    });

    syncColorInputs("fgColor1", "fgColor1Hex", "fgColor1");
    syncColorInputs("fgColor2", "fgColor2Hex", "fgColor2");
    syncColorInputs("bgColor", "bgColorHex", "bgColor");

    $("gradientType").addEventListener("change", (e) => {
      state.gradientType = e.target.value;
      renderPreview();
    });

    $("gradientRotation").addEventListener("input", (e) => {
      state.gradientRotation = Number(e.target.value);
      $("gradientRotationVal").textContent = `${state.gradientRotation}°`;
      renderPreview();
    });

    $("transparentBg").addEventListener("change", (e) => {
      state.transparentBg = e.target.checked;
      renderPreview();
    });
  }

  function bindShapeControls() {
    document.querySelectorAll(".shape-grid").forEach((group) => {
      const stateKey = group.dataset.group;
      group.querySelectorAll(".shape-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          group.querySelectorAll(".shape-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          state[stateKey] = btn.dataset.value;
          renderPreview();
        });
      });
    });

    $("errorCorrection").addEventListener("change", (e) => {
      state.errorCorrection = e.target.value;
      renderPreview();
    });
  }

  function bindExportControls() {
    $("exportSize").addEventListener("input", (e) => {
      state.exportSize = Number(e.target.value);
      $("exportSizeVal").textContent = `${state.exportSize} × ${state.exportSize} px`;
    });

    const downloadAs = (extension) => {
      if (typeof window.QRCodeStyling !== "function") return;
      const exportQr = new window.QRCodeStyling({
        ...buildQrOptions(state.exportSize),
        type: extension === "svg" ? "svg" : "canvas"
      });
      exportQr.download({
        name: "codigo-qr-gms",
        extension
      });
    };

    $("btnDownloadPng").addEventListener("click", () => downloadAs("png"));
    document.querySelectorAll("[data-format]").forEach((btn) => {
      btn.addEventListener("click", () => downloadAs(btn.dataset.format));
    });
  }

  function bindResetPreset() {
    $("btnResetPreset").addEventListener("click", () => {
      Object.assign(state, DEFAULT_PRESET);
      $("logoSize").value = state.logoSize;
      $("logoSizeVal").textContent = `${state.logoSize}%`;
      $("logoMargin").value = state.logoMargin;
      $("logoMarginVal").textContent = `${state.logoMargin} px`;
      $("hideBgDots").checked = state.hideBgDots;
      $("fgColor1").value = state.fgColor1;
      $("fgColor1Hex").value = state.fgColor1;
      $("fgColor2").value = state.fgColor2;
      $("fgColor2Hex").value = state.fgColor2;
      $("bgColor").value = state.bgColor;
      $("bgColorHex").value = state.bgColor;
      $("transparentBg").checked = state.transparentBg;
      $("errorCorrection").value = state.errorCorrection;
      $("exportSize").value = state.exportSize;
      $("exportSizeVal").textContent = `${state.exportSize} × ${state.exportSize} px`;
      $("uploadFileName").textContent = "";

      document.querySelectorAll("[data-color-mode]").forEach((b) => {
        b.classList.toggle("active", b.dataset.colorMode === "single");
      });
      $("gradientColor2Wrap").classList.add("hidden");
      $("gradientOptionsWrap").classList.add("hidden");

      document.querySelectorAll(".logo-preset-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.logo === DEFAULT_PRESET.logo);
      });

      document.querySelectorAll(".shape-grid").forEach((group) => {
        const key = group.dataset.group;
        group.querySelectorAll(".shape-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.value === DEFAULT_PRESET[key]);
        });
      });

      renderPreview();
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindTabs();
    bindLogoControls();
    bindColorControls();
    bindShapeControls();
    bindExportControls();
    bindResetPreset();
    renderPreview();
  });
})();
