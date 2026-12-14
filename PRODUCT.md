# Product

## Platform

web (PWA instalable en iPhone y Mac)

## Producto

ListPack: listas de material de montaña por peso. Separa peso base, consumibles y ropa puesta, y ayuda a preparar la mochila antes de cada salida. Es lo que queda del antiguo planificador COTA, reducido a lo que se usa de verdad.

## Pantallas

- Material (`#/material`): listas, inventario y modo mochila. Es la pantalla de inicio.
- Meteo (`#/meteo`).
- Ajustes (`#/ajustes`): cuenta, copia de seguridad y tema.
- `privacidad.html`: política de privacidad.

## Técnica

- Sitio estático sin build: `app.html`, `css/styles.css` y un bundle ya compilado (`js/app.js`) del que no hay fuentes en el proyecto. `index.html` solo redirige a `app.html#/material`.
- Cuenta y sincronización en `js/cuenta.js` (+ `css/cuenta.css`) con Supabase (`vendor/supabase/supabase.js`, plan gratuito).
- `js/native.js`: ajustes para que se sienta nativa al instalarla.
- PWA: `manifest.webmanifest` y `sw.js` (red primero; la caché solo se usa sin conexión). Al publicar cambios, sube la versión en `sw.js` (`listpack-vN`).
- Alojamiento: Vercel, proyecto `listpack` (uso personal, plan Hobby).

## Diseño

Paleta verde pinar (`#12392C`) con acento piorno (`#D8F24A`); tipografías Big Shoulders (títulos) y Hanken Grotesk (texto), en `fonts/`. Los valores viven en `css/styles.css`.
