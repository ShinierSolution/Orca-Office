'use strict';

const officeFileCabinets = (() => {
  const bridge = window.orca?.plugin;
  const byId = (id) => document.getElementById(id);
  const dialog = byId('file-dialog');
  const title = byId('file-dialog-title');
  const crumbs = byId('file-crumbs');
  const up = byId('file-up');
  const hidden = byId('file-hidden');
  const status = byId('file-status');
  const items = byId('file-items');
  const rooms = new Map();
  const cache = new Map();
  const ROOT_TTL = 45_000;
  let current;
  let navigation = 0;
  let revision = 0;

  const demo = new Map([
    ['', [['src', 'dir'], ['docs', 'dir'], ['README.md', 'file']]],
    ['src', [['editor', 'dir'], ['index.ts', 'file']]],
    ['src/editor', [['tools', 'dir']]],
    ['src/editor/tools', [['render.ts', 'file']]],
    ['docs', [['guia.md', 'file']]],
  ]);

  async function request(name, input) {
    if (bridge) return bridge.request(name, input);
    if (name === 'office.file.open') return { ok: true };
    const raw = demo.get(input.path) ?? [];
    const entries = raw.map(([entryName, kind]) => ({ name: entryName, kind }));
    if (input.showHidden && !input.path) entries.unshift({ name: '.editorconfig', kind: 'file' });
    return { entries, total: entries.length };
  }

  function read(deskId, path, showHidden, freshness = 5000) {
    const key = JSON.stringify([deskId, path, showHidden]);
    const old = cache.get(key);
    if (old && Date.now() < old.expires) return old.promise;
    const promise = Promise.resolve().then(() => request('office.fs.list', { deskId, path, showHidden }))
      .catch(() => ({ entries: [], error: 'Não foi possível carregar a pasta.' }));
    cache.set(key, { promise, expires: Date.now() + freshness });
    if (cache.size > 80) cache.delete(cache.keys().next().value);
    return promise;
  }

  function cabinet(spec, slot) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'file-cabinet';
    const { label, action } = spec;
    node.title = label;
    node.setAttribute('aria-label', `Abrir armário ${label}`);
    const art = document.createElement('canvas');
    art.width = slot.bounds.w;
    art.height = slot.bounds.h;
    art.setAttribute('aria-hidden', 'true');
    officeArt.cabinet(art.getContext('2d'));
    const name = document.createElement('span');
    name.className = 'cabinet-name';
    name.textContent = label;
    name.style.top = (slot.bounds.h - 8) + 'px';
    name.style.left = '0';
    name.style.width = '100%';
    node.append(art, name);
    node.onclick = (event) => { event.stopPropagation(); action(); };
    node.style.left = `${slot.bounds.x}px`;
    node.style.top = `${slot.bounds.y}px`;
    node.style.width = `${slot.bounds.w}px`;
    node.style.height = `${slot.bounds.h}px`;
    return node;
  }

  function slotsFor(scene) {
    if (scene.projectPlan) return scene.projectPlan.cabinets;
    const tile = officeLayout.TILE;
    const doorRects = (scene.doors ?? []).map((door) => {
      const p = officePath.portal(door, tile).outer;
      return officeWallLayout.doorRect({ x: p.x - scene.x, y: p.y - scene.y, side: door.side });
    });
    const deskRects = (scene.desks ?? []).flatMap((desk) => [
      { x: desk.x - 35, y: desk.y - 15, w: 37 + desk.width / 2, h: 47 },
      ...desk.people.map((_, index) => {
        const position = agentGeometry.seat(desk.x, desk.y, index);
        const hit = agentGeometry.hitBounds(position.x, position.y);
        return { x: position.x - 16, y: hit.top, w: 32, h: hit.height + 10 };
      }),
    ]);
    const obstacles = [...doorRects, ...deskRects];
    if (scene.decor?.plant) obstacles.push(scene.decor.plant);
    if (scene.kind === 'support') obstacles.push({ x: 32, y: 56, w: 118, h: 60 });
    return officeCabinetGeometry.positions({ width: scene.canvas.width, height: scene.canvas.height, obstacles, tile });
  }

  function rack(record, entries) {
    const { scene, desk } = record;
    const tile = officeLayout.TILE;
    const slots = slotsFor(scene);
    const names = officeCabinetGeometry.contents(entries, slots.length);
    const omit = new Set(names.filter(n => n.kind === 'folder').map(n => n.path));
    const foldersOnly = names.some(n => n.kind === 'root');
    for (const spec of names) {
      if (spec.kind === 'folder') spec.action = () => open(desk, [spec.path]);
      else if (spec.kind === 'root') spec.action = () => open(desk, [], { files: true });
      else spec.action = () => open(desk, [], { omit, foldersOnly });
    }
    const used = slots.slice(0, names.length);
    const key = JSON.stringify([used, names.map(({ kind, label }) => [kind, label]), scene.x, scene.y]);
    if (key === record.rendered) return;
    record.rendered = key;
    record.points = used.map(({ access }, index) => ({
      x: scene.x / tile + access.x, y: scene.y / tile + access.y,
      label: names[index].label, path: names[index].path, deskId: desk.id,
    }));
    record.entries = names.map((spec, index) => ({
      index,
      label: spec.label,
      x: used[index].bounds.x,
      y: used[index].bounds.y,
      w: used[index].bounds.w,
      h: used[index].bounds.h,
      action: spec.action,
    }));
    scene.cabinetBlocks = used.map(({ bounds }) => bounds);
    revision++;
    scene.cabinets.replaceChildren(...names.map((spec, index) => cabinet(spec, used[index])));
  }

  async function refresh(record) {
    if (!record.scene.element.isConnected || rooms.get(record.scene.cabinets) !== record) return;
    const result = await read(record.desk.id, '', false, ROOT_TTL);
    if (rooms.get(record.scene.cabinets) !== record) return;
    rack(record, result?.entries ?? []);
  }

  function mount(scene, desk) {
    const old = rooms.get(scene.cabinets);
    if (!desk) {
      if (old) { scene.cabinets.replaceChildren(); scene.cabinetBlocks = []; revision++; }
      rooms.delete(scene.cabinets);
      return;
    }
    if (old?.desk.id === desk.id) {
      void refresh(old);
      return;
    }
    scene.cabinets.replaceChildren();
    scene.cabinetBlocks = [];
    revision++;
    const record = { scene, desk };
    rooms.set(scene.cabinets, record);
    void refresh(record);
  }

  function open(desk, path, filter = null) {
    current = { desk, path, filter };
    if (!dialog.open) dialog.showModal();
    void render(true);
  }

  function button(text, action, className = '') {
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = text;
    node.className = className;
    node.onclick = action;
    return node;
  }

  function change(path) {
    current.path = path;
    current.filter = null;
    void render(true);
  }

  async function render(focusHeading) {
    const token = ++navigation;
    const { desk, path, filter } = current;
    const folder = path.join('/');
    title.textContent = folder || `Gavetas · ${desk.name}`;
    const trail = [desk.name, ...path].map((part, index) => {
      const item = button(part, () => change(path.slice(0, index)));
      if (index === path.length) item.setAttribute('aria-current', 'location');
      return item;
    });
    crumbs.replaceChildren(...trail);
    up.disabled = path.length === 0;
    items.replaceChildren();
    status.textContent = 'Carregando…';
    if (focusHeading) title.focus();

    const result = await read(desk.id, folder, hidden.checked);
    if (token !== navigation || !dialog.open) return;
    if (result?.unavailable || result?.error) {
      status.textContent = result.error || 'Arquivos indisponíveis para esta worktree.';
      return;
    }
    const entries = (result?.entries ?? []).filter((entry) =>
      (!filter?.files || entry.kind === 'file') && (!filter?.foldersOnly || entry.kind === 'dir') &&
      !filter?.omit?.has(entry.name));
    status.textContent = result?.truncated
      ? `Mostrando ${entries.length}${result.total ? ` de ${result.total}` : ' entradas da lista parcial'}.`
      : entries.length ? '' : 'Esta gaveta está vazia.';
    items.replaceChildren(...entries.map((entry) => {
      const item = document.createElement('li');
      const isDir = entry.kind === 'dir';
      const action = isDir ? () => change([...path, entry.name]) : async () => {
        const selected = [...path, entry.name].join('/');
        status.textContent = 'Abrindo no Orca…';
        try {
          const opened = await request('office.file.open', { deskId: desk.id, path: selected });
          if (token !== navigation || !dialog.open) return;
          status.textContent = opened?.ok ? `Abri ${entry.name} no Orca` : opened?.error ?? 'Não foi possível abrir o arquivo.';
        } catch {
          if (token === navigation && dialog.open) status.textContent = 'Não foi possível abrir o arquivo.';
        }
      };
      const control = button(entry.name, action, isDir ? 'drawer-entry' : 'file-entry');
      if (!isDir) {
        const extension = entry.name.includes('.') ? entry.name.split('.').at(-1).slice(0, 4).toUpperCase() : 'TXT';
        control.dataset.extension = extension;
      }
      item.append(control);
      return item;
    }));
  }

  up.onclick = () => { if (current?.path.length) change(current.path.slice(0, -1)); };
  hidden.onchange = () => { if (current) void render(false); };
  dialog.addEventListener('cancel', (event) => {
    if (!current?.path.length) return;
    event.preventDefault();
    change(current.path.slice(0, -1));
  });
  dialog.addEventListener('close', () => { navigation++; });
  setInterval(() => {
    for (const [key, record] of rooms) {
      if (!record.scene.element.isConnected) rooms.delete(key);
      else void refresh(record);
    }
  }, ROOT_TTL);

  function points(roomId) {
    return [...rooms.values()].find((record) => record.scene.id === roomId)?.points?.map((point) => ({ ...point })) ?? [];
  }

  function entriesFor(roomId) {
    const record = [...rooms.values()].find((entry) => entry.scene.id === roomId);
    return (record?.entries ?? []).map(({ index, label, x, y, w, h }) => ({ index, label, x, y, w, h }));
  }

  function openAt(roomId, index) {
    const record = [...rooms.values()].find((entry) => entry.scene.id === roomId);
    record?.entries?.[index]?.action?.();
  }

  return { mount, points, entriesFor, openAt, revision: () => revision };
})();
