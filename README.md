<p align="center">
  <img src="icons/icon-192.png" width="96" alt="Icono de ListPack">
</p>

<h1 align="center">ListPack</h1>

<p align="center">
  Listas de material de montaña por peso. Una web app instalable (PWA) para iPhone y ordenador.<br>
  <a href="https://listpack.vercel.app"><b>listpack.vercel.app</b></a>
</p>

<p align="center"><a href="README.en.md">Read in English</a></p>

<p align="center"><img src="docs/login.png" width="560" alt="ListPack"></p>

## Qué hace

ListPack me ayuda a preparar la mochila antes de cada salida. Separa **peso base**,
**consumibles** y **ropa puesta**, guarda el inventario del material y tiene un *modo mochila*
para ir marcando lo que metes. Es lo que quedó de un planificador más grande que hice, reducido
a lo que uso de verdad.

- **Material** (`#/material`): listas, inventario y modo mochila (pantalla de inicio).
- **Meteo** (`#/meteo`): el tiempo para la salida.
- **Ajustes** (`#/ajustes`): cuenta, copia de seguridad y tema.

## Cómo está hecha

- **Sin compilación**: un sitio estático (`app.html`, `css/`, `js/`) con la lógica en un bundle
  ya compilado (`js/app.js`).
- **Cuenta y sincronización** con Supabase (`js/cuenta.js`): Google o correo. Los datos están en
  el dispositivo y en la cuenta; un fallo de red o de Supabase nunca bloquea la app.
- **Se siente nativa al instalarla** (`js/native.js`): pantalla completa, zonas seguras, sin
  rebote al desplazar, iconos para la pantalla de inicio del iPhone.
- **Sin conexión**: el service worker (`sw.js`) usa primero la red y solo tira de la caché sin
  conexión, así las novedades llegan al momento.
- **Privacidad**: sin analíticas ni rastreadores; la [política de privacidad](privacidad.html)
  explica qué se guarda.
- **Diseño**: verde pinar (`#12392C`) con acento piorno (`#D8F24A`), Big Shoulders y Hanken
  Grotesk alojadas en `fonts/`.

## Probarla en local

Vale cualquier servidor estático: `npx serve .` o `python -m http.server`. Al publicar cambios,
sube la versión de la caché en `sw.js` (`listpack-vN`).

## Cómo se hizo

Hecha con **programación en pareja con IA** ([Claude Code](https://claude.com/claude-code)) para
mis salidas: yo decidí qué conservar del planificador antiguo y cómo debía sentirse en el móvil,
y la IA escribió la mayor parte del código.
