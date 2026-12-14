/* COTA · capa nativa: cielo real, muelles y gestos. Se carga antes de app.js para que el primer pintado ya lleve su luz. */
(() => {
  const rad = Math.PI / 180;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;

  function settings() {
    try { return JSON.parse(localStorage.getItem("cota.v1") || "{}").settings || {}; }
    catch { return {}; }
  }
  const PENALARA = { name: "Peñalara", lat: 40.8497, lon: -3.9544 };
  const home = () => { const h = settings().home; return h && isFinite(h.lat) && isFinite(h.lon) ? h : PENALARA; };

  /* ---------- Sol ---------- */
  function altitude(date, lat, lon) {
    const d = date / 864e5 + 2440587.5 - 2451545;
    const g = (357.529 + 0.98560028 * d) * rad;
    const q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
    const e = (23.439 - 3.6e-7 * d) * rad;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const gmst = (18.697374558 + 24.06570982441908 * d) * 15;
    const ha = (gmst + lon) * rad - ra;
    return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
  }

  let dayCache = null;
  function dayInfo(now, h) {
    const key = now.toDateString() + h.lat + "," + h.lon;
    if (dayCache && dayCache.key === key) return dayCache;
    const start = new Date(now); start.setHours(0, 0, 0, 0);
    let rise = null, set = null, peak = -90, noon = null, prev = null;
    for (let m = 0; m <= 1440; m += 2) {
      const t = new Date(+start + m * 6e4);
      const a = altitude(t, h.lat, h.lon);
      if (a > peak) { peak = a; noon = t; }
      if (prev != null) {
        if (prev < -0.83 && a >= -0.83) rise = t;
        if (prev >= -0.83 && a < -0.83) set = t;
      }
      prev = a;
    }
    dayCache = { key, rise, set, noon, peak, start };
    return dayCache;
  }

  const PHASES = {
    noche:  { h: 272, t: 278, c: 1,   name: "Noche" },
    azul:   { h: 255, t: 258, c: 1.4, name: "Hora azul" },
    alba:   { h: 8,   t: 336, c: 1.5, name: "Luz de alba" },
    ocaso:  { h: 32,  t: 350, c: 1.5, name: "Luz de ocaso" },
    dorada: { h: 72,  t: 205, c: 1.2, name: "Hora dorada" },
    dia:    { h: 232, t: 252, c: 1,   name: "Pleno día" },
  };

  function phaseAt(now, h) {
    const a = altitude(now, h.lat, h.lon);
    const info = dayInfo(now, h);
    const morning = info.noon ? now < info.noon : now.getHours() < 12;
    if (a < -10) return "noche";
    if (a < -4) return "azul";
    if (a < 6) return morning ? "alba" : "ocaso";
    if (a < 16) return "dorada";
    return "dia";
  }

  function override() {
    const m = /[?&]cielo=(\w+)/.exec(location.search);
    return m && PHASES[m[1]] ? m[1] : null;
  }

  /* Convierte el color de fondo calculado a hexadecimal, porque theme-color no entiende oklch en todas partes */
  function bgHex() {
    try {
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;width:0;height:0;background:var(--bg)";
      (document.body || root).append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const c = document.createElement("canvas"); c.width = c.height = 1;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.fillStyle = color;
      x.fillRect(0, 0, 1, 1);
      const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
      return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
    } catch { return null; }
  }

  let lastSig = null;
  function applySky() {
    const s = settings();
    root.dataset.theme = s.theme || "auto";
    const now = new Date();
    const key = override() || phaseAt(now, home());
        root.dataset.sky = key;
    const sig = key + root.dataset.theme + matchMedia("(prefers-color-scheme: light)").matches;
    if (sig !== lastSig) {
      lastSig = sig;
      const hex = bgHex();
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta && hex) meta.setAttribute("content", hex);
    }
    document.querySelectorAll("[data-sun]").forEach(renderSun);
    return key;
  }

  const fmtSpan = ms => {
    const min = Math.max(1, Math.round(ms / 6e4));
    if (min < 60) return min + " min";
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
  };

  function sunState(now = new Date()) {
    const h = home();
    const info = dayInfo(now, h);
    const key = override() || phaseAt(now, h);
    let note;
    if (info.rise && now < info.rise) note = "Amanece en " + fmtSpan(info.rise - now);
    else if (info.set && now < info.set) note = "El sol se pone en " + fmtSpan(info.set - now);
    else note = "Ya ha anochecido";
    return { key, name: PHASES[key].name, place: h.name, note, info, altitude: altitude(now, h.lat, h.lon), now, h };
  }

  const NS = "http://www.w3.org/2000/svg";
  const svg = (tag, attrs = {}, ...kids) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    kids.forEach(c => n.append(c));
    return n;
  };

  /* El arco del día: la trayectoria real del sol con la posición de ahora */
  function renderSun(el) {
    const s = sunState();
    const W = 200, H = 46, top = 7, bottom = H - 4;
    const { info, h } = s;
    const minutesNow = (s.now - info.start) / 6e4;
    const samples = [];
    for (let m = 0; m <= 1440; m += 20) samples.push([m, altitude(new Date(+info.start + m * 6e4), h.lat, h.lon)]);
    const lo = Math.min(...samples.map(v => v[1])), hi = Math.max(...samples.map(v => v[1]));
    const y = a => top + (hi - a) / Math.max(1, hi - lo) * (bottom - top);
    const hz = y(0);
    const pts = samples.map(([m, a]) => (m / 1440 * W).toFixed(1) + " " + y(a).toFixed(1));
    const past = samples.filter(v => v[0] <= minutesNow).map(([m, a]) => (m / 1440 * W).toFixed(1) + " " + y(a).toFixed(1));
    const cx = minutesNow / 1440 * W, cy = y(s.altitude);
    const label = s.name + " en " + s.place + ". " + s.note + ".";
    const span = 1;
    el.replaceChildren(
      svg("svg", { class: "sunarc", viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" },
        svg("line", { class: "hz", x1: 0, x2: W, y1: hz, y2: hz }),
        svg("path", { class: "track", d: "M" + pts.join("L") }),
        past.length ? svg("path", { class: "past", d: "M" + past.join("L") }) : "",
        svg("circle", { class: "sun", cx, cy, r: 5 })),
      Object.assign(document.createElement("b"), { textContent: s.name + " en " + s.place }),
      Object.assign(document.createElement("small"), { textContent: s.note })
    );
    el.setAttribute("aria-label", label + " Abrir la meteorología.");
    return span;
  }

  /* Las crestas: tres capas fractales con perspectiva atmosférica; la semilla es el lugar, y el sol va a su altura real */
  function ridge(seed, base, amp, rough) {
    let t = seed >>> 0;
    const rnd = () => { t = (t + 0x6D2B79F5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
    const N = 256, y = new Array(N + 1).fill(0);
    y[0] = rnd(); y[N] = rnd();
    let scale = 1;
    for (let step = N; step > 1; step >>= 1) {
      scale *= rough;
      for (let i = step >> 1; i < N; i += step) y[i] = (y[i - (step >> 1)] + y[i + (step >> 1)]) / 2 + (rnd() - .5) * scale * 2;
    }
    const peaks = [0, 1, 2, 3].map(() => ({ c: rnd(), w: .035 + rnd() * .07, h: .5 + rnd() * .5 }));
    const pts = y.map((v, i) => {
      const u = i / N;
      const env = peaks.reduce((m, p) => Math.max(m, p.h * (1 - Math.min(1, Math.abs(u - p.c) / (p.w * 3))) ** 1.25), .16);
      return ((i / N * 1200).toFixed(1)) + " " + (base - amp * (env + v * .36)).toFixed(1);
    });
    return "M" + pts.join("L");
  }
  function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function skyArt() {
    const s = sunState();
    const { info } = s;
    const m = (s.now - info.start) / 6e4;
    let frac = 0.5;
    if (info.rise && info.set) frac = (m - (info.rise - info.start) / 6e4) / ((info.set - info.rise) / 6e4);
    const phone = matchMedia("(max-width:900px)").matches;
    const heroW = phone ? Math.max(280, innerWidth - 32) : Math.max(500, Math.min(innerWidth, 1320 + 264) - 320);
    const artH = phone ? 340 * .66 : 296 * .8;
    const scale = Math.max(heroW / 1200, artH / 320), visW = heroW / scale;
    const x = 600 - visW / 2 + visW * (.12 + Math.min(1, Math.max(0, frac)) * .76);
    const norm = Math.max(0, Math.min(1, s.altitude / Math.max(10, info.peak)));
    /* En iPhone el bloque de temperatura ocupa la parte baja: el sol se mantiene en el cielo libre de encima */
    const y = phone ? 320 - (artH + (340 - artH) - (168 - norm * 56)) / scale : 215 - (Math.max(-4, s.altitude) / Math.max(10, info.peak)) * 150;
    const seed = hash(s.place || "COTA");
    const far = ridge(seed + 1, 244, 92, .72), mid = ridge(seed + 2, 276, 78, .7), near = ridge(seed + 3, 308, 54, .66);
    const close = d => d + "V320H0Z";
    const glow = svg("radialGradient", { id: "skyglow" },
      svg("stop", { offset: "0", "stop-color": "#fff", "stop-opacity": ".55" }),
      svg("stop", { offset: ".28", "stop-color": "#fff", "stop-opacity": ".2" }),
      svg("stop", { offset: "1", "stop-color": "#fff", "stop-opacity": "0" }));
    return svg("svg", { class: "sky-art", viewBox: "0 0 1200 320", preserveAspectRatio: "xMidYMax slice", "aria-hidden": "true" },
      svg("defs", {}, glow),
      s.altitude > (phone ? 0 : -6) ? svg("g", { class: "sunlayer" },
        svg("circle", { fill: "url(#skyglow)", cx: x, cy: y, r: 110 }),
        svg("circle", { class: "sky-sun", cx: x, cy: y, r: 13 })) : "",
      svg("g", { class: "ly ly1" }, svg("path", { class: "r1", d: close(far) }), svg("path", { class: "edge", d: far })),
      svg("g", { class: "ly ly2" }, svg("path", { class: "r2", d: close(mid) })),
      svg("g", { class: "ly ly3" }, svg("path", { class: "r3", d: close(near) })));
  }

  /* ---------- Muelle interrumpible (amortiguación y respuesta, como en iOS) ---------- */
  function spring({ from, to, velocity = 0, response = 0.36, damping = 1, onUpdate, onDone }) {
    if (reduced()) { onUpdate(to); onDone && onDone(); return { stop() {}, get value() { return to; }, get velocity() { return 0; } }; }
    const w = 2 * Math.PI / response;
    const k = w * w, c = 2 * damping * w;
    let x = from, v = velocity, last = performance.now(), raf = 0, alive = true;
    const tick = t => {
      if (!alive) return;
      let dt = Math.min(0.032, (t - last) / 1000); last = t;
      for (let i = 0; i < 4; i++) {
        const h = dt / 4;
        v += (-k * (x - to) - c * v) * h;
        x += v * h;
      }
      if (Math.abs(x - to) < 0.2 && Math.abs(v) < 4) { x = to; onUpdate(x); alive = false; onDone && onDone(); return; }
      onUpdate(x);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return { stop() { alive = false; cancelAnimationFrame(raf); }, get value() { return x; }, get velocity() { return v; } };
  }
  const project = (v, d = 0.998) => (v / 1000) * d / (1 - d);
  const rubber = (o, dim, c = 0.55) => (o * dim * c) / (dim + c * Math.abs(o));

  /* ---------- Salida de los diálogos ---------- */
  /* La app cierra y elimina el diálogo en la misma línea: un fantasma visual hace la salida sin tocar esa lógica */
  const nativeClose = HTMLDialogElement.prototype.close;
  function ghostOut(d) {
    if (reduced() || !d.open || !d.isConnected) return;
    const r = d.getBoundingClientRect();
    if (!r.width) return;
    const ghost = d.cloneNode(true);
    ghost.removeAttribute("open");
    ghost.removeAttribute("id");
    ghost.classList.add("dlg-ghost");
    ghost.style.cssText = `display:block;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;inset-block-end:auto;transform:none`;
    const scrim = Object.assign(document.createElement("div"), { className: "dlg-ghost-scrim" });
    document.body.append(scrim, ghost);
    const sheet = matchMedia("(max-width:900px)").matches;
    const anim = sheet
      ? ghost.animate([{ transform: "none" }, { transform: `translateY(${innerHeight - r.top}px)` }], { duration: 260, easing: "cubic-bezier(.32,.72,0,1)", fill: "forwards" })
      : ghost.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.97)" }], { duration: 140, easing: "ease-out", fill: "forwards" });
    scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: sheet ? 260 : 140, fill: "forwards" });
    anim.onfinish = () => { ghost.remove(); scrim.remove(); };
    anim.oncancel = anim.onfinish;
  }
  HTMLDialogElement.prototype.close = function (...a) { ghostOut(this); d0(this); return nativeClose.apply(this, a); };
  const d0 = d => { d.style.transform = ""; };

  function dismissDialog(d) {
    const x = d.querySelector('.panel-h [title="Cerrar"]');
    if (x) { x.click(); return; }
    d.dispatchEvent(new Event("cancel", { cancelable: true }));
    if (d.isConnected) { d.close(); d.remove(); } else ghostGone(d);
  }
  const ghostGone = () => {};

  /* Arrastrar una hoja de diálogo: sigue al dedo, se resiste hacia arriba y hereda la velocidad al soltar */
  document.addEventListener("pointerdown", e => {
    if (!matchMedia("(max-width:900px)").matches || !e.isPrimary) return;
    const head = e.target.closest && e.target.closest("dialog .panel-h");
    if (!head || e.target.closest("button,a,input,select")) return;
    const d = head.closest("dialog");
    const startY = e.clientY, startT = performance.now();
    let dy = 0, hist = [{ y: e.clientY, t: startT }];
    head.setPointerCapture(e.pointerId);
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      const raw = ev.clientY - startY;
      dy = raw < 0 ? rubber(raw, d.offsetHeight) : raw;
      d.style.animation = "none";
      d.style.transform = `translateY(${dy}px)`;
      hist.push({ y: ev.clientY, t: performance.now() }); if (hist.length > 5) hist.shift();
    };
    const up = ev => {
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
      head.removeEventListener("pointercancel", up);
      const a = hist[0], b = hist[hist.length - 1];
      const v = (b.y - a.y) / Math.max(1, b.t - a.t) * 1000;
      if (dy + project(v, 0.99) > d.offsetHeight * 0.4 && dy > 0) { dismissDialog(d); return; }
      spring({ from: dy, to: 0, velocity: v, response: 0.32, damping: 0.86, onUpdate: x => { d.style.transform = x ? `translateY(${x}px)` : ""; } });
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
    head.addEventListener("pointercancel", up);
  });

  /* ---------- Control segmentado: la selección viaja ---------- */
  document.addEventListener("click", e => {
    const tab = e.target.closest && e.target.closest(".tab");
    if (!tab || reduced()) return;
    const prev = tab.closest(".tabs").querySelector(".tab.on");
    if (!prev || prev === tab) return;
    const a = prev.getBoundingClientRect(), idx = [...tab.parentNode.children].indexOf(tab);
    const host = tab.closest(".page") || document;
    queueMicrotask(() => {
      const list = host.querySelector(".tabs"); if (!list) return;
      const on = list.children[idx]; if (!on) return;
      const b = on.getBoundingClientRect();
      on.animate?.(
        [{ transform: `translateX(${a.left - b.left}px) scaleX(${a.width / b.width})` }, { transform: "none" }],
        { duration: 300, easing: "cubic-bezier(.32,.72,0,1)", pseudoElement: "::before" });
    });
  }, true);

  /* ---------- Pestañas: píldora con muelle ---------- */
  let pillAnim = null, pillX = null;
  function syncPill(animate) {
    const bar = document.querySelector(".tabbar"); if (!bar) return;
    let pill = bar.querySelector(".tab-pill");
    if (!pill) { pill = document.createElement("span"); pill.className = "tab-pill"; bar.prepend(pill); }
    const more = bar.querySelector("[data-more]");
    const linkOn = bar.querySelector("a.on");
    if (more) more.classList.toggle("on", !linkOn);
    const on = linkOn || more; if (!on) return;
    const br = bar.getBoundingClientRect(), r = on.getBoundingClientRect();
    if (!br.width) return;
    const x = r.left - br.left;
    pill.style.width = r.width + "px";
    pillAnim && pillAnim.stop();
    if (!animate || pillX == null) { pillX = x; pill.style.transform = `translateX(${x}px)`; return; }
    const v = pillAnim ? pillAnim.velocity : 0;
    pillAnim = spring({ from: pillX, to: x, velocity: v, response: 0.34, damping: 0.82, onUpdate: n => { pillX = n; pill.style.transform = `translateX(${n}px)`; } });
  }

  /* ---------- Título grande que pasa a la barra ---------- */
  let scrollQueued = false;
  function syncScroll() {
    scrollQueued = false;
    const y = scrollY;
    root.classList.toggle("scrolled", y > 6);
    const h1 = document.querySelector("#view .page-head h1");
    const bar = document.querySelector(".topbar");
    if (!h1 || !bar) { root.classList.remove("title-away"); return; }
    root.classList.toggle("title-away", h1.getBoundingClientRect().bottom < bar.getBoundingClientRect().bottom - 6);
  }
  addEventListener("scroll", () => { if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(syncScroll); } }, { passive: true });

  /* ---------- Rutas en iPhone: hoja con tres posiciones ---------- */
  let sheetCtl = null;
  function attachRouteSheet() {
    sheetCtl && sheetCtl.destroy(); sheetCtl = null;
    const sheet = document.querySelector(".route-sheet");
    if (!sheet || !matchMedia("(max-width:900px)").matches) return;
    let anim = null, y = 0, detents = [0, 0, 0];
    const set = v => { y = v; sheet.style.transform = `translate3d(0,${v}px,0)`; };
    const measure = () => {
      const H = sheet.offsetHeight;
      const stats = sheet.querySelector(".route-stats");
      const bar = document.querySelector(".tabbar");
      const sr = sheet.getBoundingClientRect();
      const peekContent = stats ? stats.getBoundingClientRect().bottom - sr.top : 170;
      const barSpace = bar ? innerHeight - bar.getBoundingClientRect().top : 80;
      const peek = Math.min(H * .62, peekContent + barSpace + 10);
      root.style.setProperty("--sheet-peek", peek + "px");
      detents = [0, Math.round(H * .46), Math.round(H - peek)];
      return detents;
    };
    const snapTo = (target, v = 0) => {
      anim && anim.stop();
      sheet.classList.toggle("full", target === detents[0]);
      if (target !== detents[0]) sheet.scrollTop = 0;
      anim = spring({ from: y, to: target, velocity: v, response: 0.38, damping: v ? 0.84 : 1, onUpdate: set });
    };
    measure(); set(detents[2]);
    requestAnimationFrame(() => { measure(); set(detents[2]); });

    let drag = null;
    const down = e => {
      if (!e.isPrimary || (e.pointerType === "mouse" && e.button)) return;
      if (e.target.closest("input,select,textarea")) return;
      const inGrab = e.target.closest(".grabber,.route-head");
      if (sheet.classList.contains("full") && !(inGrab || sheet.scrollTop <= 0)) return;
      anim && anim.stop();
      drag = { id: e.pointerId, y0: e.clientY, s0: y, active: false, hist: [{ y: e.clientY, t: performance.now() }] };
    };
    const move = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.y0;
      if (!drag.active) {
        if (Math.abs(dy) < 8) return;
        if (sheet.classList.contains("full") && dy < 0 && !e.target.closest(".grabber,.route-head")) { drag = null; return; }
        drag.active = true;
        sheet.setPointerCapture(e.pointerId);
      }
      let n = drag.s0 + dy;
      const [lo, , hi] = detents;
      if (n < lo) n = lo - rubber(lo - n, sheet.offsetHeight);
      if (n > hi) n = hi + rubber(n - hi, sheet.offsetHeight);
      set(n);
      drag.hist.push({ y: e.clientY, t: performance.now() }); if (drag.hist.length > 5) drag.hist.shift();
    };
    const up = () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.active) return;
      const a = d.hist[0], b = d.hist[d.hist.length - 1];
      const v = (b.y - a.y) / Math.max(1, b.t - a.t) * 1000;
      const end = y + project(v, 0.995);
      const target = detents.reduce((best, t) => Math.abs(t - end) < Math.abs(best - end) ? t : best, detents[2]);
      snapTo(target, v);
    };
    const focus = e => { if (e.target.matches("input,textarea,select")) { measure(); snapTo(detents[0]); } };
    const resize = () => {
      const at = detents.indexOf(y); measure();
      set(detents[at < 0 ? 2 : at]);
    };
    sheet.addEventListener("pointerdown", down);
    sheet.addEventListener("pointermove", move);
    sheet.addEventListener("pointerup", up);
    sheet.addEventListener("pointercancel", up);
    sheet.addEventListener("focusin", focus);
    addEventListener("resize", resize);
    const ro = new ResizeObserver(() => { if (y === detents[2]) { measure(); set(detents[2]); } });
    const st = sheet.querySelector(".route-stats"); st && ro.observe(st);
    sheetCtl = { destroy() { anim && anim.stop(); removeEventListener("resize", resize); ro.disconnect(); } };
  }

  /* Margen visible del mapa para encuadrar la ruta entre los paneles flotantes */
  function mapPad() {
    if (matchMedia("(max-width:900px)").matches) {
      const p = parseFloat(getComputedStyle(root).getPropertyValue("--sheet-peek")) || 220;
      return { paddingTopLeft: [36, 70], paddingBottomRight: [64, p + 24] };
    }
    const profile = document.querySelector(".route-profile");
    const side = parseFloat(getComputedStyle(root).getPropertyValue("--side-w")) || 252;
    return { paddingTopLeft: [side + 44, 40], paddingBottomRight: [372 + 80, (profile ? profile.offsetHeight : 180) + 50] };
  }

  /* ---------- Atajos de Mac ---------- */
  const SHORTCUTS = ["/", "/rutas", "/meteo", "/material", "/refugios", "/nutricion", "/formacion", "/productos", "/federaciones"];
  addEventListener("keydown", e => {
    if (!e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === ",") { e.preventDefault(); location.hash = "#/ajustes"; return; }
    const i = +e.key;
    if (i >= 1 && i <= SHORTCUTS.length) { e.preventDefault(); location.hash = "#" + SHORTCUTS[i - 1]; }
  });

  /* ---------- Eventos de la app ---------- */
  addEventListener("cota:route", () => {
    syncPill(true);
    syncScroll();
    attachRouteSheet();
  });
  addEventListener("cota:profile", () => { applySky(); });
  addEventListener("resize", () => syncPill(false));
  matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", applySky);
  /* La luz cambia sola: se revisa cada minuto y al volver a la app */
  let lastKey = null;
  const tick = () => { const k = applySky(); if (k !== lastKey) lastKey = k; };
  setInterval(tick, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });

  window.CotaUI = { applySky, renderSun, sunState, skyArt, mapPad, syncPill, spring };
  applySky();
})();
