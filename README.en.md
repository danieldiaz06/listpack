<p align="center">
  <img src="icons/icon-192.png" width="96" alt="ListPack icon">
</p>

<h1 align="center">ListPack</h1>

<p align="center">
  Gear lists for the mountains, by weight. An installable web app (PWA) for iPhone, Android, Linux and Windows.<br>
  <a href="https://listpack.vercel.app"><b>listpack.vercel.app</b></a>
</p>

<p align="center">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-installable-5a0fc8">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-auth%20%26%20sync-3ecf8e?logo=supabase&logoColor=white">
  <img alt="Vercel" src="https://img.shields.io/badge/hosted%20on-Vercel-000?logo=vercel">
</p>

<p align="center"><a href="README.md">Leer en español</a></p>

<p align="center"><img src="docs/login.png" width="560" alt="ListPack"></p>

## What it does

ListPack helps me pack before each outing. It separates **base weight**, **consumables** and
**worn clothing**, keeps an inventory of my gear, and has a *backpack mode* to tick things off
while packing. It is what remained of a bigger planner I had built, cut down to the parts I
actually use.

- **Gear** (`#/material`): lists, inventory and backpack mode (home screen).
- **Weather** (`#/meteo`): the forecast for the outing.
- **Settings** (`#/ajustes`): account, backup and theme.

## Install

In the browser: iPhone (Safari), Share → **Add to Home Screen**; Chrome or Edge, the install icon.

**Android app:** [download ListPack.apk](https://github.com/danieldiaz06/listpack/releases/latest/download/ListPack.apk) (Android 8 or later). It opens this same web app full screen with the phone's
Chrome, so it is tiny and shares the account and data with it.

**Linux:** [download ListPack-linux.sh](https://github.com/danieldiaz06/listpack/releases/latest/download/ListPack-linux.sh) and run `bash ListPack-linux.sh`. It adds the app to the menu in its own window,
using Chrome, Chromium, Brave, Edge or Vivaldi; other browsers open it in a tab. Remove it with `bash ListPack-linux.sh desinstalar`.

It updates itself everywhere: you always get the latest version of the web app.

## How it's built

- **No build step**: a static site (`app.html`, `css/`, `js/`), with the app logic in a
  pre-built bundle (`js/app.js`).
- **Account and sync** with Supabase (`js/cuenta.js`): Google or email sign-in. Data lives on the
  device and in the account; a temporary network or Supabase outage never locks the app.
- **Feels native when installed** (`js/native.js`): standalone display, safe areas, no
  rubber-band scrolling, iOS home screen icons.
- **Offline**: a service worker (`sw.js`) uses the network first and falls back to the cache only
  without a connection, so updates arrive immediately.
- **Privacy**: no analytics or trackers; the [privacy policy](privacidad.html) explains what is stored.
- **Design**: pine green (`#12392C`) with a broom-yellow accent (`#D8F24A`), Big Shoulders and
  Hanken Grotesk, self-hosted in `fonts/`.
- **Android and Linux**: a Trusted Web Activity in [`android/`](android) and a script in [`linux/`](linux); the web app is not bundled.

## Run it locally

Any static server works:

```bash
npx serve .        # or: python -m http.server
```

When publishing changes, bump the cache version in `sw.js` (`listpack-vN`).

## How it was made

Built with **AI pair programming** ([Claude Code](https://claude.com/claude-code)) for my own
trips: I defined what to keep from the old planner and how it should feel on the phone, and
the AI wrote most of the code.
