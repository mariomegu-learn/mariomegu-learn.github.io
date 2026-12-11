(function (global) {
  "use strict";

  function escapeWifi(value) {
    return String(value || "").replace(/([\\;,:"])/g, "\\$1");
  }

  function buildPayload(tab, fields) {
    switch (tab) {
      case "url": {
        const val = (fields.url || "").trim();
        return val || "https://www.gmsseguridad.com";
      }
      case "text": {
        return (fields.text || "").trim() || "Texto de ejemplo";
      }
      case "wifi": {
        const ssid = escapeWifi(fields.wifiSsid);
        const enc = fields.wifiEncryption || "WPA";
        const pass = enc === "nopass" ? "" : escapeWifi(fields.wifiPassword);
        const hidden = fields.wifiHidden ? "true" : "false";
        return `WIFI:T:${enc};S:${ssid};P:${pass};H:${hidden};;`;
      }
      case "vcard": {
        const lines = [
          "BEGIN:VCARD",
          "VERSION:3.0",
          `N:${fields.vcardLast || ""};${fields.vcardFirst || ""};;;`,
          `FN:${[fields.vcardFirst, fields.vcardLast].filter(Boolean).join(" ")}`
        ];
        if (fields.vcardOrg) lines.push(`ORG:${fields.vcardOrg}`);
        if (fields.vcardTitle) lines.push(`TITLE:${fields.vcardTitle}`);
        if (fields.vcardPhone) lines.push(`TEL;TYPE=CELL:${fields.vcardPhone}`);
        if (fields.vcardEmail) lines.push(`EMAIL:${fields.vcardEmail}`);
        if (fields.vcardUrl) lines.push(`URL:${fields.vcardUrl}`);
        lines.push("END:VCARD");
        return lines.join("\n");
      }
      case "email": {
        const to = (fields.emailTo || "").trim();
        const params = new URLSearchParams();
        if (fields.emailSubject) params.set("subject", fields.emailSubject);
        if (fields.emailBody) params.set("body", fields.emailBody);
        const query = params.toString();
        return `mailto:${to}${query ? "?" + query : ""}`;
      }
      case "whatsapp": {
        const phone = (fields.waPhone || "").replace(/[^\d]/g, "");
        const msg = (fields.waMessage || "").trim();
        const base = `https://wa.me/${phone}`;
        return msg ? `${base}?text=${encodeURIComponent(msg)}` : base;
      }
      default:
        return "https://www.gmsseguridad.com";
    }
  }

  global.QRPayloads = { buildPayload };
})(window);
