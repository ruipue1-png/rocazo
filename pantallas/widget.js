/* ==========================================================================
   CRM E2E · Burbuja de chat para la tienda
   Se pega una sola vez en el tema de Shopify (theme.liquid, antes de </body>):

   <script src="https://TU-PANEL.vercel.app/widget.js"
           data-endpoint="https://TU-PROYECTO.supabase.co/functions/v1/chat-web"
           data-titulo="Escríbenos"
           data-saludo="¡Hola! ¿En qué te ayudamos?"
           data-color="#9F00FF" defer></script>

   No usa librerías. Vive dentro de un Shadow DOM, así que no choca con el tema.
   Habla con la función chat-web:
     POST {visitante, texto}            → {ok, mensajes:[{id, autor, texto, creado}]}
     GET  ?visitante=…                  → historial
     GET  ?visitante=…&desde=ISO        → lo nuevo (cada 3 s mientras está abierta)
   ========================================================================== */
(function () {
  'use strict';
  if (window.__crmChatWidget) return;
  window.__crmChatWidget = true;

  const script = document.currentScript || document.querySelector('script[src*="widget.js"][data-endpoint]');
  if (!script) return;
  const ENDPOINT = (script.getAttribute('data-endpoint') || '').trim();
  if (!/^https:\/\/|^http:\/\/localhost|^http:\/\/127\.0\.0\.1/.test(ENDPOINT)) {
    console.warn('[chat] Falta data-endpoint (la URL de la función chat-web).');
    return;
  }
  const TITULO = (script.getAttribute('data-titulo') || 'Escríbenos').slice(0, 60);
  const SALUDO = (script.getAttribute('data-saludo') || '').slice(0, 300);
  const COLOR = colorValido(script.getAttribute('data-color')) || '#9F00FF';
  const TINTA = tintaPara(COLOR);
  const MAX_TEXTO = 1000;
  const CADA_MS = 3000;
  const ESPERA_RESPUESTA_MS = 60000;

  /* --- Utilidades ---------------------------------------------------------- */

  function colorValido(c) {
    const v = String(c || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) return v;
    if (/^#[0-9a-f]{3}$/i.test(v)) return '#' + v.slice(1).split('').map((x) => x + x).join('');
    return null;
  }
  // Texto blanco o casi negro según qué tan claro sea el color de la marca.
  function tintaPara(hex) {
    const canal = (i) => {
      const s = parseInt(hex.slice(i, i + 2), 16) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const l = 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
    return l > 0.42 ? '#141414' : '#FFFFFF';
  }
  function guardado(tipo, clave, valor) {
    try {
      const s = window[tipo];
      if (valor === undefined) return s.getItem(clave);
      if (valor === null) s.removeItem(clave); else s.setItem(clave, valor);
    } catch (e) { /* modo privado o almacenamiento bloqueado */ }
    return null;
  }
  function uuid() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* sigue */ }
    try {
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
      const x = Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('');
      return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
    } catch (e) {
      return 'v-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
    }
  }
  function visitante() {
    let id = guardado('localStorage', 'crm_visitante');
    if (!id || !/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
      id = uuid();
      guardado('localStorage', 'crm_visitante', id);
    }
    return id;
  }
  const VISITANTE = visitante();
  const esCelular = () => window.matchMedia('(max-width: 480px)').matches;
  const hora = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  };

  async function pedir(metodo, params, cuerpo) {
    const url = new URL(ENDPOINT);
    Object.keys(params || {}).forEach((k) => { if (params[k]) url.searchParams.set(k, params[k]); });
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const reloj = ctrl ? setTimeout(() => ctrl.abort(), metodo === 'POST' ? 20000 : 12000) : null;
    try {
      const r = await fetch(url.toString(), {
        method: metodo,
        headers: cuerpo ? { 'Content-Type': 'application/json' } : undefined,
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        signal: ctrl ? ctrl.signal : undefined,
        credentials: 'omit',
        cache: 'no-store',
      });
      let datos = null;
      try { datos = await r.json(); } catch (e) { datos = null; }
      if (!r.ok || !datos || datos.ok === false) {
        let error = (datos && typeof datos.error === 'string' && datos.error.length > 8) ? datos.error : '';
        if (r.status === 429) error = error || 'Vas muy rápido. Espera un minuto.';
        else if (r.status === 403) error = 'Este chat no está habilitado en este sitio.';
        else if (!error) error = 'No se pudo enviar. Toca para reintentar.';
        return { ok: false, status: r.status, error };
      }
      return { ok: true, mensajes: Array.isArray(datos.mensajes) ? datos.mensajes : [] };
    } catch (e) {
      return { ok: false, status: 0, error: 'Sin conexión. Toca para reintentar.' };
    } finally {
      if (reloj) clearTimeout(reloj);
    }
  }

  /* --- Interfaz (Shadow DOM) ----------------------------------------------- */

  const ICONOS = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/></svg>',
    cerrar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    bajar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    enviar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
  };

  const CSS = `
    :host { all: initial; }
    :host, * { box-sizing: border-box; }
    .raiz {
      --c: ${COLOR}; --t: ${TINTA};
      position: fixed; right: max(18px, env(safe-area-inset-right)); bottom: max(18px, env(safe-area-inset-bottom));
      z-index: 2147483000;
      font: 15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #1C1B1F; -webkit-font-smoothing: antialiased;
      display: flex; flex-direction: column; align-items: flex-end; gap: 12px;
    }
    button { font: inherit; cursor: pointer; }
    :focus-visible { outline: 3px solid var(--c); outline-offset: 2px; }
    .lanzador {
      width: 60px; height: 60px; border-radius: 50%; border: 0; padding: 0;
      background: var(--c); color: var(--t);
      display: grid; place-items: center;
      box-shadow: 0 10px 28px rgba(0,0,0,.22), 0 2px 6px rgba(0,0,0,.12);
      transition: transform .18s ease, box-shadow .18s ease;
    }
    .lanzador:hover { transform: translateY(-2px) scale(1.03); box-shadow: 0 14px 34px rgba(0,0,0,.26); }
    .lanzador svg { width: 28px; height: 28px; }
    .lanzador .ic-cerrar { display: none; }
    .raiz.abierta .lanzador .ic-chat { display: none; }
    .raiz.abierta .lanzador .ic-cerrar { display: block; }
    .panel {
      width: min(380px, calc(100vw - 36px)); height: min(600px, calc(100vh - 120px)); height: min(600px, calc(100dvh - 120px));
      background: #FFFFFF; border-radius: 20px; overflow: hidden;
      box-shadow: 0 24px 60px rgba(0,0,0,.22), 0 4px 14px rgba(0,0,0,.10);
      border: 1px solid rgba(0,0,0,.06);
      display: flex; flex-direction: column;
      transform-origin: bottom right;
      animation: entrar .2s ease-out;
    }
    .panel[hidden] { display: none; }
    @keyframes entrar { from { opacity: 0; transform: translateY(10px) scale(.98); } to { opacity: 1; transform: none; } }
    .cab {
      background: var(--c); color: var(--t);
      padding: 14px 10px 14px 18px; display: flex; align-items: center; gap: 10px; flex: none;
    }
    .cab-txt { flex: 1; min-width: 0; }
    .cab-txt b { display: block; font-size: 16.5px; font-weight: 700; letter-spacing: -.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cab-txt span { font-size: 12.5px; opacity: .85; }
    .btn-ic { width: 44px; height: 44px; border-radius: 50%; border: 0; background: transparent; color: inherit; display: grid; place-items: center; flex: none; }
    .btn-ic:hover { background: rgba(127,127,127,.18); }
    .btn-ic svg { width: 22px; height: 22px; }
    .msgs {
      flex: 1; min-height: 0; overflow-y: auto; padding: 16px 14px 8px;
      display: flex; flex-direction: column; gap: 6px;
      background: #F6F5F8; overscroll-behavior: contain;
    }
    .msg { display: flex; flex-direction: column; max-width: 84%; align-self: flex-start; align-items: flex-start; }
    .msg.yo { align-self: flex-end; align-items: flex-end; }
    .burbuja {
      padding: 9px 13px; border-radius: 16px; border-bottom-left-radius: 5px;
      background: #FFFFFF; color: #1C1B1F; border: 1px solid rgba(0,0,0,.06);
      white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word;
      box-shadow: 0 1px 2px rgba(0,0,0,.04);
    }
    .msg.yo .burbuja { background: var(--c); color: var(--t); border-color: transparent; border-bottom-left-radius: 16px; border-bottom-right-radius: 5px; }
    .burbuja a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
    .msg.pendiente .burbuja { opacity: .7; }
    .pie { font-size: 11.5px; color: #77757C; margin: 3px 4px 4px; }
    .msg.fallo .burbuja { opacity: .85; outline: 2px solid #E5484D; outline-offset: 1px; }
    .reintentar { border: 0; background: none; padding: 6px 4px; min-height: 32px; color: #C62828; font-size: 12.5px; font-weight: 600; text-align: right; }
    .reintentar:hover { text-decoration: underline; }
    .escribiendo { align-self: flex-start; display: inline-flex; gap: 4px; padding: 13px 14px; background: #FFFFFF; border: 1px solid rgba(0,0,0,.06); border-radius: 16px; border-bottom-left-radius: 5px; }
    .escribiendo[hidden] { display: none; }
    .escribiendo i { width: 7px; height: 7px; border-radius: 50%; background: #A3A1A8; animation: punto 1.2s infinite; }
    .escribiendo i:nth-child(2) { animation-delay: .15s; }
    .escribiendo i:nth-child(3) { animation-delay: .3s; }
    @keyframes punto { 0%, 80%, 100% { opacity: .35; transform: none; } 40% { opacity: 1; transform: translateY(-3px); } }
    .aviso { align-self: center; text-align: center; font-size: 12.5px; color: #77757C; padding: 6px 10px; }
    .aviso[hidden] { display: none; }
    .cargando { align-self: center; margin: auto; width: 26px; height: 26px; border-radius: 50%; border: 3px solid rgba(0,0,0,.08); border-top-color: var(--c); animation: girar .8s linear infinite; }
    @keyframes girar { to { transform: rotate(360deg); } }
    .form { display: flex; align-items: flex-end; gap: 8px; padding: 10px 10px calc(10px + env(safe-area-inset-bottom)); border-top: 1px solid rgba(0,0,0,.07); background: #FFFFFF; flex: none; }
    textarea {
      flex: 1; min-width: 0; resize: none; border: 1px solid rgba(0,0,0,.14); border-radius: 22px;
      padding: 11px 15px; min-height: 44px; max-height: 120px;
      font: inherit; font-size: 16px; line-height: 1.35; color: #1C1B1F; background: #FFFFFF;
    }
    textarea:focus { outline: none; border-color: var(--c); box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 22%, transparent); }
    textarea::placeholder { color: #9A98A0; }
    .enviar { width: 44px; height: 44px; flex: none; border-radius: 50%; border: 0; background: var(--c); color: var(--t); display: grid; place-items: center; transition: opacity .15s; }
    .enviar:disabled { opacity: .4; cursor: default; }
    .enviar svg { width: 22px; height: 22px; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    @media (max-width: 480px) {
      .raiz.abierta { inset: 0; right: 0; bottom: 0; gap: 0; }
      .raiz.abierta .lanzador { display: none; }
      .raiz.abierta .panel {
        position: fixed; left: 0; right: 0; top: var(--arriba, 0px);
        width: 100%; height: 100vh; height: var(--alto, 100dvh);
        border-radius: 0; border: 0; animation: none;
      }
      .cab { padding-top: calc(12px + env(safe-area-inset-top)); }
    }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  `;

  const host = document.createElement('div');
  host.id = 'crm-chat-widget';
  const raizShadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  raizShadow.innerHTML = `
    <style>${CSS}</style>
    <div class="raiz">
      <section class="panel" id="panel" role="dialog" aria-modal="false" hidden>
        <header class="cab">
          <div class="cab-txt"><b class="titulo"></b><span>Te respondemos por aquí mismo.</span></div>
          <button type="button" class="btn-ic cerrar" aria-label="Cerrar el chat">${ICONOS.bajar}</button>
        </header>
        <div class="msgs" role="log" aria-live="polite" aria-relevant="additions" tabindex="-1">
          <div class="escribiendo" hidden aria-label="Escribiendo"><i></i><i></i><i></i></div>
        </div>
        <form class="form" novalidate>
          <label class="sr" for="crm-texto">Tu mensaje</label>
          <textarea id="crm-texto" rows="1" maxlength="${MAX_TEXTO}" placeholder="Escribe tu mensaje…" autocomplete="off"></textarea>
          <button type="submit" class="enviar" aria-label="Enviar" disabled>${ICONOS.enviar}</button>
        </form>
      </section>
      <button type="button" class="lanzador" aria-controls="panel" aria-expanded="false">
        <span class="ic-chat">${ICONOS.chat}</span><span class="ic-cerrar">${ICONOS.cerrar}</span>
      </button>
    </div>`;

  const $ = (sel) => raizShadow.querySelector(sel);
  const raiz = $('.raiz');
  const panel = $('.panel');
  const lanzador = $('.lanzador');
  const lista = $('.msgs');
  const escribiendo = $('.escribiendo');
  const form = $('.form');
  const caja = $('textarea');
  const btnEnviar = $('.enviar');
  $('.titulo').textContent = TITULO;
  panel.setAttribute('aria-label', TITULO);
  lanzador.setAttribute('aria-label', 'Abrir el chat: ' + TITULO);

  /* --- Estado -------------------------------------------------------------- */

  const S = {
    abierto: false,
    historial: false,   // ya se trajo el historial
    trayendo: false,    // hay un GET en curso
    ultimo: null,       // "creado" del último mensaje del servidor (texto tal cual)
    ultimoMs: 0,
    porId: new Map(),   // id → elemento
    locales: [],        // mensajes propios todavía sin id del servidor
    reloj: null,
    esperando: 0,       // cuándo mandó el cliente su último mensaje
    fallasSeguidas: 0,
    overflowPrevio: null,
  };
  let avisoEl = null;
  let saludoEl = null;

  /* --- Mensajes ------------------------------------------------------------ */

  function textoConLinks(destino, texto) {
    const re = /\bhttps?:\/\/[^\s<>"']+/gi;
    let desde = 0;
    let m;
    while ((m = re.exec(texto))) {
      let url = m[0];
      const cola = url.match(/[).,;:!?]+$/);
      if (cola) url = url.slice(0, -cola[0].length);
      if (m.index > desde) destino.appendChild(document.createTextNode(texto.slice(desde, m.index)));
      const a = document.createElement('a');
      a.href = url;
      a.textContent = url;
      let mismaTienda = false;
      try { mismaTienda = new URL(url).host === location.host; } catch (e) { /* url rara */ }
      if (!mismaTienda) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      destino.appendChild(a);
      desde = m.index + url.length;
      re.lastIndex = desde;
    }
    if (desde < texto.length) destino.appendChild(document.createTextNode(texto.slice(desde)));
  }

  function crearBurbuja(texto, propio) {
    const el = document.createElement('div');
    el.className = 'msg' + (propio ? ' yo' : '');
    const b = document.createElement('div');
    b.className = 'burbuja';
    textoConLinks(b, String(texto || ''));
    el.appendChild(b);
    return el;
  }

  function ponerPie(el, texto) {
    let pie = el.querySelector('.pie');
    if (!texto) { if (pie) pie.remove(); return; }
    if (!pie) { pie = document.createElement('div'); pie.className = 'pie'; el.appendChild(pie); }
    pie.textContent = texto;
  }

  function cercaDelFinal() { return lista.scrollHeight - lista.scrollTop - lista.clientHeight < 120; }
  function alFinal() { lista.scrollTop = lista.scrollHeight; }
  function insertar(el) { lista.insertBefore(el, escribiendo); }

  function mostrarSaludo() {
    if (!SALUDO || saludoEl) return;
    saludoEl = crearBurbuja(SALUDO, false);
    lista.insertBefore(saludoEl, lista.firstChild);
  }

  function aviso(texto) {
    if (!texto) { if (avisoEl) { avisoEl.remove(); avisoEl = null; } return; }
    if (!avisoEl) { avisoEl = document.createElement('div'); avisoEl.className = 'aviso'; insertar(avisoEl); }
    avisoEl.textContent = texto;
  }

  function verEscribiendo(si) {
    escribiendo.hidden = !si;
    if (si && cercaDelFinal()) alFinal();
  }

  // Suma mensajes que vienen del servidor (historial o consulta periódica).
  function sumar(mensajes) {
    const pegado = cercaDelFinal();
    let llegoRespuesta = false;
    for (const m of mensajes) {
      if (!m || !m.id || S.porId.has(m.id)) { avanzar(m); continue; }
      const propio = m.autor === 'cliente';
      let el = null;
      if (propio) {
        // ¿Es el eco de algo que mandé y el POST todavía no confirma?
        const i = S.locales.findIndex((l) => !l.fallo && l.texto.trim() === String(m.texto || '').trim());
        if (i >= 0) { el = S.locales[i].el; S.locales.splice(i, 1); el.classList.remove('pendiente'); ponerPie(el, ''); }
      } else {
        llegoRespuesta = true;
      }
      if (!el) { el = crearBurbuja(m.texto, propio); insertar(el); }
      el.title = hora(m.creado);
      S.porId.set(m.id, el);
      avanzar(m);
    }
    if (llegoRespuesta) { S.esperando = 0; verEscribiendo(false); }
    if (pegado || llegoRespuesta) alFinal();
  }

  function avanzar(m) {
    if (!m || !m.creado) return;
    const ms = Date.parse(m.creado);
    if (!isNaN(ms) && ms >= S.ultimoMs) { S.ultimoMs = ms; S.ultimo = m.creado; }
  }

  /* --- Conversación con el servidor ----------------------------------------- */

  async function traerHistorial() {
    if (S.trayendo) return;
    S.trayendo = true;
    const carga = document.createElement('div');
    carga.className = 'cargando';
    carga.setAttribute('aria-label', 'Cargando');
    insertar(carga);
    const r = await pedir('GET', { visitante: VISITANTE });
    carga.remove();
    S.trayendo = false;
    if (!r.ok) {
      aviso(r.status === 403 ? r.error : 'No pudimos cargar la conversación. Reintentando…');
      if (r.status === 403) { caja.disabled = true; return; }
      programar(CADA_MS * 2);
      return;
    }
    S.historial = true;
    aviso('');
    sumar(r.mensajes);
    alFinal();
    programar(CADA_MS);
  }

  async function consultar() {
    S.reloj = null;
    if (!S.abierto) return;
    if (!S.historial) { traerHistorial(); return; }
    if (document.hidden || S.trayendo) { programar(CADA_MS); return; }
    S.trayendo = true;
    const r = await pedir('GET', { visitante: VISITANTE, desde: S.ultimo || '' });
    S.trayendo = false;
    if (r.ok) {
      S.fallasSeguidas = 0;
      aviso('');
      sumar(r.mensajes);
    } else if (r.status !== 400 && ++S.fallasSeguidas >= 3) {
      aviso('Sin conexión. Reintentando…');
    }
    if (S.esperando && Date.now() - S.esperando > ESPERA_RESPUESTA_MS) { S.esperando = 0; verEscribiendo(false); }
    programar(S.fallasSeguidas >= 3 ? CADA_MS * 3 : CADA_MS);
  }

  function programar(ms) {
    if (S.reloj) clearTimeout(S.reloj);
    S.reloj = S.abierto ? setTimeout(consultar, ms) : null;
  }

  async function mandar(local) {
    local.fallo = false;
    local.el.classList.remove('fallo');
    local.el.classList.add('pendiente');
    const r0 = local.el.querySelector('.reintentar');
    if (r0) r0.remove();
    ponerPie(local.el, 'Enviando…');
    const r = await pedir('POST', {}, { visitante: VISITANTE, texto: local.texto });
    if (r.ok) {
      const m = r.mensajes.find((x) => x && x.autor === 'cliente') || r.mensajes[0];
      const i = S.locales.indexOf(local);
      if (i >= 0) S.locales.splice(i, 1);
      local.el.classList.remove('pendiente');
      ponerPie(local.el, '');
      if (m && m.id && !S.porId.has(m.id)) { S.porId.set(m.id, local.el); local.el.title = hora(m.creado); }
      S.esperando = Date.now();
      verEscribiendo(true);
      programar(1500);
      return;
    }
    local.fallo = true;
    local.el.classList.remove('pendiente');
    local.el.classList.add('fallo');
    ponerPie(local.el, '');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'reintentar';
    btn.textContent = r.error;
    btn.addEventListener('click', () => mandar(local));
    local.el.appendChild(btn);
    if (cercaDelFinal()) alFinal();
  }

  function enviar() {
    const texto = caja.value.trim().slice(0, MAX_TEXTO);
    if (!texto) return;
    caja.value = '';
    ajustarCaja();
    const el = crearBurbuja(texto, true);
    el.classList.add('pendiente');
    insertar(el);
    alFinal();
    const local = { texto, el, fallo: false };
    S.locales.push(local);
    mandar(local);
    caja.focus();
  }

  /* --- Abrir y cerrar ------------------------------------------------------- */

  function ajustarAlto() {
    const vv = window.visualViewport;
    if (!vv || !S.abierto || !esCelular()) { raiz.style.removeProperty('--alto'); raiz.style.removeProperty('--arriba'); return; }
    raiz.style.setProperty('--alto', vv.height + 'px');
    raiz.style.setProperty('--arriba', vv.offsetTop + 'px');
    if (cercaDelFinal()) alFinal();
  }

  function bloquearScroll(si) {
    const html = document.documentElement;
    if (si && S.overflowPrevio === null) { S.overflowPrevio = html.style.overflow; html.style.overflow = 'hidden'; }
    if (!si && S.overflowPrevio !== null) { html.style.overflow = S.overflowPrevio; S.overflowPrevio = null; }
  }

  function abrir(enfocar) {
    if (S.abierto) return;
    S.abierto = true;
    raiz.classList.add('abierta');
    panel.hidden = false;
    lanzador.setAttribute('aria-expanded', 'true');
    lanzador.setAttribute('aria-label', 'Cerrar el chat');
    guardado('sessionStorage', 'crm_chat_abierto', '1');
    mostrarSaludo();
    if (esCelular()) bloquearScroll(true);
    ajustarAlto();
    if (!S.historial) traerHistorial(); else consultar();
    alFinal();
    if (enfocar !== false) setTimeout(() => caja.focus(), 60);
  }

  function cerrar() {
    if (!S.abierto) return;
    S.abierto = false;
    if (S.reloj) { clearTimeout(S.reloj); S.reloj = null; }
    raiz.classList.remove('abierta');
    panel.hidden = true;
    lanzador.setAttribute('aria-expanded', 'false');
    lanzador.setAttribute('aria-label', 'Abrir el chat: ' + TITULO);
    guardado('sessionStorage', 'crm_chat_abierto', null);
    bloquearScroll(false);
    ajustarAlto();
    lanzador.focus();
  }

  function ajustarCaja() {
    caja.style.height = 'auto';
    caja.style.height = Math.min(caja.scrollHeight + 2, 120) + 'px';
    btnEnviar.disabled = !caja.value.trim();
  }

  /* --- Eventos -------------------------------------------------------------- */

  lanzador.addEventListener('click', () => (S.abierto ? cerrar() : abrir()));
  $('.cerrar').addEventListener('click', cerrar);
  form.addEventListener('submit', (e) => { e.preventDefault(); enviar(); });
  caja.addEventListener('input', ajustarCaja);
  caja.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !esCelular()) { e.preventDefault(); enviar(); }
  });
  raizShadow.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.abierto) { e.stopPropagation(); cerrar(); } });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && S.abierto && S.historial) programar(100);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', ajustarAlto);
    window.visualViewport.addEventListener('scroll', ajustarAlto);
  }
  window.addEventListener('resize', () => {
    if (!S.abierto) return;
    bloquearScroll(esCelular());
    ajustarAlto();
  });

  function montar() {
    (document.body || document.documentElement).appendChild(host);
    // Si el chat quedó abierto en la página anterior (computador), lo reabre.
    if (guardado('sessionStorage', 'crm_chat_abierto') === '1' && !esCelular()) abrir(false);
  }
  if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
})();
