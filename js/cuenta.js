/* COTA · acceso obligatorio y sincronización de cota.v1 con Supabase. Hace falta red para entrar la primera vez; con una sesión guardada, la app abre siempre, también sin red o si Supabase no responde. */
(() => {
  const SUPABASE_URL = "https://zymoanxpakqryizuopfj.supabase.co";
  const SUPABASE_CLAVE = "sb_publishable_a4pNFn2FdJiMEDzLAeQddQ_zxUTP6md"; /* Clave pública por diseño: la protección está en RLS */
  const K_DATOS = "cota.v1", K_META = "cota.sync", K_PREVIO = "cota.v1.previo", K_AUTH = "cota.auth", K_DUENO = "cota.dueno";
  const ESPERA_MS = 3000;

  const escribir = Storage.prototype.setItem;
  const leer = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const poner = (k, v) => { try { escribir.call(localStorage, k, v); return true; } catch { return false; } };
  const haySesionGuardada = () => !!leer(K_AUTH);

  /* Los enlaces de correo y Google vuelven con los tokens en el hash: se retiran antes de que app.js lo lea como ruta */
  const retorno = (() => {
    const h = location.hash || "";
    if (!h.includes("access_token=") && !h.includes("error_description=")) return null;
    const p = new URLSearchParams(h.slice(1));
    history.replaceState(null, "", location.pathname + location.search + "#/");
    return { acceso: p.get("access_token"), refresco: p.get("refresh_token"), tipo: p.get("type"), fallo: p.get("error_description") };
  })();

  /* Se decide antes de que app.js pinte, para que la app no asome detrás del acceso */
  const bloqueada = !!retorno || !haySesionGuardada();
  if (bloqueada) document.documentElement.classList.add("sin-sesion");

  const metaVacia = () => ({ uid: null, version: null, sucio: false, ultima: null });
  function meta() {
    try { return { ...metaVacia(), ...JSON.parse(leer(K_META) || "{}") }; }
    catch { return metaVacia(); }
  }
  const guardarMeta = cambios => poner(K_META, JSON.stringify({ ...meta(), ...cambios }));

  /* Los datos locales pertenecen a una cuenta: si entra otra en este dispositivo, no se le muestran ni se suben a su nube */
  function adoptarCuenta(uid) {
    const dueno = leer(K_DUENO);
    if (dueno && dueno !== uid) {
      try { localStorage.removeItem(K_DATOS); localStorage.removeItem(K_PREVIO); } catch {}
      guardarMeta({ ...metaVacia(), uid });
    } else if (meta().uid !== uid) {
      guardarMeta({ ...metaVacia(), uid });
    }
    poner(K_DUENO, uid);
  }

  /* jsonb reordena las claves: para comparar hay que normalizar */
  function canon(v) {
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])]));
    return v;
  }
  const iguales = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
  const localParseado = () => { try { const t = leer(K_DATOS); return t ? JSON.parse(t) : null; } catch { return null; } };

  /* ---------- Cliente ---------- */
  let clientePromesa = null;
  function cliente() {
    if (clientePromesa) return clientePromesa;
    clientePromesa = new Promise((ok, mal) => {
      const crear = () => ok(window.supabase.createClient(SUPABASE_URL, SUPABASE_CLAVE, {
        auth: { storageKey: K_AUTH, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      }));
      if (window.supabase) return crear();
      const s = document.createElement("script");
      s.src = "vendor/supabase/supabase.js";
      s.onload = crear;
      s.onerror = () => { clientePromesa = null; mal(new Error("sin_red")); };
      document.head.append(s);
    });
    return clientePromesa;
  }

  /* ---------- Sincronización ---------- */
  let estado = bloqueada ? "fuera" : "sincronizando", conflicto = null, enCurso = false, repetir = false, temporizador = null, marca = 0;

  function fijarEstado(n) { estado = n; pintar(); }

  /* La sesión ya no existe: se conservan los datos locales y se vuelve a pedir el acceso */
  function expulsar() {
    guardarMeta(metaVacia());
    estado = "fuera";
    if (!bloqueada) location.reload();
  }

  /* Cualquier cambio de cota.v1 (lo escribe app.js) queda pendiente de subir */
  Storage.prototype.setItem = function (k, v) {
    const cambia = this === localStorage && k === K_DATOS && leer(K_DATOS) !== String(v);
    escribir.call(this, k, v);
    if (!cambia) return;
    marca++;
    if (!meta().uid) return;
    guardarMeta({ sucio: true });
    clearTimeout(temporizador);
    temporizador = setTimeout(sincronizar, ESPERA_MS);
  };

  async function subir(sb, base) {
    const marcaInicial = marca;
    const datos = localParseado();
    if (!datos) return true;
    const { data, error } = await sb.rpc("guardar_estado", { p_datos: datos, p_version_base: base });
    if (error) throw error;
    if (data == null) return false; /* Otro dispositivo guardó antes */
    guardarMeta({ version: data, sucio: marca !== marcaInicial, ultima: Date.now() });
    return true;
  }

  function aplicar(fila) {
    const previo = leer(K_DATOS);
    if (previo) poner(K_PREVIO, previo);
    poner(K_DATOS, JSON.stringify(fila.datos));
    guardarMeta({ version: fila.version, sucio: false, ultima: Date.now() });
    location.reload();
  }

  async function sincronizar() {
    if (!haySesionGuardada()) return expulsar();
    if (enCurso) { repetir = true; return; }
    if (navigator.onLine === false) return fijarEstado("sin_red");
    enCurso = true;
    try {
      const sb = await cliente();
      const { data: { session }, error: fallo } = await sb.auth.getSession();
      if (!session) {
        /* Si la biblioteca conserva la sesión guardada, el fallo es temporal (red o Supabase pausado): nunca se bloquea la app por eso */
        if (haySesionGuardada()) throw fallo || new Error("sesion_no_disponible");
        return expulsar();
      }
      adoptarCuenta(session.user.id);
      fijarEstado("sincronizando");

      for (let intento = 0; intento < 2; intento++) {
        const { data: fila, error } = await sb.from("estados").select("datos, version, actualizado").maybeSingle();
        if (error) throw error;
        const m = meta(), local = localParseado();

        if (!fila) {
          if (!local || await subir(sb, 0)) return fijarEstado("al_dia");
          continue;
        }
        if (m.version === fila.version) {
          if (!m.sucio || await subir(sb, fila.version)) return fijarEstado("al_dia");
          continue;
        }
        if (!local || (m.version != null && !m.sucio)) return aplicar(fila);
        if (iguales(local, fila.datos)) {
          guardarMeta({ version: fila.version, sucio: false, ultima: Date.now() });
          return fijarEstado("al_dia");
        }
        conflicto = fila;
        fijarEstado("conflicto");
        return pedirDecision();
      }
      fijarEstado("error");
    } catch (err) {
      console.warn("COTA: no se pudo sincronizar", err);
      fijarEstado(navigator.onLine === false ? "sin_red" : "error");
    } finally {
      enCurso = false;
      if (repetir) { repetir = false; setTimeout(sincronizar, 0); }
    }
  }

  async function resolver(usarNube) {
    const fila = conflicto;
    if (!fila) return;
    conflicto = null;
    if (usarNube) return aplicar(fila);
    fijarEstado("sincronizando");
    try {
      const sb = await cliente();
      if (!await subir(sb, fila.version)) return sincronizar();
      fijarEstado("al_dia");
    } catch (err) {
      console.warn("COTA: no se pudo subir", err);
      conflicto = fila;
      fijarEstado("conflicto");
    }
  }

  async function recuperarAnterior() {
    const sb = await cliente();
    const { data, error } = await sb.from("estados").select("datos_previos").maybeSingle();
    if (error) throw error;
    if (!data?.datos_previos) return false;
    const actual = leer(K_DATOS);
    if (actual) poner(K_PREVIO, actual);
    poner(K_DATOS, JSON.stringify(data.datos_previos));
    guardarMeta({ sucio: true });
    location.reload();
    return true;
  }

  /* ---------- Diálogos ---------- */
  const fechaCorta = v => new Date(v).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  function dialogo(titulo, cuerpo, acciones) {
    const { e, b, ne } = window.CotaKit;
    const d = e("dialog", null);
    const cerrar = () => { d.close(); d.remove(); };
    d.append(
      e("div", { class: "panel-h" }, e("div", { class: "t" }, ne(titulo, "b")), b(null, { icon: "x", cls: "ghost sm icon", title: "Cerrar", onClick: cerrar })),
      e("div", { class: "panel-b" }, cuerpo),
      e("div", { class: "foot" }, acciones.map(([texto, cls, fn]) => b(texto, { cls, onClick: () => { cerrar(); fn && fn(); } })))
    );
    d.addEventListener("cancel", () => d.remove());
    document.body.append(d);
    d.showModal();
  }

  function pedirDecision() {
    if (!conflicto || !window.CotaKit || document.querySelector("dialog[open]")) return;
    const { e } = window.CotaKit;
    dialogo("Hay dos versiones de tus datos", e("p", { class: "muted" },
      `La nube se guardó por última vez el ${fechaCorta(conflicto.actualizado)} y este dispositivo tiene cambios distintos. Elige cuál conservar; la otra queda como copia anterior.`),
      [["Decidir luego", "ghost"], ["Usar este dispositivo", "", () => resolver(false)], ["Usar la nube", "primary", () => resolver(true)]]);
  }

  function mensajeError(err) {
    const t = String(err?.message || "").toLowerCase();
    if (err?.status === 429 || t.includes("rate limit") || t.includes("seconds")) return "Demasiados intentos. Espera un poco y vuelve a probar.";
    if (t.includes("signups not allowed") || t.includes("signup is disabled")) return "El registro de cuentas nuevas está cerrado.";
    if (t.includes("invalid login")) return "El correo o la contraseña no son correctos.";
    if (t.includes("email not confirmed")) return "Falta confirmar el correo: abre el enlace que te hemos enviado.";
    if (t.includes("already registered")) return "Ya existe una cuenta con este correo.";
    if (t.includes("password")) return "Elige una contraseña distinta, de al menos 8 caracteres.";
    if (err?.message === "sin_red" || t.includes("fetch")) return "No hay conexión con el servidor.";
    return "No se ha podido completar. Inténtalo de nuevo.";
  }

  /* ---------- Pantalla de acceso ---------- */
  let vista = { paso: "entrar", correo: "", ocupado: false, sesionCorreo: null, aviso: "" };
  let puertaCaja = null, googleActivo = false, panel = null;

  function alEntrar(usuario) {
    adoptarCuenta(usuario.id);
    location.reload();
  }

  const G_LOGO = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.600-.2-2.300H12v4.400h6.500c-.3 1.500-1.100 2.700-2.400 3.600v3h3.800c2.300-2.100 3.600-5.200 3.600-8.700z"/><path fill="#34A853" d="M12 24c3.200 0 6-1.100 8-2.900l-3.900-3c-1.100.7-2.500 1.200-4.100 1.200-3.100 0-5.800-2.100-6.700-5H1.300v3.100C3.300 21.300 7.300 24 12 24z"/><path fill="#FBBC05" d="M5.300 14.300c-.2-.7-.4-1.500-.4-2.300s.1-1.600.4-2.300V6.600H1.300C.5 8.200 0 10 0 12s.5 3.800 1.300 5.400l4-3.100z"/><path fill="#EA4335" d="M12 4.800c1.800 0 3.300.6 4.600 1.800l3.400-3.400C18 1.200 15.200 0 12 0 7.300 0 3.300 2.700 1.300 6.600l4 3.100c.9-2.800 3.600-4.900 6.700-4.900z"/></svg>';

  function ranuraGoogle(accion) {
    const { e, b } = window.CotaKit;
    const boton = b("Continuar con Google", {
      onClick: accion(async () => {
        const sb = await cliente();
        const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + "/app.html" } });
        if (error) throw error;
      })
    });
    boton.insertAdjacentHTML("afterbegin", G_LOGO);
    const ranura = e("div", { class: "puerta-google col" }, boton, e("div", { class: "puerta-o" }, "o con tu correo"));
    ranura.hidden = !googleActivo;
    return ranura;
  }

  function formulario() {
    const { e, b, W, G } = window.CotaKit;
    const accion = fn => async ev => {
      ev.preventDefault();
      if (vista.ocupado) return;
      vista.ocupado = true;
      try { await fn(); }
      catch (err) { console.warn("COTA:", err); G(mensajeError(err), "err"); }
      finally { vista.ocupado = false; if (puertaCaja && !puertaCaja.contains(document.activeElement)) pintar(); }
    };
    const irA = paso => () => { vista.paso = paso; vista.aviso = ""; pintar(); };
    const clave = autocomplete => e("input", { class: "input", type: "password", autocomplete, placeholder: "Mínimo 8 caracteres", minlength: "8", required: true });
    const correo = () => e("input", {
      class: "input", type: "email", autocomplete: "email", inputmode: "email", placeholder: "tu@correo.com", required: true, value: vista.correo,
      oninput: ev => { vista.correo = ev.target.value.trim(); }
    });
    const avanzar = (paso, aviso) => { vista.paso = paso; vista.aviso = aviso; pintar(); };

    if (vista.paso === "cargando") return e("p", { class: "muted", role: "status" }, "Entrando…");

    if (vista.paso === "nueva") {
      const nueva = clave("new-password");
      return e("form", {
        class: "col",
        onsubmit: accion(async () => {
          const sb = await cliente();
          const { data, error } = await sb.auth.updateUser({ password: nueva.value });
          if (error) throw error;
          alEntrar(data.user);
        })
      },
        e("p", { class: "muted" }, "Escribe tu nueva contraseña."),
        W("Nueva contraseña", nueva),
        b("Guardar contraseña", { cls: "primary", type: "submit" }));
    }

    if (vista.paso === "revisa") {
      return e("div", { class: "col" },
        e("p", { class: "muted" }, vista.aviso),
        b("Volver a entrar", { cls: "primary", onClick: irA("entrar") }));
    }

    if (vista.paso === "olvido") {
      return e("form", {
        class: "col",
        onsubmit: accion(async () => {
          const sb = await cliente();
          const { error } = await sb.auth.resetPasswordForEmail(vista.correo, { redirectTo: location.origin + "/app.html" });
          if (error) throw error;
          avanzar("revisa", `Si ${vista.correo} tiene cuenta, recibirá un enlace para cambiar la contraseña. Ábrelo en Safari o en tu navegador; después podrás entrar aquí con la nueva.`);
        })
      },
        W("Correo electrónico", correo()),
        b("Enviar enlace", { cls: "primary", type: "submit" }),
        b("Cancelar", { cls: "ghost", onClick: irA("entrar") }));
    }

    if (vista.paso === "crear") {
      const nueva = clave("new-password");
      return e("div", { class: "col" },
        ranuraGoogle(accion),
        e("form", {
          class: "col",
          onsubmit: accion(async () => {
            const sb = await cliente();
            const { data, error } = await sb.auth.signUp({ email: vista.correo, password: nueva.value });
            if (error) throw error;
            if (data.session) return alEntrar(data.user);
            avanzar("revisa", `Hemos enviado un enlace de confirmación a ${vista.correo}; mira también en spam. Ábrelo en cualquier navegador y vuelve aquí para entrar.`);
          })
        },
          W("Correo electrónico", correo()),
          W("Contraseña", nueva),
          b("Crear cuenta", { cls: "primary", type: "submit" }),
          b("Ya tengo cuenta", { cls: "ghost", onClick: irA("entrar") })));
    }

    const actual = clave("current-password");
    actual.placeholder = "Tu contraseña";
    return e("div", { class: "col" },
      ranuraGoogle(accion),
      e("form", {
        class: "col",
        onsubmit: accion(async () => {
          const sb = await cliente();
          const { data, error } = await sb.auth.signInWithPassword({ email: vista.correo, password: actual.value });
          if (error) throw error;
          alEntrar(data.user);
        })
      },
        W("Correo electrónico", correo()),
        W("Contraseña", actual),
        b("Entrar", { cls: "primary", type: "submit" }),
        e("div", { class: "puerta-enlaces" },
          b("Crear cuenta", { cls: "ghost", onClick: irA("crear") }),
          b("He olvidado la contraseña", { cls: "ghost", onClick: irA("olvido") }))),
      navigator.onLine === false ? e("p", { class: "dim" }, "Sin conexión. Hace falta red para entrar la primera vez; después, ListPack funciona también sin ella.") : null);
  }

  function abrirPuerta() {
    const { e } = window.CotaKit;
    const icono = e("img", { src: "icons/icon.svg", alt: "" });
    puertaCaja = e("div", { class: "panel-b" });
    document.body.append(e("main", { class: "puerta" },
      e("div", { class: "puerta-marca" }, icono, e("b", null, "ListPack")),
      e("p", { class: "muted" }, "Entra o crea tu cuenta para usar tu planificador de montaña. Tus datos se guardan en tu cuenta y en este dispositivo."),
      e("section", { class: "panel" }, puertaCaja),
      e("a", { class: "puerta-legal", href: "privacidad.html" }, "Política de privacidad")));
    pintar();
    fetch(SUPABASE_URL + "/auth/v1/settings", { headers: { apikey: SUPABASE_CLAVE } })
      .then(r => r.json())
      .then(s => {
        if (!s?.external?.google) return;
        googleActivo = true;
        document.querySelectorAll(".puerta-google").forEach(n => { n.hidden = false; });
      })
      .catch(() => {});
  }

  async function atenderRetorno() {
    const { G } = window.CotaKit;
    if (retorno.fallo || !retorno.acceso) {
      vista.paso = "entrar";
      pintar();
      return G("El enlace no es válido o ha caducado. Inténtalo de nuevo.", "err");
    }
    try {
      const sb = await cliente();
      const { data, error } = await sb.auth.setSession({ access_token: retorno.acceso, refresh_token: retorno.refresco });
      if (error) throw error;
      if (retorno.tipo === "recovery") {
        adoptarCuenta(data.user.id);
        vista.paso = "nueva";
        return pintar();
      }
      alEntrar(data.user);
    } catch (err) {
      console.warn("COTA:", err);
      vista.paso = "entrar";
      pintar();
      G("El enlace no es válido o ha caducado. Inténtalo de nuevo.", "err");
    }
  }

  /* ---------- Panel de Ajustes ---------- */
  const TEXTO_ESTADO = {
    sincronizando: "Sincronizando…",
    al_dia: "Sincronizado",
    sin_red: "Sin conexión. Los cambios se subirán al volver la red.",
    error: "No se pudo sincronizar. Tus datos siguen guardados en este dispositivo.",
    conflicto: "Hay dos versiones de tus datos y falta elegir una."
  };

  function conectado() {
    const { e, b, G } = window.CotaKit;
    const m = meta();
    const pie = estado === "al_dia" && m.ultima ? `${TEXTO_ESTADO.al_dia} · ${fechaCorta(m.ultima)}` : (TEXTO_ESTADO[estado] || "");
    return e("div", { class: "col" },
      vista.sesionCorreo ? e("p", { class: "muted" }, vista.sesionCorreo) : null,
      e("div", { class: "dim", role: "status" }, pie),
      e("div", { class: "row wrap" },
        estado === "conflicto" ? b("Elegir versión", { cls: "primary", onClick: pedirDecision }) : b("Sincronizar ahora", { icon: "refresh-cw", onClick: sincronizar }),
        b("Recuperar versión anterior", {
          cls: "ghost",
          onClick: () => dialogo("Recuperar la versión anterior", e("p", { class: "muted" }, "Sustituye los datos de todos tus dispositivos por los de antes del último guardado."),
            [["Cancelar", "ghost"], ["Recuperar", "primary", async () => {
              try { if (!await recuperarAnterior()) G("Todavía no hay una versión anterior"); }
              catch (err) { console.warn("COTA:", err); G(mensajeError(err), "err"); }
            }]])
        }),
        b("Cerrar sesión", {
          cls: "ghost",
          onClick: () => dialogo("Cerrar sesión", e("p", { class: "muted" }, (meta().sucio ? "Hay cambios sin subir: si entra otra cuenta en este dispositivo, se perderán. " : "") + "Tus datos seguirán en este dispositivo, pero tendrás que volver a entrar para usar ListPack, y para eso hace falta conexión."),
            [["Cancelar", "ghost"], ["Cerrar sesión", "primary", async () => {
              try { const sb = await cliente(); await sb.auth.signOut({ scope: "local" }); }
              catch (err) { console.warn("COTA:", err); }
              try { localStorage.removeItem(K_AUTH); } catch {}
              guardarMeta(metaVacia());
              location.reload();
            }]])
        })));
  }

  function pintar() {
    if (!window.CotaKit) return;
    if (puertaCaja) { puertaCaja.replaceChildren(formulario()); return; }
    if (!panel || !panel.isConnected) return;
    const nuevo = window.CotaKit.D("Cuenta y sincronización", "cloud", null, conectado());
    panel.replaceWith(nuevo);
    panel = nuevo;
  }

  addEventListener("cota:route", async ev => {
    if (ev.detail !== "/ajustes" || bloqueada) { panel = null; return; }
    const rejilla = document.querySelector("#view .page .grid");
    if (!rejilla || !window.CotaKit) return;
    panel = document.createElement("section");
    rejilla.prepend(panel);
    pintar();
    if (!vista.sesionCorreo) {
      try {
        const sb = await cliente();
        const { data: { session } } = await sb.auth.getSession();
        vista.sesionCorreo = session?.user?.email || null;
        pintar();
      } catch {}
    }
  });

  /* ---------- Arranque ---------- */
  addEventListener("load", () => {
    if (!bloqueada) return sincronizar();
    if (retorno) vista.paso = "cargando";
    abrirPuerta();
    if (retorno) atenderRetorno();
  });
  addEventListener("online", () => { if (!bloqueada) sincronizar(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !bloqueada && estado !== "conflicto") sincronizar(); });

  async function token() {
    const sb = await cliente();
    const { data: { session } } = await sb.auth.getSession();
    return session?.access_token || null;
  }

  window.CotaCuenta = { sincronizar, resolver, estado: () => estado, meta, token };
})();
