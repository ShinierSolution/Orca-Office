'use strict';

const officeProjectMarks = (() => {
  const records = new Map();
  const waiting = new Map();
  const marks = new WeakMap();
  let rev = 0;
  const size = 32;
  const cacheKey = 'office.projectMarks.v1';
  const ttl = 60_000;
  const bridge = window.orca?.plugin;

  function localRecords() {
    try {
      const value = JSON.parse(localStorage.getItem(cacheKey) ?? '[]');
      return Array.isArray(value) ? new Map(value) : new Map();
    } catch { return new Map(); }
  }

  function save(projectId, record) {
    if (!bridge || !record.thumbnail) return;
    try {
      const cache = localRecords();
      cache.delete(projectId);
      cache.set(projectId, record);
      localStorage.setItem(cacheKey, JSON.stringify([...cache].slice(-24)));
    } catch { /* Storage is optional in the Orca frame. */ }
  }

  function colorFor(value) {
    return typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value) ? value : '#5782AD';
  }

  function letter(value) {
    const first = Array.from(String(value ?? '').trim())[0];
    return first?.toLocaleUpperCase('pt-BR') || '?';
  }

  function paint(node, record, fallback) {
    const ctx = node.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    if (record?.image) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(record.image, 0, 0);
      node.dataset.markKind = record.kind ?? 'icon';
      return;
    }
    const color = colorFor(record?.badgeColor);
    const lightness = luminance(color);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = lightness > 0.179 ? '#000' : '#fff';
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter(record?.displayName || fallback), size / 2, size / 2);
    node.dataset.markKind = 'initial';
  }

  function luminance(color) {
    const channels = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16) / 255)
      .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  }

  async function renderLucide(result, dim = size) {
    const color = colorFor(result.badgeColor);
    const src = officeLucideIconSource(result.name, color);
    if (!src) return null;
    const image = await imageFrom(src);
    const tile = document.createElement('canvas');
    tile.width = tile.height = dim;
    const ctx = tile.getContext('2d');
    ctx.imageSmoothingEnabled = dim > size;
    ctx.fillStyle = luminance(color) > 0.40 ? '#18324a' : '#F5F2EE';
    ctx.fillRect(0, 0, dim, dim);
    const pad = Math.round(dim * 0.12);
    ctx.drawImage(image, pad, pad, dim - pad * 2, dim - pad * 2);
    return tile;
  }

  function imageFrom(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
  }

  async function resize(src) {
    if (typeof src !== 'string' || src.length > 1024 * 1024 || !/^data:image\/(png|jpeg|webp);base64,/.test(src)) return null;
    const image = await imageFrom(src);
    const tile = document.createElement('canvas');
    tile.width = tile.height = size;
    const ctx = tile.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    ctx.drawImage(image, Math.floor((size - width) / 2), Math.floor((size - height) / 2), width, height);
    return tile;
  }

  function demoMark(projectId) {
    if (projectId === 'lab') return { kind: 'lucide', name: 'wrench', badgeColor: '#ef4444' };
    if (projectId !== 'studio') return { none: true, badgeColor: '#AE8E3E' };
    const tile = document.createElement('canvas');
    tile.width = 40;
    tile.height = 26;
    const ctx = tile.getContext('2d');
    for (const [x, y, w, h, color] of [[2, 5, 36, 16, '#254565'], [7, 2, 26, 22, '#5782AD'],
      [16, 1, 8, 24, '#96C8FA'], [3, 10, 34, 6, '#B3D9FF'], [17, 9, 6, 8, '#FEDA9B']]) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }
    return { src: tile.toDataURL('image/png') };
  }

  function get(projectId) {
    const record = records.get(projectId);
    if (record && Date.now() - record.at < ttl) return Promise.resolve(record);
    if (waiting.has(projectId)) return waiting.get(projectId);
    const load = Promise.resolve().then(async () => {
      if (!record && bridge) {
        const stored = localRecords().get(projectId);
        if (typeof stored?.thumbnail === 'string' && stored.thumbnail.length < 8192 && stored.thumbnail.startsWith('data:image/png;base64,')) {
          try {
            const image = await imageFrom(stored.thumbnail);
            if (image.naturalWidth === size && image.naturalHeight === size) records.set(projectId, { ...stored, image });
          } catch { /* Request the current value from the worker. */ }
        }
      }
      try {
        const result = bridge ? await bridge.request('office.projectIcon', { projectId }) : demoMark(projectId);
        const kind = result?.kind === 'lucide' ? 'lucide' : 'icon';
        const image = await (kind === 'lucide' ? renderLucide(result) : resize(result?.src)).catch(() => null);
        const hiRes = kind === 'lucide' ? await renderLucide(result, 256).catch(() => null) : null;
        const rawSrc = kind !== 'lucide' && typeof result?.src === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(result.src)
          ? result.src : undefined;
        const next = { kind, at: Date.now(), displayName: result?.displayName, badgeColor: result?.badgeColor,
          image, hiRes, rawSrc, thumbnail: image?.toDataURL('image/png') };
        records.set(projectId, next);
        save(projectId, { ...next, image: undefined, hiRes: undefined, rawSrc: undefined });
        return next;
      } catch {
        return records.get(projectId);
      }
    }).finally(() => waiting.delete(projectId));
    waiting.set(projectId, load);
    return load;
  }

  function refresh(node) {
    const mark = marks.get(node);
    if (!mark) return;
    paint(node, records.get(mark.projectId), mark.name);
    void get(mark.projectId).then((record) => {
      if (marks.get(node) === mark) {
        paint(node, record, mark.name);
        rev++;
      }
    });
  }

  function mount(node, projectId, name) {
    const previous = marks.get(node);
    if (previous?.projectId === projectId && previous.name === name) return;
    node.width = node.height = size;
    node.dataset.projectMark = '';
    node.setAttribute('aria-hidden', 'true');
    marks.set(node, { projectId, name });
    refresh(node);
    rev++;
  }

  function hiResFor(projectId, fallback) {
    const record = records.get(projectId);
    if (record?.rawSrc) return { src: record.rawSrc, canvas: null };
    if (record?.hiRes) return { src: undefined, canvas: record.hiRes };
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (record?.image) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(record.image, 0, 0, 256, 256);
      return { src: undefined, canvas };
    }
    const color = colorFor(record?.badgeColor);
    const lightness = luminance(color);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = lightness > 0.179 ? '#15131f' : '#ffffff';
    ctx.font = 'bold 156px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter(record?.displayName || fallback), 128, 136);
    return { src: undefined, canvas };
  }

  setInterval(() => document.querySelectorAll('[data-project-mark]').forEach(refresh), ttl);

  return { mount, hiResFor, revision: () => rev };
})();
