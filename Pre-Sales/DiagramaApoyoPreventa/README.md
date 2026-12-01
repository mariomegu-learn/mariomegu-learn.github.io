# Mapa de ciberseguridad y apoyo preventa | Mario Mendoza

Arquitectura de referencia de la red del cliente (estado actual) y las soluciones de ciberseguridad
que se pueden cubrir sobre ella. Es HTML, CSS y JavaScript sin dependencias ni compilación.

## Cómo abrirlo

Abre `index.html` en el navegador, o levanta un servidor local desde esta carpeta:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

## Estructura

| Ruta | Contenido |
|---|---|
| `index.html` | Versión principal |
| `js/app.js` | Diagrama, arquitecturas y datos. Lo usan todas las páginas |
| `js/fx.js` | Presentación, temas, efectos y trazado de conexiones (solo la principal) |
| `js/globe.js` | Globo 3D de Internet (solo la principal) |
| `js/flows.js` | Flujos de las soluciones seleccionadas hasta su consola, en Inicio (solo la principal) |
| `js/menu.js` | Menú "Soluciones Preventa" por niveles (solo la principal) |
| `css/styles.css` | Estilos base de todas las páginas |
| `css/tema.css` | Tema de la principal, oscuro y claro |
| `assets/` | Logos, fuentes e íconos |
| `versiones/` | Diseños anteriores y sus estilos |

## Versiones anteriores

| Página | Diseño |
|---|---|
| `versiones/v1.html` | Claro con superficies de vidrio (la principal anterior) |
| `versiones/v2.html` | Azul GMS con luz cian |
| `versiones/v3.html` | Oscuro plano |

Comparten `js/app.js` y `css/styles.css` con la principal: un cambio de contenido en esos archivos
también se ve en ellas. El estado exacto de cada una en su momento está en el historial de git.

## Opciones de la página principal

- Panel lateral: el botón "Ocultar panel" del menú lo oculta y lo vuelve a mostrar (escritorio).
- Tema claro: botón del menú, o `index.html?tema=claro`.
- Efectos: siempre activos, salvo que el sistema pida reducir el movimiento. Su botón está oculto
  (`LITE_BUTTON_ENABLED` en `js/fx.js`).
- Menú "Soluciones Preventa": las arquitecturas van agrupadas en T1, T2 y T3. Los niveles y nombres se
  editan en `MENU`, en `js/menu.js`.
- Recorrido guiado: está oculto. Se activa con `TOUR_ENABLED` en `js/fx.js`, donde está documentado.

## Íconos

Los de Icons8 (`assets/icons8/`) no se guardan en git porque su licencia gratuita no permite
redistribuirlos. Si faltan las copias locales, la principal los pide en línea.

**Pendiente de licencia:** el uso gratuito de Icons8 exige un enlace visible a su sitio y el crédito
está oculto (`ICON_CREDIT_ENABLED` en `js/fx.js`). Antes de usar la página con terceros hay que
volver a mostrarlo, tener una licencia que no pida atribución o cambiar esos íconos.
Al copiar el proyecto a otro equipo, la carpeta hay que copiarla aparte para usarlo sin internet.
Antes de compartirla conviene confirmar las condiciones con Icons8.

Las versiones anteriores cargan los íconos y las fuentes desde internet.
