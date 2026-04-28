const ENT_COMUNAS = ['IQUIQUE','ANTOFAGASTA','CALAMA','LA SERENA','COQUIMBO','CON CON','PAPUDO','ZAPALLAR','VIÑA DEL MAR','SANTO DOMINGO','COLINA','HUECHURABA','LO BARNECHEA','LAS CONDES','LA REINA','VITACURA','PROVIDENCIA','ÑUÑOA','MACUL','SAN MIGUEL','PIRQUE','MACHALI','MACHALÍ','COLTAUCO','DOÑIHUE','CONCEPCION','CONCEPCIÓN','TEMUCO','PUERTO VARAS'];

chrome.action.onClicked.addListener((tab) => { ejecutar(tab); });

async function ejecutar(tab) {
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: async (comunas) => {

      const prev = document.getElementById('__vici_popup__');
      if (prev) { prev.remove(); return; }

      // 1. Copiar todo el contenido de la página al portapapeles
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(document.body);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('copy');
      sel.removeAllRanges();

      // 2. Leer el portapapeles
      let rawOrig = '';
      try {
        rawOrig = await navigator.clipboard.readText();
      } catch(e) {
        rawOrig = document.body.innerText || '';
      }

      // 3. CORRECCIÓN DE ENCODING — normalización inteligente multicapa
      function fixEncoding(str) {
        if (!str) return '';

        // ── Capa 1: Limpiar zero-width, BOM y control chars ─────────────────
        // NOTA: el soft-hyphen (U+00AD = 0xAD) se deja para el final porque
        // puede ser el segundo byte de la secuencia UTF-8 C3 AD (= í), y si
        // se elimina aquí el TextDecoder pierde la posibilidad de reconstruirlo.
        str = str.replace(/[\u200b\u200c\u200d\ufeff]/g, ''); // zero-width, BOM
        str = str.replace(/\uFFFD/g, '');                        // replacement char
        str = str.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''); // control chars

        // ── Capa 2: Reinterpretación automática Windows-1252 → UTF-8 ────────
        // Resuelve el mojibake más común: texto UTF-8 leído como Windows-1252.
        // Reconstruye cada carácter a su byte W1252 original y redecodifica
        // como UTF-8 con TextDecoder. No toca texto ya correctamente codificado
        // (texto español válido produce bytes no-UTF8 → TextDecoder lanza → sin cambio).
        const W1252_MAP = {
          0x20AC:0x80,0x201A:0x82,0x0192:0x83,0x201E:0x84,0x2026:0x85,
          0x2020:0x86,0x2021:0x87,0x02C6:0x88,0x2030:0x89,0x0160:0x8A,
          0x2039:0x8B,0x0152:0x8C,0x017D:0x8E,0x2018:0x91,0x2019:0x92,
          0x201C:0x93,0x201D:0x94,0x2022:0x95,0x2013:0x96,0x2014:0x97,
          0x02DC:0x98,0x2122:0x99,0x0161:0x9A,0x203A:0x9B,0x0153:0x9C,
          0x017E:0x9E,0x0178:0x9F
        };

        function toW1252Bytes(s) {
          const b = new Uint8Array(s.length);
          for (let i = 0; i < s.length; i++) {
            const cc = s.charCodeAt(i);
            if (W1252_MAP[cc] !== undefined) b[i] = W1252_MAP[cc];
            else if (cc <= 0xFF) b[i] = cc;
            else return null; // carácter fuera de W1252 → no reinterpretar
          }
          return b;
        }

        function tryUTF8(s) {
          const bytes = toW1252Bytes(s);
          if (!bytes) return null;
          try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
          catch(e) { return null; }
        }

        // El candidato es "mejor" si tiene menos artefactos de encoding conocidos
        function isBetter(orig, cand) {
          if (!cand || cand === orig || cand.length === 0) return false;
          const artifacts = /[\u00c3\u00c2\u00c6\uFFFD]|\u00e2\u20ac/g;
          const countOf = s => (s.match(artifacts) || []).length;
          return countOf(cand) <= countOf(orig);
        }

        // Intento A: reinterpretar el string completo (caso más frecuente)
        const full = tryUTF8(str);
        if (isBetter(str, full)) {
          str = full;
          // Segunda pasada: resuelve doble encoding (UTF-8 codificado dos veces)
          const full2 = tryUTF8(str);
          if (isBetter(str, full2)) str = full2;
          return str; // éxito limpio, sin necesidad de tabla de reemplazos
        }

        // Intento B: texto mixto — reinterpretar segmento por segmento
        // Útil cuando solo parte del string está corrompida (nombre OK, comuna no)
        str = str.replace(/\S+/g, token => {
          const fixed = tryUTF8(token);
          return isBetter(token, fixed) ? fixed : token;
        });

        // ── Capa 3: Tabla de reemplazos directos ────────────────────────────
        // Para patrones cuya secuencia de bytes no es UTF-8 válido y por tanto
        // el TextDecoder no puede operar. Más específico primero.
        const replacements = [
          // Mojibake Ã — UTF-8 leído como Windows-1252 (vocales acentuadas y Ñ)
          [/Ã±/g,'ñ'], [/Ã\u2018/g,'Ñ'],
          [/Ã¡/g,'á'], [/Ã©/g,'é'], [/Ã­/g,'í'], [/Ã³/g,'ó'], [/Ãº/g,'ú'],
          [/Ã\u2030/g,'É'], [/Ã\u201c/g,'Ó'], [/Ãš/g,'Ú'],
          [/Ãˆ/g,'È'], [/ÃŒ/g,'Ì'], [/Ã\u2019/g,'Ò'], [/Ã™/g,'Ù'],
          [/Ã¼/g,'ü'], [/Ã„/g,'Ä'], [/Ã–/g,'Ö'], [/Ãœ/g,'Ü'],
          [/Ã§/g,'ç'], [/Ã‡/g,'Ç'],
          // Mojibake Â — UTF-8 C2-XX leído como Latin-1 (rango U+0080–U+00BF)
          [/Â«/g,'«'], [/Â»/g,'»'], [/Â°/g,'°'], [/Â·/g,'·'],
          [/Â¿/g,'¿'], [/Â¡/g,'¡'], [/Â /g,' '],
          // Mojibake â€ — smart quotes y guiones tipográficos leídos como Latin-1
          [/â€™/g,"'"], [/â€˜/g,"'"], [/â€œ/g,'"'], [/â€/g,'"'],
          [/â€¦/g,'…'], [/â€"/g,'–'], [/â€"/g,'—'], [/â€¢/g,'•'],
          // Patrones de encoding alternativo observados en bases de datos legacy
          // Producen secuencias Æ+Â/â al leer UTF-8 con encoding no estándar
          // ÆÂ es sensible al contexto: antes de vocal → í, antes de consonante → Á
          [/ÆÂ([aeiouáéíóúüAEIOUÁÉÍÓÚÜ])/g, (_, v) => 'í' + v],
          [/ÆÂ/g,'Á'],
          [/ƒÂ/g,'í'],  // triple encoding: í → UTF-8 → Latin-1 → UTF-8 → W1252 = ƒÂ
          [/ƒâ/g,'ñ'],  // mismo camino para ñ
          [/Æâ/g,'ñ'],
          [/Ã†Ã‚([aeiouáéíóúüAEIOUÁÉÍÓÚÜ])/g, (_, v) => 'í' + v],
          [/Ã†Ã‚/g,'Á'], [/Ã†Ã¢/g,'ñ'],
          // Combinaciones residuales frecuentes antes del limpiado final
          [/Ãa/g,'ía'], [/Ãe/g,'ié'], [/Ão/g,'ió'], [/Ãu/g,'iú'],
          // Limpiar cualquier Ã residual sin pareja válida
          [/Ã/g,''],
        ];
        for (const [re, rep] of replacements) str = str.replace(re, rep);

        // ── Capa 4: Normalización final ──────────────────────────────────────
        str = str.replace(/\u00ad/g, '');  // soft hyphen residual (ya no parte de secuencia)
        str = str.replace(/  +/g, ' ').trim();

        return str;
      }
      
      const rawFixed = fixEncoding(rawOrig);

      // 4. Eliminar líneas con producto ofrecido / plan ofrecido
      function removeOffers(text) {
        if (!text) return '';
        const lines = text.split(/\r?\n/);
        const offerPattern = /producto ofrecido|plan ofrecido|oferta sugerida|producto ofrecido:|plan ofrecido:|oferta sugerida:/i;
        const filtered = lines.filter(line => !offerPattern.test(line));
        return filtered.filter(line => line.trim().length > 0).join('\n');
      }
      const raw = removeOffers(rawFixed);

      // 5. Escribir el texto limpio al portapapeles
      try { await navigator.clipboard.writeText(raw); } catch(e) {}

      // 6. Funciones de extracción
      function between(text, after, before) {
        const a = text.indexOf(after);
        if (a === -1) return '';
        const start = a + after.length;
        const b = before ? text.indexOf(before, start) : -1;
        const val = b === -1 ? text.slice(start) : text.slice(start, b);
        return val.trim().replace(/\s+/g, ' ');
      }

      function titleCase(str) {
        if (!str) return '';
        return str.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
      }

      // 7. Extraer campos (usando los textos exactos que aparecen después de la corrección)
      let primero = between(raw, 'Primero:', 'IM:') || between(raw, 'Primero:\n', '\n');
      let ultimo  = between(raw, 'Último:', 'Dirección') || between(raw, 'Último:\n', '\n');

      const rutPattern = /^\d{7,9}[\-k]?\d?$/i;
      let nombre = '', rut = '';
      if (rutPattern.test(ultimo.replace(/[.\-]/g, '').trim())) {
        nombre = primero; rut = ultimo;
      } else if (rutPattern.test(primero.replace(/[.\-]/g, '').trim())) {
        rut = primero; nombre = ultimo;
      } else {
        nombre = [primero, ultimo].filter(Boolean).join(' ').trim();
      }

      if (!rut) {
        const m = raw.match(/iniciado sesi[oó]n como::(\d{7,9}-[\dkK])/i);
        if (m) rut = m[1];
      }

      const telMatch = raw.match(/Tel[eé]fono[:\s\t]+(\d{7,11})/i);
      const telefono = telMatch ? telMatch[1].trim() : '';

      let dir1 = between(raw, 'Dirección 1:', 'Dirección 2:') || between(raw, 'Dirección 1:\n', '\n');
      let dir2 = between(raw, 'Dirección 2:', 'Dirección 3:') || between(raw, 'Dirección 2:\n', '\n');
      let dir3 = between(raw, 'Dirección 3:', 'Ciudad:')      || between(raw, 'Dirección 3:\n', '\n');
      let ciudad = between(raw, 'Ciudad:', 'Estado:')         || between(raw, 'Ciudad:\n', '\n');

      // Limpiar valores no deseados
      [dir1, dir2, dir3, ciudad] = [dir1, dir2, dir3, ciudad].map(v =>
        v && !['dirección 2', 'dirección 3', 'ciudad', 'estado'].includes(v.toLowerCase()) ? v : ''
      );

      const servicio = [dir2, dir3].filter(Boolean).join(' · ').trim();

      // 8. Procesar dirección 1 para limpiar y extraer comuna/región
      const segs = (dir1 || '').split(',').map(s => s.trim()).filter(s => s && s !== '0' && s.toLowerCase() !== 'null');
      const REGION_RE = /metropolitana|tarapac[aá]|antofagasta|atacama|coquimbo|valpara[ií]so|o.higgins|maule|[ñn]uble|bio|araucan[ií]a|los r[ií]os|los lagos|ays[eé]n|magallanes/i;
      const TIPOS_VIV = /^(casa|depto|departamento|dpto|block|bloque|villa|condominio|conjunto|torre|local|oficina|piso|parcela|sitio|lote|bodega|estudio)$/i;
      const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      let regionEnDir = '', resto = [];
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        if (REGION_RE.test(seg)) {
          regionEnDir = seg;
        } else if (TIPOS_VIV.test(seg)) {
          const next = segs[i + 1];
          if (next && /^[a-z0-9]{1,6}$/i.test(next.trim()) && !TIPOS_VIV.test(next)) {
            resto.push(seg.toUpperCase() + ' ' + next.trim().toUpperCase());
            i++;
          } else {
            resto.push(seg.toUpperCase());
          }
        } else {
          resto.push(seg);
        }
      }
      const comunaFinal = ciudad || '';
      const partes = [...resto];
      if (comunaFinal) partes.push(comunaFinal);
      if (regionEnDir) partes.push(regionEnDir);
      const direccion = partes.join(', ').replace(/\s+/g, ' ').trim();

      const nombreFinal = titleCase(nombre);
      const tieneDescuento = comunaFinal && comunas.some(c => norm(c) === norm(comunaFinal));

      // 9. HTML helpers
      function esc(s) {
        if (!s) return '';
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      }

      function fila(icon, label, valor, color) {
        if (!valor) return '';
        return `<div style="display:flex;gap:8px;padding:5px 13px;border-bottom:1px solid #f0f2f5;align-items:flex-start;">
          <span style="color:#8A9BB0;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;width:68px;flex-shrink:0;padding-top:2px;">${icon} ${label}</span>
          <span style="color:${color || '#111'};font-weight:600;font-size:11.5px;word-break:break-word;line-height:1.4;">${esc(valor)}</span>
        </div>`;
      }

      const _cEsc = esc(comunaFinal);
      const badgeComuna = comunaFinal
        ? (tieneDescuento
          ? `<div style="margin:6px 13px 3px;background:#F0FDF4;border:1.5px solid #86EFAC;border-radius:7px;padding:6px 10px;display:flex;align-items:center;gap:7px;">
              <span style="font-size:13px;">✅</span>
              <div><div style="color:#15803D;font-weight:700;font-size:11px;">${_cEsc} — Oferta especial Entel</div>
              <div style="color:#166534;font-size:9.5px;">Desde $13.990/mes · Precio preferencial</div></div>
            </div>`
          : `<div style="margin:6px 13px 3px;background:#FFF5F5;border:1.5px solid #FCA5A5;border-radius:7px;padding:6px 10px;display:flex;align-items:center;gap:7px;">
              <span style="font-size:13px;">❌</span>
              <div><div style="color:#DC2626;font-weight:700;font-size:11px;">${_cEsc} — Sin oferta especial Entel</div>
              <div style="color:#B91C1C;font-size:9.5px;">Precio general desde $17.990/mes</div></div>
            </div>`)
        : '';

      // 10. Mejora estética de botones de velocidad (igual que siempre)
      function styleSpeedButtons() {
        const labels = ['Todos', '600 Mbps', '800 Mbps', '940 Mbps + Giga', '2G Mbps'];
        const buttons = [];
        const candidates = document.querySelectorAll('button, a, .btn, [role="button"], input[type="button"], .speed-btn, .filter-option');
        for (let el of candidates) {
          if (labels.includes(el.textContent.trim())) buttons.push(el);
        }
        if (buttons.length === 0) return;
        buttons.forEach(btn => {
          btn.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;padding:8px 18px;margin:6px 5px;border-radius:40px;background:linear-gradient(135deg,#f8fafc 0%,#eef2f6 100%);border:1px solid #cfdde6;color:#1e2a47;font-weight:600;font-size:13px;font-family:inherit;cursor:pointer;transition:all 0.2s ease;box-shadow:none;text-decoration:none;line-height:1.2;';
          btn.addEventListener('mouseenter', () => {
            btn.style.background = '#ffffff';
            btn.style.borderColor = '#0078d4';
            btn.style.color = '#0078d4';
            btn.style.transform = 'translateY(-1px)';
            btn.style.boxShadow = '0 4px 10px rgba(0,0,0,0.08)';
          });
          btn.addEventListener('mouseleave', () => {
            btn.style.background = 'linear-gradient(135deg, #f8fafc 0%, #eef2f6 100%)';
            btn.style.borderColor = '#cfdde6';
            btn.style.color = '#1e2a47';
            btn.style.transform = 'translateY(0)';
            btn.style.boxShadow = 'none';
          });
        });
        const parent = buttons[0].parentNode;
        if (parent && buttons.every(btn => btn.parentNode === parent)) {
          parent.style.display = 'flex';
          parent.style.flexWrap = 'wrap';
          parent.style.justifyContent = 'center';
          parent.style.alignItems = 'center';
          parent.style.gap = '8px';
          parent.style.margin = '0 auto';
        }
      }
      styleSpeedButtons();

      // 11. Mostrar popup o error
      if (!nombre && !rut && !telefono && !direccion && !servicio) {
        const errorDiv = document.createElement('div');
        errorDiv.id = '__vici_popup__';
        errorDiv.style.cssText = 'position:fixed;top:18px;right:18px;z-index:2147483647;width:310px;background:#fff;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,0.22);font-family:sans-serif;font-size:12px;overflow:hidden;';
        errorDiv.innerHTML = `<div style="background:#dc2626;padding:10px;color:#fff;font-weight:700;">⚠️ Error</div>
          <div style="padding:15px;">No se pudo extraer la información. Asegúrate de estar en la pantalla de detalles del cliente.</div>
          <div style="padding:10px;text-align:center;"><button id="__vici_close_error__" style="background:#0050A5;border:none;color:#fff;padding:6px 12px;border-radius:20px;cursor:pointer;">Cerrar</button></div>`;
        document.body.appendChild(errorDiv);
        errorDiv.querySelector('#__vici_close_error__').addEventListener('click', () => errorDiv.remove());
        setTimeout(() => errorDiv.remove(), 8000);
        return;
      }

      const popup = document.createElement('div');
      popup.id = '__vici_popup__';
      popup.style.cssText = 'position:fixed;top:18px;right:18px;z-index:2147483647;width:310px;background:#fff;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,0.22),0 2px 8px rgba(0,0,0,0.12);font-family:\'Segoe UI\',system-ui,sans-serif;font-size:12px;overflow:hidden;animation:vcSlide .2s ease;';
      popup.innerHTML = `<style>@keyframes vcSlide{from{opacity:0;transform:translateY(-8px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}</style>
        <div style="background:linear-gradient(135deg,#0050A5,#009FE3);padding:10px 13px;display:flex;align-items:center;justify-content:space-between;">
          <div><div style="color:#fff;font-weight:700;font-size:13px;">👤 Resumen cliente</div><div style="color:rgba(255,255,255,.75);font-size:9px;margin-top:1px;">Vicidial · Hogar GO!</div></div>
          <div style="display:flex;gap:6px;"><button id="__vici_goto__" style="background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.4);color:#fff;padding:4px 10px;border-radius:20px;font-size:10px;font-weight:700;cursor:pointer;">→ Extractor</button><button id="__vici_close__" style="background:rgba(255,255,255,.15);border:none;color:#fff;width:22px;height:22px;border-radius:50%;font-size:13px;cursor:pointer;">✕</button></div>
        </div>
        <div style="padding:6px 0 4px;">
          ${fila('👤', 'Nombre', nombreFinal, '#003580')}
          ${fila('🪪', 'RUT', rut, '#111')}
          ${fila('📞', 'Teléfono', telefono, '#111')}
          ${fila('📍', 'Dirección', direccion, '#111')}
          ${servicio ? `<div style="margin:6px 13px 4px;"><div style="font-size:9px;font-weight:700;color:#0050A5;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px;">📋 Servicio contratado</div><div style="background:#EBF6FD;border:1px solid #B3D8F5;border-radius:7px;padding:6px 10px;color:#003580;font-weight:700;font-size:12px;">${esc(servicio)}</div></div>` : ''}
          ${badgeComuna}
        </div>
        <div style="padding:3px 13px 9px;text-align:center;font-size:9.5px;color:#15803d;font-weight:600;">✅ Contenido copiado al portapapeles</div>`;
      document.body.appendChild(popup);
      popup.querySelector('#__vici_close__').addEventListener('click', () => popup.remove());
      popup.querySelector('#__vici_goto__').addEventListener('click', () => {
        popup.remove();
        window.open('https://movistar.neocities.org/?extractor=1', '_blank');
      });
      setTimeout(() => popup.remove(), 12000);
    },
    args: [ENT_COMUNAS]
  });
}