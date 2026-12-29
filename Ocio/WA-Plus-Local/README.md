# WA Plus Local (v1.7.0)

Extensión personal para **Chrome** y **Brave** (Manifest V3) diseñada para ejecutarse únicamente en `https://web.whatsapp.com/*`, sin servidores propios. Cuando configuras tu clave en **Extras**, usa la API oficial de **Gemini** (`generativelanguage.googleapis.com`) para traducir mensajes recibidos, citas y vistas previas al inglés.

## Qué incluye la versión 1.7.0

### Pestaña Panel
- **Traducir recibidos a Inglés (Gemini API):** difumina brevemente el texto entrante mientras traduce, reemplaza de forma segura para React el mensaje principal, la vista previa (`#pane-side`) y las citas por su traducción al inglés, y permite alternar **`Ver original / Ver traducción`** desde el menú contextual del mensaje (`↓`). Guarda caché local en `WAPlusLocalDB`.
- **Anti-borrado de texto e imágenes (DOM + IndexedDB):** guarda en `WAPlusLocalDB` el texto y una miniatura comprimida (`<= 640px`) de las imágenes visibles en tus chats. Si alguien elimina el mensaje o la imagen, muestra una tarjeta directamente en el chat indicando **Mensaje eliminado** o **Imagen eliminada**, la hora aproximada del borrado y el contenido original recuperado.
- **Historial de actualizaciones / ediciones:** si un mensaje cambia de texto (por ejemplo, lo editan), muestra una tarjeta **Actualizado / Editado** con la hora y el texto anterior (*Antes:* / *Ahora:*).
- **Detección de avisos "ver una sola vez" (1x):** identifica y etiqueta mensajes de una sola vez en WhatsApp Web para llevar un conteo local.
- **Modo privacidad (Blur reversible):** difumina mensajes, vistas previas, nombres o fotos hasta pasar el cursor por encima.
- **Limpieza rápida:** botón con doble clic para borrar la caché local.

### Pestaña Estados
- **Programador de estados (texto e imágenes):** elige texto, una imagen opcional (con vista previa y compresión automática local vía `<canvas>`), fecha y hora mediante `chrome.alarms` en un *service worker* local (`src/background.js`).
- **Almacenamiento separado de imágenes:** las imágenes programadas se guardan en IndexedDB dentro del origen de la extensión (`src/status-db.js`) y se eliminan automáticamente al borrar el estado de la cola.
- **Dos modos:** *solo preparar y avisar* (más seguro) o *intentar enviar automáticamente*.
- **Cola y registro:** muestra miniatura (si tiene imagen), estado (`Programado`, `Preparado`, `Enviado`, `Pendiente / Error`) y botones **Probar ahora** y **Eliminar**.

### Pestaña Extras
- **Traducción (Gemini API):** campo para escribir tu propia **Gemini API Key** (con botón **Ver / Ocultar**), elegir el modelo (`gemini-2.5-flash-lite` por defecto para mayor velocidad, `gemini-2.5-flash` o `gemini-2.0-flash`) y borrarla cuando quieras. Se guarda solo en `chrome.storage.local`.
- **Chat directo sin agendar:** abre `https://web.whatsapp.com/send?phone=...` sin guardar el contacto en el teléfono.
- **Respuestas rápidas (plantillas):** guarda etiquetas y textos reutilizables para insertarlos con un clic en el chat activo (o copiarlos al portapapeles si no hay chat abierto).

## Limitaciones honestas

- **Estados programados:** el navegador y una pestaña de **WhatsApp Web** deben estar abiertos a la hora programada. Como WhatsApp Web cambia su interfaz de estados con frecuencia y no ofrece API pública, el flujo automatizado (especialmente la inyección del archivo en `input[type="file"]`) es *best-effort*: si algún selector cambia, la extensión notifica y conserva el estado en la cola.
- **Archivos de una sola vez (*View Once*):** si WhatsApp Web bloquea la descarga del archivo multimedia en el navegador y solo muestra el aviso de abrirlo en el móvil, ninguna extensión puede recuperar el archivo porque el navegador nunca recibe los bytes.
- **Mensajes eliminados:** solo pueden recuperarse los mensajes que llegaron a aparecer en el DOM mientras tenías WhatsApp Web abierto.
- **Términos de servicio:** aunque esta extensión se ejecuta localmente sin servidores externos, automatizar acciones en WhatsApp Web puede incumplir sus Términos de Servicio. Úsala bajo tu responsabilidad.

## Estructura

```text
WA-Plus-Local/
├── manifest.json       # Configuración Manifest V3 (storage, alarms, notifications)
├── styles.css          # Modo privacidad y estilos de tarjetas inyectadas
├── src/
│   ├── background.js   # Service worker con chrome.alarms para estados programados
│   ├── status-db.js    # IndexedDB en el origen de la extensión para imágenes de estados
│   ├── db.js           # IndexedDB en WA Web para caché anti-borrado
│   ├── adapter.js      # Único archivo acoplado al HTML de WhatsApp Web
│   └── content.js      # Orquestador con MutationObserver y mensajería
└── popup/
    ├── popup.html
    ├── popup.css
    └── popup.js
```

## Cómo instalarla o actualizarla en Brave o Chrome

1. Abre `brave://extensions` o `chrome://extensions`.
2. Activa **Modo de desarrollador** (esquina superior derecha).
3. Si es primera vez, pulsa **Cargar descomprimida** y elige `Ocio/WA-Plus-Local`.
4. Si ya la tenías cargada, pulsa el icono de **Recargar** en la tarjeta de **WA Plus Local**.
5. Recarga `https://web.whatsapp.com/`.

## Mantenimiento

Si WhatsApp Web cambia su estructura HTML (mensajes, compositor de estados o selector de archivo), **solo debes ajustar los selectores y funciones en [src/adapter.js](src/adapter.js)**.
