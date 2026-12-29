'use strict';

const officeTheme = (() => {
  const STORAGE_KEY = 'office.branding.v1';
  const MAX_NAME_LENGTH = 60;
  const MAX_LOGO_BYTES = 131072;
  const DEFAULTS = Object.freeze({
    name: 'Shinier Office',
    headerLogo: 'brand/logo-circulo.png',
    plaqueLogo: 'brand/logo-cubo-nome.png',
    uiBg: '#15131f',
    mapBg: '#1c1827',
  });

  const DEFAULT_UI_VARS = Object.freeze({
    '--ui-bg': '#15131f',
    '--ui-sidebar': '#20192d',
    '--ui-surface': '#2b2140',
    '--ui-control': '#302440',
    '--ui-dialog': '#211b30',
    '--ui-bed-bg': '#413151',
    '--ui-border': '#4f3d61',
    '--ui-border-mid': '#5d4671',
    '--ui-border-strong': '#6b5483',
    '--ui-border-subtle': '#654f7b',
    '--ui-border-bed': '#674e77',
    '--ui-border-viewport': '#59466e',
    '--ui-dialog-border': '#886aa1',
    '--ui-hat-preview': '#493854',
    '--ui-text': '#f7f0ff',
    '--ui-text-secondary': '#f1dfff',
    '--ui-text-label': '#dbc5ea',
    '--ui-text-soft': '#dfc8f2',
    '--ui-text-muted': '#bcb0ce',
    '--ui-dialog-text': '#dfd0e9',
    '--ui-focus': '#ffe99d',
    '--ui-backdrop': '#15101bbd',
  });

  const DEFAULT_MAP_COLORS = Object.freeze({
    vars: Object.freeze({
      '--map-bg': '#1c1827',
      '--map-grid': '#242032',
      '--map-minimap-border': '#9f83b0',
    }),
    minimapBg: '#21182e',
    minimapStroke: '#fff1bc',
  });

  function normalizeHex(value) {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(trimmed) ? trimmed : undefined;
  }

  function normalizeName(value) {
    if (typeof value !== 'string') return undefined;
    const cleaned = value
      .replace(/\s+/g, ' ')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return undefined;
    const limited = [...cleaned].slice(0, MAX_NAME_LENGTH).join('').trim();
    if (!limited || limited === DEFAULTS.name) return undefined;
    return limited;
  }

  function normalizeLogo(value) {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > MAX_LOGO_BYTES) return undefined;
    return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed) ? trimmed : undefined;
  }

  function normalizeBranding(raw) {
    const result = { version: 1 };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
    const name = normalizeName(raw.name);
    const logoDataUrl = normalizeLogo(raw.logoDataUrl);
    const uiBg = normalizeHex(raw.uiBg);
    const mapBg = normalizeHex(raw.mapBg);
    if (name) result.name = name;
    if (logoDataUrl) result.logoDataUrl = logoDataUrl;
    if (uiBg && uiBg !== DEFAULTS.uiBg) result.uiBg = uiBg;
    if (mapBg && mapBg !== DEFAULTS.mapBg) result.mapBg = mapBg;
    return result;
  }

  function hasCustom(branding) {
    return Boolean(branding.name || branding.logoDataUrl || branding.uiBg || branding.mapBg);
  }

  function hexToRgb(hex) {
    return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  }

  function rgbToHex(r, g, b) {
    const channel = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${channel(r)}${channel(g)}${channel(b)}`;
  }

  function luminance(hex) {
    const channels = hexToRgb(hex)
      .map((value) => value / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  }

  function contrastRatio(hexA, hexB) {
    const lumA = luminance(hexA);
    const lumB = luminance(hexB);
    const bright = Math.max(lumA, lumB);
    const dark = Math.min(lumA, lumB);
    return (bright + 0.05) / (dark + 0.05);
  }

  function mixHex(hexA, hexB, weightB) {
    const [r1, g1, b1] = hexToRgb(hexA);
    const [r2, g2, b2] = hexToRgb(hexB);
    const w = Math.max(0, Math.min(1, weightB));
    return rgbToHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
  }

  function ensureContrast(bgHex, fgHex, targetHex, minRatio = 4.5) {
    if (contrastRatio(bgHex, fgHex) >= minRatio) return fgHex;
    for (let step = 1; step <= 10; step++) {
      const candidate = mixHex(fgHex, targetHex, step / 10);
      if (contrastRatio(bgHex, candidate) >= minRatio) return candidate;
    }
    return targetHex;
  }

  function deriveUiVars(rawUiBg) {
    const uiBg = normalizeHex(rawUiBg);
    if (!uiBg || uiBg === DEFAULTS.uiBg) {
      return { colorScheme: 'dark', vars: { ...DEFAULT_UI_VARS } };
    }
    const darkInk = '#120e1c';
    const lightInk = '#f7f0ff';
    const isLight = contrastRatio(uiBg, darkInk) >= contrastRatio(uiBg, lightInk);
    const textBase = isLight ? darkInk : lightInk;
    const extremum = isLight ? '#09070f' : '#ffffff';
    const uiLum = luminance(uiBg);

    let sidebar;
    let surface;
    let control;
    let dialog;
    let bedBg;
    if (isLight) {
      if (uiLum < 0.72) {
        // Fundos médios (ex. cinza #808080 ou dourado): clareia levemente para preservar contraste com texto escuro.
        sidebar = mixHex(uiBg, '#ffffff', 0.14);
        surface = mixHex(uiBg, '#ffffff', 0.24);
        control = mixHex(uiBg, '#ffffff', 0.30);
        dialog = mixHex(uiBg, '#ffffff', 0.18);
        bedBg = mixHex(uiBg, '#ffffff', 0.38);
      } else {
        sidebar = mixHex(uiBg, '#d7cfe4', 0.18);
        surface = mixHex(uiBg, '#c6bcd8', 0.24);
        control = mixHex(uiBg, '#b9add0', 0.30);
        dialog = mixHex(uiBg, '#e6e0f0', 0.14);
        bedBg = mixHex(uiBg, '#ada0c4', 0.36);
      }
    } else if (uiLum > 0.09) {
      // Escuros próximos ao limiar médio: escurece levemente para manter alto contraste com texto claro.
      sidebar = mixHex(uiBg, '#0d0917', 0.18);
      surface = mixHex(uiBg, '#0d0917', 0.28);
      control = mixHex(uiBg, '#0d0917', 0.34);
      dialog = mixHex(uiBg, '#0d0917', 0.22);
      bedBg = mixHex(uiBg, '#0d0917', 0.42);
    } else {
      sidebar = mixHex(uiBg, '#ffffff', 0.06);
      surface = mixHex(uiBg, '#ffffff', 0.12);
      control = mixHex(uiBg, '#ffffff', 0.16);
      dialog = mixHex(uiBg, '#ffffff', 0.08);
      bedBg = mixHex(uiBg, '#ffffff', 0.22);
    }

    const borderAnchor = isLight ? '#594b72' : '#9c86b8';
    const border = mixHex(uiBg, borderAnchor, 0.34);
    const borderMid = mixHex(uiBg, borderAnchor, 0.40);
    const borderStrong = mixHex(uiBg, borderAnchor, 0.48);
    const borderSubtle = mixHex(uiBg, borderAnchor, 0.36);
    const borderBed = mixHex(bedBg, borderAnchor, 0.35);
    const borderViewport = mixHex(uiBg, borderAnchor, 0.42);
    const dialogBorder = mixHex(dialog, borderAnchor, 0.48);

    const text = ensureContrast(uiBg, ensureContrast(control, ensureContrast(sidebar, textBase, extremum), extremum), extremum);
    const secondary = ensureContrast(surface, mixHex(text, uiBg, 0.08), extremum);
    const label = ensureContrast(surface, mixHex(text, uiBg, 0.14), extremum);
    const soft = ensureContrast(uiBg, mixHex(text, uiBg, 0.12), extremum);
    const muted = ensureContrast(
      uiBg,
      ensureContrast(sidebar, mixHex(text, uiBg, 0.26), extremum),
      extremum,
    );
    const dialogText = ensureContrast(dialog, mixHex(text, dialog, 0.12), extremum);

    return {
      colorScheme: isLight ? 'light' : 'dark',
      vars: {
        '--ui-bg': uiBg,
        '--ui-sidebar': sidebar,
        '--ui-surface': surface,
        '--ui-control': control,
        '--ui-dialog': dialog,
        '--ui-bed-bg': bedBg,
        '--ui-border': border,
        '--ui-border-mid': borderMid,
        '--ui-border-strong': borderStrong,
        '--ui-border-subtle': borderSubtle,
        '--ui-border-bed': borderBed,
        '--ui-border-viewport': borderViewport,
        '--ui-dialog-border': dialogBorder,
        '--ui-hat-preview': mixHex(dialog, borderAnchor, 0.20),
        '--ui-text': text,
        '--ui-text-secondary': secondary,
        '--ui-text-label': label,
        '--ui-text-soft': soft,
        '--ui-text-muted': muted,
        '--ui-dialog-text': dialogText,
        '--ui-focus': isLight ? '#1d3c5e' : '#ffe99d',
        '--ui-backdrop': isLight ? '#15101b7a' : '#0f0b17c2',
      },
    };
  }

  function deriveMapColors(rawMapBg) {
    const mapBg = normalizeHex(rawMapBg);
    if (!mapBg || mapBg === DEFAULTS.mapBg) {
      return {
        vars: { ...DEFAULT_MAP_COLORS.vars },
        minimapBg: DEFAULT_MAP_COLORS.minimapBg,
        minimapStroke: DEFAULT_MAP_COLORS.minimapStroke,
      };
    }
    const isLight = luminance(mapBg) > 0.35;
    const grid = isLight ? mixHex(mapBg, '#000000', 0.09) : mixHex(mapBg, '#ffffff', 0.08);
    const minimapBg = isLight ? mixHex(mapBg, '#000000', 0.06) : mixHex(mapBg, '#ffffff', 0.05);
    const minimapStroke = isLight ? '#21182e' : '#fff1bc';
    const minimapBorder = isLight ? mixHex(mapBg, '#1c1827', 0.45) : mixHex(mapBg, '#ffffff', 0.35);
    return {
      vars: {
        '--map-bg': mapBg,
        '--map-grid': grid,
        '--map-minimap-border': minimapBorder,
      },
      minimapBg,
      minimapStroke,
    };
  }

  function derivePalette(branding) {
    const normalized = normalizeBranding(branding);
    const ui = deriveUiVars(normalized.uiBg);
    const map = deriveMapColors(normalized.mapBg);
    return {
      colorScheme: ui.colorScheme,
      vars: { ...ui.vars, ...map.vars },
      minimapBg: map.minimapBg,
      minimapStroke: map.minimapStroke,
    };
  }

  function applyToDocument(raw, doc = document) {
    if (!doc) return derivePalette(raw);
    const branding = normalizeBranding(raw);
    const palette = derivePalette(branding);
    const rootStyle = doc.documentElement?.style;
    if (rootStyle) {
      rootStyle.colorScheme = palette.colorScheme;
      for (const [prop, val] of Object.entries(palette.vars)) {
        rootStyle.setProperty(prop, val);
      }
    }
    const title = branding.name || DEFAULTS.name;
    doc.title = title;
    const titleEl = doc.getElementById('office-title');
    if (titleEl) titleEl.textContent = title;
    const logoEl = doc.getElementById('office-logo');
    if (logoEl) logoEl.src = branding.logoDataUrl || DEFAULTS.headerLogo;
    if (typeof doc.querySelectorAll === 'function') {
      for (const plaque of doc.querySelectorAll('[data-brand-plaque]')) {
        plaque.src = branding.logoDataUrl || DEFAULTS.plaqueLogo;
      }
    }
    return palette;
  }

  function readLocal(localStorage) {
    if (!localStorage) return { version: 1 };
    try {
      return normalizeBranding(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
    } catch {
      return { version: 1 };
    }
  }

  function writeLocal(localStorage, branding) {
    if (!localStorage) return;
    try {
      if (hasCustom(branding)) localStorage.setItem(STORAGE_KEY, JSON.stringify(branding));
      else localStorage.removeItem(STORAGE_KEY);
    } catch { /* Local storage mirror is best-effort. */ }
  }

  function createStore({ orcaStorage, localStorage, doc = globalThis.document } = {}) {
    let current = { version: 1 };
    let activeMapColors = { ...deriveMapColors(undefined), mapBg: DEFAULTS.mapBg };
    let rev = 0;

    function apply(branding) {
      const palette = applyToDocument(branding, doc);
      activeMapColors = {
        minimapBg: palette.minimapBg,
        minimapStroke: palette.minimapStroke,
        mapBg: palette.vars['--map-bg'] || DEFAULTS.mapBg,
      };
      rev++;
      return palette;
    }

    function initSync() {
      current = readLocal(localStorage);
      apply(current);
      return current;
    }

    async function syncFromOrca() {
      if (!orcaStorage) return current;
      try {
        const saved = await orcaStorage.get(STORAGE_KEY);
        if (saved !== null && saved !== undefined) {
          current = normalizeBranding(saved);
          writeLocal(localStorage, current);
          apply(current);
        } else if (hasCustom(current)) {
          await orcaStorage.set(STORAGE_KEY, current);
        }
      } catch { /* Keep local mirror active when Orca storage fails. */ }
      return current;
    }

    function get() {
      return {
        name: current.name || DEFAULTS.name,
        logoDataUrl: current.logoDataUrl,
        uiBg: current.uiBg || DEFAULTS.uiBg,
        mapBg: current.mapBg || DEFAULTS.mapBg,
        isDefault: !hasCustom(current),
      };
    }

    function preview(draft) {
      apply(normalizeBranding(draft));
    }

    function applyCurrent() {
      apply(current);
    }

    async function save(patch) {
      const merged = normalizeBranding({ ...current, ...patch });
      current = merged;
      apply(current);
      writeLocal(localStorage, current);
      if (orcaStorage) {
        if (hasCustom(current)) await orcaStorage.set(STORAGE_KEY, current);
        else await orcaStorage.delete(STORAGE_KEY);
      }
      return get();
    }

    async function reset() {
      current = { version: 1 };
      apply(current);
      writeLocal(localStorage, current);
      if (orcaStorage) await orcaStorage.delete(STORAGE_KEY);
      return get();
    }

    function logoFor(kind) {
      return current.logoDataUrl || (kind === 'header' ? DEFAULTS.headerLogo : DEFAULTS.plaqueLogo);
    }

    function getMapColors() {
      return activeMapColors;
    }

    function revision() {
      return rev;
    }

    return {
      initSync,
      syncFromOrca,
      get,
      preview,
      applyCurrent,
      save,
      reset,
      logoFor,
      getMapColors,
      revision,
    };
  }

  async function loadDrawable(file) {
    if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
      throw new Error('Escolha um arquivo de imagem válido.');
    }
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => bitmap.close(),
        };
      } catch { /* Fallback to Image element (e.g. SVG). */ }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const node = new Image();
        node.onload = () => resolve(node);
        node.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
        node.src = url;
      });
      return {
        source: img,
        width: img.naturalWidth || 160,
        height: img.naturalHeight || 160,
        close: () => {},
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function encodeLogoFile(file) {
    const drawable = await loadDrawable(file);
    try {
      const attempts = [
        [160, 'image/png', undefined],
        [96, 'image/png', undefined],
        [160, 'image/webp', 0.85],
        [128, 'image/webp', 0.72],
      ];
      for (const [maxDim, mime, quality] of attempts) {
        const scale = Math.min(1, maxDim / Math.max(1, drawable.width, drawable.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(drawable.width * scale));
        canvas.height = Math.max(1, Math.round(drawable.height * scale));
        canvas.getContext('2d').drawImage(drawable.source, 0, 0, canvas.width, canvas.height);
        const encoded = normalizeLogo(canvas.toDataURL(mime, quality));
        if (encoded) return encoded;
      }
      throw new Error('A imagem escolhida é muito grande para o armazenamento do painel.');
    } finally {
      drawable.close();
    }
  }

  return Object.freeze({
    STORAGE_KEY,
    DEFAULTS,
    MAX_NAME_LENGTH,
    MAX_LOGO_BYTES,
    normalizeHex,
    normalizeName,
    normalizeLogo,
    normalizeBranding,
    luminance,
    contrastRatio,
    mixHex,
    derivePalette,
    applyToDocument,
    createStore,
    encodeLogoFile,
  });
})();

globalThis.officeTheme = officeTheme;
if (typeof module !== 'undefined' && module.exports) module.exports = officeTheme;
