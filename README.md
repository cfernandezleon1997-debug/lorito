# Lorito — Habla idiomas sin miedo

**Lorito** es una aplicación web progresiva (PWA) gratuita pensada para que hispanohablantes (con guiños de Perú y español latino neutro) aprendan **inglés estadounidense** y **portugués de Brasil** practicando en voz alta junto a **Pico**, un guacamayo rojo.

Está construida íntegramente con **HTML, CSS y JavaScript ES2022 nativos**, sin frameworks ni paso de compilación, y diseñada para funcionar tanto en la raíz como bajo una subruta (por ejemplo, `https://<usuario>.github.io/lorito/`).

---

## Funcionalidades principales

- **Onboarding guiado (`#/bienvenida`)**: personaliza idioma, motivo, meta diaria, mini-test de nivel opcional (A1/A2) y prueba de micrófono con respaldo de teclado.
- **Ruta de aprendizaje (`#/ruta` y `#/leccion/:lang/:id`)**: 15 lecciones por idioma (inglés y portugués) con 5 tipos de ejercicio (`listen_repeat`, `speak_translate`, `choice`, `match`, `dialogue`), calificación palabra por palabra accesible para daltonismo (`✓` verde, `~` cercano, `✗` rojo subrayado) y pronunciación al tocar cada palabra.
- **Charla con Pico (`#/charla`)**: práctica conversacional por temas con correcciones explicadas, traducción opcional y cuota diaria controlada.
- **Modo Sin Filtro (+18) (`#/sin-filtro`)**: humor peruano picante sobre la pronunciación, apagado por defecto, con verificación de mayoría de edad y botón de apagado inmediato en Lección y Charla.
- **Repaso espaciado y Juegos (`#/tarjetas`, `#/juegos`)**: flashcards Leitner y 3 minijuegos (`Rayo 60 s`, `Oído fino`, `Arma la frase`) con vocabulario de lecciones completadas.
- **Tienda de Pico y Amigos (`#/tienda`, `#/amigos`)**: 12 accesorios SVG (incluyendo chullo y poncho andino), tarjetas de amistad compartibles por enlace (`#/amigos?add=...`) y podio semanal local u opcionalmente en línea.

---

## Cómo correr en local

No requiere `npm install` ni build. Desde la raíz del repositorio, sirve los archivos estáticos en el puerto `8080`:

```bash
npx serve . -l 8080
```

O con Python 3:

```bash
python3 -m http.server 8080
```

Luego abre `http://localhost:8080/` en tu navegador (preferiblemente Chrome para reconocimiento de voz; si tu navegador no soporta reconocimiento de voz, Lorito activa el modo teclado automáticamente).

> **Nota temporal previa a la integración del Módulo B**: mientras los archivos de voz/IA/feedback (`js/speech`, `js/ai`, `js/feedback`) no estén unidos a la rama actual, puedes previsualizar la interfaz con dobles locales abriendo `http://localhost:8080/?mock=1`.

Para correr las pruebas unitarias del núcleo (Node.js 20+):

```bash
node --test tests/core
```

---

## Cómo configurar `config.js`

Edita [config.js](config.js) en la raíz del proyecto:

```js
export const CONFIG = {
  appName: "Lorito",
  proxyUrl: "",                            // Ej. "https://lorito-ai.<sub>.workers.dev"
  geminiModel: "gemini-flash-lite-latest", // ID exacto del modelo en Google AI Studio
  dailyAiLimit: 20,                        // Límite local diario de mensajes de charla
  maxUserChars: 300,                       // Largo máximo por mensaje del usuario
  firebase: null                           // Opcional: { apiKey, authDomain, projectId, appId }
};
```

- **`proxyUrl`**: URL del Cloudflare Worker que reenvía peticiones a Gemini sin exponer tu API key. Si queda vacío, el usuario puede usar el modo **"Mi propia clave de Gemini"** en `#/ajustes` o desactivar la IA (`off`).
- **`firebase`**: si es `null`, la sección de Amigos funciona 100 % local mediante intercambio de tarjetas por enlace y podio local. Si configuras un proyecto Firebase (con autenticación anónima y `firebase/firestore.rules` publicadas), la tabla semanal se sincroniza en línea.

---

## Cómo publicar en GitHub Pages

1. Sube el repositorio a GitHub (por ejemplo `https://<usuario>.github.io/lorito/`).
2. Ve a **Settings → Pages**, elige **Deploy from a branch**, selecciona `main` y carpeta `/ (root)`.
3. Todas las rutas de `index.html`, módulos ES, `manifest.webmanifest` y `sw.js` son relativas (`./`), por lo que la PWA y el Service Worker funcionan directamente bajo `/lorito/`.
4. Si usas el proxy de IA, añade tu origen (`https://<usuario>.github.io`) a `ALLOWED_ORIGINS` en el Worker.

---

## Aviso de privacidad

- **Progreso local**: tu perfil, racha, monedas, lecciones, tarjetas, amigos y ajustes se guardan únicamente en tu navegador (`localStorage` bajo el prefijo `lorito:v1:`). Puedes exportar o borrar todos tus datos en `#/ajustes` (la exportación omite siempre tu `ownApiKey`).
- **Reconocimiento de voz (STT)**: usa la Web Speech API del navegador. En navegadores como Chrome, el audio dictado puede enviarse a los servidores del proveedor del navegador para transcribirlo y requiere conexión a internet. Lorito no graba ni almacena archivos de audio.
- **Charla con IA (Gemini)**: los mensajes que envías en `#/charla` se procesan mediante Gemini a través del proxy configurado (`proxyUrl`) o directamente desde tu navegador usando tu clave propia (`ownApiKey`, enviada únicamente en el encabezado `x-goog-api-key`). Nunca compartas datos personales en la charla.
- **Tarjetas compartidas y podio**: al compartir tu tarjeta (`#/amigos?add=...`), el enlace incluye únicamente tu código de amigo, nombre, XP semanal e identificador de semana ISO. Si `CONFIG.firebase` está habilitado, esos mismos datos de puntuación semanal (y el atuendo equipado de Pico) se publican para mostrar el podio semanal con tus amigos.

---

## Créditos

- **Módulo A** (`js/core`, `content`, `firebase`): núcleo de estado, calificación, SRS, minijuegos, amigos y cursos de inglés y portugués.
- **Módulo B** (`js/speech`, `js/ai`, `js/feedback`, `worker`): síntesis/reconocimiento de voz, integración Gemini, banco de frases y proxy Cloudflare Worker.
- **Módulo C** (`css`, `assets`, `js/app.js`, `js/router.js`, `js/ui`, PWA): identidad visual original *"Selva al atardecer"*, mascota Pico y 12 accesorios en SVG inline, 13 pantallas accesibles y soporte PWA/offline.
