/* ==========================================================================
   CRM E2E · Pantallas
   JavaScript simple, sin compilación ni framework. Se carga con <script defer>.

   Secciones:
     1. Utilidades (HTML seguro, fechas, dinero, avisos, diálogo)
     2. Estado y arranque (config, demo, sesión, equipo)
     3. Armazón (menú y navegación)
     4. Motor (función "acciones" de Supabase)
     5. Bandeja (lista, chat, plantillas, tiempo real)
     6. Ficha del cliente
     7. Contactos
     8. Flujos
     9. Plantillas
    10. Conocimiento
    11. Salud
    12. Ajustes
    13. Eventos (clics, formularios, teclado)

   Regla de seguridad: TODO dato de la base pasa por h`...` (escapa solo)
   o por textContent. Nunca se pega texto de la base directo en innerHTML.
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     1. Utilidades
     ------------------------------------------------------------------------ */

  const $ = (sel, raiz) => (raiz || document).querySelector(sel);
  const $$ = (sel, raiz) => Array.from((raiz || document).querySelectorAll(sel));

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
  function esc(valor) {
    return String(valor == null ? '' : valor).replace(/[&<>"'`]/g, (c) => ESCAPES[c]);
  }

  // HTML seguro: dentro de h`...` todo ${valor} se escapa, salvo lo que ya es Html.
  class Html {
    constructor(texto) { this.texto = texto; }
  }
  // Solo para HTML escrito por nosotros (íconos, atributos fijos). Nunca con datos.
  function crudo(texto) { return new Html(String(texto)); }
  function aHtml(v) {
    if (v == null || v === false || v === true) return '';
    if (v instanceof Html) return v.texto;
    if (Array.isArray(v)) return v.map(aHtml).join('');
    return esc(v);
  }
  function h(partes, ...valores) {
    let out = partes[0];
    for (let i = 0; i < valores.length; i++) out += aHtml(valores[i]) + partes[i + 1];
    return new Html(out);
  }
  function pintar(el, contenido) {
    if (!el) return;
    el.innerHTML = contenido instanceof Html ? contenido.texto : esc(contenido);
  }
  // Atributo booleano condicional: ${si(activo, 'checked')}
  const si = (cond, attr) => (cond ? crudo(attr) : '');

  // Solo enlaces http(s): evita "javascript:" y similares que vengan de la base.
  function urlSegura(u) {
    try {
      const x = new URL(String(u || ''));
      return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
    } catch (e) {
      return '';
    }
  }

  // Texto con enlaces clicables, escapado.
  function textoConLinks(texto) {
    const partes = String(texto == null ? '' : texto).split(/(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]])/g);
    return crudo(partes.map((p, i) => {
      if (i % 2 === 0) return esc(p);
      const u = urlSegura(p);
      return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(p)}</a>` : esc(p);
    }).join(''));
  }

  function normalizar(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function debounce(fn, ms) {
    let t = null;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }

  // --- Fechas ---
  function fecha(v) {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }
  const F = {
    hora: new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit' }),
    semana: new Intl.DateTimeFormat('es-CL', { weekday: 'short' }),
    diaMes: new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' }),
    diaMesAnio: new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }),
    largo: new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }),
    completo: new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
  };
  function inicioDia(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function diasEntre(a, b) { return Math.round((inicioDia(a) - inicioDia(b)) / 86400000); }
  function sinPunto(t) { return t.replace(/\./g, ''); }

  function hora(v) { const d = fecha(v); return d ? F.hora.format(d) : ''; }
  function horaLista(v) {
    const d = fecha(v);
    if (!d) return '';
    const dif = diasEntre(new Date(), d);
    if (dif <= 0) return F.hora.format(d);
    if (dif === 1) return 'ayer';
    if (dif < 7) return sinPunto(F.semana.format(d));
    return sinPunto(F.diaMes.format(d));
  }
  function fechaCorta(v) {
    const d = fecha(v);
    if (!d) return '—';
    return sinPunto(d.getFullYear() === new Date().getFullYear() ? F.diaMes.format(d) : F.diaMesAnio.format(d));
  }
  function haceCuanto(v) {
    const d = fecha(v);
    if (!d) return '—';
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 0) return enCuanto(v);
    if (s < 45) return 'recién';
    const m = Math.round(s / 60);
    if (m < 60) return `hace ${m} min`;
    const hh = Math.round(m / 60);
    if (hh < 24) return `hace ${hh} h`;
    const dd = Math.round(hh / 24);
    if (dd < 31) return dd === 1 ? 'hace 1 día' : `hace ${dd} días`;
    return sinPunto(F.diaMesAnio.format(d));
  }
  function enCuanto(v) {
    const d = fecha(v);
    if (!d) return '—';
    const s = Math.round((d.getTime() - Date.now()) / 1000);
    if (s <= 60) return 'ahora';
    const m = Math.round(s / 60);
    if (m < 60) return `en ${m} min`;
    const hh = Math.round(m / 60);
    if (hh < 24) return `en ${hh} h`;
    const dd = Math.round(hh / 24);
    return dd === 1 ? 'en 1 día' : `en ${dd} días`;
  }
  function etiquetaDia(d) {
    const dif = diasEntre(new Date(), d);
    if (dif === 0) return 'Hoy';
    if (dif === 1) return 'Ayer';
    const t = F.largo.format(d);
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  // --- Números y dinero ---
  function dinero(n, moneda) {
    if (n == null || n === '' || isNaN(Number(n))) return '—';
    const cur = String(moneda || 'CLP').toUpperCase();
    try {
      return new Intl.NumberFormat('es-CL', { style: 'currency', currency: cur, maximumFractionDigits: cur === 'CLP' ? 0 : 2 }).format(Number(n));
    } catch (e) {
      return '$' + Math.round(Number(n)).toLocaleString('es-CL');
    }
  }
  function usd(n, decimales) {
    const d = decimales == null ? 2 : decimales;
    return 'US$' + Number(n || 0).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function numero(n) { return Number(n || 0).toLocaleString('es-CL'); }
  function plural(n, uno, varios) { return `${numero(n)} ${Number(n) === 1 ? uno : varios}`; }
  function tokensAprox(texto) { return Math.ceil(String(texto || '').length / 4); }

  // --- Personas ---
  function telefono(t) {
    const s = String(t || '').trim();
    const cl = s.match(/^\+56(9)(\d{4})(\d{4})$/);
    if (cl) return `+56 ${cl[1]} ${cl[2]} ${cl[3]}`;
    return s;
  }
  // Números que empiezan con +5690000000 son de prueba (los usa ./probar y la clase).
  function esNumeroPrueba(t) { return /^\+5690000000/.test(String(t || '').replace(/\s/g, '')); }
  function chipPrueba(t) { return esNumeroPrueba(t) ? h`<span class="chip prueba" title="Número de prueba">prueba</span>` : ''; }

  function nombreContacto(c, canal) {
    if (!c) return canal === 'web' ? 'Visitante de la web' : 'Sin nombre';
    return c.nombre || (c.telefono ? telefono(c.telefono) : '') || c.email ||
      (canal === 'web' || c.origen === 'web' ? 'Visitante de la web' : canal === 'meli' || c.origen === 'meli' ? 'Cliente de Mercado Libre' : 'Sin nombre');
  }
  function iniciales(nombre) {
    const p = String(nombre || '').replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    if (!p.length) return '·';
    return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }
  function primerNombre(c) {
    const n = c && c.nombre ? String(c.nombre).trim().split(/\s+/)[0] : '';
    return n || '';
  }

  // --- Errores en simple ---
  function textoError(e) {
    if (!e) return 'Error desconocido.';
    const m = String(e.message || e.error_description || e.msg || e.error || e);
    const code = e.code || '';
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) return 'No hay conexión con el servidor. Revisa tu internet.';
    if (/jwt expired|invalid jwt|jwt/i.test(m) && /expired|invalid/i.test(m)) return 'Tu sesión venció. Sal y vuelve a entrar.';
    if (code === '42501' || /permission denied|row-level security/i.test(m)) return 'No tienes permiso para hacer esto.';
    if (code === '23505' || /duplicate key/i.test(m)) return 'Ya existe un registro igual.';
    if (code === 'PGRST116') return 'No se encontró el registro o no tienes permiso.';
    if (code === '42P01' || /does not exist/i.test(m)) return 'Falta una tabla o función en la base. ¿Se aplicó la migración? Corre ./instalar.';
    if (/invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/email not confirmed/i.test(m)) return 'Falta confirmar el correo. Pídele al dueño que revise tu acceso.';
    if (/password should be at least|weak password|password is too short/i.test(m)) return 'La contraseña es muy corta: usa al menos 8 caracteres.';
    if (/same password|should be different/i.test(m)) return 'La contraseña nueva tiene que ser distinta a la actual.';
    if (/rate limit|too many requests/i.test(m)) return 'Demasiados intentos. Espera un minuto y vuelve a probar.';
    return m;
  }
  // Errores que devuelve el motor (función acciones).
  function textoMotor(err) {
    const e = String(err || '');
    if (e === 'fuera_de_ventana') return 'Pasaron 24 h desde el último mensaje del cliente: solo puedes enviar una plantilla.';
    if (!e) return 'El motor no respondió. Intenta de nuevo.';
    return e;
  }

  // Ejecuta una consulta de supabase-js y lanza un error legible si falla.
  async function traer(consulta, que) {
    const r = await consulta;
    if (r.error) throw new Error(`No pudimos ${que}. ${textoError(r.error)}`);
    return r;
  }

  // Botón ocupado mientras corre algo.
  async function ocupado(btn, fn) {
    if (btn) {
      if (btn.getAttribute('aria-busy') === 'true') return undefined;
      btn.setAttribute('aria-busy', 'true');
      btn.disabled = true;
    }
    try {
      return await fn();
    } catch (e) {
      aviso(e && e.message ? e.message : textoError(e), 'error');
      return undefined;
    } finally {
      if (btn && btn.isConnected) { btn.removeAttribute('aria-busy'); btn.disabled = false; }
    }
  }

  // --- Avisos flotantes ---
  function aviso(texto, tipo) {
    const t = tipo || 'ok';
    const caja = $('#avisos');
    if (!caja) return;
    const el = document.createElement('div');
    el.className = 'aviso ' + t;
    el.textContent = texto;
    caja.appendChild(el);
    requestAnimationFrame(() => el.classList.add('ver'));
    setTimeout(() => {
      el.classList.remove('ver');
      setTimeout(() => el.remove(), 300);
    }, t === 'error' ? 7000 : 4000);
  }

  // --- Diálogo propio (sin window.confirm) ---
  // preguntar({ titulo, texto, si, no, peligro, campo:{etiqueta, valor} })
  //   → sin campo: true/false · con campo: texto escrito o null si cancela.
  function preguntar(op) {
    const d = $('#dialogo');
    const textos = (Array.isArray(op.texto) ? op.texto : [op.texto]).filter(Boolean);
    return new Promise((resolver) => {
      pintar(d, h`<div class="dlg">
        <h2 id="dlg-titulo">${op.titulo}</h2>
        ${textos.map((t) => h`<p>${t}</p>`)}
        ${op.campo ? h`<label class="campo"><span>${op.campo.etiqueta}</span><input type="text" id="dlg-campo" value="${op.campo.valor || ''}" maxlength="200"></label>` : ''}
        <div class="dlg-btns">
          ${op.soloAceptar ? '' : h`<button type="button" class="btn" data-dlg-r="no">${op.no || 'Cancelar'}</button>`}
          <button type="button" class="btn ${op.peligro ? 'peligro' : 'pri'}" data-dlg-r="si">${op.si || 'Aceptar'}</button>
        </div>
      </div>`);
      abrirDialogo(d, op, resolver);
    });
  }

  // Muestra la clave temporal UNA sola vez, con botón para copiarla.
  function mostrarClaveTemporal(persona, clave) {
    const d = $('#dialogo');
    return new Promise((resolver) => {
      pintar(d, h`<div class="dlg">
        <h2 id="dlg-titulo">Clave temporal de ${persona}</h2>
        <p>Pásale esta clave a la persona. La puede cambiar en Ajustes.</p>
        <div class="clave-caja">
          <code id="dlg-clave">${clave}</code>
          <button type="button" class="btn" data-dlg-copiar>${icono('copiar')}<span>Copiar</span></button>
        </div>
        <p class="mut chico">Solo se muestra esta vez. Si se pierde, desactiva a la persona y agrégala de nuevo.</p>
        <div class="dlg-btns"><button type="button" class="btn pri" data-dlg-r="si">Listo</button></div>
      </div>`);
      abrirDialogo(d, { soloAceptar: true }, resolver, () => copiarTexto(clave, 'Clave copiada.'));
    });
  }

  function abrirDialogo(d, op, resolver, alCopiar) {
    let listo = false;
    const origen = document.activeElement;
    const terminar = (r) => {
      if (listo) return;
      listo = true;
      const campo = $('#dlg-campo');
      const valor = campo ? campo.value : undefined;
      d.removeEventListener('click', clic);
      d.removeEventListener('cancel', cancelar);
      d.removeEventListener('keydown', tecla);
      if (d.open && typeof d.close === 'function') d.close(); else d.removeAttribute('open');
      pintar(d, '');
      if (origen && origen.focus && origen.isConnected) origen.focus();
      resolver(op.campo ? (r ? valor : null) : r);
    };
    const clic = (e) => {
      if (e.target.closest('[data-dlg-copiar]')) { if (alCopiar) alCopiar(); return; }
      const b = e.target.closest('[data-dlg-r]');
      if (b) terminar(b.dataset.dlgR === 'si');
      else if (e.target === d && !op.soloAceptar) terminar(false);
    };
    const cancelar = (e) => { e.preventDefault(); if (!op.soloAceptar) terminar(false); };
    const tecla = (e) => {
      if (e.key === 'Enter' && e.target && e.target.id === 'dlg-campo') { e.preventDefault(); terminar(true); }
      if (e.key === 'Escape' && !d.showModal && !op.soloAceptar) terminar(false);
    };
    d.addEventListener('click', clic);
    d.addEventListener('cancel', cancelar);
    d.addEventListener('keydown', tecla);
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    const foco = $('#dlg-campo') || d.querySelector(op.peligro ? '[data-dlg-r=no]' : '[data-dlg-r=si]');
    if (foco) foco.focus();
  }

  async function copiarTexto(texto, ok) {
    try {
      await navigator.clipboard.writeText(texto);
      aviso(ok || 'Copiado.');
    } catch (e) {
      aviso('No se pudo copiar solo. Selecciona el texto y cópialo a mano.', 'error');
    }
  }

  // --- Íconos (SVG propios, trazo) ---
  const ICONOS = {
    bandeja: '<path d="M3 13h5l1.5 3h5l1.5-3h5"/><path d="M5.6 5h12.8L21 13v5.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5V13z"/>',
    contactos: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18.2 14.3A6.5 6.5 0 0 1 21.5 20"/>',
    flujos: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.5"/>',
    plantillas: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h5"/>',
    conocimiento: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M9 7.5h6"/>',
    salud: '<path d="M3 12h4l2.5-6 5 12 2.5-6h4"/>',
    ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    salir: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
    atras: '<path d="M15 5l-7 7 7 7"/>',
    cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
    enviar: '<path d="M4.5 12L20 4.5 15.5 20l-3.2-6.3z"/><path d="M12.3 13.7L20 4.5"/>',
    buscar: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    ficha: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9.5" cy="11" r="2.2"/><path d="M6.5 16a3.2 3.2 0 0 1 6 0M14.5 10h3M14.5 13.5h3"/>',
    plantilla: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12.5h5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    doble: '<path d="M2.5 12.5L7 17l9.5-9.5"/><path d="M12 16.5l.5.5L22 7.5"/>',
    reloj: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>',
    alerta: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.3"/>',
    mas: '<path d="M12 5v14M5 12h14"/>',
    basura: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',
    chispa: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
    persona: '<circle cx="12" cy="8" r="3.5"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/>',
    refrescar: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>',
    copiar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
    clip: '<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.2-8.2a3.3 3.3 0 0 1 4.7 4.7l-8.2 8.2a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4"/>',
    candado: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    probar: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>',
    abrir: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    // canales
    whatsapp: '<path d="M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.4-1.1A8.5 8.5 0 1 0 12 3.5z"/><path d="M9.2 8.6c.2-.5.7-.6 1-.3l.9 1.3c.2.3.1.7-.2 1l-.4.4c.5 1.1 1.4 2 2.5 2.5l.4-.4c.3-.3.7-.4 1-.2l1.3.9c.3.2.2.8-.3 1-1.1.6-2.4.4-3.6-.4a8 8 0 0 1-2.4-2.4c-.8-1.2-1-2.5-.2-3.4z"/>',
    correo: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7.5l8 5.5 8-5.5"/>',
    web: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.5 3.4 5.3 3.4 8.5s-1 6-3.4 8.5c-2.4-2.5-3.4-5.3-3.4-8.5s1-6 3.4-8.5z"/>',
    meli: '<path d="M5 8.5h14l-1.2 11.5H6.2z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
  };
  function icono(nombre, clase) {
    return crudo(`<svg class="ic${clase ? ' ' + clase : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONOS[nombre] || ''}</svg>`);
  }

  // --- Canales y estados ---
  const CANALES = {
    whatsapp: { nombre: 'WhatsApp' },
    correo: { nombre: 'Correo' },
    web: { nombre: 'Web' },
    meli: { nombre: 'Mercado Libre' },
  };
  function nombreCanal(c) { return CANALES[c] ? CANALES[c].nombre : (c || 'Canal'); }
  function iconoCanal(canal) {
    const k = CANALES[canal] ? canal : 'web';
    return h`<span class="cv-ic canal-${k}" aria-hidden="true">${icono(k)}</span>`;
  }
  const ESTADOS = { ia: 'IA', humano: 'Persona', cerrada: 'Cerrada' };
  function chipEstado(e) {
    return h`<span class="chip ${ESTADOS[e] ? e : ''}">${ESTADOS[e] || e || '—'}</span>`;
  }

  // Plantillas: YCloud dice APPROVED; la base de ejemplo dice "aprobada". Ambas valen.
  function estadoPlantilla(e) {
    const x = normalizar(e);
    if (x === 'approved' || x === 'aprobada' || x === 'aprobado') return 'aprobada';
    if (['pending', 'pendiente', 'in_appeal', 'submitted', 'en_revision'].includes(x)) return 'pendiente';
    if (['rejected', 'rechazada', 'rechazado'].includes(x)) return 'rechazada';
    if (['paused', 'pausada', 'disabled', 'deshabilitada'].includes(x)) return 'pausada';
    return x || 'pendiente';
  }
  const ETIQ_PLANTILLA = { aprobada: ['Aprobada', 'ok'], pendiente: ['En revisión', 'warn'], rechazada: ['Rechazada', 'bad'], pausada: ['Pausada', 'bad'] };
  function chipPlantilla(e) {
    const k = estadoPlantilla(e);
    const [txt, clase] = ETIQ_PLANTILLA[k] || [k, ''];
    return h`<span class="chip ${clase}">${txt}</span>`;
  }
  function nVariables(p) {
    const enCuerpo = Array.from(String((p && p.cuerpo) || '').matchAll(/\{\{(\d+)\}\}/g)).map((m) => Number(m[1]));
    return Math.max(Number(p && p.variables) || 0, ...enCuerpo, 0);
  }
  function claveP(p) { return `${p.nombre}|${p.idioma}`; }
  function cuerpoResaltado(cuerpo, valores) {
    const partes = String(cuerpo || '').split(/(\{\{\d+\}\})/g);
    return crudo(partes.map((p, i) => {
      if (i % 2 === 0) return esc(p);
      const n = Number(p.replace(/\D/g, ''));
      const v = valores && valores[n - 1];
      return v ? `<mark>${esc(v)}</mark>` : `<mark class="vacia">${esc(p)}</mark>`;
    }).join(''));
  }

  const mqDock = window.matchMedia('(min-width: 1280px)');
  const mqMovil = window.matchMedia('(max-width: 760px)');
  const mqTactil = window.matchMedia('(pointer: coarse)');

  /* ------------------------------------------------------------------------
     2. Estado y arranque
     ------------------------------------------------------------------------ */

  const S = {
    demo: false,
    cfg: null,
    db: null,
    usuario: null,
    yo: null,
    negocio: null,
    equipo: [],
    vista: null,
    // Bandeja
    convs: new Map(),
    convsCargadas: false,
    errorConvs: null,
    cerradasCargadas: false,
    cargandoCerradas: false,
    convSel: null,
    mensajes: [],
    cargandoMensajes: false,
    errorMensajes: null,
    filtro: { canal: '', estado: 'abiertas', q: '' },
    borradores: new Map(),
    pickerAbierto: false,
    picker: { sel: null, vals: [] },
    chatEnHistoria: false,
    ignorarPop: false,
    canal: null,
    enVivo: 'conectando',
    cacheContactos: new Map(),
    // Ficha
    fichaId: null,
    ficha: null,
    fichaOcultaPorUsuario: false,
    // Otras vistas
    contactos: [],
    contactosTotal: 0,
    contactosFiltro: { q: '', tipo: 'todos' },
    ctToken: 0,
    flujos: [],
    ejecuciones: [],
    flujoBorr: {},
    plantillas: null,
    filtroPlantillas: 'todas',
    docs: [],
    docSel: null,
    docSucio: false,
    resumen: null,
    intSalud: null,
  };

  function esDueno() { return !!(S.yo && S.yo.rol === 'dueno'); }

  async function arrancar() {
    instalarEventos();
    const cfg = window.CRM_CONFIG;
    const hayConfig = !!(cfg && cfg.url && cfg.anon);
    S.cfg = hayConfig ? { url: String(cfg.url).trim().replace(/\/+$/, ''), anon: String(cfg.anon).trim() } : null;

    if (location.hash === '#demo' || !hayConfig) {
      await iniciarDemo(!hayConfig);
      return;
    }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      mostrarLogin('No se pudo cargar la librería de Supabase. Revisa tu conexión y recarga la página.');
      return;
    }
    S.db = window.supabase.createClient(S.cfg.url, S.cfg.anon, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    try {
      const { data } = await S.db.auth.getSession();
      if (data && data.session) await entrar(data.session.user);
      else mostrarLogin();
    } catch (e) {
      mostrarLogin(textoError(e));
    }
  }

  function cargarScript(src) {
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => mal(new Error('No se pudo cargar ' + src));
      document.head.appendChild(s);
    });
  }

  async function iniciarDemo(sinConfig) {
    mostrarPantalla('carga');
    try {
      if (!window.CrmDemo) await cargarScript('demo.js');
    } catch (e) {
      mostrarLogin('No se pudo cargar la demo (demo.js).');
      return;
    }
    S.demo = true;
    S.db = window.CrmDemo.crearCliente();
    document.body.classList.add('modo-demo');
    $('#banda-demo').hidden = false;
    pintar($('#banda-extra'), S.cfg
      ? h`<button type="button" class="banda-btn" data-accion="salir-demo">Salir de la demo</button>`
      : (sinConfig ? h`<span class="banda-nota">· falta config.js para conectar tu base</span>` : ''));
    if (location.hash !== '#demo') history.replaceState(null, '', location.pathname + location.search + '#demo');
    const { data } = await S.db.auth.getSession();
    await entrar(data.session.user);
  }

  function mostrarPantalla(cual) {
    $('#pantalla-carga').hidden = cual !== 'carga';
    $('#pantalla-login').hidden = cual !== 'login';
    $('#pantalla-sin-equipo').hidden = cual !== 'sin-equipo';
    $('#app').hidden = cual !== 'app';
  }

  function mostrarLogin(error) {
    pintar($('#pantalla-login'), h`
      <div class="login c">
        <div class="login-marca"><span class="logo-punto" aria-hidden="true"></span><div><b>CRM</b><span>Bandeja, flujos y agente de IA</span></div></div>
        <h1>Entra a tu CRM</h1>
        <p class="mut">Con el correo y la clave que te dio el dueño del negocio.</p>
        <form data-form="login" novalidate>
          <label class="campo"><span>Correo</span>
            <input type="email" name="email" autocomplete="username" inputmode="email" required autocapitalize="none" spellcheck="false">
          </label>
          <label class="campo"><span>Contraseña</span>
            <input type="password" name="password" autocomplete="current-password" required>
          </label>
          <p class="form-error" id="login-error" role="alert">${error || ''}</p>
          <button class="btn pri ancho" type="submit">Entrar</button>
        </form>
        <div class="sep"><span>o</span></div>
        <button type="button" class="btn ancho" data-accion="ver-demo">${icono('chispa')}<span>Ver demo con datos de ejemplo</span></button>
        <p class="login-nota">¿Primera vez? Pídele al dueño que te agregue en Ajustes: te va a pasar una clave temporal que después puedes cambiar.</p>
      </div>`);
    mostrarPantalla('login');
    const email = $('#pantalla-login input[name=email]');
    if (email && !mqTactil.matches) email.focus();
  }

  async function enviarLogin(form) {
    const err = $('#login-error');
    err.textContent = '';
    if (!S.db) { err.textContent = 'No se pudo cargar la librería de Supabase. Recarga la página.'; return; }
    const email = String(form.elements.email.value || '').trim().toLowerCase();
    const password = String(form.elements.password.value || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Escribe un correo válido.'; form.elements.email.focus(); return; }
    if (!password) { err.textContent = 'Escribe tu contraseña.'; form.elements.password.focus(); return; }
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    try {
      const r = await S.db.auth.signInWithPassword({ email, password });
      if (r.error) { err.textContent = textoError(r.error); return; }
      if (!r.data || !r.data.session) { err.textContent = 'No pudimos iniciar la sesión. Prueba de nuevo.'; return; }
      await entrar(r.data.session.user);
    } catch (e) {
      err.textContent = textoError(e);
    } finally {
      if (btn.isConnected) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
    }
  }

  async function entrar(usuario) {
    mostrarPantalla('carga');
    S.usuario = usuario;
    const { data: yo, error } = await S.db.from('equipo').select('*').eq('user_id', usuario.id).maybeSingle();
    if (error) { mostrarSinEquipo(usuario, textoError(error)); return; }
    if (!yo || !yo.activo) { mostrarSinEquipo(usuario); return; }
    S.yo = yo;
    const neg = await S.db.from('negocio').select('*').eq('id', 1).maybeSingle();
    if (neg.error) aviso('No pudimos leer los datos del negocio. ' + textoError(neg.error), 'error');
    S.negocio = neg.data || { nombre: 'Mi tienda', ia_activa: true };
    armarShell();
    conectarTiempoReal();
    cargarEquipoCache();
    refrescarResumen(true);
    let vista = 'bandeja';
    try { vista = sessionStorage.getItem('crm_vista') || 'bandeja'; } catch (e) { /* sin sessionStorage */ }
    ir(vista);
  }

  function mostrarSinEquipo(usuario, detalle) {
    pintar($('#pantalla-sin-equipo'), h`
      <div class="login c">
        <div class="icono-grande" aria-hidden="true">${icono('candado')}</div>
        <h1>Todavía no estás en el equipo</h1>
        <p>Tu correo todavía no está en el equipo. Pídele al dueño que te agregue en Ajustes.</p>
        <p class="mut">Entraste como <b>${(usuario && usuario.email) || 'sin correo'}</b>. Cuando te agregue, aprieta «Volver a revisar».</p>
        ${detalle ? h`<p class="form-error">Detalle técnico: ${detalle}</p>` : ''}
        <button type="button" class="btn pri ancho" data-accion="revisar-equipo">${icono('refrescar')}<span>Volver a revisar</span></button>
        <button type="button" class="btn ancho" data-accion="salir">${icono('salir')}<span>Salir</span></button>
      </div>`);
    mostrarPantalla('sin-equipo');
  }

  async function salir() {
    if (S.canal) { try { S.db.removeChannel(S.canal); } catch (e) { /* nada */ } S.canal = null; }
    try { if (S.db) await S.db.auth.signOut(); } catch (e) { /* igual salimos */ }
    try { sessionStorage.removeItem('crm_vista'); } catch (e) { /* nada */ }
    if (S.demo) history.replaceState(null, '', location.pathname + location.search);
    location.reload();
  }

  async function cargarEquipoCache() {
    const { data } = await S.db.from('equipo').select('id,nombre,email,rol,activo,user_id,creado').order('creado', { ascending: true });
    if (data) S.equipo = data;
  }
  function nombreMiembro(id) {
    const m = S.equipo.find((x) => x.id === id);
    return m ? (m.nombre || m.email) : 'alguien del equipo';
  }

  /* ------------------------------------------------------------------------
     3. Armazón: menú y navegación
     ------------------------------------------------------------------------ */

  const VISTAS = [
    { id: 'bandeja', nombre: 'Bandeja' },
    { id: 'contactos', nombre: 'Contactos' },
    { id: 'flujos', nombre: 'Flujos' },
    { id: 'plantillas', nombre: 'Plantillas' },
    { id: 'conocimiento', nombre: 'Conocimiento' },
    { id: 'salud', nombre: 'Salud' },
    { id: 'ajustes', nombre: 'Ajustes' },
  ];

  function armarShell() {
    const n = S.negocio || {};
    pintar($('#side'), h`
      <div class="marca"><b>${n.nombre || 'Mi tienda'}</b><span>CRM con IA</span></div>
      ${VISTAS.map((v) => h`<button type="button" class="nav-it" data-accion="ir" data-vista="${v.id}" aria-current="false">
        ${icono(v.id)}<span class="nav-txt">${v.nombre}</span>
        ${v.id === 'bandeja' ? h`<em class="nav-badge" id="badge-bandeja" hidden></em>` : ''}
        ${v.id === 'salud' ? h`<i class="nav-luz" id="luz-salud" aria-hidden="true"></i>` : ''}
      </button>`)}
      <div class="side-pie" id="side-pie"></div>`);
    pintarPieSide();
    mostrarPantalla('app');
    actualizarBadges();
  }

  function pintarPieSide() {
    const pie = $('#side-pie');
    if (!pie) return;
    const ia = !S.negocio || S.negocio.ia_activa !== false;
    pintar(pie, h`
      <div class="ia-global ${ia ? 'on' : 'off'}"><i aria-hidden="true"></i>${ia ? 'IA encendida' : 'IA apagada'}${S.negocio && S.negocio.modo_prueba ? h`<span class="chip warn">modo prueba</span>` : ''}</div>
      <div class="yo"><span class="avatar chico" aria-hidden="true">${iniciales(S.yo.nombre || S.usuario.email)}</span><div><b>${S.yo.nombre || S.usuario.email}</b><span>${esDueno() ? 'Dueño' : 'Agente'}</span></div></div>
      <button type="button" class="nav-it" data-accion="salir">${icono('salir')}<span class="nav-txt">Salir</span></button>`);
    const marca = $('.marca b');
    if (marca) marca.textContent = (S.negocio && S.negocio.nombre) || 'Mi tienda';
  }

  const CARGAR = {
    bandeja: () => cargarBandeja(),
    contactos: () => cargarContactos(),
    flujos: () => cargarFlujos(),
    plantillas: () => cargarPlantillas(),
    conocimiento: () => cargarConocimiento(),
    salud: () => cargarSalud(),
    ajustes: () => cargarAjustes(),
  };

  async function ir(vista) {
    if (!VISTAS.some((v) => v.id === vista)) vista = 'bandeja';
    if (S.vista === 'conocimiento' && vista !== 'conocimiento' && S.docSucio) {
      const ok = await preguntar({ titulo: 'Cambios sin guardar', texto: 'Tienes cambios en un documento que no guardaste. ¿Los descartas?', si: 'Descartar', peligro: true });
      if (!ok) return;
      S.docSucio = false;
    }
    if (S.chatEnHistoria) { S.ignorarPop = true; S.chatEnHistoria = false; history.back(); }
    if (S.vista !== vista) cerrarFicha();
    S.vista = vista;
    $$('.nav-it[data-vista]').forEach((b) => b.setAttribute('aria-current', b.dataset.vista === vista ? 'page' : 'false'));
    $$('.vista').forEach((s) => { s.hidden = s.id !== 'v-' + vista; });
    const main = $('#main');
    main.classList.toggle('main-lleno', vista === 'bandeja');
    main.scrollTop = 0;
    try { sessionStorage.setItem('crm_vista', vista); } catch (e) { /* nada */ }
    if (vista !== 'salud' && S.intSalud) { clearInterval(S.intSalud); S.intSalud = null; }
    const navActivo = $(`.nav-it[data-vista="${vista}"]`);
    if (navActivo && navActivo.scrollIntoView && mqMovil.matches) navActivo.scrollIntoView({ block: 'nearest', inline: 'center' });
    CARGAR[vista]();
    actualizarTitulo();
  }

  function totalSinLeer() {
    let n = 0;
    for (const c of S.convs.values()) if (c.estado !== 'cerrada') n += Number(c.no_leidos) || 0;
    return n;
  }
  function actualizarBadges() {
    const b = $('#badge-bandeja');
    const n = totalSinLeer();
    if (b) { b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n); }
    actualizarTitulo();
  }
  function actualizarTitulo() {
    const n = totalSinLeer();
    const v = VISTAS.find((x) => x.id === S.vista);
    document.title = `${n ? `(${n}) ` : ''}${v ? v.nombre : 'CRM'} · ${(S.negocio && S.negocio.nombre) || 'CRM'}`;
  }

  /* ------------------------------------------------------------------------
     4. Motor: función "acciones" de Supabase
     POST {url}/functions/v1/acciones  { accion, ...params } → { ok, ... }
     ------------------------------------------------------------------------ */

  async function motor(accion, params) {
    if (S.demo) return S.db.motor(accion, params || {});
    try {
      const { data } = await S.db.auth.getSession();
      const token = data && data.session ? data.session.access_token : '';
      const r = await fetch(`${S.cfg.url}/functions/v1/acciones`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: S.cfg.anon,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(Object.assign({ accion }, params || {})),
      });
      let j = null;
      try { j = await r.json(); } catch (e) { j = null; }
      if (j && typeof j === 'object' && 'ok' in j) return j;
      if (r.status === 404) return { ok: false, error: 'La función «acciones» no está publicada. Corre ./instalar.' };
      if (r.status === 401) return { ok: false, error: 'Tu sesión venció. Sal y vuelve a entrar.' };
      return { ok: false, error: r.ok ? 'El motor respondió algo inesperado.' : `El motor respondió con un error (${r.status}).` };
    } catch (e) {
      return { ok: false, error: textoError(e) };
    }
  }

  /* ------------------------------------------------------------------------
     5. Bandeja
     ------------------------------------------------------------------------ */

  const SELECT_CONV = '*, contactos(id,nombre,telefono,email,baja,origen)';
  const FILTROS_ESTADO = [
    { id: 'abiertas', nombre: 'Abiertas' },
    { id: 'ia', nombre: 'IA' },
    { id: 'humano', nombre: 'Persona' },
    { id: 'cerrada', nombre: 'Cerradas' },
  ];

  function cargarBandeja() {
    const v = $('#v-bandeja');
    if (!v.dataset.armada) {
      pintar(v, h`
        <div class="bj" id="bj">
          <section class="bj-lista c" aria-label="Lista de conversaciones">
            <header class="bj-cab">
              <div>
                <h1>Bandeja</h1>
                <p class="mut" id="bj-cuenta">Cargando…</p>
              </div>
              <span class="en-vivo" id="en-vivo" role="status"><i aria-hidden="true"></i><span>Conectando…</span></span>
            </header>
            <div class="bj-buscar">
              <label class="buscar">${icono('buscar')}<span class="sr">Buscar conversaciones</span>
                <input type="search" id="bj-q" placeholder="Buscar nombre, teléfono o texto" autocomplete="off" enterkeyhint="search">
              </label>
            </div>
            <div class="chips-fila" id="bj-estados" role="group" aria-label="Filtrar por estado"></div>
            <div class="chips-fila" id="bj-canales" role="group" aria-label="Filtrar por canal"></div>
            <ul class="convs" id="bj-convs" aria-label="Conversaciones"></ul>
          </section>
          <section class="bj-chat c" id="bj-chat" aria-label="Conversación abierta"></section>
        </div>`);
      v.dataset.armada = '1';
    }
    $('#bj-q').value = S.filtro.q;
    renderFiltros();
    renderLista();
    renderChat();
    pintarEnVivo();
    if (!S.convsCargadas) cargarConversaciones();
    else if (S.convSel) {
      const c = S.convs.get(S.convSel);
      if (c) {
        marcarLeida(c);
        if (puedeAnclar() && !S.fichaOcultaPorUsuario) abrirFicha(c.contacto_id);
      }
    }
  }

  async function cargarConversaciones(silencioso) {
    if (!silencioso) { S.convsCargadas = false; renderLista(); }
    try {
      const { data } = await traer(
        S.db.from('conversaciones').select(SELECT_CONV).neq('estado', 'cerrada')
          .order('ultimo_mensaje_en', { ascending: false, nullsFirst: false }).limit(300),
        'cargar las conversaciones');
      for (const [id, c] of S.convs) if (c.estado !== 'cerrada') S.convs.delete(id);
      for (const c of data || []) S.convs.set(c.id, c);
      S.errorConvs = null;
      if (S.cerradasCargadas || S.filtro.estado === 'cerrada') await cargarCerradas(true);
    } catch (e) {
      S.errorConvs = e.message;
    }
    S.convsCargadas = true;
    renderFiltros();
    renderLista();
    actualizarBadges();
    if (S.convSel && S.convs.has(S.convSel)) { actualizarCabecera(); refrescarPie(); }
  }

  async function cargarCerradas(silencioso) {
    if (!silencioso) { S.cargandoCerradas = true; renderLista(); }
    try {
      const { data } = await traer(
        S.db.from('conversaciones').select(SELECT_CONV).eq('estado', 'cerrada')
          .order('ultimo_mensaje_en', { ascending: false, nullsFirst: false }).limit(100),
        'cargar las conversaciones cerradas');
      for (const c of data || []) S.convs.set(c.id, c);
      S.cerradasCargadas = true;
    } catch (e) {
      aviso(e.message, 'error');
    }
    S.cargandoCerradas = false;
    renderLista();
  }

  async function traerConversacion(id) {
    const { data } = await S.db.from('conversaciones').select(SELECT_CONV).eq('id', id).maybeSingle();
    if (data) S.convs.set(data.id, data);
    return data || null;
  }

  async function contactoCorto(id) {
    if (!id) return null;
    if (S.cacheContactos.has(id)) return S.cacheContactos.get(id);
    const { data } = await S.db.from('contactos').select('id,nombre,telefono,email,baja,origen').eq('id', id).maybeSingle();
    if (data) S.cacheContactos.set(id, data);
    return data || null;
  }

  function cuentaEstado(e) {
    let n = 0;
    for (const c of S.convs.values()) if (c.estado === e) n++;
    return n;
  }

  function renderFiltros() {
    const est = $('#bj-estados');
    const can = $('#bj-canales');
    if (!est || !can) return;
    pintar(est, h`${FILTROS_ESTADO.map((f) => {
      const n = f.id === 'humano' ? cuentaEstado('humano') : 0;
      return h`<button type="button" class="filtro" data-accion="filtro-estado" data-valor="${f.id}" aria-pressed="${S.filtro.estado === f.id ? 'true' : 'false'}">${f.nombre}${n ? h`<em>${n}</em>` : ''}</button>`;
    })}`);
    pintar(can, h`
      <button type="button" class="filtro" data-accion="filtro-canal" data-valor="" aria-pressed="${!S.filtro.canal ? 'true' : 'false'}">Todos</button>
      ${Object.keys(CANALES).map((k) => h`<button type="button" class="filtro filtro-canal canal-${k}" data-accion="filtro-canal" data-valor="${k}" aria-pressed="${S.filtro.canal === k ? 'true' : 'false'}">${icono(k)}<span>${CANALES[k].nombre}</span></button>`)}`);
  }

  function convsVisibles() {
    const { canal, estado, q } = S.filtro;
    const t = normalizar(q).trim();
    const tSin = t.replace(/\s/g, '');
    return Array.from(S.convs.values()).filter((c) => {
      if (canal && c.canal !== canal) return false;
      if (estado === 'abiertas' && c.estado === 'cerrada') return false;
      if (estado !== 'abiertas' && c.estado !== estado) return false;
      if (t) {
        const ct = c.contactos || {};
        const hay = normalizar([nombreContacto(ct, c.canal), ct.telefono, ct.email, c.resumen].join(' '));
        if (!hay.includes(t) && !hay.replace(/\s/g, '').includes(tSin)) return false;
      }
      return true;
    }).sort((a, b) => ((fecha(b.ultimo_mensaje_en) || 0) - (fecha(a.ultimo_mensaje_en) || 0)));
  }

  function esqueletoLista() {
    return h`${[1, 2, 3, 4].map(() => h`<li class="esq" aria-hidden="true"><span class="esq-ic"></span><span class="esq-l"><i></i><i></i></span></li>`)}`;
  }

  function renderLista() {
    const ul = $('#bj-convs');
    if (!ul) return;
    const cuenta = $('#bj-cuenta');
    const abiertas = Array.from(S.convs.values()).filter((c) => c.estado !== 'cerrada').length;
    if (cuenta) cuenta.textContent = S.convsCargadas ? `${plural(abiertas, 'abierta', 'abiertas')} · ${numero(totalSinLeer())} sin leer` : 'Cargando…';
    if (!S.convsCargadas || (S.filtro.estado === 'cerrada' && S.cargandoCerradas)) { pintar(ul, esqueletoLista()); return; }
    if (S.errorConvs) {
      pintar(ul, h`<li class="vacio">${icono('alerta', 'ic-grande')}<p>${S.errorConvs}</p><button type="button" class="btn" data-accion="recargar-convs">Reintentar</button></li>`);
      return;
    }
    const lista = convsVisibles();
    if (!lista.length) {
      const hayFiltros = S.filtro.canal || S.filtro.q || S.filtro.estado !== 'abiertas';
      pintar(ul, hayFiltros
        ? h`<li class="vacio">${icono('buscar', 'ic-grande')}<p><b>Nada por aquí</b></p><p class="mut">No hay conversaciones con estos filtros.</p><button type="button" class="btn" data-accion="quitar-filtros">Quitar filtros</button></li>`
        : h`<li class="vacio">${icono('bandeja', 'ic-grande')}<p><b>Bandeja al día</b></p><p class="mut">Cuando un cliente escriba por WhatsApp, correo, la web o Mercado Libre, aparece aquí al tiro.</p></li>`);
      return;
    }
    pintar(ul, h`${lista.map(itemConv)}`);
  }

  function itemConv(c) {
    const nl = Number(c.no_leidos) > 0 && c.estado !== 'cerrada';
    const ct = c.contactos || {};
    return h`<li><button type="button" class="cv${nl ? ' nl' : ''}" data-accion="abrir-conv" data-id="${c.id}" aria-current="${c.id === S.convSel ? 'true' : 'false'}">
      ${iconoCanal(c.canal)}
      <span class="cv-cuerpo">
        <span class="cv-l1"><b>${nombreContacto(ct, c.canal)}</b>${chipPrueba(ct.telefono)}<time datetime="${c.ultimo_mensaje_en || ''}">${horaLista(c.ultimo_mensaje_en)}</time></span>
        <span class="cv-l2"><span class="cv-res">${c.resumen || 'Sin resumen todavía'}</span>${nl ? h`<span class="badge" aria-label="${c.no_leidos} sin leer">${c.no_leidos}</span>` : ''}</span>
        <span class="cv-l3">${chipEstado(c.estado)}<span>${nombreCanal(c.canal)}</span>${ventanaCerrada(c) && c.estado !== 'cerrada' ? h`<span class="cv-ventana" title="Pasaron 24 h: solo plantillas">${icono('reloj')}24 h</span>` : ''}</span>
      </span>
    </button></li>`;
  }

  // WhatsApp: fuera de la ventana de 24 h solo salen plantillas.
  function ventanaCerrada(c) {
    if (!c || c.canal !== 'whatsapp') return false;
    const d = fecha(c.ventana_hasta);
    return !d || d.getTime() <= Date.now();
  }

  function puedeAnclar() { return S.vista === 'bandeja' && mqDock.matches; }

  async function abrirConversacion(id, opciones) {
    const op = opciones || {};
    let conv = S.convs.get(id);
    if (!conv) conv = await traerConversacion(id);
    if (!conv) { aviso('No encontramos esa conversación.', 'error'); return; }
    const cambia = S.convSel !== id;
    S.convSel = id;
    if (cambia) {
      S.mensajes = [];
      S.pickerAbierto = false;
      S.picker = { sel: null, vals: [] };
      S.cargandoMensajes = true;
      S.errorMensajes = null;
    }
    renderLista();
    renderChat();
    $('#bj').classList.add('con-chat');
    if (mqMovil.matches && !op.desdeHistoria && !S.chatEnHistoria) {
      history.pushState({ crmChat: id }, '');
      S.chatEnHistoria = true;
    }
    if (puedeAnclar() && !S.fichaOcultaPorUsuario) abrirFicha(conv.contacto_id);
    else if (fichaAbierta() && S.fichaId !== conv.contacto_id) cerrarFicha();
    if (cambia) await cargarMensajes(id);
    marcarLeida(conv);
  }

  async function cargarMensajes(id) {
    try {
      const { data } = await traer(
        S.db.from('mensajes').select('*').eq('conversacion_id', id).order('creado', { ascending: false }).limit(200),
        'cargar los mensajes');
      if (S.convSel !== id) return;
      S.mensajes = (data || []).slice().reverse();
      S.errorMensajes = null;
    } catch (e) {
      if (S.convSel !== id) return;
      S.errorMensajes = e.message;
    }
    S.cargandoMensajes = false;
    renderMensajes(true);
  }

  async function recargarMensajes() {
    const id = S.convSel;
    if (!id) return;
    const { data, error } = await S.db.from('mensajes').select('*').eq('conversacion_id', id).order('creado', { ascending: false }).limit(200);
    if (error || S.convSel !== id) return;
    S.mensajes = (data || []).slice().reverse();
    renderMensajes(false);
  }

  function cerrarChatMovil() {
    const bj = $('#bj');
    if (bj) bj.classList.remove('con-chat');
    if (mqMovil.matches) { S.convSel = null; renderLista(); }
    cerrarFicha();
  }

  function marcarLeida(conv) {
    if (!conv || !(Number(conv.no_leidos) > 0)) return;
    if (S.vista !== 'bandeja' || document.visibilityState !== 'visible') return;
    if (mqMovil.matches && !$('#bj.con-chat')) return;
    conv.no_leidos = 0;
    renderLista();
    actualizarBadges();
    S.db.from('conversaciones').update({ no_leidos: 0 }).eq('id', conv.id).then((r) => {
      if (r && r.error) console.warn('No se pudo marcar como leída:', r.error);
    });
  }

  function renderChat() {
    const caja = $('#bj-chat');
    if (!caja) return;
    const c = S.convs.get(S.convSel);
    if (!c) {
      pintar(caja, h`<div class="chat-vacio">
        <div class="chat-vacio-ic" aria-hidden="true">${icono('bandeja')}</div>
        <h2>Elige una conversación</h2>
        <p class="mut">A la izquierda están todas, de la más reciente a la más antigua. Las que tienen un número morado esperan respuesta.</p>
      </div>`);
      return;
    }
    pintar(caja, h`
      <header class="chat-cab" id="chat-cab">${cabeceraChat(c)}</header>
      <div class="chat-msgs" id="chat-msgs" tabindex="0" aria-label="Mensajes" aria-live="polite"></div>
      <div class="chat-pie" id="chat-pie"></div>`);
    renderMensajes(true);
    refrescarPie(true);
  }

  function actualizarCabecera() {
    const cab = $('#chat-cab');
    const c = S.convs.get(S.convSel);
    if (cab && c) pintar(cab, cabeceraChat(c));
  }

  function cabeceraChat(c) {
    const ct = c.contactos || {};
    const detalle = (ct.telefono ? telefono(ct.telefono) : '') || ct.email ||
      (c.canal === 'meli' ? 'Pregunta en una publicación' : c.canal === 'web' ? 'Chat de la tienda' : '');
    const atiende = c.estado === 'humano' && c.asignada_a
      ? (S.yo && c.asignada_a === S.yo.id ? 'Atiendes tú' : `Atiende ${nombreMiembro(c.asignada_a)}`) : '';
    const iaApagada = S.negocio && S.negocio.ia_activa === false && c.estado === 'ia';
    return h`
      <div class="chat-cab-l1">
        <button type="button" class="btn-ic solo-movil" data-accion="volver-lista" aria-label="Volver a la lista">${icono('atras')}</button>
        ${iconoCanal(c.canal)}
        <div class="chat-quien">
          <b>${nombreContacto(ct, c.canal)} ${chipPrueba(ct.telefono)}</b>
          <span>${nombreCanal(c.canal)}${detalle ? ' · ' + detalle : ''}</span>
        </div>
        <button type="button" class="btn-ic" data-accion="ver-ficha" aria-label="Ver ficha del cliente" title="Ficha del cliente">${icono('ficha')}</button>
      </div>
      <div class="chat-cab-l2">
        ${chipEstado(c.estado)}
        ${atiende ? h`<span class="chip">${atiende}</span>` : ''}
        ${iaApagada ? h`<span class="chip warn">IA apagada en Ajustes</span>` : ''}
        ${ct.baja ? h`<span class="chip bad">De baja</span>` : ''}
        <span class="esp"></span>
        ${c.estado === 'ia' ? h`<button type="button" class="btn" data-accion="tomar-control">${icono('persona')}<span>Tomar control</span></button>` : ''}
        ${c.estado === 'humano' ? h`<button type="button" class="btn" data-accion="devolver-ia">${icono('chispa')}<span>Devolver a la IA</span></button>` : ''}
        ${c.estado !== 'cerrada'
          ? h`<button type="button" class="btn fantasma" data-accion="cerrar-conv">Cerrar</button>`
          : h`<button type="button" class="btn" data-accion="reabrir-conv">Reabrir</button>`}
      </div>`;
  }

  function renderMensajes(irAbajo) {
    const caja = $('#chat-msgs');
    if (!caja) return;
    if (S.cargandoMensajes) {
      pintar(caja, h`<div class="msgs-carga" aria-hidden="true"><i></i><i class="d"></i><i></i><i class="d"></i></div>`);
      return;
    }
    if (S.errorMensajes) {
      pintar(caja, h`<div class="vacio">${icono('alerta', 'ic-grande')}<p>${S.errorMensajes}</p><button type="button" class="btn" data-accion="reintentar-mensajes">Reintentar</button></div>`);
      return;
    }
    if (!S.mensajes.length) {
      pintar(caja, h`<div class="vacio"><p class="mut">Todavía no hay mensajes en esta conversación.</p></div>`);
      return;
    }
    const antes = caja.scrollTop;
    let dia = '';
    const partes = [];
    for (const m of S.mensajes) {
      const d = fecha(m.creado);
      const k = d ? d.toDateString() : '';
      if (d && k !== dia) { dia = k; partes.push(h`<div class="dia"><span>${etiquetaDia(d)}</span></div>`); }
      partes.push(burbuja(m));
    }
    pintar(caja, h`${partes}`);
    caja.scrollTop = irAbajo ? caja.scrollHeight : antes;
  }

  function autorEtiqueta(m) {
    if (m.autor === 'ia') return 'IA';
    if (m.autor === 'flujo') return 'Flujo';
    if (m.autor === 'humano') {
      const meta = m.meta || {};
      if ((S.yo && meta.equipo_id === S.yo.id) || (S.usuario && meta.user_id === S.usuario.id)) return 'Tú';
      // La función "acciones" guarda meta.por = nombre (o correo) de quien envió.
      if (S.yo && meta.por && (meta.por === S.yo.nombre || meta.por === S.yo.email)) return 'Tú';
      return meta.por || meta.nombre || (meta.equipo_id ? nombreMiembro(meta.equipo_id) : 'Equipo');
    }
    return '';
  }

  function tick(estado) {
    if (estado === 'pendiente') return h`<span class="tick" title="Enviando" aria-label="Enviando">${icono('reloj')}</span>`;
    if (estado === 'enviado') return h`<span class="tick" title="Enviado" aria-label="Enviado">${icono('check')}</span>`;
    if (estado === 'entregado') return h`<span class="tick" title="Entregado" aria-label="Entregado">${icono('doble')}</span>`;
    if (estado === 'leido') return h`<span class="tick leido" title="Leído" aria-label="Leído">${icono('doble')}</span>`;
    return '';
  }

  function esImagen(m, url) {
    return /^(imagen|image|foto|sticker)$/i.test(m.tipo || '') || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(url);
  }

  function burbuja(m) {
    if (m.autor === 'sistema') return h`<div class="msg-sistema" data-id="${m.id}"><span>${m.texto || ''}</span></div>`;
    const sale = m.direccion === 'sale';
    const fallo = m.estado_envio === 'fallido';
    const media = urlSegura(m.media_url);
    const autor = ['cliente', 'ia', 'humano', 'flujo'].includes(m.autor) ? m.autor : 'cliente';
    return h`<div class="msg ${sale ? 'sale' : 'entra'} autor-${autor}${fallo ? ' fallo' : ''}" data-id="${m.id}">
      <div class="burbuja">
        ${m.plantilla ? h`<span class="msg-plantilla">${icono('plantilla')}Plantilla · ${m.plantilla}</span>` : ''}
        ${media ? (esImagen(m, media)
          ? h`<a class="msg-img" href="${media}" target="_blank" rel="noopener noreferrer"><img src="${media}" alt="Imagen del mensaje" loading="lazy"></a>`
          : h`<a class="msg-archivo" href="${media}" target="_blank" rel="noopener noreferrer">${icono('clip')}Archivo adjunto</a>`) : ''}
        ${m.texto ? h`<div class="msg-txt">${textoConLinks(m.texto)}</div>` : (!media ? h`<div class="msg-txt mut">(${m.tipo || 'mensaje'} sin texto)</div>` : '')}
      </div>
      <div class="msg-pie">${sale ? h`<span class="msg-quien">${autorEtiqueta(m)}</span>` : ''}<time datetime="${m.creado || ''}">${hora(m.creado)}</time>${sale ? tick(m.estado_envio) : ''}</div>
      ${fallo ? h`<div class="msg-error">${icono('alerta')}<span>No se envió${m.error ? ': ' + m.error : '.'}</span></div>` : ''}
    </div>`;
  }

  // --- Pie del chat: escribir, plantilla o cerrada ---
  function modoPie(c) {
    if (c.estado === 'cerrada') return 'cerrada';
    if (ventanaCerrada(c)) return 'plantilla';
    return S.pickerAbierto ? 'picker' : 'texto';
  }

  function refrescarPie(forzar) {
    const pie = $('#chat-pie');
    const c = S.convs.get(S.convSel);
    if (!pie || !c) return;
    const modo = modoPie(c) + (c.estado === 'ia' ? ':ia' : '');
    if (!forzar && pie.dataset.modo === modo) return;
    pie.dataset.modo = modo;
    pintar(pie, pieChat(c, modoPie(c)));
    const ta = $('#composer-txt');
    if (ta) { ta.value = S.borradores.get(c.id) || ''; autoAltura(ta); }
  }

  function pieChat(c, modo) {
    if (modo === 'cerrada') {
      return h`<div class="pie-nota"><p>Esta conversación está cerrada. Si el cliente vuelve a escribir, se abre una nueva.</p>
        <button type="button" class="btn" data-accion="reabrir-conv">Reabrir y responder</button></div>`;
    }
    if (modo === 'plantilla') {
      return h`<div class="pie-nota warn">${icono('reloj')}<p><b>Pasaron 24 h: solo puedes enviar una plantilla.</b> Cuando el cliente responda, vuelves a escribir libre.</p></div>
        ${pickerPlantillas(c, false)}`;
    }
    if (modo === 'picker') return pickerPlantillas(c, true);
    const ph = { whatsapp: 'Escribe por WhatsApp…', correo: 'Escribe tu respuesta (va en el mismo hilo)…', web: 'Escribe al visitante…', meli: 'Responde la pregunta…' }[c.canal] || 'Escribe un mensaje…';
    return h`
      ${c.estado === 'ia' ? h`<p class="pie-hint">${icono('chispa')}<span>La IA está atendiendo. Si vas a escribir tú, toma el control para que no responda encima.</span></p>` : ''}
      <form class="composer" data-form="enviar" autocomplete="off">
        ${c.canal === 'whatsapp' ? h`<button type="button" class="btn-ic" data-accion="abrir-picker" aria-label="Enviar una plantilla" title="Enviar una plantilla">${icono('plantilla')}</button>` : ''}
        <label class="sr" for="composer-txt">Mensaje</label>
        <textarea id="composer-txt" name="texto" rows="1" placeholder="${ph}" maxlength="4000"></textarea>
        <button type="submit" class="btn pri btn-enviar" aria-label="Enviar">${icono('enviar')}<span>Enviar</span></button>
      </form>`;
  }

  async function cargarPlantillasCache(forzar) {
    if (S.plantillas && !forzar) return S.plantillas;
    const { data } = await traer(S.db.from('plantillas').select('*').order('nombre', { ascending: true }), 'cargar las plantillas');
    S.plantillas = data || [];
    return S.plantillas;
  }

  function plantillasAprobadas() {
    return (S.plantillas || []).filter((p) => estadoPlantilla(p.estado) === 'aprobada');
  }

  function pickerPlantillas(c, conCancelar) {
    if (!S.plantillas) {
      cargarPlantillasCache()
        .then(() => refrescarPie(true))
        .catch((e) => { const pie = $('#chat-pie'); if (pie) pintar(pie, h`<p class="error-txt">${e.message}</p>`); });
      return h`<div class="pie-carga"><span class="spin"></span>Cargando plantillas…</div>`;
    }
    const aprobadas = plantillasAprobadas();
    if (!aprobadas.length) {
      return h`<div class="pie-nota"><p>No hay plantillas aprobadas todavía. Créalas en YCloud y sincroniza.</p>
        <button type="button" class="btn" data-accion="ir" data-vista="plantillas">Ir a Plantillas</button>
        ${conCancelar ? h`<button type="button" class="btn fantasma" data-accion="cerrar-picker">Volver a escribir</button>` : ''}</div>`;
    }
    let sel = aprobadas.find((p) => claveP(p) === S.picker.sel) || aprobadas[0];
    S.picker.sel = claveP(sel);
    const n = nVariables(sel);
    if (!S.picker.vals.length && n) S.picker.vals = [primerNombre(c.contactos)];
    const vals = S.picker.vals;
    return h`<form class="picker" data-form="enviar-plantilla" autocomplete="off">
      <label class="campo"><span>Plantilla aprobada</span>
        <select name="plantilla" data-cambio="picker-sel">
          ${aprobadas.map((p) => h`<option value="${claveP(p)}" ${si(claveP(p) === S.picker.sel, 'selected')}>${p.nombre} · ${p.idioma}</option>`)}
        </select>
      </label>
      ${n ? h`<div class="picker-vars">${Array.from({ length: n }, (_, i) => h`<label class="campo"><span>Variable {{${i + 1}}}</span><input type="text" value="${vals[i] || ''}" data-cambio="picker-var" data-i="${i}" maxlength="300"></label>`)}</div>` : ''}
      <div class="picker-prev" id="picker-prev" aria-live="polite">${cuerpoResaltado(sel.cuerpo, vals)}</div>
      <div class="picker-btns">
        ${conCancelar ? h`<button type="button" class="btn fantasma" data-accion="cerrar-picker">Volver a escribir</button>` : ''}
        <button type="submit" class="btn pri">${icono('enviar')}<span>Enviar plantilla</span></button>
      </div>
    </form>`;
  }

  async function enviarTexto(form) {
    const c = S.convs.get(S.convSel);
    if (!c) return;
    const ta = form.querySelector('textarea');
    const texto = ta.value.trim();
    if (!texto) { ta.focus(); return; }
    const btn = form.querySelector('[type=submit]');
    await ocupado(btn, async () => {
      const r = await motor('enviar', { conversacion_id: c.id, texto });
      if (r.ok) {
        S.borradores.delete(c.id);
        const t = $('#composer-txt');
        if (t) { t.value = ''; autoAltura(t); if (!mqTactil.matches) t.focus(); }
        if (r.mensaje_id) asegurarMensaje(r.mensaje_id, c.id);
        return;
      }
      if (r.error === 'fuera_de_ventana') {
        c.ventana_hasta = new Date(Date.now() - 1000).toISOString();
        refrescarPie(true);
        renderLista();
        aviso('Pasaron 24 h desde el último mensaje del cliente. Envía una plantilla.', 'info');
        return;
      }
      throw new Error(textoMotor(r.error));
    });
  }

  async function enviarPlantilla(form) {
    const c = S.convs.get(S.convSel);
    if (!c) return;
    const p = (S.plantillas || []).find((x) => claveP(x) === S.picker.sel);
    if (!p) { aviso('Elige una plantilla.', 'error'); return; }
    const n = nVariables(p);
    const vals = Array.from({ length: n }, (_, i) => String(S.picker.vals[i] || '').trim());
    const falta = vals.findIndex((v) => !v);
    if (falta >= 0) {
      aviso(`Completa la variable {{${falta + 1}}} antes de enviar.`, 'error');
      const inp = form.querySelector(`[data-i="${falta}"]`);
      if (inp) inp.focus();
      return;
    }
    const btn = form.querySelector('[type=submit]');
    await ocupado(btn, async () => {
      const r = await motor('enviar_plantilla', { conversacion_id: c.id, plantilla: p.nombre, idioma: p.idioma, variables: vals });
      if (!r.ok) throw new Error(textoMotor(r.error));
      aviso('Plantilla enviada.');
      S.picker = { sel: S.picker.sel, vals: [] };
      S.pickerAbierto = false;
      refrescarPie(true);
      if (r.mensaje_id) asegurarMensaje(r.mensaje_id, c.id);
    });
  }

  // Si el tiempo real tarda, igual traemos el mensaje recién enviado.
  function asegurarMensaje(id, convId) {
    setTimeout(async () => {
      if (S.convSel !== convId || S.mensajes.some((m) => m.id === id)) return;
      const { data } = await S.db.from('mensajes').select('*').eq('id', id).maybeSingle();
      if (data && S.convSel === convId && !S.mensajes.some((m) => m.id === id)) {
        S.mensajes.push(data);
        S.mensajes.sort(porCreado);
        renderMensajes(true);
      }
    }, 1800);
  }
  function porCreado(a, b) { return (fecha(a.creado) || 0) - (fecha(b.creado) || 0); }

  function autoAltura(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight + 2, 180) + 'px';
  }

  async function cambiarConv(id, cambios, textoOk) {
    const conv = S.convs.get(id);
    if (!conv) return false;
    const antes = Object.assign({}, conv);
    Object.assign(conv, cambios);
    alCambiarConvLocal(conv);
    const { data, error } = await S.db.from('conversaciones').update(cambios).eq('id', id).select('id');
    if (error || !data || !data.length) {
      Object.assign(conv, antes);
      alCambiarConvLocal(conv);
      const dup = error && (error.code === '23505' || /duplicate/i.test(error.message || ''));
      aviso(dup ? 'Este cliente ya tiene otra conversación abierta en este canal.' : `No se pudo guardar. ${error ? textoError(error) : 'Sin permiso.'}`, 'error');
      return false;
    }
    if (textoOk) aviso(textoOk);
    return true;
  }

  function alCambiarConvLocal(conv) {
    S.convs.set(conv.id, conv);
    renderFiltros();
    renderLista();
    if (S.convSel === conv.id) { actualizarCabecera(); refrescarPie(); }
    actualizarBadges();
  }

  // --- Tiempo real ---
  function conectarTiempoReal() {
    if (S.canal) return;
    let anterior = '';
    S.canal = S.db.channel('crm-bandeja')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensajes' }, (p) => alCambiarMensaje(p))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mensajes' }, (p) => alCambiarMensaje(p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversaciones' }, (p) => { alCambiarConversacion(p); })
      .subscribe((estado) => {
        S.enVivo = estado === 'SUBSCRIBED' ? 'ok' : (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT' || estado === 'CLOSED') ? 'mal' : 'conectando';
        pintarEnVivo();
        // Al reconectar, trae lo que pudo haberse perdido.
        if (estado === 'SUBSCRIBED' && anterior && anterior !== 'SUBSCRIBED' && S.convsCargadas) refrescarBandeja();
        anterior = estado;
      });
  }

  function pintarEnVivo() {
    const el = $('#en-vivo');
    if (!el) return;
    el.className = 'en-vivo ' + S.enVivo;
    const t = { ok: 'En vivo', mal: 'Sin conexión en vivo', conectando: 'Conectando…' }[S.enVivo];
    el.title = S.enVivo === 'mal' ? 'Los mensajes nuevos no llegan solos. Recarga la página si sigue así.' : 'Los mensajes nuevos aparecen solos.';
    const span = el.querySelector('span');
    if (span) span.textContent = t;
  }

  function alCambiarMensaje(p) {
    const m = p && p.new;
    if (!m || !m.id || m.conversacion_id !== S.convSel) return;
    const i = S.mensajes.findIndex((x) => x.id === m.id);
    if (i >= 0) S.mensajes[i] = Object.assign({}, S.mensajes[i], m);
    else S.mensajes.push(m);
    S.mensajes.sort(porCreado);
    const caja = $('#chat-msgs');
    const abajo = !caja || caja.scrollHeight - caja.scrollTop - caja.clientHeight < 140;
    S.cargandoMensajes = false;
    renderMensajes(abajo || (p.eventType === 'INSERT' && m.autor === 'humano'));
  }

  async function alCambiarConversacion(p) {
    if (!p) return;
    if (p.eventType === 'DELETE') {
      const id = p.old && p.old.id;
      if (!id) return;
      S.convs.delete(id);
      if (S.convSel === id) { S.convSel = null; renderChat(); }
      renderFiltros(); renderLista(); actualizarBadges();
      return;
    }
    const nueva = p.new;
    if (!nueva || !nueva.id) return;
    const vieja = S.convs.get(nueva.id);
    const c = Object.assign({}, vieja || {}, nueva);
    c.contactos = vieja && vieja.contactos && vieja.contacto_id === nueva.contacto_id
      ? vieja.contactos : await contactoCorto(nueva.contacto_id);
    S.convs.set(c.id, c);
    if (S.convSel === c.id) {
      actualizarCabecera();
      refrescarPie();
      if (Number(c.no_leidos) > 0) marcarLeida(c);
    }
    renderFiltros();
    renderLista();
    actualizarBadges();
  }

  let ultimoRefresco = 0;
  async function refrescarBandeja() {
    ultimoRefresco = Date.now();
    await cargarConversaciones(true);
    if (S.convSel) {
      await recargarMensajes();
      const c = S.convs.get(S.convSel);
      if (c) marcarLeida(c);
    }
  }

  /* ------------------------------------------------------------------------
     6. Ficha del cliente
     ------------------------------------------------------------------------ */

  function fichaAbierta() { return $('#ficha').classList.contains('abierta'); }

  async function abrirFicha(contactoId) {
    if (!contactoId) return;
    const panel = $('#ficha');
    const anclada = puedeAnclar();
    if (!fichaAbierta()) S.fichaOrigen = document.activeElement;
    const misma = S.fichaId === contactoId && S.ficha && S.ficha.contacto && S.ficha.contacto.id === contactoId;
    S.fichaId = contactoId;
    document.body.classList.toggle('ficha-dock', anclada);
    panel.classList.add('abierta');
    panel.setAttribute('aria-hidden', 'false');
    $('#velo').hidden = anclada;
    if (!misma) pintar(panel, h`<div class="ficha-carga"><span class="spin"></span>Cargando ficha…</div>`);
    if (!anclada) setTimeout(() => panel.focus(), 60);
    try {
      const [c, ped, car, convs] = await Promise.all([
        traer(S.db.from('contactos').select('*').eq('id', contactoId).maybeSingle(), 'cargar el contacto'),
        traer(S.db.from('pedidos').select('*').eq('contacto_id', contactoId).order('creado_en_shopify', { ascending: false, nullsFirst: false }).limit(20), 'cargar los pedidos'),
        traer(S.db.from('carritos').select('*').eq('contacto_id', contactoId).eq('recuperado', false).order('actualizado_en_shopify', { ascending: false, nullsFirst: false }).limit(5), 'cargar los carritos'),
        traer(S.db.from('conversaciones').select('id,canal,estado,ultimo_mensaje_en,resumen,no_leidos').eq('contacto_id', contactoId).order('ultimo_mensaje_en', { ascending: false, nullsFirst: false }).limit(10), 'cargar las conversaciones'),
      ]);
      if (S.fichaId !== contactoId) return;
      if (!c.data) throw new Error('Este contacto ya no existe.');
      S.ficha = { contacto: c.data, pedidos: ped.data || [], carritos: car.data || [], convs: convs.data || [] };
      renderFicha();
    } catch (e) {
      if (S.fichaId !== contactoId) return;
      pintar(panel, h`<header class="ficha-cab"><h2>Ficha</h2><button type="button" class="btn-ic" data-accion="cerrar-ficha" aria-label="Cerrar ficha">${icono('cerrar')}</button></header>
        <div class="vacio">${icono('alerta', 'ic-grande')}<p>${e.message}</p><button type="button" class="btn" data-accion="reintentar-ficha">Reintentar</button></div>`);
    }
  }

  function cerrarFicha(porUsuario) {
    const panel = $('#ficha');
    if (!panel || !fichaAbierta()) return;
    const estabaAnclada = document.body.classList.contains('ficha-dock');
    if (porUsuario && estabaAnclada) S.fichaOcultaPorUsuario = true;
    panel.classList.remove('abierta');
    panel.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('ficha-dock');
    $('#velo').hidden = true;
    S.fichaId = null;
    if (!estabaAnclada && S.fichaOrigen && S.fichaOrigen.isConnected && S.fichaOrigen.focus) S.fichaOrigen.focus();
  }

  const PAGO = { paid: 'Pagado', pending: 'Pago pendiente', authorized: 'Autorizado', partially_paid: 'Pago parcial', refunded: 'Reembolsado', partially_refunded: 'Reembolso parcial', voided: 'Anulado', pagado: 'Pagado', pendiente: 'Pago pendiente' };
  const ENVIO = { fulfilled: 'Despachado', unfulfilled: 'Por despachar', partial: 'Despacho parcial', in_transit: 'En camino', en_transito: 'En camino', delivered: 'Entregado', entregado: 'Entregado', despachado: 'Despachado' };
  function estadoPago(e) { return PAGO[String(e || '').toLowerCase()] || e || 'Sin dato de pago'; }
  function estadoEnvio(p) {
    if (p.entregado_en) return 'Entregado';
    if (!p.estado_envio) return 'Por despachar';
    return ENVIO[String(p.estado_envio).toLowerCase()] || p.estado_envio;
  }
  function resumenProductos(lista) {
    if (!Array.isArray(lista) || !lista.length) return '';
    return lista.slice(0, 4).map((x) => {
      const cant = x.cantidad || x.quantity || 1;
      const nom = x.titulo || x.title || x.nombre || x.name || 'Producto';
      return `${cant}× ${nom}`;
    }).join(' · ') + (lista.length > 4 ? ` · y ${lista.length - 4} más` : '');
  }

  function renderFicha() {
    const panel = $('#ficha');
    if (!S.ficha) return;
    const { contacto: c, pedidos, carritos, convs } = S.ficha;
    const cuerpo = $('.ficha-cuerpo', panel);
    const st = cuerpo ? cuerpo.scrollTop : 0;
    const nombre = nombreContacto(c);
    const monedaBase = (pedidos[0] && pedidos[0].moneda) || 'CLP';
    pintar(panel, h`
      <header class="ficha-cab">
        <span class="avatar" aria-hidden="true">${iniciales(c.nombre || '')}</span>
        <div class="ficha-titulo">
          <h2 id="ficha-nombre">${nombre}</h2>
          <span class="mut">${c.origen ? 'Llegó por ' + c.origen + ' · ' : ''}desde ${fechaCorta(c.creado)}</span>
        </div>
        <button type="button" class="btn-ic" data-accion="cerrar-ficha" aria-label="Cerrar ficha">${icono('cerrar')}</button>
      </header>
      <div class="ficha-cuerpo">
        ${c.baja ? h`<div class="alerta-baja">${icono('alerta')}<span><b>De baja.</b> No recibe flujos ni campañas.${c.baja_motivo ? ' Motivo: ' + c.baja_motivo : ''}</span></div>` : ''}

        <section class="ficha-sec">
          <div class="mini-kpis">
            <div><b>${numero(c.n_pedidos)}</b><span>${Number(c.n_pedidos) === 1 ? 'pedido' : 'pedidos'}</span></div>
            <div><b>${dinero(c.total_compras, monedaBase)}</b><span>en compras</span></div>
            <div><b>${c.ultima_compra ? haceCuanto(c.ultima_compra) : '—'}</b><span>última compra</span></div>
          </div>
        </section>

        <section class="ficha-sec">
          <h3>Datos</h3>
          <form class="fila-form" data-form="contacto-nombre">
            <label class="campo"><span>Nombre</span><input type="text" name="nombre" value="${c.nombre || ''}" placeholder="Sin nombre" maxlength="120" autocomplete="off"></label>
            <button type="submit" class="btn">Guardar</button>
          </form>
          <dl class="datos">
            <div><dt>Teléfono</dt><dd>${c.telefono ? telefono(c.telefono) : '—'} ${chipPrueba(c.telefono)}</dd></div>
            <div><dt>Correo</dt><dd>${c.email || '—'}</dd></div>
            ${c.shopify_id ? h`<div><dt>Shopify</dt><dd>Cliente ${c.shopify_id}</dd></div>` : ''}
            ${c.meli_id ? h`<div><dt>Mercado Libre</dt><dd>${c.meli_id}</dd></div>` : ''}
          </dl>
        </section>

        <section class="ficha-sec">
          <h3>Etiquetas</h3>
          <div class="etiquetas">
            ${(c.etiquetas || []).length
              ? (c.etiquetas || []).map((e) => h`<span class="etq">${e}<button type="button" data-accion="quitar-etiqueta" data-valor="${e}" aria-label="Quitar etiqueta ${e}">${icono('cerrar')}</button></span>`)
              : h`<span class="mut chico">Sin etiquetas.</span>`}
          </div>
          <form class="fila-form" data-form="etiqueta">
            <label class="campo"><span class="sr">Nueva etiqueta</span><input type="text" name="etiqueta" placeholder="Agregar etiqueta (ej: vip, mayorista)" maxlength="40" autocomplete="off"></label>
            <button type="submit" class="btn">Agregar</button>
          </form>
        </section>

        <section class="ficha-sec">
          <h3>Notas</h3>
          <form data-form="notas" class="notas-form">
            <label class="campo"><span class="sr">Notas</span><textarea name="notas" rows="4" placeholder="Lo que el equipo (y la IA) debe saber de esta persona.">${c.notas || ''}</textarea></label>
            <button type="submit" class="btn">Guardar notas</button>
          </form>
        </section>

        <section class="ficha-sec">
          <label class="sw">
            <input type="checkbox" role="switch" data-cambio="baja" ${si(c.baja, 'checked')}>
            <span><b>De baja</b><small>No recibe mensajes de flujos ni campañas. Solo una persona la reactiva.</small></span>
          </label>
        </section>

        <section class="ficha-sec">
          <h3>Pedidos</h3>
          ${pedidos.length ? h`<ul class="lista-ped">${pedidos.map((p) => {
            const seg = urlSegura(p.seguimiento_url);
            const pago = String(p.estado_pago || '').toLowerCase();
            return h`<li class="pedido">
              <div class="ped-l1"><b>#${String(p.numero || '').replace(/^#/, '') || '—'}</b><span>${dinero(p.total, p.moneda)}</span></div>
              <div class="ped-l2"><span class="chip ${pago === 'paid' || pago === 'pagado' ? 'ok' : pago === 'refunded' || pago === 'voided' ? 'bad' : 'warn'}">${estadoPago(p.estado_pago)}</span><span class="chip">${estadoEnvio(p)}</span><time>${fechaCorta(p.creado_en_shopify || p.creado)}</time></div>
              ${resumenProductos(p.productos) ? h`<p class="ped-prod">${resumenProductos(p.productos)}</p>` : ''}
              ${seg ? h`<a class="link-ext" href="${seg}" target="_blank" rel="noopener noreferrer">${icono('abrir')}Seguimiento del envío</a>` : ''}
            </li>`;
          })}</ul>` : h`<p class="mut chico">Sin pedidos todavía.</p>`}
        </section>

        <section class="ficha-sec">
          <h3>Carritos abiertos</h3>
          ${carritos.length ? h`<ul class="lista-ped">${carritos.map((k) => {
            const url = urlSegura(k.url_recuperacion);
            return h`<li class="pedido carrito">
              <div class="ped-l1"><b>${dinero(k.total, k.moneda)}</b><span class="mut">${haceCuanto(k.actualizado_en_shopify || k.creado)}</span></div>
              ${resumenProductos(k.productos) ? h`<p class="ped-prod">${resumenProductos(k.productos)}</p>` : ''}
              ${url ? h`<div class="ped-btns"><a class="link-ext" href="${url}" target="_blank" rel="noopener noreferrer">${icono('abrir')}Abrir carrito</a><button type="button" class="btn fantasma" data-accion="copiar" data-texto="${url}">${icono('copiar')}<span>Copiar link</span></button></div>` : ''}
            </li>`;
          })}</ul>` : h`<p class="mut chico">No tiene carritos abiertos.</p>`}
        </section>

        <section class="ficha-sec">
          <h3>Conversaciones</h3>
          ${convs.length ? h`<ul class="lista-conv">${convs.map((v) => h`<li><button type="button" class="conv-mini" data-accion="abrir-conv-ficha" data-id="${v.id}">
            ${iconoCanal(v.canal)}<span><b>${nombreCanal(v.canal)}</b><small>${v.resumen || 'Sin resumen'}</small></span>${chipEstado(v.estado)}
          </button></li>`)}</ul>` : h`<p class="mut chico">Sin conversaciones.</p>`}
        </section>
      </div>`);
    const nuevoCuerpo = $('.ficha-cuerpo', panel);
    if (nuevoCuerpo) nuevoCuerpo.scrollTop = st;
  }

  async function guardarContacto(cambios, textoOk) {
    const c = S.ficha && S.ficha.contacto;
    if (!c) return false;
    const { data, error } = await S.db.from('contactos').update(cambios).eq('id', c.id).select().maybeSingle();
    if (error || !data) {
      aviso(`No se pudo guardar. ${error ? textoError(error) : 'Sin permiso.'}`, 'error');
      return false;
    }
    S.ficha.contacto = data;
    propagarContacto(data);
    renderFicha();
    if (textoOk) aviso(textoOk);
    return true;
  }

  function propagarContacto(ct) {
    const corto = { id: ct.id, nombre: ct.nombre, telefono: ct.telefono, email: ct.email, baja: ct.baja, origen: ct.origen };
    S.cacheContactos.set(ct.id, corto);
    for (const conv of S.convs.values()) if (conv.contacto_id === ct.id) conv.contactos = Object.assign({}, conv.contactos || {}, corto);
    const i = S.contactos.findIndex((x) => x.id === ct.id);
    if (i >= 0) S.contactos[i] = ct;
    if (S.vista === 'bandeja') {
      renderLista();
      const sel = S.convs.get(S.convSel);
      if (sel && sel.contacto_id === ct.id) actualizarCabecera();
    }
    if (S.vista === 'contactos') renderContactos();
  }

  async function cambiarBaja(input) {
    const c = S.ficha && S.ficha.contacto;
    if (!c) return;
    const quiere = input.checked;
    input.checked = !quiere;
    if (quiere) {
      const motivo = await preguntar({
        titulo: `Dar de baja a ${nombreContacto(c)}`,
        texto: 'Sale de todos los flujos y no recibe más mensajes automáticos. Solo una persona del equipo la puede reactivar.',
        campo: { etiqueta: 'Motivo', valor: 'Pidió no recibir más mensajes' },
        si: 'Dar de baja',
        peligro: true,
      });
      if (motivo == null) return;
      await guardarContacto({ baja: true, baja_motivo: String(motivo).trim() || 'Marcada a mano', baja_en: new Date().toISOString() }, 'Contacto dado de baja.');
    } else {
      const ok = await preguntar({
        titulo: `Reactivar a ${nombreContacto(c)}`,
        texto: 'Vuelve a recibir mensajes de los flujos. Hazlo solo si la persona lo pidió.',
        si: 'Reactivar',
      });
      if (!ok) return;
      await guardarContacto({ baja: false, baja_motivo: null, baja_en: null }, 'Contacto reactivado.');
    }
  }

  /* ------------------------------------------------------------------------
     7. Contactos
     ------------------------------------------------------------------------ */

  const TIPOS_CONTACTO = [
    { id: 'todos', nombre: 'Todos' },
    { id: 'clientes', nombre: 'Con compras' },
    { id: 'sin_compras', nombre: 'Sin compras' },
    { id: 'baja', nombre: 'De baja' },
  ];

  function cargarContactos() {
    const v = $('#v-contactos');
    if (!v.dataset.armada) {
      pintar(v, h`
        <header class="vista-cab">
          <div><h1>Contactos</h1><p class="mut" id="ct-cuenta">Cargando…</p></div>
        </header>
        <div class="barra-filtros c">
          <label class="buscar">${icono('buscar')}<span class="sr">Buscar contactos</span>
            <input type="search" id="ct-q" placeholder="Buscar por nombre, teléfono o correo" autocomplete="off" enterkeyhint="search">
          </label>
          <div class="chips-fila" id="ct-tipos" role="group" aria-label="Filtrar contactos"></div>
        </div>
        <div class="c tabla-caja" id="ct-tabla"></div>`);
      v.dataset.armada = '1';
    }
    $('#ct-q').value = S.contactosFiltro.q;
    renderTiposContacto();
    buscarContactos();
  }

  function renderTiposContacto() {
    pintar($('#ct-tipos'), h`${TIPOS_CONTACTO.map((t) => h`<button type="button" class="filtro" data-accion="filtro-contactos" data-valor="${t.id}" aria-pressed="${S.contactosFiltro.tipo === t.id ? 'true' : 'false'}">${t.nombre}</button>`)}`);
  }

  // Limpia lo que el usuario escribe para usarlo dentro de un filtro .or() de PostgREST.
  function limpiarBusqueda(q) {
    let t = String(q || '').replace(/["\\%_*(),]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (/^[\d\s+\-]+$/.test(t)) t = t.replace(/[\s-]/g, '');
    return t;
  }

  async function buscarContactos() {
    const { q, tipo } = S.contactosFiltro;
    const token = ++S.ctToken;
    S.cargandoContactos = true;
    renderContactos();
    let consulta = S.db.from('contactos').select('*', { count: 'exact' });
    const t = limpiarBusqueda(q);
    if (t) consulta = consulta.or(['nombre', 'telefono', 'email'].map((k) => `${k}.ilike."%${t}%"`).join(','));
    if (tipo === 'clientes') consulta = consulta.gt('n_pedidos', 0);
    if (tipo === 'sin_compras') consulta = consulta.eq('n_pedidos', 0);
    if (tipo === 'baja') consulta = consulta.eq('baja', true);
    consulta = consulta.order('ultima_compra', { ascending: false, nullsFirst: false }).order('creado', { ascending: false }).limit(100);
    try {
      const { data, count } = await traer(consulta, 'buscar contactos');
      if (token !== S.ctToken) return;
      S.contactos = data || [];
      S.contactosTotal = count == null ? S.contactos.length : count;
      S.errorContactos = null;
    } catch (e) {
      if (token !== S.ctToken) return;
      S.errorContactos = e.message;
    }
    S.cargandoContactos = false;
    renderContactos();
  }
  const buscarContactosLuego = debounce(buscarContactos, 300);

  function renderContactos() {
    const caja = $('#ct-tabla');
    if (!caja) return;
    const cuenta = $('#ct-cuenta');
    if (cuenta && !S.cargandoContactos) {
      cuenta.textContent = S.contactosTotal > S.contactos.length
        ? `Mostrando ${numero(S.contactos.length)} de ${numero(S.contactosTotal)}`
        : plural(S.contactosTotal, 'contacto', 'contactos');
    }
    if (S.cargandoContactos && !S.contactos.length) { pintar(caja, h`<div class="tabla-carga"><span class="spin"></span>Buscando…</div>`); return; }
    if (S.errorContactos) {
      pintar(caja, h`<div class="vacio">${icono('alerta', 'ic-grande')}<p>${S.errorContactos}</p><button type="button" class="btn" data-accion="reintentar-contactos">Reintentar</button></div>`);
      return;
    }
    if (!S.contactos.length) {
      const filtrado = S.contactosFiltro.q || S.contactosFiltro.tipo !== 'todos';
      pintar(caja, filtrado
        ? h`<div class="vacio">${icono('buscar', 'ic-grande')}<p><b>Nadie coincide</b></p><p class="mut">${S.contactosFiltro.q ? `No encontramos «${S.contactosFiltro.q}».` : 'No hay contactos en este filtro.'}</p></div>`
        : h`<div class="vacio">${icono('contactos', 'ic-grande')}<p><b>Todavía no hay contactos</b></p><p class="mut">Llegan solos: cuando alguien escribe o compra en Shopify, aparece aquí con su historial.</p></div>`);
      return;
    }
    pintar(caja, h`<table class="tabla apilada${S.cargandoContactos ? ' cargando' : ''}">
      <thead><tr><th scope="col">Nombre</th><th scope="col">Teléfono</th><th scope="col">Correo</th><th scope="col" class="num">Pedidos</th><th scope="col" class="num">Total</th><th scope="col">Última compra</th><th scope="col">Etiquetas</th><th scope="col">Estado</th></tr></thead>
      <tbody>${S.contactos.map((c) => h`<tr class="fila-click" data-accion="abrir-ficha" data-id="${c.id}">
        <td data-l="Nombre"><button type="button" class="link" data-accion="abrir-ficha" data-id="${c.id}">${nombreContacto(c)}</button></td>
        <td data-l="Teléfono">${c.telefono ? telefono(c.telefono) : '—'}</td>
        <td data-l="Correo" class="celda-correo">${c.email || '—'}</td>
        <td data-l="Pedidos" class="num">${numero(c.n_pedidos)}</td>
        <td data-l="Total" class="num">${Number(c.total_compras) ? dinero(c.total_compras) : '—'}</td>
        <td data-l="Última compra">${c.ultima_compra ? fechaCorta(c.ultima_compra) : '—'}</td>
        <td data-l="Etiquetas">${(c.etiquetas || []).length ? h`<span class="etq-fila">${(c.etiquetas || []).slice(0, 3).map((e) => h`<span class="chip">${e}</span>`)}${c.etiquetas.length > 3 ? h`<span class="mut chico">+${c.etiquetas.length - 3}</span>` : ''}</span>` : h`<span class="mut">—</span>`}</td>
        <td data-l="Estado">${c.baja ? h`<span class="chip bad">De baja</span>` : h`<span class="chip ok">Activo</span>`}</td>
      </tr>`)}</tbody>
    </table>`);
  }

  /* ------------------------------------------------------------------------
     8. Flujos
     ------------------------------------------------------------------------ */

  const DISPARADORES = {
    lead_nuevo: 'Cuando llega un lead nuevo (chat web o formulario)',
    carrito_abandonado: 'Cuando un carrito queda 60 minutos sin pedido',
    pedido_creado: 'Cuando se crea un pedido',
    pedido_entregado: 'Cuando se entrega un pedido',
    manual: 'Solo cuando alguien lo inscribe a mano',
  };
  const SALIDAS = { compra: 'compra', baja: 'se da de baja', respondio: 'responde', responde: 'responde' };
  const CONDICIONES = { compro: 'ya compró', baja: 'se dio de baja', respondio: 'respondió', abrio: 'abrió el mensaje' };
  const UNIDADES = { dias: ['día', 'días'], horas: ['hora', 'horas'], minutos: ['minuto', 'minutos'] };

  function unidadEspera(p) { return ['dias', 'horas', 'minutos'].find((u) => u in p) || 'dias'; }
  function minutosEspera(p) {
    const u = unidadEspera(p);
    const n = Number(p[u]) || 0;
    return u === 'dias' ? n * 1440 : u === 'horas' ? n * 60 : n;
  }
  function acumuladoTexto(min) {
    if (min <= 0) return 'al tiro';
    if (min >= 1440) { const d = Math.round(min / 144) / 10; return `día ${String(d).replace('.', ',')}`; }
    if (min >= 60) { const hh = Math.round(min / 6) / 10; return `hora ${String(hh).replace('.', ',')}`; }
    return `minuto ${min}`;
  }
  function condicionEnPalabras(p) {
    const cond = CONDICIONES[p.si] || p.si || 'se cumple la condición';
    let accion = 'termina';
    if (p.entonces !== 'fin' && p.entonces != null) accion = Number.isFinite(Number(p.entonces)) ? `salta al paso ${Number(p.entonces) + 1}` : String(p.entonces);
    return `Si ${cond}, ${accion}`;
  }
  function variablesTexto(vars) {
    if (!Array.isArray(vars) || !vars.length) return '';
    return vars.map((v) => String(v).replace(/[{}]/g, '').replace(/_/g, ' ')).join(' · ');
  }
  function pasoCorto(p) {
    if (!p) return '';
    if (p.tipo === 'esperar') { const u = unidadEspera(p); const n = Number(p[u]) || 0; return `Espera ${n} ${UNIDADES[u][n === 1 ? 0 : 1]}`; }
    if (p.tipo === 'enviar_plantilla') return `Envía la plantilla ${p.plantilla || '—'}`;
    if (p.tipo === 'enviar_correo') return 'Envía un correo';
    if (p.tipo === 'condicion') return condicionEnPalabras(p);
    if (p.tipo === 'fin') return 'Termina';
    return p.tipo || 'Paso';
  }

  function avisoPlantilla(nombre) {
    if (!nombre) return 'Falta el nombre de la plantilla.';
    if (!S.plantillas) return '';
    const ps = S.plantillas.filter((p) => p.nombre === nombre);
    if (!ps.length) return `No existe «${nombre}» en Plantillas. Créala en YCloud y sincroniza: mientras tanto este paso no sale.`;
    if (!ps.some((p) => estadoPlantilla(p.estado) === 'aprobada')) return `«${nombre}» todavía no está aprobada por Meta. Este paso no sale hasta que se apruebe.`;
    return '';
  }
  function problemasFlujo(f) {
    return (f.pasos || []).filter((p) => p.tipo === 'enviar_plantilla' && avisoPlantilla(p.plantilla)).map((p) => p.plantilla || '(sin nombre)');
  }

  async function cargarFlujos() {
    const v = $('#v-flujos');
    if (!v.dataset.armada) {
      pintar(v, h`
        <header class="vista-cab">
          <div><h1>Flujos</h1><p class="mut">Mensajes que salen solos según lo que pasa en la tienda. Todos nacen apagados.</p></div>
        </header>
        <datalist id="lista-plantillas"></datalist>
        <div id="fl-lista" class="flujos-grid"></div>`);
      v.dataset.armada = '1';
    }
    S.cargandoFlujos = true;
    renderFlujos();
    try {
      const [f, e] = await Promise.all([
        traer(S.db.from('flujos').select('*').order('creado', { ascending: true }), 'cargar los flujos'),
        traer(S.db.from('flujo_ejecuciones').select('flujo_id,paso_actual').eq('estado', 'activa').limit(1000), 'contar quién va en cada flujo'),
        cargarPlantillasCache(true).catch(() => null),
      ]);
      S.flujos = f.data || [];
      S.ejecuciones = e.data || [];
      S.errorFlujos = null;
    } catch (err) {
      S.errorFlujos = err.message;
    }
    S.cargandoFlujos = false;
    renderFlujos();
  }

  function renderFlujos() {
    const caja = $('#fl-lista');
    if (!caja) return;
    const dl = $('#lista-plantillas');
    if (dl) pintar(dl, h`${Array.from(new Set((S.plantillas || []).map((p) => p.nombre))).map((n) => h`<option value="${n}"></option>`)}`);
    if (S.cargandoFlujos && !S.flujos.length) { pintar(caja, h`<div class="c tabla-carga"><span class="spin"></span>Cargando flujos…</div>`); return; }
    if (S.errorFlujos) {
      pintar(caja, h`<div class="c vacio">${icono('alerta', 'ic-grande')}<p>${S.errorFlujos}</p><button type="button" class="btn" data-accion="reintentar-flujos">Reintentar</button></div>`);
      return;
    }
    if (!S.flujos.length) {
      pintar(caja, h`<div class="c vacio">${icono('flujos', 'ic-grande')}<p><b>No hay flujos</b></p><p class="mut">La migración crea 4 (bienvenida, carrito, postventa y recompra). Si no aparecen, corre ./instalar.</p></div>`);
      return;
    }
    pintar(caja, h`${S.flujos.map(tarjetaFlujo)}`);
  }

  function tarjetaFlujo(f) {
    const b = S.flujoBorr[f.id];
    const actual = b ? Object.assign({}, f, b) : f;
    const ejec = S.ejecuciones.filter((e) => e.flujo_id === f.id);
    const porPaso = {};
    ejec.forEach((e) => { porPaso[e.paso_actual] = (porPaso[e.paso_actual] || 0) + 1; });
    const problemas = problemasFlujo(actual);
    let acumulado = 0;
    const salidas = (f.salir_si || []).map((s) => SALIDAS[s] || s).join(' o ');
    return h`<article class="c flujo${f.activo ? ' activo' : ''}" data-flujo="${f.id}">
      <header class="flujo-cab">
        <div>
          <h2>${f.nombre}</h2>
          ${f.descripcion ? h`<p class="mut">${f.descripcion}</p>` : ''}
        </div>
        <label class="sw">
          <input type="checkbox" role="switch" data-cambio="flujo-activo" data-id="${f.id}" ${si(f.activo, 'checked')} aria-label="${'Encender o apagar ' + f.nombre}">
          <span><b>${f.activo ? 'Encendido' : 'Apagado'}</b></span>
        </label>
      </header>
      <div class="flujo-meta">
        <span class="chip">${icono('chispa')}${DISPARADORES[f.disparador] || f.disparador}</span>
        ${salidas ? h`<span class="chip">Sale si ${salidas}</span>` : ''}
        <span class="chip ${ejec.length ? 'ia' : ''}">${ejec.length >= 1000 ? '1.000+' : numero(ejec.length)} ${ejec.length === 1 ? 'persona' : 'personas'} en el flujo</span>
      </div>
      ${problemas.length ? h`<div class="flujo-aviso">${icono('alerta')}<span>${problemas.length === 1 ? 'Un paso usa una plantilla que no puede salir' : `${problemas.length} pasos usan plantillas que no pueden salir`}: ${problemas.join(', ')}.</span></div>` : ''}
      <ol class="pasos">${(actual.pasos || []).map((p, i) => {
        if (p.tipo === 'esperar') acumulado += minutosEspera(p);
        return pasoHtml(f.id, p, i, porPaso[i] || 0, acumulado);
      })}</ol>
      <div class="flujo-ajustes">
        <label class="campo chico"><span>Máximo de envíos por hora</span>
          <input type="number" min="1" max="10000" step="1" inputmode="numeric" value="${actual.max_por_hora}" data-cambio="flujo-campo" data-id="${f.id}" data-campo="max_por_hora">
        </label>
        <label class="sw">
          <input type="checkbox" role="switch" data-cambio="flujo-campo" data-id="${f.id}" data-campo="solo_en_horario" ${si(actual.solo_en_horario, 'checked')}>
          <span><b>Solo en horario de atención</b><small>Fuera de horario espera hasta la mañana.</small></span>
        </label>
      </div>
      <footer class="flujo-pie">
        <button type="button" class="btn" data-accion="probar-flujo" data-id="${f.id}">${icono('probar')}<span>Probar con mi número</span></button>
        <button type="button" class="btn fantasma" data-accion="ver-quienes" data-id="${f.id}" aria-expanded="false">${icono('contactos')}<span>Ver quiénes van</span></button>
        <span class="flujo-guardar" id="guardar-${f.id}" ${si(!b, 'hidden')}>
          <button type="button" class="btn fantasma" data-accion="descartar-flujo" data-id="${f.id}">Descartar</button>
          <button type="button" class="btn pri" data-accion="guardar-flujo" data-id="${f.id}">Guardar cambios</button>
        </span>
      </footer>
      <div class="quienes" id="quienes-${f.id}" hidden></div>
    </article>`;
  }

  function pasoHtml(fid, p, i, nAqui, acumulado) {
    let cuerpo;
    if (p.tipo === 'esperar') {
      const u = unidadEspera(p);
      const n = Number(p[u]) || 0;
      cuerpo = h`<span>Espera</span>
        <input class="in-num" type="number" min="0" max="999" step="1" inputmode="numeric" value="${n}" aria-label="${'Cantidad de ' + UNIDADES[u][1]}" data-cambio="paso" data-id="${fid}" data-i="${i}" data-campo="${u}">
        <span>${UNIDADES[u][1]}</span><span class="paso-acum">→ ${acumuladoTexto(acumulado)}</span>`;
    } else if (p.tipo === 'enviar_plantilla') {
      const vars = variablesTexto(p.variables);
      cuerpo = h`<span>Envía la plantilla</span>
        <input class="in-plantilla" type="text" list="lista-plantillas" value="${p.plantilla || ''}" aria-label="Nombre de la plantilla" data-cambio="paso" data-id="${fid}" data-i="${i}" data-campo="plantilla" autocomplete="off" spellcheck="false">
        ${vars ? h`<span class="paso-vars">con ${vars}</span>` : ''}`;
    } else if (p.tipo === 'enviar_correo') {
      cuerpo = h`<span>Envía un correo${p.asunto ? ': «' + p.asunto + '»' : ''}</span>`;
    } else if (p.tipo === 'condicion') {
      cuerpo = h`<span>${condicionEnPalabras(p)}</span>`;
    } else if (p.tipo === 'fin') {
      cuerpo = h`<span>Termina</span>`;
    } else {
      cuerpo = h`<span>${p.tipo || 'Paso'}</span>`;
    }
    const av = p.tipo === 'enviar_plantilla' ? avisoPlantilla(p.plantilla) : '';
    return h`<li class="paso paso-${String(p.tipo || 'otro').replace(/[^a-z_]/g, '')}">
      <span class="paso-n" aria-hidden="true">${i + 1}</span>
      <div class="paso-cuerpo">
        <div class="paso-l">${cuerpo}</div>
        <p class="paso-aviso" id="aviso-${fid}-${i}" ${si(!av, 'hidden')}>${av}</p>
      </div>
      ${nAqui ? h`<span class="paso-aqui" title="Personas que esperan este paso">${numero(nAqui)} aquí</span>` : ''}
    </li>`;
  }

  function borradorFlujo(id) {
    if (!S.flujoBorr[id]) {
      const f = S.flujos.find((x) => x.id === id);
      if (!f) return null;
      S.flujoBorr[id] = { pasos: JSON.parse(JSON.stringify(f.pasos || [])), max_por_hora: f.max_por_hora, solo_en_horario: f.solo_en_horario };
    }
    return S.flujoBorr[id];
  }
  function marcarFlujoSucio(id) {
    const g = document.getElementById('guardar-' + id);
    if (g) g.hidden = false;
  }

  function editarPaso(el) {
    const id = el.dataset.id;
    const i = Number(el.dataset.i);
    const campo = el.dataset.campo;
    const b = borradorFlujo(id);
    if (!b || !b.pasos[i]) return;
    if (campo === 'plantilla') {
      b.pasos[i].plantilla = el.value.trim();
      const av = document.getElementById(`aviso-${id}-${i}`);
      if (av) { const t = avisoPlantilla(b.pasos[i].plantilla); av.textContent = t; av.hidden = !t; }
    } else {
      b.pasos[i][campo] = Math.max(0, Math.round(Number(el.value) || 0));
    }
    marcarFlujoSucio(id);
  }

  function editarCampoFlujo(el) {
    const id = el.dataset.id;
    const b = borradorFlujo(id);
    if (!b) return;
    if (el.dataset.campo === 'solo_en_horario') b.solo_en_horario = el.checked;
    if (el.dataset.campo === 'max_por_hora') b.max_por_hora = el.value;
    marcarFlujoSucio(id);
  }

  async function guardarFlujo(id, btn) {
    const b = S.flujoBorr[id];
    if (!b) return;
    if (b.pasos.some((p) => p.tipo === 'enviar_plantilla' && !p.plantilla)) { aviso('Hay un paso sin nombre de plantilla.', 'error'); return; }
    const max = Math.round(Number(b.max_por_hora));
    if (!(max >= 1 && max <= 10000)) { aviso('El máximo por hora tiene que ser un número entre 1 y 10.000.', 'error'); return; }
    await ocupado(btn, async () => {
      const { data, error } = await S.db.from('flujos').update({ pasos: b.pasos, max_por_hora: max, solo_en_horario: !!b.solo_en_horario }).eq('id', id).select().maybeSingle();
      if (error || !data) throw new Error(`No se pudo guardar el flujo. ${error ? textoError(error) : 'Sin permiso.'}`);
      S.flujos = S.flujos.map((f) => (f.id === id ? data : f));
      delete S.flujoBorr[id];
      renderFlujos();
      aviso('Flujo guardado. Los cambios aplican a los próximos pasos.');
    });
  }

  async function cambiarActivoFlujo(input) {
    const f = S.flujos.find((x) => x.id === input.dataset.id);
    if (!f) return;
    const quiere = input.checked;
    input.checked = !quiere;
    if (quiere) {
      const problemas = problemasFlujo(Object.assign({}, f, S.flujoBorr[f.id] || {}));
      const ok = await preguntar({
        titulo: `Encender «${f.nombre}»`,
        texto: [
          'Desde ahora el flujo le escribe a clientes reales cada vez que se cumpla el disparador.',
          S.negocio && S.negocio.modo_prueba ? 'El modo prueba está encendido: por ahora solo le escribe a tu número de prueba.' : '',
          problemas.length ? `Ojo: ${problemas.join(', ')} no puede salir todavía (plantilla sin aprobar o inexistente). Esos pasos se van a saltar o quedar esperando.` : '',
          S.flujoBorr[f.id] ? 'Tienes cambios sin guardar en este flujo: guárdalos para que apliquen.' : '',
        ],
        si: 'Encender',
      });
      if (!ok) return;
    }
    input.disabled = true;
    const { data, error } = await S.db.from('flujos').update({ activo: quiere }).eq('id', f.id).select().maybeSingle();
    if (input.isConnected) input.disabled = false;
    if (error || !data) { aviso(`No se pudo cambiar. ${error ? textoError(error) : 'Sin permiso.'}`, 'error'); return; }
    S.flujos = S.flujos.map((x) => (x.id === f.id ? data : x));
    renderFlujos();
    aviso(quiere ? `«${f.nombre}» encendido.` : `«${f.nombre}» apagado.`);
  }

  async function probarFlujo(id, btn) {
    const f = S.flujos.find((x) => x.id === id);
    if (!f) return;
    const num = S.negocio && S.negocio.numero_prueba;
    if (!num) {
      const ir2 = await preguntar({ titulo: 'Falta tu número de prueba', texto: 'Escríbelo en Ajustes → Pruebas y alertas. A ese número le llegan los mensajes de prueba.', si: 'Ir a Ajustes' });
      if (ir2) ir('ajustes');
      return;
    }
    const ok = await preguntar({
      titulo: `Probar «${f.nombre}»`,
      texto: [`Vamos a inscribir tu número (${telefono(num)}) en este flujo con los tiempos acelerados: 1 día = 5 segundos (la recompra del día 24 llega en unos 2 minutos).`, 'Los mensajes salen de verdad a ese número.'],
      si: 'Probar',
    });
    if (!ok) return;
    await ocupado(btn, async () => {
      const r = await motor('probar_flujo', { flujo_id: id });
      if (!r.ok) throw new Error(textoMotor(r.error));
      aviso(r.mensaje || 'Listo: tu número va en el flujo.');
    });
  }

  async function verQuienes(id, btn) {
    const caja = document.getElementById('quienes-' + id);
    if (!caja) return;
    if (!caja.hidden) { caja.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
    caja.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    pintar(caja, h`<p class="mut"><span class="spin"></span> Cargando…</p>`);
    const { data, error } = await S.db.from('flujo_ejecuciones')
      .select('id,paso_actual,proximo_en,contacto_id,contactos(nombre,telefono,email)')
      .eq('flujo_id', id).eq('estado', 'activa').order('proximo_en', { ascending: true }).limit(50);
    if (error) { pintar(caja, h`<p class="error-txt">${textoError(error)}</p>`); return; }
    if (!data || !data.length) { pintar(caja, h`<p class="mut">Nadie va en este flujo ahora.</p>`); return; }
    const f = S.flujos.find((x) => x.id === id) || { pasos: [] };
    pintar(caja, h`<ul class="quienes-lista">${data.map((e) => h`<li>
      <button type="button" class="link" data-accion="abrir-ficha" data-id="${e.contacto_id}">${nombreContacto(e.contactos)}</button>
      <span>Paso ${Number(e.paso_actual) + 1} · ${pasoCorto((f.pasos || [])[e.paso_actual])}</span>
      <span class="mut">${enCuanto(e.proximo_en)}</span>
    </li>`)}</ul>${data.length === 50 ? h`<p class="mut chico">Mostrando los próximos 50.</p>` : ''}`);
  }

  /* ------------------------------------------------------------------------
     9. Plantillas
     ------------------------------------------------------------------------ */

  const CATEGORIAS = { MARKETING: 'Marketing', UTILITY: 'Utilidad', AUTHENTICATION: 'Autenticación' };
  const FILTROS_PLANTILLA = [
    { id: 'todas', nombre: 'Todas' }, { id: 'aprobada', nombre: 'Aprobadas' }, { id: 'pendiente', nombre: 'En revisión' }, { id: 'rechazada', nombre: 'Rechazadas' },
  ];

  async function cargarPlantillas() {
    const v = $('#v-plantillas');
    if (!v.dataset.armada) {
      pintar(v, h`
        <header class="vista-cab">
          <div><h1>Plantillas</h1><p class="mut">Espejo de tus plantillas de WhatsApp en YCloud. Se crean y aprueban allá; aquí ves su estado.</p></div>
          <button type="button" class="btn pri" data-accion="sincronizar-plantillas">${icono('refrescar')}<span>Sincronizar con YCloud</span></button>
        </header>
        <div class="nota-info c">${icono('reloj')}<p>Pasadas 24 h desde el último mensaje del cliente, WhatsApp solo deja enviar <b>plantillas aprobadas por Meta</b>. Los flujos usan estas plantillas por nombre.</p></div>
        <div class="chips-fila sin-borde" id="pl-filtros" role="group" aria-label="Filtrar plantillas"></div>
        <div id="pl-lista" class="pl-grid"></div>`);
      v.dataset.armada = '1';
    }
    S.cargandoPlantillas = true;
    renderPlantillas();
    try {
      await Promise.all([
        cargarPlantillasCache(true),
        S.flujos.length ? Promise.resolve() : traer(S.db.from('flujos').select('*').order('creado', { ascending: true }), 'cargar los flujos').then((r) => { S.flujos = r.data || []; }),
      ]);
      S.errorPlantillas = null;
    } catch (e) {
      S.errorPlantillas = e.message;
    }
    S.cargandoPlantillas = false;
    renderPlantillas();
  }

  function renderPlantillas() {
    const fil = $('#pl-filtros');
    const caja = $('#pl-lista');
    if (!caja) return;
    const todas = S.plantillas || [];
    pintar(fil, h`${FILTROS_PLANTILLA.map((f) => {
      const n = f.id === 'todas' ? todas.length : todas.filter((p) => estadoPlantilla(p.estado) === f.id).length;
      return h`<button type="button" class="filtro" data-accion="filtro-plantillas" data-valor="${f.id}" aria-pressed="${S.filtroPlantillas === f.id ? 'true' : 'false'}">${f.nombre}<em>${n}</em></button>`;
    })}`);
    if (S.cargandoPlantillas && !S.plantillas) { pintar(caja, h`<div class="c tabla-carga"><span class="spin"></span>Cargando plantillas…</div>`); return; }
    if (S.errorPlantillas) { pintar(caja, h`<div class="c vacio">${icono('alerta', 'ic-grande')}<p>${S.errorPlantillas}</p></div>`); return; }
    if (!todas.length) {
      pintar(caja, h`<div class="c vacio">${icono('plantillas', 'ic-grande')}<p><b>Todavía no hay plantillas</b></p><p class="mut">Créalas en YCloud (Meta las aprueba en minutos u horas) y aprieta «Sincronizar con YCloud».</p></div>`);
      return;
    }
    const lista = S.filtroPlantillas === 'todas' ? todas : todas.filter((p) => estadoPlantilla(p.estado) === S.filtroPlantillas);
    if (!lista.length) { pintar(caja, h`<div class="c vacio"><p class="mut">No hay plantillas en este estado.</p></div>`); return; }
    pintar(caja, h`${lista.map((p) => {
      const usadaEn = S.flujos.filter((f) => (f.pasos || []).some((x) => x.plantilla === p.nombre)).map((f) => f.nombre);
      const n = nVariables(p);
      return h`<article class="c plantilla-card">
        <header class="pl-cab"><code class="pl-nombre">${p.nombre}</code>${chipPlantilla(p.estado)}</header>
        <div class="pl-meta"><span>${String(p.idioma || '').toUpperCase()}</span><span>${CATEGORIAS[String(p.categoria || '').toUpperCase()] || p.categoria || 'Sin categoría'}</span>${n ? h`<span>${plural(n, 'variable', 'variables')}</span>` : ''}</div>
        <p class="pl-cuerpo">${p.cuerpo ? cuerpoResaltado(p.cuerpo) : h`<span class="mut">Sin texto.</span>`}</p>
        <footer class="pl-pie">${usadaEn.length ? h`<span>Usada en: <b>${usadaEn.join(', ')}</b></span>` : h`<span class="mut">No la usa ningún flujo.</span>`}<span class="mut">${p.actualizado ? 'Sincronizada ' + haceCuanto(p.actualizado) : ''}</span></footer>
      </article>`;
    })}`);
  }

  async function sincronizarPlantillas(btn) {
    await ocupado(btn, async () => {
      const r = await motor('sincronizar_plantillas', {});
      if (!r.ok) throw new Error(textoMotor(r.error));
      aviso(`Listo: ${plural(r.total || 0, 'plantilla sincronizada', 'plantillas sincronizadas')}.`);
      await cargarPlantillas();
    });
  }

  /* ------------------------------------------------------------------------
     10. Conocimiento
     ------------------------------------------------------------------------ */

  async function cargarConocimiento() {
    const v = $('#v-conocimiento');
    S.docSucio = false;
    pintar(v, h`
      <header class="vista-cab">
        <div><h1>Conocimiento</h1><p class="mut">Lo que el agente sabe de tu negocio. Los cambios aplican en el mensaje siguiente.</p></div>
        <button type="button" class="btn pri" data-accion="nuevo-doc">${icono('mas')}<span>Nuevo documento</span></button>
      </header>
      <div class="kn" id="kn">
        <div class="kn-lista">
          <div class="kn-resumen" id="kn-resumen"></div>
          <ul class="kn-docs" id="kn-docs" aria-label="Documentos"></ul>
        </div>
        <div class="kn-editor c" id="kn-editor"></div>
      </div>
      <section class="c probar" aria-labelledby="probar-titulo">
        <div class="probar-cab">
          <h2 id="probar-titulo">${icono('chispa')}Probar una pregunta</h2>
          <p class="mut">Pregúntale al agente como si fueras un cliente. Usa el conocimiento guardado y las herramientas reales. No le escribe a nadie.</p>
        </div>
        <form data-form="probar-agente" class="probar-form">
          <label class="campo"><span class="sr">Pregunta</span><textarea name="texto" rows="2" maxlength="1000" placeholder="Ej: ¿Cuánto demora el envío a Concepción?"></textarea></label>
          <button type="submit" class="btn pri">${icono('enviar')}<span>Preguntar</span></button>
        </form>
        <div id="probar-res" aria-live="polite"></div>
      </section>`);
    S.cargandoDocs = true;
    renderDocs();
    renderEditor();
    try {
      const { data } = await traer(S.db.from('conocimiento').select('*').order('titulo', { ascending: true }), 'cargar el conocimiento');
      S.docs = data || [];
      S.errorDocs = null;
    } catch (e) {
      S.errorDocs = e.message;
    }
    S.cargandoDocs = false;
    ordenarDocs();
    if (S.docSel && S.docSel !== 'nuevo' && !S.docs.some((d) => d.id === S.docSel)) S.docSel = null;
    if (S.docSel === 'nuevo') S.docSel = null;
    if (!S.docSel && S.docs.length && !mqMovil.matches) S.docSel = S.docs[0].id;
    renderDocs();
    renderEditor();
  }

  function ordenarDocs() {
    S.docs.sort((a, b) => (Number(b.siempre) - Number(a.siempre)) || String(a.titulo).localeCompare(String(b.titulo), 'es'));
  }

  function renderDocs() {
    const ul = $('#kn-docs');
    const res = $('#kn-resumen');
    if (!ul) return;
    const siempre = S.docs.filter((d) => d.siempre && d.activo);
    const tokens = siempre.reduce((s, d) => s + tokensAprox(d.titulo + d.contenido), 0);
    if (res) {
      pintar(res, S.cargandoDocs ? '' : h`<b>Va en cada mensaje:</b> ${plural(siempre.length, 'documento', 'documentos')} · ~${numero(tokens)} tokens
        ${tokens > 6000 ? h`<span class="chip warn">Largo: sube el costo de cada respuesta. Pasa lo menos usado a «A pedido».</span>` : ''}`);
    }
    if (S.cargandoDocs) { pintar(ul, h`<li class="tabla-carga"><span class="spin"></span>Cargando…</li>`); return; }
    if (S.errorDocs) { pintar(ul, h`<li class="vacio">${icono('alerta', 'ic-grande')}<p>${S.errorDocs}</p></li>`); return; }
    if (!S.docs.length) {
      pintar(ul, h`<li class="vacio">${icono('conocimiento', 'ic-grande')}<p><b>Sin documentos</b></p><p class="mut">Escribe cómo despachas, tu política de cambios y lo que nunca se debe decir. Con eso el agente ya atiende bien.</p></li>`);
      return;
    }
    pintar(ul, h`${S.docs.map((d) => {
      const sel = d.id === S.docSel;
      return h`<li><button type="button" class="doc${sel ? ' sel' : ''}${d.activo ? '' : ' apagado'}" data-accion="abrir-doc" data-id="${d.id}" aria-current="${sel ? 'true' : 'false'}">
        <span class="doc-l1"><b>${d.titulo}</b><span class="chip ${d.siempre ? 'ia' : ''}">${d.siempre ? 'Siempre' : 'A pedido'}</span></span>
        <span class="doc-prev">${String(d.contenido || '').split('\n').find((l) => l.trim()) || 'Vacío'}</span>
        <span class="doc-pie">${d.activo ? '' : 'Apagado · '}~${numero(tokensAprox(d.titulo + d.contenido))} tokens · editado ${haceCuanto(d.actualizado || d.creado)}</span>
      </button></li>`;
    })}`);
  }

  function renderEditor() {
    const caja = $('#kn-editor');
    const kn = $('#kn');
    if (!caja) return;
    if (kn) kn.classList.toggle('editando', !!S.docSel);
    if (!S.docSel) {
      pintar(caja, h`<div class="vacio">${icono('conocimiento', 'ic-grande')}<p><b>Elige un documento</b></p><p class="mut">O crea uno nuevo. Escribe como le explicarías a alguien nuevo del equipo.</p></div>`);
      return;
    }
    const nuevo = S.docSel === 'nuevo';
    const d = nuevo ? { titulo: '', contenido: '', siempre: true, activo: true } : S.docs.find((x) => x.id === S.docSel);
    if (!d) { S.docSel = null; renderEditor(); return; }
    pintar(caja, h`<form id="doc-form" data-form="doc" autocomplete="off">
      <div class="kn-ed-cab">
        <button type="button" class="btn-ic solo-movil" data-accion="cerrar-doc" aria-label="Volver a la lista">${icono('atras')}</button>
        <h2>${nuevo ? 'Nuevo documento' : 'Editar documento'}</h2>
      </div>
      <label class="campo"><span>Título</span><input type="text" name="titulo" value="${d.titulo}" maxlength="120" required placeholder="Ej: Envíos"></label>
      <fieldset class="campo">
        <legend>¿Cuándo lo usa el agente?</legend>
        <div class="segmento">
          <label><input type="radio" name="siempre" value="1" ${si(d.siempre, 'checked')}><span><b>Siempre</b><small>Va en cada mensaje. Para lo esencial y corto.</small></span></label>
          <label><input type="radio" name="siempre" value="0" ${si(!d.siempre, 'checked')}><span><b>A pedido</b><small>Lo busca cuando lo necesita. Para lo largo.</small></span></label>
        </div>
      </fieldset>
      <label class="campo"><span>Contenido</span><textarea name="contenido" rows="14" placeholder="Escribe en frases simples. Puedes usar listas con guiones.">${d.contenido}</textarea></label>
      <p class="kn-info" id="kn-info"></p>
      <p class="kn-aviso" id="kn-aviso" hidden></p>
      <label class="sw">
        <input type="checkbox" role="switch" name="activo" ${si(d.activo, 'checked')}>
        <span><b>Activo</b><small>Si lo apagas, el agente deja de usarlo (sin borrarlo).</small></span>
      </label>
      <div class="kn-btns">
        ${nuevo ? '' : h`<button type="button" class="btn peligro" data-accion="borrar-doc">${icono('basura')}<span>Eliminar</span></button>`}
        <span class="esp"></span>
        <button type="button" class="btn fantasma" data-accion="descartar-doc">Descartar</button>
        <button type="submit" class="btn pri">Guardar</button>
      </div>
    </form>`);
    actualizarInfoDoc($('#doc-form'));
  }

  function actualizarInfoDoc(form) {
    if (!form) return;
    const contenido = form.elements.contenido.value;
    const siempre = (form.querySelector('input[name=siempre]:checked') || {}).value === '1';
    const tk = tokensAprox(form.elements.titulo.value + contenido);
    const info = $('#kn-info');
    if (info) info.textContent = `${numero(contenido.length)} caracteres · ~${numero(tk)} tokens${siempre ? ' en cada mensaje' : ' (solo cuando lo busca)'}`;
    const av = $('#kn-aviso');
    if (av) {
      const t = /\$\s?\d/.test(contenido)
        ? 'Ojo: hay montos en $. Si son precios de productos, sácalos: el agente los toma de Shopify en vivo y aquí se ponen viejos.'
        : (siempre && tk > 2000 ? 'Es largo para «Siempre»: cada respuesta lo paga. Considera dejarlo «A pedido».' : '');
      av.textContent = t;
      av.hidden = !t;
    }
  }

  async function abrirDoc(id) {
    if (id === S.docSel) return;
    if (S.docSucio && !(await preguntar({ titulo: 'Cambios sin guardar', texto: '¿Descartas los cambios del documento que estás editando?', si: 'Descartar', peligro: true }))) return;
    S.docSel = id;
    S.docSucio = false;
    renderDocs();
    renderEditor();
    if (mqMovil.matches) $('#main').scrollTop = 0;
  }

  async function cerrarDoc() {
    if (S.docSucio && !(await preguntar({ titulo: 'Cambios sin guardar', texto: '¿Descartas los cambios?', si: 'Descartar', peligro: true }))) return;
    S.docSel = null;
    S.docSucio = false;
    renderDocs();
    renderEditor();
  }

  async function guardarDoc(form) {
    const fd = new FormData(form);
    const fila = {
      titulo: String(fd.get('titulo') || '').trim(),
      contenido: String(fd.get('contenido') || ''),
      siempre: fd.get('siempre') === '1',
      activo: form.elements.activo.checked,
    };
    if (!fila.titulo) { aviso('Ponle un título.', 'error'); form.elements.titulo.focus(); return; }
    const btn = form.querySelector('[type=submit]');
    await ocupado(btn, async () => {
      const nuevo = S.docSel === 'nuevo';
      const consulta = nuevo
        ? S.db.from('conocimiento').insert(fila).select().single()
        : S.db.from('conocimiento').update(fila).eq('id', S.docSel).select().single();
      const { data, error } = await consulta;
      if (error) throw new Error('No se pudo guardar. ' + textoError(error));
      if (nuevo) S.docs.push(data); else S.docs = S.docs.map((d) => (d.id === data.id ? data : d));
      S.docSel = data.id;
      S.docSucio = false;
      ordenarDocs();
      renderDocs();
      renderEditor();
      aviso('Guardado. El agente lo usa desde el próximo mensaje.');
    });
  }

  async function borrarDoc(btn) {
    const d = S.docs.find((x) => x.id === S.docSel);
    if (!d) return;
    const ok = await preguntar({
      titulo: `Eliminar «${d.titulo}»`,
      texto: ['El agente deja de saber esto desde el próximo mensaje. No se puede deshacer.', 'Si solo quieres pausarlo, apaga «Activo» en vez de eliminar.'],
      si: 'Eliminar',
      peligro: true,
    });
    if (!ok) return;
    await ocupado(btn, async () => {
      const { error } = await S.db.from('conocimiento').delete().eq('id', d.id);
      if (error) throw new Error('No se pudo eliminar. ' + textoError(error));
      S.docs = S.docs.filter((x) => x.id !== d.id);
      S.docSel = null;
      S.docSucio = false;
      renderDocs();
      renderEditor();
      aviso('Documento eliminado.');
    });
  }

  function jsonCorto(v) {
    let t = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
    if (t == null) t = '';
    return t.length > 2500 ? t.slice(0, 2500) + '\n…' : t;
  }

  async function probarAgente(form) {
    const texto = String(new FormData(form).get('texto') || '').trim();
    if (!texto) { form.elements.texto.focus(); return; }
    if (S.docSucio) aviso('Tienes cambios sin guardar: el agente responde con la versión guardada.', 'info');
    const caja = $('#probar-res');
    const btn = form.querySelector('[type=submit]');
    pintar(caja, h`<div class="probar-pensando"><span class="puntos" aria-hidden="true"><i></i><i></i><i></i></span>El agente está pensando…</div>`);
    await ocupado(btn, async () => {
      const r = await motor('probar_agente', { texto });
      if (!r.ok) { pintar(caja, h`<p class="error-txt">${icono('alerta')}${textoMotor(r.error)}</p>`); return; }
      const herr = Array.isArray(r.herramientas) ? r.herramientas : [];
      pintar(caja, h`<div class="probar-res">
        <div class="probar-chat">
          <div class="msg entra autor-cliente"><div class="burbuja"><div class="msg-txt">${texto}</div></div></div>
          <div class="msg sale autor-ia"><div class="burbuja"><div class="msg-txt">${textoConLinks(r.respuesta || '(sin respuesta)')}</div></div><div class="msg-pie"><span class="msg-quien">IA</span></div></div>
        </div>
        <div class="probar-meta">
          ${r.modelo ? h`<span class="chip">${r.modelo}</span>` : ''}
          <span class="chip">Costo ${usd(r.costo_usd, 4)}</span>
          <span class="chip ${herr.length ? 'ia' : ''}">${herr.length ? plural(herr.length, 'herramienta usada', 'herramientas usadas') : 'Sin herramientas'}</span>
        </div>
        ${herr.map((t) => h`<details class="herr">
          <summary>${icono('chispa')}<b>${t.nombre || 'herramienta'}</b></summary>
          <div class="herr-cuerpo"><span>Entrada</span><pre>${jsonCorto(t.entrada)}</pre><span>Salida</span><pre>${jsonCorto(t.salida)}</pre></div>
        </details>`)}
      </div>`);
    });
  }

  /* ------------------------------------------------------------------------
     11. Salud
     ------------------------------------------------------------------------ */

  const NIVEL = { verde: 0, amarillo: 1, rojo: 2 };
  function estadoGlobal(revisiones) {
    if (!Array.isArray(revisiones) || !revisiones.length) return 'sin';
    let peor = 'verde';
    revisiones.forEach((r) => { if ((NIVEL[r.estado] || 0) > NIVEL[peor]) peor = r.estado; });
    return peor;
  }
  function saludActual() { return (S.resumen && S.resumen.salud) || (S.negocio && S.negocio.salud) || {}; }

  function pintarLuzSalud() {
    const l = $('#luz-salud');
    if (l) l.className = 'nav-luz ' + estadoGlobal(saludActual().revisiones);
  }

  function cargarSalud() {
    renderSalud();
    refrescarResumen();
    if (S.intSalud) clearInterval(S.intSalud);
    S.intSalud = setInterval(() => {
      if (S.vista === 'salud' && document.visibilityState === 'visible') refrescarResumen(true);
    }, 60000);
  }

  async function refrescarResumen(silencioso) {
    if (!silencioso) { S.cargandoSalud = true; if (S.vista === 'salud') renderSalud(); }
    const { data, error } = await S.db.rpc('resumen_panel');
    S.cargandoSalud = false;
    if (error) S.errorSalud = textoError(error);
    else { S.resumen = data || {}; S.errorSalud = null; }
    pintarLuzSalud();
    if (S.vista === 'salud') renderSalud();
  }

  function kpi(titulo, valor, sub, clase) {
    return h`<div class="c kpi ${clase || ''}"><span class="kpi-t">${titulo}</span><b>${valor}</b>${sub ? h`<span class="kpi-s">${sub}</span>` : ''}</div>`;
  }

  const LATIDOS = { reloj: 'Reloj (flujos)', correo: 'Correo', salud: 'Revisión de salud', meli: 'Mercado Libre', whatsapp: 'WhatsApp' };
  function tiempoLatido(v) {
    if (typeof v === 'string' || typeof v === 'number') return v;
    if (v && typeof v === 'object') return v.en || v.ts || v.hora || v.fecha || v.ultimo || null;
    return null;
  }

  function renderSalud() {
    const v = $('#v-salud');
    if (!v) return;
    const r = S.resumen || {};
    const salud = saludActual();
    const revisiones = Array.isArray(salud.revisiones) ? salud.revisiones : [];
    const global = estadoGlobal(revisiones);
    const textoGlobal = { verde: 'Todo en orden', amarillo: 'Hay algo que mirar', rojo: 'Hay un problema', sin: 'Sin revisión todavía' }[global];
    const turnos = Number(r.turnos_24h) || 0;
    const mudos = Number(r.mudos_24h) || 0;
    const pct = turnos ? (mudos / turnos) * 100 : 0;
    const saldo = salud.saldo_openrouter;
    const latidos = r.latidos && typeof r.latidos === 'object' ? r.latidos : {};
    const revisado = salud.revisado || salud.revisado_en;
    const cargando = S.cargandoSalud && !S.resumen;
    pintar(v, h`
      <header class="vista-cab">
        <div><h1>Salud</h1><p class="mut">Se revisa sola cada 15 minutos y te avisa por correo si algo se pone rojo.${revisado ? ' Última revisión ' + haceCuanto(revisado) + '.' : ''}</p></div>
        <button type="button" class="btn pri" data-accion="revisar-salud">${icono('refrescar')}<span>Revisar ahora</span></button>
      </header>
      ${S.errorSalud ? h`<div class="c nota-info error">${icono('alerta')}<p>No pudimos leer el resumen: ${S.errorSalud}</p></div>` : ''}
      <div class="c salud-global ${global}">
        <span class="luz-punto" aria-hidden="true"></span>
        <div><b>${textoGlobal}</b><span>${revisiones.length ? `${plural(revisiones.filter((x) => x.estado === 'verde').length, 'revisión', 'revisiones')} en verde de ${numero(revisiones.length)}` : 'Aprieta «Revisar ahora» para correr la primera revisión.'}</span></div>
      </div>
      ${revisiones.length ? h`<div class="semaforo">${revisiones.map((x) => {
        const e = ['verde', 'amarillo', 'rojo'].includes(x.estado) ? x.estado : 'sin';
        return h`<article class="c luz ${e}">
          <span class="luz-punto" aria-hidden="true"></span>
          <div><h3>${x.nombre || x.clave}</h3><p>${x.detalle || ''}</p></div>
          <span class="luz-estado">${{ verde: 'Bien', amarillo: 'Atención', rojo: 'Problema', sin: '—' }[e]}</span>
        </article>`;
      })}</div>` : ''}

      <h2 class="sec-titulo">En vivo</h2>
      ${cargando ? h`<div class="c tabla-carga"><span class="spin"></span>Leyendo números…</div>` : h`<div class="kpis">
        ${kpi('Último mensaje entrante', r.ultimo_entrante ? haceCuanto(r.ultimo_entrante) : 'Nunca', r.ultimo_entrante ? F.completo.format(fecha(r.ultimo_entrante)) : 'Todavía no llega ninguno')}
        ${kpi('Entrantes en 24 h', numero(r.entrantes_24h))}
        ${kpi('Envíos fallidos (1 h)', numero(r.fallidos_1h), 'Rojo sobre 5', Number(r.fallidos_1h) > 5 ? 'bad' : '')}
        ${kpi('Turnos mudos de la IA', `${pct.toLocaleString('es-CL', { maximumFractionDigits: 1 })} %`, `${numero(mudos)} de ${numero(turnos)} en 24 h · rojo sobre 5 %`, pct > 5 ? 'bad' : '')}
        ${kpi('Gasto de IA hoy', usd(r.gasto_hoy), `${plural(r.conversaciones_hoy, 'conversación atendida', 'conversaciones atendidas')}`)}
        ${kpi('Gasto de IA del mes', usd(r.gasto_mes))}
        ${saldo != null ? kpi('Saldo de OpenRouter', usd(saldo), 'Bajo US$5 el agente queda mudo', Number(saldo) < 5 ? 'bad' : Number(saldo) < 10 ? 'warn' : '') : ''}
        ${kpi('En manos de una persona', numero(r.en_humano), 'Conversaciones sin IA', Number(r.en_humano) ? 'pu' : '')}
        ${kpi('Sin leer', numero(r.sin_leer))}
        ${kpi('Personas en flujos', numero(r.flujos_activos))}
        ${kpi('Tamaño de la base', `${String(r.tamano_base_mb == null ? '—' : r.tamano_base_mb).replace('.', ',')} MB`, 'Plan gratis: 500 MB · Pro: 8 GB')}
      </div>`}

      ${Object.keys(latidos).length ? h`<h2 class="sec-titulo">Latidos</h2>
      <div class="c latidos">${Object.keys(latidos).map((k) => {
        const t = tiempoLatido(latidos[k]);
        const d = fecha(t);
        const min = d ? (Date.now() - d.getTime()) / 60000 : Infinity;
        const viejo = k === 'reloj' ? min > 10 : min > 60;
        return h`<div class="latido ${viejo ? 'viejo' : ''}"><i aria-hidden="true"></i><b>${LATIDOS[k] || k}</b><span>${d ? haceCuanto(d) : '—'}</span></div>`;
      })}</div>` : ''}`);
  }

  async function revisarSalud(btn) {
    await ocupado(btn, async () => {
      const r = await motor('revisar_salud', {});
      if (!r.ok) throw new Error(textoMotor(r.error));
      if (r.salud) {
        S.resumen = Object.assign({}, S.resumen || {}, { salud: r.salud });
        if (S.negocio) S.negocio.salud = r.salud;
      }
      await refrescarResumen(true);
      aviso('Revisión lista.');
    });
  }

  /* ------------------------------------------------------------------------
     12. Ajustes
     ------------------------------------------------------------------------ */

  const MODELOS = [
    { id: 'anthropic/claude-haiku-5.5', nombre: 'Haiku 5.5 · rápido y barato (recomendado)' },
    { id: 'anthropic/claude-sonnet-5.5', nombre: 'Sonnet 5.5 · más criterio' },
  ];
  const DIAS = [
    { n: 1, corto: 'Lu', largo: 'Lunes' }, { n: 2, corto: 'Ma', largo: 'Martes' }, { n: 3, corto: 'Mi', largo: 'Miércoles' },
    { n: 4, corto: 'Ju', largo: 'Jueves' }, { n: 5, corto: 'Vi', largo: 'Viernes' }, { n: 6, corto: 'Sá', largo: 'Sábado' },
    { n: 0, corto: 'Do', largo: 'Domingo' },
  ];
  const ZONAS = ['America/Santiago', 'America/Argentina/Buenos_Aires', 'America/Bogota', 'America/Lima', 'America/Mexico_City',
    'America/Montevideo', 'America/Asuncion', 'America/La_Paz', 'America/Guayaquil', 'America/Caracas', 'America/Panama',
    'America/Santo_Domingo', 'America/Costa_Rica', 'Europe/Madrid'];

  function notaModelo(valor) {
    return String(valor).includes('sonnet')
      ? 'Sonnet cuesta unas 20 veces más por mensaje que Haiku (US$2 vs US$0,10 por millón de tokens de entrada). Úsalo si necesitas más criterio.'
      : 'Rápido y barato: alcanza para la mayoría de las tiendas.';
  }

  async function cargarAjustes() {
    const v = $('#v-ajustes');
    pintar(v, h`<header class="vista-cab"><div><h1>Ajustes</h1></div></header><div class="c tabla-carga"><span class="spin"></span>Cargando…</div>`);
    const [neg] = await Promise.all([
      S.db.from('negocio').select('*').eq('id', 1).maybeSingle(),
      cargarEquipoCache(),
    ]);
    if (neg.data) { S.negocio = neg.data; pintarPieSide(); }
    renderAjustes();
  }

  function renderAjustes() {
    const v = $('#v-ajustes');
    const n = S.negocio || {};
    const dueno = esDueno();
    const ho = n.horario_atencion || { dias: [1, 2, 3, 4, 5, 6], desde: '09:00', hasta: '20:00' };
    const dias = (ho.dias || []).map((d) => (Number(d) === 7 ? 0 : Number(d)));
    const modelos = MODELOS.some((m) => m.id === n.modelo_ia) || !n.modelo_ia ? MODELOS : MODELOS.concat([{ id: n.modelo_ia, nombre: n.modelo_ia + ' (personalizado)' }]);
    const zonas = ZONAS.includes(n.zona_horaria) || !n.zona_horaria ? ZONAS : [n.zona_horaria].concat(ZONAS);
    const widgetSrc = new URL('widget.js', location.href).href.split('#')[0];
    const endpoint = S.cfg ? `${S.cfg.url}/functions/v1/chat-web` : 'https://TU-PROYECTO.supabase.co/functions/v1/chat-web';
    const snippet = `<script src="${widgetSrc}" data-endpoint="${endpoint}" data-titulo="Escríbenos" data-saludo="¡Hola! ¿En qué te ayudamos?" data-color="#9F00FF" defer></script>`;
    pintar(v, h`
      <header class="vista-cab">
        <div><h1>Ajustes</h1><p class="mut">${dueno ? 'Los cambios del negocio aplican desde el próximo mensaje.' : 'Solo el dueño puede cambiar los datos del negocio y el equipo.'}</p></div>
      </header>

      <form class="ajustes" data-form="negocio" novalidate>
        <fieldset ${si(!dueno, 'disabled')}>
          <section class="c aj-sec">
            <h2>Negocio</h2>
            <div class="grid2">
              <label class="campo"><span>Nombre</span><input type="text" name="nombre" value="${n.nombre || ''}" maxlength="80" required></label>
              <label class="campo"><span>Rubro</span><input type="text" name="rubro" value="${n.rubro || ''}" maxlength="80" placeholder="Ej: cosmética natural"></label>
              <label class="campo"><span>Tienda (URL)</span><input type="url" name="tienda_url" value="${n.tienda_url || ''}" placeholder="https://mitienda.cl" inputmode="url" spellcheck="false"></label>
              <label class="campo"><span>Código de país para teléfonos</span><input type="text" name="codigo_pais" value="${n.codigo_pais || '56'}" inputmode="numeric" maxlength="4" placeholder="56"><small>Sin el «+». Chile 56, Argentina 54, México 52, Colombia 57, Perú 51.</small></label>
            </div>
          </section>

          <section class="c aj-sec">
            <h2>Agente de IA</h2>
            <label class="sw grande">
              <input type="checkbox" role="switch" name="ia_activa" ${si(n.ia_activa !== false, 'checked')}>
              <span><b>IA encendida para todo el negocio</b><small>Si la apagas, nadie recibe respuestas automáticas: todo queda para el equipo.</small></span>
            </label>
            <div class="grid2">
              <label class="campo"><span>Modelo</span>
                <select name="modelo_ia" data-cambio="modelo">${modelos.map((m) => h`<option value="${m.id}" ${si(m.id === (n.modelo_ia || MODELOS[0].id), 'selected')}>${m.nombre}</option>`)}</select>
                <small id="nota-modelo">${notaModelo(n.modelo_ia || MODELOS[0].id)}</small>
              </label>
              <label class="campo"><span>Esfuerzo de razonamiento</span>
                <select name="esfuerzo_ia">
                  <option value="low" ${si((n.esfuerzo_ia || 'low') === 'low', 'selected')}>Bajo · recomendado</option>
                  <option value="medium" ${si(n.esfuerzo_ia === 'medium', 'selected')}>Medio</option>
                  <option value="high" ${si(n.esfuerzo_ia === 'high', 'selected')}>Alto · más lento y caro</option>
                </select>
                <small>Más esfuerzo = más tokens por respuesta. Para atender ventas, «bajo» suele bastar.</small>
              </label>
            </div>
            <label class="campo"><span>Tono</span><textarea name="tono" rows="2" maxlength="600">${n.tono || ''}</textarea><small>Cómo habla: tú o usted, cercano o formal, con o sin emojis.</small></label>
            <label class="campo"><span>Instrucciones base</span><textarea name="prompt_base" rows="8" maxlength="8000">${n.prompt_base || ''}</textarea><small>Lo que el agente hace siempre. Precios y stock nunca aquí: los saca de Shopify en vivo.</small></label>
          </section>

          <section class="c aj-sec">
            <h2>Horario de atención</h2>
            <div class="dias" role="group" aria-label="Días de atención">
              ${DIAS.map((d) => h`<label class="dia-chk" title="${d.largo}"><input type="checkbox" name="dia" value="${d.n}" ${si(dias.includes(d.n), 'checked')}><span>${d.corto}</span></label>`)}
            </div>
            <div class="grid3">
              <label class="campo"><span>Desde</span><input type="time" name="desde" value="${ho.desde || '09:00'}"></label>
              <label class="campo"><span>Hasta</span><input type="time" name="hasta" value="${ho.hasta || '20:00'}"></label>
              <label class="campo"><span>Zona horaria</span><select name="zona_horaria">${zonas.map((z) => h`<option value="${z}" ${si(z === (n.zona_horaria || 'America/Santiago'), 'selected')}>${z.replace(/_/g, ' ')}</option>`)}</select></label>
            </div>
            <small class="mut">Fuera de este horario los flujos esperan (si así lo configuraste) y la salud no alarma por falta de mensajes.</small>
          </section>

          <section class="c aj-sec">
            <h2>Pruebas y alertas</h2>
            <label class="sw grande">
              <input type="checkbox" role="switch" name="modo_prueba" ${si(n.modo_prueba, 'checked')}>
              <span><b>Modo prueba: los flujos solo le escriben a tu número de prueba</b><small>Úsalo mientras configuras. Apágalo para que les escriban a los clientes.</small></span>
            </label>
            <div class="grid2">
              <label class="campo"><span>Tu número de prueba</span><input type="tel" name="numero_prueba" value="${n.numero_prueba || ''}" placeholder="+56912345678" inputmode="tel" autocomplete="off"><small>Con «+» y código de país. Lo usa «Probar con mi número» en Flujos.</small></label>
              <label class="campo"><span>Correo para alertas</span><input type="email" name="alerta_correo" value="${n.alerta_correo || ''}" placeholder="tu@correo.cl" inputmode="email" autocomplete="off"><small>Aquí llegan los avisos cuando la salud se pone roja.</small></label>
            </div>
          </section>
        </fieldset>
        ${dueno ? h`<div class="aj-guardar"><button type="submit" class="btn pri">Guardar cambios</button></div>` : ''}
      </form>

      <section class="c aj-sec" aria-labelledby="eq-titulo">
        <h2 id="eq-titulo">Equipo</h2>
        <ul class="equipo-lista">${S.equipo.map((m) => {
          const yo = S.yo && m.id === S.yo.id;
          const estado = !m.activo ? ['Inactivo', ''] : !m.user_id ? ['Aún no entra', 'warn'] : ['Activo', 'ok'];
          return h`<li class="miembro${m.activo ? '' : ' inactivo'}">
            <span class="avatar chico" aria-hidden="true">${iniciales(m.nombre || m.email)}</span>
            <div class="miembro-info"><b>${m.nombre || m.email}${yo ? ' (tú)' : ''}</b><span>${m.email || ''}</span></div>
            <span class="chip ${m.rol === 'dueno' ? 'ia' : ''}">${m.rol === 'dueno' ? 'Dueño' : 'Agente'}</span>
            <span class="chip ${estado[1]}">${estado[0]}</span>
            ${dueno && !yo ? h`<button type="button" class="btn ${m.activo ? 'fantasma' : ''}" data-accion="equipo-activo" data-id="${m.id}">${m.activo ? 'Desactivar' : 'Activar'}</button>` : ''}
          </li>`;
        })}</ul>
        ${dueno ? h`<form class="equipo-form" data-form="equipo-agregar" novalidate autocomplete="off">
          <h3>Agregar persona</h3>
          <div class="grid3">
            <label class="campo"><span>Correo</span><input type="email" name="email" required placeholder="persona@correo.cl" inputmode="email" autocapitalize="none" spellcheck="false"></label>
            <label class="campo"><span>Nombre</span><input type="text" name="nombre" maxlength="80" placeholder="Nombre"></label>
            <label class="campo"><span>Rol</span><select name="rol"><option value="agente">Agente · atiende la bandeja</option><option value="dueno">Dueño · además cambia ajustes</option></select></label>
          </div>
          <div class="aj-guardar"><button type="submit" class="btn pri">${icono('mas')}<span>Agregar persona</span></button></div>
          <small class="mut">Te mostramos una clave temporal una sola vez. Pásasela a la persona: entra con su correo y esa clave.</small>
        </form>` : ''}
      </section>

      <section class="c aj-sec" aria-labelledby="clave-titulo">
        <h2 id="clave-titulo">Cambiar mi contraseña</h2>
        <form class="clave-form" data-form="cambiar-clave" novalidate autocomplete="off">
          <input type="email" name="usuario" value="${S.usuario.email || ''}" autocomplete="username" hidden>
          <div class="grid2">
            <label class="campo"><span>Contraseña nueva</span><input type="password" name="clave" autocomplete="new-password" minlength="8" required></label>
            <label class="campo"><span>Repítela</span><input type="password" name="clave2" autocomplete="new-password" minlength="8" required></label>
          </div>
          <div class="aj-guardar"><button type="submit" class="btn">${icono('candado')}<span>Cambiar contraseña</span></button></div>
          <small class="mut">Al menos 8 caracteres. Entraste como ${S.usuario.email || ''}.</small>
        </form>
      </section>

      <section class="c aj-sec" aria-labelledby="widget-titulo">
        <h2 id="widget-titulo">Chat de la tienda</h2>
        <p class="mut">Pega esta línea en tu tema de Shopify (Tienda online → Temas → Editar código → theme.liquid, justo antes de &lt;/body&gt;). Aparece la burbuja de chat y las conversaciones entran a la Bandeja.</p>
        <pre class="snippet" id="snippet">${snippet}</pre>
        <div class="aj-guardar"><button type="button" class="btn" data-accion="copiar" data-texto="${snippet}">${icono('copiar')}<span>Copiar código</span></button></div>
      </section>

      <section class="c aj-sec">
        <h2>Tu sesión</h2>
        <p>Entraste como <b>${S.usuario.email || ''}</b> · ${dueno ? 'Dueño' : 'Agente'}.</p>
        <div class="aj-guardar"><button type="button" class="btn" data-accion="salir">${icono('salir')}<span>Cerrar sesión</span></button></div>
      </section>`);
  }

  async function guardarNegocio(form) {
    if (!esDueno()) return;
    const fd = new FormData(form);
    const txt = (k) => String(fd.get(k) || '').trim();
    const cambios = {
      nombre: txt('nombre') || 'Mi tienda',
      rubro: txt('rubro') || null,
      tienda_url: txt('tienda_url') || null,
      codigo_pais: txt('codigo_pais').replace(/\D/g, '') || '56',
      tono: txt('tono'),
      prompt_base: txt('prompt_base'),
      modelo_ia: txt('modelo_ia') || MODELOS[0].id,
      esfuerzo_ia: ['low', 'medium', 'high'].includes(txt('esfuerzo_ia')) ? txt('esfuerzo_ia') : 'low',
      ia_activa: form.elements.ia_activa.checked,
      modo_prueba: form.elements.modo_prueba.checked,
      horario_atencion: { dias: fd.getAll('dia').map(Number).sort((a, b) => a - b), desde: txt('desde') || '09:00', hasta: txt('hasta') || '20:00' },
      zona_horaria: txt('zona_horaria') || 'America/Santiago',
      numero_prueba: txt('numero_prueba').replace(/[\s\-()]/g, '') || null,
      alerta_correo: txt('alerta_correo').toLowerCase() || null,
    };
    const error = (msg, campo) => { aviso(msg, 'error'); if (campo && form.elements[campo]) form.elements[campo].focus(); };
    if (cambios.tienda_url && !urlSegura(cambios.tienda_url)) return error('La URL de la tienda debe empezar con https://', 'tienda_url');
    if (!cambios.tono) return error('Escribe el tono del agente.', 'tono');
    if (!cambios.prompt_base) return error('Las instrucciones base no pueden quedar vacías.', 'prompt_base');
    if (!cambios.horario_atencion.dias.length) return error('Marca al menos un día de atención.');
    if (cambios.horario_atencion.desde >= cambios.horario_atencion.hasta) return error('La hora «hasta» tiene que ser después de «desde».', 'hasta');
    if (cambios.numero_prueba && !/^\+\d{8,15}$/.test(cambios.numero_prueba)) return error('El número de prueba va con «+» y código de país. Ej: +56912345678', 'numero_prueba');
    if (cambios.alerta_correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cambios.alerta_correo)) return error('El correo para alertas no parece válido.', 'alerta_correo');

    const antes = S.negocio || {};
    if (antes.ia_activa !== false && !cambios.ia_activa) {
      const ok = await preguntar({ titulo: 'Apagar la IA', texto: 'Nadie va a recibir respuestas automáticas hasta que la vuelvas a encender. Todas las conversaciones quedan para el equipo.', si: 'Apagar la IA', peligro: true });
      if (!ok) return;
    }
    if (!String(antes.modelo_ia || '').includes('sonnet') && cambios.modelo_ia.includes('sonnet')) {
      const ok = await preguntar({ titulo: 'Cambiar a Sonnet', texto: [notaModelo(cambios.modelo_ia), 'Mira el gasto en Salud durante los primeros días.'], si: 'Cambiar a Sonnet' });
      if (!ok) return;
    }
    if (antes.modo_prueba && !cambios.modo_prueba) {
      const ok = await preguntar({ titulo: 'Apagar el modo prueba', texto: 'Los flujos encendidos empiezan a escribirles a los clientes reales.', si: 'Apagar modo prueba' });
      if (!ok) return;
    }
    const btn = form.querySelector('[type=submit]');
    await ocupado(btn, async () => {
      const { data, error: e } = await S.db.from('negocio').update(cambios).eq('id', 1).select().maybeSingle();
      if (e || !data) throw new Error(`No se pudo guardar. ${e ? textoError(e) : 'Solo el dueño puede cambiar esto.'}`);
      S.negocio = data;
      pintarPieSide();
      actualizarTitulo();
      aviso('Ajustes guardados.');
    });
  }

  async function agregarPersona(form) {
    const fd = new FormData(form);
    const email = String(fd.get('email') || '').trim().toLowerCase();
    const nombre = String(fd.get('nombre') || '').trim();
    const rol = fd.get('rol') === 'dueno' ? 'dueno' : 'agente';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { aviso('Escribe un correo válido.', 'error'); form.elements.email.focus(); return; }
    if (S.equipo.some((m) => String(m.email || '').toLowerCase() === email)) { aviso('Ese correo ya está en el equipo.', 'error'); return; }
    if (rol === 'dueno') {
      const ok = await preguntar({ titulo: 'Agregar como dueño', texto: 'Un dueño puede cambiar todos los ajustes, el modelo de IA y el equipo.', si: 'Sí, como dueño' });
      if (!ok) return;
    }
    const btn = form.querySelector('[type=submit]');
    await ocupado(btn, async () => {
      const r = await motor('agregar_persona', { email, nombre, rol });
      if (!r.ok) throw new Error(textoMotor(r.error));
      form.reset();
      await cargarEquipoCache();
      renderAjustes();
      if (r.clave_temporal) await mostrarClaveTemporal(nombre || email, r.clave_temporal);
      else if (r.ya_existia) aviso(`${nombre || email} ya tenía acceso: entra con su clave de siempre.`);
      else aviso(`Agregamos a ${nombre || email}.`);
    });
  }

  async function cambiarActivoMiembro(id, btn) {
    const m = S.equipo.find((x) => x.id === id);
    if (!m) return;
    const quiere = !m.activo;
    if (!quiere) {
      const ok = await preguntar({ titulo: `Desactivar a ${m.nombre || m.email}`, texto: 'Deja de entrar al CRM al tiro. Sus mensajes y notas quedan guardados.', si: 'Desactivar', peligro: true });
      if (!ok) return;
    }
    await ocupado(btn, async () => {
      const { data, error } = await S.db.from('equipo').update({ activo: quiere }).eq('id', id).select().maybeSingle();
      if (error || !data) throw new Error(`No se pudo cambiar. ${error ? textoError(error) : 'Sin permiso.'}`);
      S.equipo = S.equipo.map((x) => (x.id === id ? data : x));
      renderAjustes();
      aviso(quiere ? `${m.nombre || m.email} puede entrar de nuevo.` : `${m.nombre || m.email} ya no puede entrar.`);
    });
  }

  async function cambiarClave(form) {
    const clave = String(form.elements.clave.value || '');
    const clave2 = String(form.elements.clave2.value || '');
    if (clave.length < 8) { aviso('Usa al menos 8 caracteres.', 'error'); form.elements.clave.focus(); return; }
    if (clave !== clave2) { aviso('Las dos contraseñas no coinciden.', 'error'); form.elements.clave2.focus(); return; }
    const btn = form.querySelector('[type=submit]');
    await ocupado(btn, async () => {
      const { error } = await S.db.auth.updateUser({ password: clave });
      if (error) throw new Error('No se pudo cambiar. ' + textoError(error));
      form.reset();
      aviso('Contraseña cambiada. Úsala la próxima vez que entres.');
    });
  }

  /* ------------------------------------------------------------------------
     13. Eventos
     ------------------------------------------------------------------------ */

  const ACCIONES = {
    'ver-demo': () => iniciarDemo(false),
    'salir-demo': () => { history.replaceState(null, '', location.pathname + location.search); location.reload(); },
    'salir': () => salir(),
    'revisar-equipo': () => entrar(S.usuario),
    'ir': (b) => ir(b.dataset.vista),
    'copiar': (b) => copiarTexto(b.dataset.texto || ''),

    // Bandeja
    'filtro-estado': (b) => {
      S.filtro.estado = b.dataset.valor;
      renderFiltros();
      if (S.filtro.estado === 'cerrada' && !S.cerradasCargadas) cargarCerradas(); else renderLista();
    },
    'filtro-canal': (b) => { S.filtro.canal = b.dataset.valor; renderFiltros(); renderLista(); },
    'quitar-filtros': () => {
      S.filtro = { canal: '', estado: 'abiertas', q: '' };
      const q = $('#bj-q'); if (q) q.value = '';
      renderFiltros(); renderLista();
    },
    'recargar-convs': () => cargarConversaciones(),
    'reintentar-mensajes': () => { S.cargandoMensajes = true; renderMensajes(); cargarMensajes(S.convSel); },
    'abrir-conv': (b) => abrirConversacion(b.dataset.id),
    'volver-lista': () => {
      if (S.chatEnHistoria) { history.back(); return; }
      cerrarChatMovil();
    },
    'ver-ficha': () => {
      const c = S.convs.get(S.convSel);
      if (!c) return;
      if (fichaAbierta() && S.fichaId === c.contacto_id) { cerrarFicha(true); return; }
      S.fichaOcultaPorUsuario = false;
      abrirFicha(c.contacto_id);
    },
    'tomar-control': () => cambiarConv(S.convSel, { estado: 'humano', ia_activa: false, asignada_a: S.yo.id }, 'Tomaste el control. La IA no responde aquí hasta que la devuelvas.'),
    'devolver-ia': () => cambiarConv(S.convSel, { estado: 'ia', ia_activa: true, asignada_a: null }, 'La IA vuelve a atender esta conversación.'),
    'cerrar-conv': async () => {
      const id = S.convSel;
      const ok = await preguntar({ titulo: 'Cerrar la conversación', texto: 'Sale de las abiertas. Si el cliente vuelve a escribir, se abre una nueva.', si: 'Cerrar' });
      if (ok) cambiarConv(id, { estado: 'cerrada', no_leidos: 0 }, 'Conversación cerrada.');
    },
    'reabrir-conv': () => cambiarConv(S.convSel, { estado: 'humano', ia_activa: false, asignada_a: S.yo.id }, 'Conversación abierta de nuevo. La atiendes tú.'),
    'abrir-picker': () => { S.pickerAbierto = true; refrescarPie(true); },
    'cerrar-picker': () => { S.pickerAbierto = false; refrescarPie(true); },

    // Ficha
    'abrir-ficha': (b) => abrirFicha(b.dataset.id),
    'cerrar-ficha': () => cerrarFicha(true),
    'reintentar-ficha': () => { const id = S.fichaId; S.fichaId = null; abrirFicha(id); },
    'quitar-etiqueta': (b) => {
      const c = S.ficha && S.ficha.contacto;
      if (!c) return;
      guardarContacto({ etiquetas: (c.etiquetas || []).filter((e) => e !== b.dataset.valor) });
    },
    'abrir-conv-ficha': async (b) => {
      const id = b.dataset.id;
      cerrarFicha();
      if (S.vista !== 'bandeja') await ir('bandeja');
      abrirConversacion(id);
    },

    // Contactos
    'filtro-contactos': (b) => { S.contactosFiltro.tipo = b.dataset.valor; renderTiposContacto(); buscarContactos(); },
    'reintentar-contactos': () => buscarContactos(),

    // Flujos
    'reintentar-flujos': () => cargarFlujos(),
    'probar-flujo': (b) => probarFlujo(b.dataset.id, b),
    'ver-quienes': (b) => verQuienes(b.dataset.id, b),
    'guardar-flujo': (b) => guardarFlujo(b.dataset.id, b),
    'descartar-flujo': (b) => { delete S.flujoBorr[b.dataset.id]; renderFlujos(); },

    // Plantillas
    'sincronizar-plantillas': (b) => sincronizarPlantillas(b),
    'filtro-plantillas': (b) => { S.filtroPlantillas = b.dataset.valor; renderPlantillas(); },

    // Conocimiento
    'nuevo-doc': () => abrirDoc('nuevo'),
    'abrir-doc': (b) => abrirDoc(b.dataset.id),
    'cerrar-doc': () => cerrarDoc(),
    'descartar-doc': () => {
      S.docSucio = false;
      if (S.docSel === 'nuevo') S.docSel = mqMovil.matches || !S.docs.length ? null : S.docs[0].id;
      renderDocs();
      renderEditor();
    },
    'borrar-doc': (b) => borrarDoc(b),

    // Salud
    'revisar-salud': (b) => revisarSalud(b),

    // Ajustes
    'equipo-activo': (b) => cambiarActivoMiembro(b.dataset.id, b),
  };

  const FORMULARIOS = {
    'login': (f) => enviarLogin(f),
    'enviar': (f) => enviarTexto(f),
    'enviar-plantilla': (f) => enviarPlantilla(f),
    'contacto-nombre': (f) => {
      const v = String(f.elements.nombre.value || '').trim();
      guardarContacto({ nombre: v || null }, 'Nombre guardado.');
    },
    'etiqueta': (f) => {
      const c = S.ficha && S.ficha.contacto;
      const v = String(f.elements.etiqueta.value || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (!c || !v) return;
      const actuales = c.etiquetas || [];
      if (actuales.some((e) => normalizar(e) === normalizar(v))) { aviso('Ya tiene esa etiqueta.', 'info'); return; }
      guardarContacto({ etiquetas: actuales.concat([v]) });
    },
    'notas': (f) => guardarContacto({ notas: String(f.elements.notas.value || '').trim() || null }, 'Notas guardadas.'),
    'doc': (f) => guardarDoc(f),
    'probar-agente': (f) => probarAgente(f),
    'negocio': (f) => guardarNegocio(f),
    'equipo-agregar': (f) => agregarPersona(f),
    'cambiar-clave': (f) => cambiarClave(f),
  };

  function alClic(e) {
    const b = e.target.closest('[data-accion]');
    if (!b || b.disabled) return;
    // Un clic dentro de un enlace o control propio de la fila no dispara la acción de la fila.
    if (b.tagName === 'TR' && e.target.closest('a, input, select, textarea')) return;
    const fn = ACCIONES[b.dataset.accion];
    if (!fn) return;
    e.preventDefault();
    fn(b, e);
  }

  function alEnviar(e) {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const fn = FORMULARIOS[f.dataset.form];
    if (fn) fn(f, e);
  }

  const renderListaLuego = debounce(() => renderLista(), 120);

  function alEscribir(e) {
    const t = e.target;
    if (t.id === 'composer-txt') { S.borradores.set(S.convSel, t.value); autoAltura(t); return; }
    if (t.id === 'bj-q') { S.filtro.q = t.value; renderListaLuego(); return; }
    if (t.id === 'ct-q') { S.contactosFiltro.q = t.value; buscarContactosLuego(); return; }
    if (t.form && t.form.id === 'doc-form') { S.docSucio = true; actualizarInfoDoc(t.form); return; }
    const tipo = t.dataset ? t.dataset.cambio : '';
    if (tipo === 'picker-var') {
      S.picker.vals[Number(t.dataset.i)] = t.value;
      const p = (S.plantillas || []).find((x) => claveP(x) === S.picker.sel);
      if (p) pintar($('#picker-prev'), cuerpoResaltado(p.cuerpo, S.picker.vals));
    } else if (tipo === 'paso') {
      editarPaso(t);
    } else if (tipo === 'flujo-campo' && t.type !== 'checkbox') {
      editarCampoFlujo(t);
    }
  }

  function alCambiar(e) {
    const t = e.target;
    const tipo = t.dataset ? t.dataset.cambio : '';
    if (!tipo) {
      if (t.form && t.form.id === 'doc-form') { S.docSucio = true; actualizarInfoDoc(t.form); }
      return;
    }
    if (tipo === 'baja') cambiarBaja(t);
    else if (tipo === 'flujo-activo') cambiarActivoFlujo(t);
    else if (tipo === 'flujo-campo' && t.type === 'checkbox') editarCampoFlujo(t);
    else if (tipo === 'picker-sel') { S.picker = { sel: t.value, vals: [] }; refrescarPie(true); }
    else if (tipo === 'modelo') { const n = $('#nota-modelo'); if (n) n.textContent = notaModelo(t.value); }
  }

  function alTecla(e) {
    const t = e.target;
    // Enter envía en computador; en el celular Enter hace salto de línea.
    if (t.id === 'composer-txt' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && !mqTactil.matches) {
      e.preventDefault();
      if (t.form.requestSubmit) t.form.requestSubmit();
      else t.form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      return;
    }
    if (e.key === 'Escape') {
      if ($('#dialogo').open) return;
      if (fichaAbierta() && !document.body.classList.contains('ficha-dock')) { cerrarFicha(true); return; }
      if (S.pickerAbierto) { S.pickerAbierto = false; refrescarPie(true); }
    }
  }

  function alVolver() {
    if (S.ignorarPop) { S.ignorarPop = false; return; }
    if (S.chatEnHistoria) {
      S.chatEnHistoria = false;
      cerrarChatMovil();
    }
  }

  function alCambiarVisibilidad() {
    if (document.visibilityState !== 'visible' || !S.yo) return;
    if (Date.now() - ultimoRefresco < 15000) return;
    refrescarBandeja();
    if (S.vista === 'salud') refrescarResumen(true);
  }

  function alCambiarAncho() {
    if (!fichaAbierta()) return;
    const anclar = puedeAnclar();
    document.body.classList.toggle('ficha-dock', anclar);
    $('#velo').hidden = anclar;
  }

  function instalarEventos() {
    document.addEventListener('click', alClic);
    document.addEventListener('submit', alEnviar);
    document.addEventListener('input', alEscribir);
    document.addEventListener('change', alCambiar);
    document.addEventListener('keydown', alTecla);
    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    window.addEventListener('popstate', alVolver);
    window.addEventListener('hashchange', () => { if (location.hash === '#demo' && !S.demo) location.reload(); });
    $('#velo').addEventListener('click', () => cerrarFicha(true));
    const alCambiarMq = (mq, fn) => { if (mq.addEventListener) mq.addEventListener('change', fn); else if (mq.addListener) mq.addListener(fn); };
    alCambiarMq(mqDock, alCambiarAncho);
    alCambiarMq(mqMovil, () => {
      alCambiarAncho();
      if (!mqMovil.matches && S.convSel && $('#bj')) $('#bj').classList.add('con-chat');
    });
  }

  arrancar();
})();
