'use strict';

const panel = document.querySelector('#rooms');
const status = document.querySelector('#connection');
const empty = document.querySelector('#empty');
const queued = document.querySelector('#queued');
const feedback = document.querySelector('#feedback');
const bridge = window.orca?.plugin;
const themeStore = officeTheme.createStore({
  orcaStorage: window.orca?.storage,
  localStorage: window.localStorage,
  doc: document,
});
themeStore.initSync();
void themeStore.syncFromOrca();
let custom;
const nameStore = officeAgentNames.createStore({
  bridge,
  localStorage: window.localStorage,
  onChange: () => refreshAgentLabels(),
});
const scenes = new Map();
const colors = ['#c9a5ff', '#8ff4c5', '#f7a8c3', '#f1ca82'];
const skins = ['#eeba94', '#ad765d', '#f5ccae', '#845347'];
const screens = ['browser', 'sheet', 'docs', 'code', 'terminal', 'off'];
let snapshot;
let eventCount = 0;
let previousTime = 0;
let mockStep = -1;

function hash(text) {
  let value = 0;
  for (const char of text) value = (Math.imul(value, 31) + char.codePointAt(0)) >>> 0;
  return value;
}

const viewport = document.querySelector('#viewport');
const viewport3d = document.querySelector('#viewport-3d');
const controls3d = document.querySelector('#controls-3d');
const btn2d = document.querySelector('#view-mode-2d');
const btn3d = document.querySelector('#view-mode-3d');
const popoutBtn = document.querySelector('#popout');
const fullscreenBtn = document.querySelector('#fullscreen');
const rotateLeft = document.querySelector('#rotate-left');
const rotateRight = document.querySelector('#rotate-right');
const tiltUp = document.querySelector('#tilt-up');
const tiltDown = document.querySelector('#tilt-down');
const world = document.querySelector('#world');
const hallway = document.querySelector('#hallway');
const exit = document.querySelector('#exit');
const actorLayer = document.querySelector('#actors');
const computerLayer = document.querySelector('#computers');
const monitorLayer = document.querySelector('#monitor-screens');
const computers = new Map();
const minimap = document.querySelector('#minimap');
const mapCtx = minimap.getContext('2d');
const characters = new Map();
const destinations = new Map();
const sleepers = new Map();
const agentList = () => snapshot?.agents ?? [];
const camera = { x: 0, y: 0, scale: 1, saved: false };
let mapBounds;
let focusScene;
let focusKey;
let drag;
let introLeg;
let initialTour;
const tile = officeLayout.TILE;
let floorMap;
let floorKey = '';
let furnitureRevision = 0;
let mockPlan;
let mockSupportProject;
let exitPoint;
let entryPoint;
const sleepDelay = 180_000;
const exampleNames = ['chef', 'cartola', 'capacete', 'oculos', 'coroa', 'bone'];
const stateNames = { working: 'Trabalhando', waiting: 'Aguardando', blocked: 'Bloqueado', idle: 'Ocioso', done: 'Concluído' };
const supportId = Symbol('support');
const chiefId = Symbol('chief');
const supportStaff = { id: '@support-staff', provider: 'support', state: 'working', screen: 'terminal' };
const supportBench = { id: '@support-bench', name: 'Bancada de Suporte',
  terminalCount: 1, minWidth: 110, people: [] };
const supportLook = { shirt: '#568f86', skin: '#eeba94', hair: '#805136', style: 1 };
const agentStates = new Map();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let chiefOrder = [];
const chiefPlaces = new Map();
const defaultChief = { shirt: '#a36b89', skin: '#eeba94', hair: '#695579' };
let selectedAgentId = null;
let selectedAgentIdentity = null;
let followAgentId = null;
let renderer3d = null;
let webglUnavailable = false;
let lastLayout3dKey = '';
let lastTheme3dKey = '';

function agentShirtColor(agent) {
  if (!agent) return '#5782AD';
  const swatches = globalThis.officeProjectRoom?.SWATCHES;
  const h = globalThis.habblaudArt?.hash32;
  if (swatches?.length && typeof h === 'function') {
    return swatches[h(agent.identity ?? agent.id) % swatches.length].shirt;
  }
  return appearance(agent.identity ?? agent.id).shirt;
}

function is3D() {
  return viewModeStore.get() === '3d' && Boolean(renderer3d) && !webglUnavailable;
}

function currentTheme3D() {
  const branding = themeStore.get();
  const mapColors = themeStore.getMapColors();
  return {
    mapBg: mapColors.mapBg || branding.mapBg || '#1c1827',
    plaqueLogo: themeStore.logoFor('plaque'),
    name: branding.name || 'Shinier Office',
    reducedMotion: reducedMotion.matches,
  };
}

function detailContextFor(agent) {
  if (!agent) return null;
  const desk = snapshot?.desks.find((d) => d.id === agent.deskId);
  const room = desk ? snapshot?.rooms.find((r) => r.id === desk.roomId) : undefined;
  return {
    agent,
    room: room ?? (desk?.roomId === officeLayout.SUPPORT ? { id: officeLayout.SUPPORT, name: 'Suporte' } : undefined),
    desk,
    displayName: nameStore.labelFor(agent),
    color: agentShirtColor(agent),
  };
}

function focusCameraOnAgent(agent, minScale = 1.45) {
  if (!agent) return;
  const item = characters.get(`agent:${agent.id}`);
  if (!item || item.offsite) {
    const dest = destinations.get(agent.deskId)?.scene;
    if (dest) {
      if (is3D()) renderer3d.centerOnRect2D(dest.x, dest.y, dest.canvas.width, dest.canvas.height);
      else {
        camera.saved = true;
        camera.scale = Math.max(camera.scale, minScale);
        camera.x = viewport.clientWidth / 2 - (dest.x + dest.canvas.width / 2) * camera.scale;
        camera.y = viewport.clientHeight / 2 - (dest.y + dest.canvas.height / 2) * camera.scale;
        setCamera();
      }
    }
    return;
  }
  if (is3D()) {
    renderer3d.focusPoint2D(item.x, item.y, minScale);
  } else {
    camera.saved = true;
    camera.scale = Math.max(camera.scale, minScale);
    camera.x = viewport.clientWidth / 2 - item.x * camera.scale;
    camera.y = viewport.clientHeight / 2 - item.y * camera.scale;
    setCamera();
  }
}

function clearFollow() {
  if (!followAgentId) return;
  followAgentId = null;
  detailPanel.setFollowing(false);
}

const detailPanel = officeAgentDetail.mount({
  container: document.querySelector('main'),
  onFollow(agent, following) {
    followAgentId = following ? agent.id : null;
    // No 3D o loop syncFrame segue followActorId suavemente sem disparar breakFollow().
    if (following && !is3D()) focusCameraOnAgent(agent, 1.35);
  },
  onFocusCamera(agent) {
    clearFollow();
    focusCameraOnAgent(agent, 1.5);
  },
  onOpenInOrca(agent) {
    void focus(agent);
  },
  onRename(agent) {
    officeApartments.openRenameDialog(agent);
  },
  onClose() {
    selectedAgentId = null;
    selectedAgentIdentity = null;
    followAgentId = null;
  },
});

function selectAgent(agent) {
  if (!agent) return;
  selectedAgentId = agent.id;
  selectedAgentIdentity = agent.identity ?? null;
  const ctx = detailContextFor(agent);
  if (ctx) detailPanel.open(ctx);
  void focus(agent);
}

function disable3D(reason) {
  webglUnavailable = true;
  if (btn3d) {
    btn3d.disabled = true;
    btn3d.title = 'WebGL indisponível neste ambiente';
  }
  if (renderer3d) {
    try { renderer3d.dispose(); } catch { /* ignore */ }
    renderer3d = null;
  }
  viewport.dataset.viewMode = '2d';
  if (viewport3d) viewport3d.hidden = true;
  if (controls3d) controls3d.hidden = true;
  btn2d?.setAttribute('aria-pressed', 'true');
  btn3d?.setAttribute('aria-pressed', 'false');
  void viewModeStore.set('2d');
  if (reason) feedback.textContent = `Modo 3D indisponível (${reason}). Voltando para o 2D.`;
}

function ensure3DRenderer() {
  if (renderer3d) return renderer3d;
  if (webglUnavailable || !viewport3d || typeof globalThis.office3D?.createOffice3D !== 'function') {
    disable3D('WebGL indisponível');
    return null;
  }
  if (!officeViewMode.detectWebGL(document) || !globalThis.office3D.isWebGLAvailable()) {
    disable3D('WebGL2 indisponível');
    return null;
  }
  try {
    renderer3d = globalThis.office3D.createOffice3D(viewport3d, {
      onAgentClick(agentId) {
        const agent = snapshot?.agents.find((entry) => entry.id === agentId);
        if (agent) selectAgent(agent);
      },
      onBotClick(botId) {
        const bot = snapshot?.bots.find((entry) => entry.id === botId);
        if (bot) void focusBot(bot);
      },
      onBotContextMenu(botId, clientX, clientY) {
        const bot = snapshot?.bots.find((entry) => entry.id === botId);
        if (bot) openBotMenu(bot, clientX, clientY);
      },
      onCabinetClick(roomId, cabinetIndex) {
        officeFileCabinets.openAt(roomId, cabinetIndex);
      },
      onSupportRoomClick() {
        supportMenu.open();
      },
      onComputerClick(stationId) {
        const found = [...scenes.values()].flatMap((s) => s.stations ?? []).find((st) => st.id === stationId);
        feedback.textContent = found ? `${found.name}: abas desta worktree (em breve)` : 'Abas desta worktree (em breve)';
      },
      onEmptyClick() {},
      onHoverChange(tooltip, cursor) {
        if (tooltip) viewport3d.title = tooltip;
        else viewport3d.removeAttribute('title');
        viewport3d.style.cursor = cursor || 'grab';
      },
      onFollowBroken() {
        clearFollow();
      },
      onWebGLFallback(reason) {
        disable3D(reason || 'contexto WebGL perdido');
      },
    });
    lastLayout3dKey = '';
    lastTheme3dKey = '';
    return renderer3d;
  } catch (err) {
    disable3D(err instanceof Error ? err.message : 'erro ao iniciar WebGL');
    return null;
  }
}

function syncViewModeUI(mode) {
  const in3d = mode === '3d' && !webglUnavailable;
  btn2d?.setAttribute('aria-pressed', String(!in3d));
  btn3d?.setAttribute('aria-pressed', String(in3d));
  viewport.dataset.viewMode = in3d ? '3d' : '2d';
  if (viewport3d) viewport3d.hidden = !in3d;
  if (controls3d) controls3d.hidden = !in3d;
}

function applyViewMode(mode) {
  if (mode === '3d') {
    if (webglUnavailable) {
      syncViewModeUI('2d');
      return;
    }
    const centerX = (viewport.clientWidth / 2 - camera.x) / (camera.scale || 1);
    const centerY = (viewport.clientHeight / 2 - camera.y) / (camera.scale || 1);
    const scale = camera.scale || 1;
    syncViewModeUI('3d');
    const engine = ensure3DRenderer();
    if (!engine) return;
    engine.resize();
    engine.setTheme(currentTheme3D());
    if (snapshot && floorMap && mapBounds) {
      sync3DLayoutIfNeeded(true);
      engine.setCameraFrom2D({ centerX, centerY, scale });
    }
    engine.setActive(true);
    lastTheme3dKey = `${themeStore.revision()}/${reducedMotion.matches}`;
  } else {
    if (renderer3d) {
      const view = renderer3d.getCameraAs2D();
      renderer3d.setActive(false);
      if (Number.isFinite(view.centerX) && Number.isFinite(view.centerY) && view.scale > 0) {
        camera.scale = agentGeometry.clampZoom(view.scale, overviewScale());
        camera.x = viewport.clientWidth / 2 - view.centerX * camera.scale;
        camera.y = viewport.clientHeight / 2 - view.centerY * camera.scale;
        camera.saved = true;
        setCamera();
      }
    }
    syncViewModeUI('2d');
  }
}

const viewModeStore = officeViewMode.createStore({
  orcaStorage: window.orca?.storage,
  localStorage: window.localStorage,
  onChange: (mode) => applyViewMode(mode),
});

btn2d && (btn2d.onclick = () => { void viewModeStore.set('2d'); });
btn3d && (btn3d.onclick = () => { void viewModeStore.set('3d'); });
rotateLeft && (rotateLeft.onclick = () => { if (is3D()) renderer3d.rotateBy(-45); });
rotateRight && (rotateRight.onclick = () => { if (is3D()) renderer3d.rotateBy(45); });
tiltUp && (tiltUp.onclick = () => { if (is3D()) renderer3d.tiltBy(12); });
tiltDown && (tiltDown.onclick = () => { if (is3D()) renderer3d.tiltBy(-12); });

const isPopoutWindow = Boolean(window.orca?.popout);
if (isPopoutWindow) {
  document.body.dataset.popout = 'true';
  window.addEventListener('office-popout-connection', (event) => {
    const online = Boolean(event?.detail?.online);
    if (!online) status.textContent = 'Reconectando…';
    else if (snapshot) status.textContent = 'Ao vivo';
  });
} else if (bridge && popoutBtn) {
  popoutBtn.hidden = false;
}

async function openPopoutWindow(options = {}) {
  if (!bridge) {
    feedback.textContent = 'Destacar janela só funciona com o Orca ao vivo.';
    return false;
  }
  try {
    const result = await bridge.request('office.popout', { maximize: Boolean(options.maximize) });
    if (!result?.ok || !result.url) {
      feedback.textContent = 'Não foi possível abrir a janela flutuante.';
      return false;
    }
    if (result.launched) {
      feedback.textContent = options.maximize
        ? 'Escritório aberto em janela flutuante maximizada. Clique em ⛶ ou aperte F11 para tela cheia.'
        : 'Escritório aberto em janela flutuante.';
      return true;
    }
    if (window.orca?.shell?.openExternal) {
      const ext = await window.orca.shell.openExternal(result.url);
      if (ext?.opened) {
        feedback.textContent = 'Escritório aberto no navegador padrão.';
        return true;
      }
    }
    feedback.textContent = 'Nenhum navegador compatível encontrado para destacar a janela.';
    return false;
  } catch {
    feedback.textContent = 'Não foi possível abrir a janela flutuante.';
    return false;
  }
}

function syncFullscreenUI() {
  const active = Boolean(document.fullscreenElement);
  document.body.dataset.fullscreen = active ? 'true' : 'false';
  if (fullscreenBtn) {
    fullscreenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    fullscreenBtn.title = active ? 'Sair da tela cheia (Esc)' : 'Alternar tela cheia';
  }
  if (is3D()) renderer3d.resize();
  else if (!camera.saved) centerMap();
}

document.addEventListener('fullscreenchange', syncFullscreenUI);
popoutBtn && (popoutBtn.onclick = () => { void openPopoutWindow({ maximize: false }); });
fullscreenBtn && (fullscreenBtn.onclick = async () => {
  if (document.fullscreenElement) {
    try { await document.exitFullscreen(); } catch { /* ignora */ }
    return;
  }
  const canFullscreen = Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  if (canFullscreen) {
    try {
      await document.documentElement.requestFullscreen();
      return;
    } catch { /* cai para janela flutuante quando o iframe bloquear fullscreen */ }
  }
  if (bridge && !isPopoutWindow) {
    await openPopoutWindow({ maximize: true });
    return;
  }
  feedback.textContent = 'Use F11 no navegador para alternar a tela cheia.';
});

function buildLayout3DPayload() {
  const theme = currentTheme3D();
  const rooms = [...scenes.values()].map((scene) => {
    const localDoors = (scene.doors ?? []).map((door) => {
      const outer = officePath.portal(door, tile).outer;
      return { side: door.side, x: outer.x - scene.x, y: outer.y - scene.y };
    });
    const isLinkedSupport = scene.kind === 'support' && Boolean(snapshot?.linkedProject);
    const projectMarkId = scene.kind === 'project' ? scene.id : isLinkedSupport ? snapshot.linkedProject.id : null;
    const projectMarkTitle = scene.kind === 'project'
      ? (scene.heading.title || scene.heading.textContent || '')
      : isLinkedSupport ? snapshot.linkedProject.name : '';
    const hiResMark = projectMarkId ? officeProjectMarks.hiResFor?.(projectMarkId, projectMarkTitle) : null;
    const markCanvas = hiResMark?.canvas ?? (scene.kind === 'project'
      ? scene.plaque
      : isLinkedSupport ? scene.linkedMark : null);
    const markLogoSrc = hiResMark?.src;
    const logoSrc = (scene.kind === 'chief' || (scene.kind === 'support' && !isLinkedSupport))
      ? theme.plaqueLogo
      : undefined;
    const stations = (scene.stations ?? []).map((station) => ({
      id: station.id,
      worktreeId: station.worktreeId,
      name: station.name,
      x: station.x,
      y: station.y,
      dir: station.seat?.dir ?? 'up',
      mode: computers.get(station.id)?.mode ?? 'off',
    }));
    return {
      id: scene.id,
      kind: scene.kind,
      title: scene.heading.title || scene.heading.textContent || '',
      x: scene.x,
      y: scene.y,
      w: scene.canvas.width,
      h: scene.canvas.height,
      seed: scene.projectPlan?.seed ?? hash(String(scene.id)),
      doors: localDoors,
      elements: scene.projectPlan?.elements ?? [],
      stations,
      cabinets: officeFileCabinets.entriesFor(scene.id),
      sofaOccupied: Boolean(scene.sofaOccupied),
      logoSrc,
      markLogoSrc,
      markCanvas: markCanvas instanceof HTMLCanvasElement ? markCanvas : null,
    };
  });
  return {
    bounds: mapBounds,
    corridors: floorMap.corridors,
    exit: floorMap.exit,
    rooms,
    theme,
  };
}

function sync3DLayoutIfNeeded(force = false) {
  if (!renderer3d || !floorMap || !mapBounds) return;
  const key = [
    floorKey,
    furnitureRevision,
    officeFileCabinets.revision(),
    officeProjectMarks.revision(),
    themeStore.revision(),
    snapshot?.linkedProject?.id ?? '',
  ].join('|');
  if (force || key !== lastLayout3dKey) {
    lastLayout3dKey = key;
    renderer3d.syncLayout(buildLayout3DPayload());
  }
}

function buildFrame3DPayload(time, elapsed) {
  const actors = [];
  for (const item of characters.values()) {
    if (item.meta3d) actors.push(item.meta3d);
  }
  const helpersSnap = officeHelpers.snapshot();
  const monitors = {};
  for (const [id, comp] of computers) monitors[id] = comp.mode ?? 'off';
  const chiefScene = scenes.get(chiefId);
  return {
    time,
    elapsed,
    actors,
    interns: helpersSnap.interns,
    owls: helpersSnap.owls,
    monitors,
    sofaOccupied: Boolean(chiefScene?.sofaOccupied),
    followActorId: followAgentId ? `agent:${followAgentId}` : null,
  };
}

function surface(id, title, left, y, width, height, kind) {
  let scene = scenes.get(id);
  if (!scene) {
    const element = document.createElement('section');
    const heading = document.createElement('h2');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    const branded = kind === 'chief' || kind === 'support';
    const plaque = document.createElement(branded ? 'img' : 'canvas');
    plaque.className = kind === 'chief' ? 'plaque chief-plaque' : 'plaque';
    if (branded) {
      plaque.dataset.brandPlaque = 'true';
      plaque.src = themeStore.logoFor('plaque');
      plaque.alt = '';
    }
    let linkedMark;
    let supportButton;
    if (kind === 'support') {
      linkedMark = document.createElement('canvas');
      linkedMark.className = 'plaque support-project-mark';
      linkedMark.hidden = true;
      supportButton = document.createElement('button');
      supportButton.type = 'button';
      supportButton.textContent = 'Suporte';
      supportButton.setAttribute('aria-label', 'Abrir menu de Suporte');
      supportButton.onclick = (event) => { event.stopPropagation(); supportMenu.open(); };
      heading.append(supportButton);
      element.onclick = () => supportMenu.open();
      element.classList.add('support-room');
    }
    const labels = document.createElement('div');
    labels.className = 'desk-labels';
    const cabinets = document.createElement('div');
    cabinets.className = 'room-cabinets';
    element.append(heading, canvas, plaque, labels, cabinets);
    if (linkedMark) element.append(linkedMark);
    panel.append(element);
    scene = { element, heading, canvas, plaque, labels, cabinets, linkedMark, supportButton, ctx: canvas.getContext('2d') };
    scenes.set(id, scene);
  }
  scene.x = left;
  scene.y = y;
  scene.kind = kind;
  scene.plaque.hidden = kind === 'passage';
  if (!scene.supportButton) scene.heading.textContent = title;
  scene.heading.title = title;
  if (kind === 'project') officeProjectMarks.mount(scene.plaque, id, title);
  scene.element.style.left = `${left}px`;
  scene.element.style.top = `${y}px`;
  if (scene.canvas.width !== width || scene.canvas.height !== height) {
    scene.canvas.width = width;
    scene.canvas.height = height;
    scene.dirty = true;
  }
  return scene;
}

function projectLayout(room, desks, rect, doors, kind = 'project', sceneKey = room.id) {
  const scene = surface(sceneKey, room.name, rect.x * tile, rect.y * tile, rect.w * tile, rect.h * tile, kind);
  scene.id = room.id;
  scene.element.classList.add('project-room');
  const list = desks.map((desk) => ({ id: desk.id, count: desk.people.length }));
  const key = JSON.stringify([rect.w, rect.h, doors, list, room.projectId, room.name]);
  if (key !== scene.projectKey) {
    const localDoors = doors.map((door) => {
      const { outer } = officePath.portal(door, tile);
      return { side: door.side, x: outer.x - scene.x, y: outer.y - scene.y };
    });
    const decor = officeWallLayout.decor(scene.canvas.width, scene.canvas.height, localDoors, kind,
      Math.min(126, Math.max(44, room.name.length * 5 + 12)));
    scene.projectPlan = officeProjectRoom.plan({
      id: room.projectId ?? room.id, width: rect.w * tile, height: rect.h * tile, desks: list, doors: localDoors,
      wallReserved: [decor.title, decor.mark].filter(Boolean), fixedActor: kind === 'support' ? 'support' : undefined,
    }, officeCabinetGeometry.positions, officeCabinetGeometry.overlap);
    scene.anchors = scene.projectPlan.anchors;
    scene.projectKey = key;
    scene.dirty = true;
    furnitureRevision++;
  }
  const peopleKey = JSON.stringify(desks.map((desk) => [
    desk.name,
    desk.people.map((person) => [person.id, person.identity, nameStore.labelFor(person)]),
  ]));
  if (scene.peopleKey !== peopleKey) {
    scene.peopleKey = peopleKey;
    scene.dirty = true;
  }
  const byId = new Map(desks.map((desk) => [desk.id, desk]));
  scene.stations = scene.projectPlan.stations.map((station) => {
    const desk = byId.get(station.worktreeId);
    return { ...station, id: station.index === 0 ? desk.id : JSON.stringify([desk.id, station.index]),
      name: desk.name, terminalCount: desk.terminalCount, agent: desk.people[station.index] };
  });
  const labelsKey = key + peopleKey;
  if (scene.labelsKey !== labelsKey) {
    arrangeStationLabels(scene);
    scene.labelsKey = labelsKey;
    scene.stationLabels = new Map(scene.stations.map(({ id, labelTop, labelShift, labelWidth, labelHidden }) => [id, { labelTop, labelShift, labelWidth, labelHidden }]));
  } else {
    for (const station of scene.stations) Object.assign(station, scene.stationLabels.get(station.id));
  }
  for (const desk of desks) {
    const stations = new Map(scene.stations.filter((station) => station.worktreeId === desk.id).map((station) => [station.index, station]));
    destinations.set(desk.id, { scene, desk, place(index) {
      const station = stations.get(index);
      if (!station) return;
      const seat = station.seat;
      return { ...seat, x: scene.x + seat.x, y: scene.y + seat.y, labelTop: station.labelTop, labelShift: station.labelShift, labelWidth: station.labelWidth, labelHidden: station.labelHidden };
    } });
  }
  return scene;
}

function arrangeStationLabels(scene) {
  const used = scene.stations.map((station) => {
    const { left: x, top: y, width: w, height: h } = officeProjectArt.monitor(station);
    return { x: x - 1, y: y - 1, w: w + 2, h: h + 2 };
  });
  const actors = scene.stations.filter(({ agent }) => agent).map(({ seat }) =>
    ({ x: seat.x - 11, y: seat.y - 31, w: 22, h: 31 }));
  for (const anchor of scene.anchors ?? []) {
    if (anchor.footprint) actors.push(anchor.footprint);
    used.push({ x: anchor.x - 25, y: anchor.y - 45, w: 50, h: 13 });
  }
  const overlaps = officeCabinetGeometry.overlap;
  const nodes = [];
  function position(x, y, w, h, offsets) {
    for (const [dx, dy] of offsets) {
      const box = { x: Math.max(4, Math.min(scene.canvas.width - w - 4, x + dx)), y: y + dy, w, h };
      if (box.y < 35 || box.y + h > scene.canvas.height - 5) continue;
      if ([...used, ...actors].some((r) => overlaps(r, box))) continue;
      used.push(box);
      return box;
    }
    return null;
  }
  const titleOffsets = [];
  for (let dy = -95; dy <= 50; dy += 5) {
    for (let dx = -175; dx <= 175; dx += 5) titleOffsets.push([dx, dy]);
  }
  const score = ([x, y]) => Math.abs(x) + Math.abs(y) * 1.25 + (y > 13 ? 45 : 0);
  titleOffsets.sort((a, b) => score(a) - score(b));
  for (const station of scene.stations) {
    // One name per worktree, positioned beside its first individual station.
    if (station.index !== 0) continue;
    const label = document.createElement('span');
    label.className = 'desk-name';
    label.title = station.name;
    label.textContent = station.name;
    const width = Math.min(102, Math.max(32, station.name.length * 5 + 8));
    const baseY = Math.max(station.y + 2, station.seat.y + 7);
    const box = position(station.x - width / 2, baseY, width, 13, titleOffsets);
    if (!box) continue;
    label.style.left = `${box.x}px`;
    label.style.top = `${box.y}px`;
    label.style.width = `${width}px`;
    nodes.push(label);
  }
  for (const station of [...scene.stations].sort((a, b) => b.seat.y - a.seat.y)) {
    const { seat, agent } = station;
    if (!agent) continue;
    const width = Math.min(88, Math.max(22, Math.ceil([...displayTitle(agent)].length * 4.35 + 5)));
    const label = position(seat.x - width / 2, seat.y - 43, width, 10, titleOffsets);
    station.labelTop = label ? label.y - seat.y + 36 : -6;
    station.labelShift = label ? label.x + width / 2 - seat.x : 0;
    station.labelWidth = width;
    station.labelHidden = !label;
  }
  scene.labels.replaceChildren(...nodes);
}

function displayTitle(agent) {
  return nameStore.displayTitleFor(agent, camera.scale);
}

function refreshAgentLabels() {
  for (const scene of scenes.values()) {
    if (!scene.stations?.length) continue;
    scene.peopleKey = undefined;
    scene.labelsKey = undefined;
    arrangeStationLabels(scene);
    scene.stationLabels = new Map(scene.stations.map(({ id, labelTop, labelShift, labelWidth, labelHidden }) =>
      [id, { labelTop, labelShift, labelWidth, labelHidden }]));
  }
  custom?.refreshAgents();
  if (selectedAgentId && snapshot) {
    const selected = snapshot.agents.find((agent) => agent.id === selectedAgentId);
    if (selected) detailPanel.update(detailContextFor(selected));
  }
}

function update(next) {
  if (!next || !Array.isArray(next.rooms) || !Array.isArray(next.desks) || !Array.isArray(next.agents) || !Array.isArray(next.bots)) return;
  if (!bridge && mockSupportProject && !next.linkedProject) {
    const linked = next.rooms.find((room) => room.id === mockSupportProject);
    if (linked) next = {
      ...next, linkedProject: { id: linked.id, name: linked.name },
      rooms: next.rooms.map((room) => room.id === linked.id
        ? { ...room, id: officeLayout.SUPPORT, name: 'Suporte', projectId: linked.id } : room),
      desks: next.desks.map((desk) => desk.roomId === linked.id ? { ...desk, roomId: officeLayout.SUPPORT } : desk),
    };
  }
  snapshot = next;
  nameStore.syncSnapshot(next.agents);
  const used = new Set();
  if (!bridge) {
    const units = officeLayout.tableUnits(next.desks, next.agents);
    mockPlan = officeLayout.plan(next.rooms.map((room, index) => ({
      id: room.id, mesas: units.get(room.id) ?? 1, ordemDeAbertura: index,
    })), mockPlan, {
      linkedProjectId: next.linkedProject?.id,
      supportTables: next.linkedProject ? Math.max(1, units.get(officeLayout.SUPPORT) ?? 0) : undefined,
    });
  }
  const plan = next.layout ?? mockPlan ?? officeLayout.plan([]);
  const positions = new Map(plan.rooms.map((room) => [room.id, room]));
  const open = next.rooms.filter((room) => room.open && positions.has(room.id));
  const pending = next.rooms.filter((room) => room.open && !positions.has(room.id));
  queued.hidden = pending.length === 0;
  queued.textContent = pending.length ? 'Aguardando posição · ' + pending.map((room) => room.name).join(', ') : '';
  const necessary = new Set([officeLayout.CHIEF, officeLayout.SUPPORT, ...open.map((room) => room.id)]);
  for (const link of [...plan.corridors].reverse()) if (necessary.has(link.to)) necessary.add(link.from);
  const chief = plan.rooms.find((room) => room.id === officeLayout.CHIEF);
  const support = plan.rooms.find((room) => room.id === officeLayout.SUPPORT);
  const fixed = (id, title, rect, kind) => surface(id, title, rect.x * tile, rect.y * tile, rect.w * tile, rect.h * tile, kind);
  const chiefScene = fixed(chiefId, 'Sala do Chefe', chief, 'chief');
  chiefScene.id = officeLayout.CHIEF;
  chiefScene.anchors = Object.values(officeChiefRoom.anchors);
  chiefScene.projectPlan = officeChiefRoom.plan;
  chiefScene.stations = [];
  const waiting = next.agents.filter(a => a.awaiting || a.state === 'waiting' || a.state === 'blocked');
  chiefOrder = officeAgentState.chiefOrder(chiefOrder, waiting.map(a => ({ id: a.id, since: a.stateSince ?? next.at })));
  chiefPlaces.clear();
  chiefOrder.forEach((id,i) => chiefPlaces.set(id, officeChiefRoom.slots[i] ?? officeChiefRoom.queue(i)));
  used.add(chiefId).add(supportId);
  const peopleByDesk = new Map();
  for (const agent of next.agents) {
    const people = peopleByDesk.get(agent.deskId) ?? [];
    people.push(agent);
    peopleByDesk.set(agent.deskId, people);
    officeCustom.loadHat(agent.skillHash);
  }
  for (const id of agentStates.keys()) if (!next.agents.some((agent) => agent.id === id)) agentStates.delete(id);
  destinations.clear();
  const linked = next.linkedProject;
  const supportDesks = next.desks.filter((desk) => desk.roomId === officeLayout.SUPPORT)
    .map((desk) => ({ ...desk, people: peopleByDesk.get(desk.id) ?? [] }));
  const live = new Map(open.map((room) => [room.id, room]));
  const corridors = plan.corridors.filter((link) => necessary.has(link.from) && necessary.has(link.to));
  const doors = [...corridors.flatMap((link) => link.doors), ...plan.exit.doors];
  const supportScene = projectLayout({ id: officeLayout.SUPPORT, name: 'Suporte', projectId: linked?.id },
    [supportBench, ...supportDesks], support, doors.filter((door) => door.roomId === officeLayout.SUPPORT), 'support', supportId);
  supportScene.linkedMark.hidden = !linked;
  if (linked) officeProjectMarks.mount(supportScene.linkedMark, linked.id, linked.name);
  for (const rect of plan.rooms) {
    if (rect.slot <= 0 || !necessary.has(rect.id)) continue;
    const room = live.get(rect.id);
    if (room) {
      const desks = next.desks.filter((desk) => desk.roomId === room.id).map((desk) => ({ ...desk, people: peopleByDesk.get(desk.id) ?? [] }));
      projectLayout(room, desks, rect, doors.filter((door) => door.roomId === rect.id)).id = rect.id;
    } else {
      const scene = fixed(rect.id, 'Passagem', rect, 'passage');
      scene.id = rect.id;
      scene.stations = [];
      scene.projectPlan = undefined;
      scene.projectKey = undefined;
      scene.labelsKey = undefined;
      scene.element.classList.remove('project-room');
      scene.labels.replaceChildren();
    }
    used.add(rect.id);
  }
  for (const [id, scene] of scenes) {
    if (!used.has(id)) {
      scene.element.remove();
      scenes.delete(id);
    }
  }
  const constrained = [...scenes.values()].filter((scene) => scene.projectPlan && !scene.projectPlan.complete);
  if (constrained.length) {
    queued.hidden = false;
    queued.textContent = [queued.textContent, `Sala pequena · ${constrained.map((scene) => scene.heading.title).join(', ')}`].filter(Boolean).join(' · ');
  }
  syncComputers();
  for (const scene of scenes.values()) {
    const entrances = doors.filter((door) => door.roomId === scene.id);
    const titleWidth = Math.min(126, Math.max(44, (scene.heading.textContent?.length ?? 4) * 5 + 12));
    const key = JSON.stringify([entrances, scene.canvas.width, scene.canvas.height, scene.kind, titleWidth, linked?.id]);
    if (key !== scene.doorKey) {
      scene.doors = entrances;
      scene.doorKey = key;
      scene.dirty = true;
      const localDoors = entrances.map((door) => {
        const outer = officePath.portal(door, tile).outer;
        return { side: door.side, x: outer.x - scene.x, y: outer.y - scene.y };
      });
      scene.decor = scene.kind === 'chief' ? officeChiefRoom.wall(localDoors,titleWidth)
        : officeWallLayout.decor(scene.canvas.width, scene.canvas.height, localDoors, scene.kind, titleWidth);
      function place(element, rect) {
        if (!element) return;
        element.hidden = !rect;
        if (!rect) return;
        element.style.left = `${rect.x}px`;
        element.style.top = `${rect.y}px`;
        element.style.width = `${rect.w}px`;
        element.style.height = `${rect.h}px`;
      }
      place(scene.heading, scene.decor.title);
      place(scene.plaque, scene.kind === 'support' && linked ? null : scene.decor.mark);
      place(scene.linkedMark, scene.kind === 'support' && linked ? scene.decor.mark : null);
    } else {
      scene.plaque.hidden = !scene.decor.mark || scene.kind === 'support' && Boolean(linked);
      if (scene.linkedMark) scene.linkedMark.hidden = !linked || !scene.decor.mark;
    }
  }
  for (const scene of scenes.values()) {
    const room = live.get(scene.id);
    const candidates = scene.kind === 'support' ? supportDesks : room?.open ? next.desks.filter((desk) => desk.roomId === room.id) : [];
    officeFileCabinets.mount(scene, candidates.find((desk) => desk.main) ?? candidates[0]);
  }
  floorMap = { tile, corridors, exit: plan.exit };
  const key = JSON.stringify([plan.rooms.filter((room) => necessary.has(room.id)), corridors, plan.exit]);
  if (key !== floorKey) {
    floorKey = key;
    hallway.replaceChildren(...corridors.map((rect) => {
      const node = document.createElement('div');
      node.className = rect.w > rect.h ? 'hall east-west' : 'hall north-south';
      fitRect(node, rect);
      return node;
    }));
    fitRect(exit, plan.exit);
  }
  const { x, y, w, h } = plan.exit;
  exitPoint = { x: (x + w / 2) * tile, y: (y + h - 1) * tile };
  entryPoint = { x: exitPoint.x, y: exitPoint.y - tile };
  const visible = [...plan.rooms.filter((room) => necessary.has(room.id)), plan.exit];
  mapBounds = {
    left: Math.min(...visible.map((r) => r.x)) * tile - 8,
    top: Math.min(...visible.map((r) => r.y)) * tile - 8,
    right: Math.max(...visible.map((r) => r.x + r.w)) * tile + 8,
    bottom: Math.max(...visible.map((r) => r.y + r.h)) * tile + 8,
  };
  officeApartments.update(next);
  const activeRooms = [...open].sort((a, b) => {
    const score = (room) => next.desks.filter((desk) => desk.roomId === room.id).reduce((sum, desk) =>
      sum + (peopleByDesk.get(desk.id)?.filter((agent) => agent.state === 'working').length ?? 0) * 8 + (desk.tabCount ?? desk.terminalCount), 0);
    return score(b) - score(a);
  });
  const nextFocus = destinations.get(next.focusedDeskId)?.scene ?? scenes.get(activeRooms[0]?.id) ?? chiefScene;
  const nextKey = [nextFocus.x, nextFocus.y, nextFocus.canvas.height].join('/');
  focusScene = nextFocus;
  if (!camera.saved && nextKey !== focusKey && !introLeg) centerMap();
  focusKey = nextKey;
  const integrations = { skills: 'chapéus', bots: 'bots', archives: 'worktrees arquivadas' };
  const unavailable = next.unavailable?.map((name) => integrations[name]).filter(Boolean);
  status.textContent = next.warning ?? (unavailable?.length ? `Indisponível: ${unavailable.join(', ')}` : bridge ? 'Ao vivo' : 'Demonstração');
  empty.hidden = open.length > 0 || pending.length > 0 || Boolean(next.warning);
  custom.refreshAgents();
  if (selectedAgentId) {
    const selected = next.agents.find((agent) =>
      agent.id === selectedAgentId || (selectedAgentIdentity && agent.identity === selectedAgentIdentity));
    if (selected) {
      selectedAgentId = selected.id;
      selectedAgentIdentity = selected.identity ?? selectedAgentIdentity;
      detailPanel.update(detailContextFor(selected));
    } else detailPanel.close();
  }
  if (is3D()) sync3DLayoutIfNeeded();
  if (!initialTour) {
    initialTour = true;
    setTimeout(() => void custom.firstVisit(), 2400);
  }
}

function fitRect(element, rect) {
  element.style.left = `${rect.x * tile}px`;
  element.style.top = `${rect.y * tile}px`;
  element.style.width = `${rect.w * tile}px`;
  element.style.height = `${rect.h * tile}px`;
}

function setCamera() {
  const labels = camera.scale >= 1.45 ? 'long' : 'short';
  if (world.dataset.titleSize !== labels) {
    world.dataset.titleSize = labels;
    for (const scene of scenes.values()) {
      if (!scene.stations?.length) continue;
      arrangeStationLabels(scene);
      scene.stationLabels = new Map(scene.stations.map(({ id, labelTop, labelShift, labelWidth, labelHidden }) =>
        [id, { labelTop, labelShift, labelWidth, labelHidden }]));
    }
  }
  world.style.transform = `translate(${Math.round(camera.x)}px,${Math.round(camera.y)}px) scale(${camera.scale})`;
  world.dataset.labels = camera.scale >= agentGeometry.LABEL_MIN_ZOOM ? 'shown' : 'hidden';
}

function overviewScale() {
  return mapBounds ? agentGeometry.fitOverview(viewport.clientWidth, viewport.clientHeight, mapBounds) : 0.55;
}

function centerMap() {
  if (!focusScene) return;
  const { canvas, x, y } = focusScene;
  camera.scale = Math.max(overviewScale(), Math.min(2.6, (viewport.clientWidth - 20) / canvas.width,
    (viewport.clientHeight - 16) / (canvas.height + 43)));
  camera.x = viewport.clientWidth / 2 - (x + canvas.width / 2) * camera.scale;
  camera.y = viewport.clientHeight / 2 - (y + canvas.height / 2 + 20) * camera.scale;
  setCamera();
  if (is3D()) {
    renderer3d.resetAngle();
    renderer3d.centerOnRect2D(x, y, canvas.width, canvas.height);
  }
}

function zoom(multiplier, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  const scale = agentGeometry.clampZoom(camera.scale * multiplier, overviewScale());
  camera.x = x - (x - camera.x) * scale / camera.scale;
  camera.y = y - (y - camera.y) * scale / camera.scale;
  camera.scale = scale;
  camera.saved = true;
  setCamera();
}

let suppressMapClick = false;
viewport.addEventListener('dragstart', event => event.preventDefault());
viewport.addEventListener('pointerdown', (event) => {
  if (is3D() || event.button !== 0 || drag) return;
  suppressMapClick = false;
  if (event.target.closest('#minimap')) return;
  event.preventDefault();
  const target = event.target.closest('button') ?? viewport;
  target.focus({ preventScroll: true });
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, cameraX: camera.x, cameraY: camera.y };
  target.setPointerCapture(event.pointerId);
});
viewport.addEventListener('pointermove', (event) => {
  if (is3D() || drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!suppressMapClick && Math.hypot(dx, dy) < 4) return;
  suppressMapClick = true;
  clearFollow();
  viewport.classList.add('dragging');
  camera.x = drag.cameraX + dx;
  camera.y = drag.cameraY + dy;
  camera.saved = true;
  setCamera();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  viewport.addEventListener(type, event => {
    if (drag?.id !== event.pointerId) return;
    drag = undefined;
    viewport.classList.remove('dragging');
  });
}
viewport.addEventListener('click', event => {
  if (suppressMapClick && event.detail !== 0) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);
viewport.addEventListener('wheel', (event) => {
  if (is3D()) return;
  event.preventDefault();
  const bounds = viewport.getBoundingClientRect();
  zoom(event.deltaY > 0 ? 0.9 : 1.1, event.clientX - bounds.left, event.clientY - bounds.top);
}, { passive: false });
viewport.addEventListener('keydown', (event) => {
  if (is3D() || event.target !== viewport) return;
  const offsets = { ArrowLeft: [36, 0], ArrowRight: [-36, 0], ArrowUp: [0, 36], ArrowDown: [0, -36] };
  if (event.key === '+' || event.key === '-') {
    zoom(event.key === '+' ? 1.25 : 0.8);
  } else if (offsets[event.key]) {
    clearFollow();
    camera.saved = true;
    camera.x += offsets[event.key][0];
    camera.y += offsets[event.key][1];
    setCamera();
  } else return;
  event.preventDefault();
});

document.querySelector('#center').onclick = () => {
  clearFollow();
  camera.saved = false;
  if (is3D() && focusScene) {
    renderer3d.resetAngle();
    renderer3d.centerOnRect2D(focusScene.x, focusScene.y, focusScene.canvas.width, focusScene.canvas.height);
  } else centerMap();
};
document.querySelector('#overview').onclick = () => {
  if (!mapBounds) return;
  clearFollow();
  camera.saved = true;
  if (is3D()) {
    renderer3d.resetAngle();
    renderer3d.fitOverview2D(mapBounds);
    return;
  }
  camera.scale = overviewScale();
  camera.x = viewport.clientWidth / 2 - (mapBounds.left + mapBounds.right) * camera.scale / 2;
  camera.y = viewport.clientHeight / 2 - (mapBounds.top + mapBounds.bottom) * camera.scale / 2;
  setCamera();
};
document.querySelector('#zoom-in').onclick = () => { if (is3D()) renderer3d.zoomBy(1.25); else zoom(1.25); };
document.querySelector('#zoom-out').onclick = () => { if (is3D()) renderer3d.zoomBy(0.8); else zoom(0.8); };
new ResizeObserver(() => {
  if (is3D()) renderer3d.resize();
  else if (!camera.saved) centerMap();
}).observe(viewport);

function mapProjection() {
  if (!mapBounds) return null;
  const scale = Math.min(140 / (mapBounds.right - mapBounds.left), 66 / (mapBounds.bottom - mapBounds.top));
  return { scale, x: 5 - mapBounds.left * scale, y: 5 - mapBounds.top * scale };
}

minimap.onclick = (event) => {
  if (!mapBounds) return;
  clearFollow();
  const box = minimap.getBoundingClientRect();
  const map = mapProjection();
  const x = ((event.clientX - box.left) * minimap.width / box.width - map.x) / map.scale;
  const y = ((event.clientY - box.top) * minimap.height / box.height - map.y) / map.scale;
  if (is3D()) {
    renderer3d.focusPoint2D(x, y);
    return;
  }
  camera.x = viewport.clientWidth / 2 - x * camera.scale;
  camera.y = viewport.clientHeight / 2 - y * camera.scale;
  camera.saved = true;
  setCamera();
};

function drawMinimap() {
  const map = mapProjection();
  if (!map || !floorMap) return;
  const { minimapBg, minimapStroke } = themeStore.getMapColors();
  mapCtx.fillStyle = minimapBg;
  mapCtx.fillRect(0, 0, minimap.width, minimap.height);
  mapCtx.fillStyle = '#5782ad';
  for (const rect of [...floorMap.corridors, floorMap.exit]) {
    mapCtx.fillRect(map.x + rect.x * tile * map.scale, map.y + rect.y * tile * map.scale,
      rect.w * tile * map.scale, rect.h * tile * map.scale);
  }
  for (const scene of scenes.values()) {
    mapCtx.fillStyle = { chief: '#feda9b', support: '#96c8fa', project: '#b3d9ff', passage: '#7795b8' }[scene.kind];
    mapCtx.fillRect(scene.x * map.scale + map.x, scene.y * map.scale + map.y, scene.canvas.width * map.scale, scene.canvas.height * map.scale);
  }
  mapCtx.strokeStyle = minimapStroke;
  const visible3d = is3D() ? renderer3d.getVisibleBounds2D() : null;
  if (visible3d) {
    mapCtx.strokeRect(
      map.x + visible3d.left * map.scale,
      map.y + visible3d.top * map.scale,
      (visible3d.right - visible3d.left) * map.scale,
      (visible3d.bottom - visible3d.top) * map.scale,
    );
  } else {
    mapCtx.strokeRect(map.x - camera.x * map.scale / camera.scale, map.y - camera.y * map.scale / camera.scale,
      viewport.clientWidth * map.scale / camera.scale, viewport.clientHeight * map.scale / camera.scale);
  }
}

const focus = officeCreateAgentFocus(
  bridge ? (name, input) => bridge.request(name, input) : null,
  (message) => { feedback.textContent = message; },
);

function actor(id, interactive, initial) {
  let item = characters.get(id);
  if (item) return item;
  const node = document.createElement(interactive ? 'button' : 'div');
  if (interactive) node.type = 'button';
  node.dataset.actor = typeof id === 'string' ? id : id.description;
  node.className = interactive ? 'agent' : 'agent actor-static';
  const hit = agentGeometry.hitBounds(0, 0);
  node.style.width = `${hit.width}px`;
  node.style.height = `${hit.height}px`;
  const canvas = document.createElement('canvas');
  canvas.width = 36;
  canvas.height = 43;
  canvas.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'actor-label';
  node.append(canvas, label);
  actorLayer.append(node);
  item = { node, canvas, label, ctx: canvas.getContext('2d'), ...initial, target: '', route: [] };
  characters.set(id, item);
  return item;
}

function move(item, target, seconds, options) {
  const targetKey = `${target.x}/${target.y}/${floorKey}/${officeFileCabinets.revision()}/${furnitureRevision}/${options?.avoidSeats ? 'bot' : ''}`;
  if (item.target !== targetKey) {
    item.target = targetKey;
    item.route = [...officePath.walk([...scenes.values()], item, target, floorMap, options), target];
  }
  let budget = seconds * 150;
  while (budget > 0 && item.route.length) {
    const point = item.route[0];
    const length = Math.hypot(point.x - item.x, point.y - item.y);
    if (length > 0) item.direction = habblaudWorld.facing(item.x, item.y, point.x, point.y);
    if (length > budget) {
      item.x += (point.x - item.x) * budget / length;
      item.y += (point.y - item.y) * budget / length;
      break;
    }
    item.x = point.x;
    item.y = point.y;
    item.route.shift();
    budget -= length;
  }
  const hit = agentGeometry.hitBounds(item.x, item.y);
  item.node.style.transform = `translate(${Math.round(hit.left)}px,${Math.round(hit.top)}px)`;
  // The actor in front wins when paths temporarily cross. Decorative canvas
  // and text don't participate in pointer hit-testing.
  item.node.style.zIndex = String(Math.round(item.y - (mapBounds?.top ?? 0)));
  return item.route.length > 0;
}

function appearance(id) {
  const seed = hash(id);
  return { shirt: colors[seed % colors.length], skin: skins[(seed >>> 3) % skins.length],
    hair: ['#352338', '#805136', '#d8a656', '#695579'][(seed >>> 5) % 4], style: (seed >>> 7) % 3 };
}

function fixedPosition(scene, id) {
  const anchor = scene.anchors?.find((point) => point.id === id);
  return anchor ? { ...anchor, x: scene.x + anchor.x, y: scene.y + anchor.y }
    : { x: scene.x + 24, y: scene.y + 82, dir: 'down' };
}

const botIconStore = officeBotIcons.createStore({
  orcaStorage: window.orca?.storage, localStorage: window.localStorage,
  request: bridge ? (name, input) => bridge.request(name, input) : null,
});
botIconStore.initSync();
void botIconStore.syncFromOrca();
const botImages = new Map();
function botImage(src) {
  let image = botImages.get(src);
  if (!image) {
    image = new Image();
    image.src = src;
    botImages.set(src, image);
  }
  return image.complete && image.naturalWidth ? image : undefined;
}

async function focusBot(bot) {
  if (!bridge) {
    feedback.textContent = 'Abrir o chat do bot só funciona com o Orca ao vivo.';
    return;
  }
  try {
    const result = await bridge.request('office.focus', { botId: bot.id });
    feedback.textContent = result?.ok ? '' : 'Não encontrei o chat deste bot no Orca.';
  } catch {
    feedback.textContent = 'Não consegui abrir o chat do bot.';
  }
}

function pickBotIcon(bot) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/webp';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      await botIconStore.setOverride(bot.id, await officeTheme.encodeLogoFile(file));
      feedback.textContent = '';
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : 'Não consegui usar essa imagem.';
    }
  };
  input.click();
}

async function setBotRoom(bot, roomId) {
  if (!bridge) {
    feedback.textContent = 'Escolher a sala do robô só funciona com o Orca ao vivo.';
    return;
  }
  try {
    const result = await bridge.request('office.botOverride.set', { botId: bot.id, roomId });
    feedback.textContent = result?.ok ? '' : 'Não consegui mudar a sala do robô.';
  } catch {
    feedback.textContent = 'Não consegui mudar a sala do robô.';
  }
}

const botMenu = officeBotMenu.createMenu({ element: document.querySelector('#bot-context-menu') });
function openBotMenu(bot, x, y) {
  botMenu.open({
    bot, rooms: snapshot?.rooms ?? [], hasIconOverride: Boolean(botIconStore.overrideFor(bot.id)), x, y,
    handlers: {
      open: () => void focusBot(bot),
      icon: () => pickBotIcon(bot),
      'icon-reset': () => void botIconStore.setOverride(bot.id, null),
      room: (item) => void setBotRoom(bot, item.roomId),
    },
  });
}

function drawActors(time, seconds) {
  if (!floorMap || !mapBounds) return;
  const keep = new Set();
  const chief = scenes.get(chiefId);
  const support = scenes.get(supportId);
  sleepers.clear();
  const supportSeat = fixedPosition(support, 'support');
  const chiefGuest = fixedPosition(chief, 'chief-guest');
  const supportActor = actor(supportId, false, supportSeat);
  const supportTarget = introLeg === 'visit' || introLeg === 'arrived' ? chiefGuest : supportSeat;
  const supportMoving = move(supportActor, supportTarget, seconds);
  if (!supportMoving && supportTarget === supportSeat) supportActor.direction = supportSeat.dir;
  if (supportMoving || supportTarget === supportSeat) {
    officeProjectArt.person(supportActor, 'Suporte', supportLook, null, supportMoving ? 'walk' : 'stand',
      time, supportStaff);
  } else officeProjectArt.person(supportActor, 'Suporte', supportLook, null, 'stand',
    reducedMotion.matches ? 0 : time, supportStaff, { ...chiefGuest, seated: false });
  supportActor.meta3d = {
    id: 'support', rawId: 'support', kind: 'support',
    x: supportActor.x, y: supportActor.y,
    dir: supportActor.direction || supportSeat.dir || 'down',
    pose: supportMoving ? 'walk' : 'stand', moving: supportMoving, seated: false, offsite: false,
    label: 'Suporte', description: 'Suporte', look: supportLook, shirtColor: supportLook.shirt,
  };
  keep.add(supportId);
  if (introLeg === 'visit' || introLeg === 'return') {
    if (supportMoving) {
      if (is3D()) renderer3d.focusPoint2D(supportActor.x, supportActor.y);
      else {
        camera.x = viewport.clientWidth / 2 - supportActor.x * camera.scale;
        camera.y = viewport.clientHeight / 2 - supportActor.y * camera.scale;
        setCamera();
      }
    } else if (introLeg === 'visit') {
      introLeg = 'arrived';
      finishTour?.();
      finishTour = undefined;
    } else {
      introLeg = undefined;
      if (is3D() && focusScene) renderer3d.centerOnRect2D(focusScene.x, focusScene.y, focusScene.canvas.width, focusScene.canvas.height);
      else centerMap();
      finishTour?.();
      finishTour = undefined;
    }
  }
  const chiefSeat = fixedPosition(chief, 'chief');
  const chiefActor = actor(chiefId, false, chiefSeat);
  move(chiefActor, chiefSeat, seconds);
  const poseTime = reducedMotion.matches ? 0 : time;
  const chiefLook = officeCustom.chiefPreview() ?? defaultChief;
  officeProjectArt.person(chiefActor, 'Chefe', chiefLook, null, 'work', poseTime,
    { id: 'chief' }, chiefSeat);
  chiefActor.meta3d = {
    id: 'chief', rawId: 'chief', kind: 'chief',
    x: chiefActor.x, y: chiefActor.y,
    dir: chiefSeat.dir || 'down',
    pose: 'work', moving: false, seated: true, offsite: false,
    label: 'Chefe', description: 'Chefe', look: chiefLook, shirtColor: chiefLook.shirt,
  };
  keep.add(chiefId);

  let sofaOccupied = false;
  officeHelpers.begin();
  for (const scene of scenes.values()) scene.internIndex = 0;
  for (const agent of snapshot.agents) {
    const desk = destinations.get(agent.deskId);
    const disposition = officeAgentState.next(agentStates.get(agent.id), agent, Date.now(), snapshot.at);
    agentStates.set(agent.id, disposition);
    const customName = nameStore.customNameFor(agent);
    const label = nameStore.labelFor(agent);
    const resolvedAgent = customName ? { ...agent, customName } : agent;
    const look = appearance(agent.identity ?? agent.id);
    const place = chiefPlaces.get(agent.id);
    if (!desk && !place) {
      // A closed worktree cannot display an exit animation. Its resting
      // agents still have a bedroom and can be opened from their beds.
      if (disposition.location === 'apartment') sleepers.set(agent.id, { ...resolvedAgent, label, look });
      continue;
    }
    const index = desk?.desk.people.findIndex((item) => item.id === agent.id);
    const station = desk?.place(index);
    const position = station ?? (!desk ? entryPoint : { x: desk.scene.x + 24 + index % 4 * 26, y: desk.scene.y + 78 + Math.floor(index / 4) * 36 });
    let target = position;
    let pose = station ? 'work' : 'idle';
    if (place) {
      target = { x: chief.x + place.x, y: chief.y + place.y };
      pose = place.pose;
    } else if (agent.state === 'done' || agent.state === 'idle') {
      pose = 'rest';
      if (disposition.location === 'apartment') target = exitPoint;
    }
    const id = `agent:${agent.id}`;
    keep.add(id);
    const item = actor(id, true, disposition.location === 'apartment' ? position : target);
    item.agent = resolvedAgent;
    if (!item.node.onclick) item.node.onclick = () => { if (item.agent) selectAgent(item.agent); };
    // Mostra o nome fixo (ou o título com que o chat foi aberto, cortado com …); o nome do provedor só entra sem título.
    const display = displayTitle(agent);
    const description = agent.awaiting ? `Aguardando você: ${agent.awaiting.question}`
      : [label, stateNames[agent.state], agent.tool].filter(Boolean).join(' · ');
    if (item.description !== description) {
      item.node.title = description;
      item.node.setAttribute('aria-label', description);
      item.description = description;
    }
    if (item.offsite && disposition.location !== 'apartment') {
      item.offsite = false;
      Object.assign(item, entryPoint, { target: '', route: [] });
    }
    const moving = !item.offsite && move(item, target, seconds);
    if (officeChiefRoom.watching(place, moving)) sofaOccupied = true;
    if (!moving && disposition.location === 'apartment') item.offsite = true;
    item.node.hidden = Boolean(item.offsite);
    const atDesk = Boolean(station) && !moving && target === position;
    item.node.classList.toggle('at-desk', atDesk);
    item.node.classList.toggle('at-chief', Boolean(place) && !moving);
    const resolvedHat = officeCustom.hatFor(agent);
    const customHat3d = officeCustom.customHatFor?.(agent);
    const hat3d = customHat3d ?? (exampleNames.includes(agent.hat) ? agent.hat : resolvedHat ?? (agent.hat && agent.hat !== 'none' ? agent.hat : null));
    const effectivePose = moving ? 'walk' : pose;
    const effectiveDir = moving ? (item.direction || 'down') : (place?.dir || position?.dir || item.direction || 'down');
    const seated = !moving && (atDesk || Boolean(place?.seated));
    item.meta3d = {
      id, rawId: agent.id, kind: 'agent',
      x: item.x, y: item.y, dir: effectiveDir, pose: effectivePose,
      moving, seated, offsite: Boolean(item.offsite),
      label: display, description, look, shirtColor: agentShirtColor(agent),
      provider: agent.provider, hat: hat3d,
      state: agent.state, awaiting: Boolean(agent.awaiting || agent.state === 'waiting'),
      prop: place?.prop, selected: selectedAgentId === agent.id,
      labelHidden: Boolean(position?.labelHidden),
    };
    if (item.offsite) sleepers.set(agent.id, { ...resolvedAgent, label, look });
    else if (place && !moving) {
      officeProjectArt.person(item, display, look, resolvedHat, pose, poseTime, agent, place);
    } else if (moving || (desk?.scene.projectPlan && atDesk)) {
      officeProjectArt.person(item, display, look, resolvedHat, effectivePose, time, agent, atDesk ? position : undefined);
    } else drawPerson(item, display, look, resolvedHat, effectivePose, time, agent.provider);
    if (station && !item.offsite && agent.helpers?.reliable) drawHelpers(agent, desk, index, station, look, time, seconds);
  }
  officeHelpers.end();
  if (chief.sofaOccupied !== sofaOccupied) {
    chief.sofaOccupied = sofaOccupied;
    chief.dirty = true;
  }

  for (const bot of snapshot.bots) {
    // O robô tem sala fixa (roomId resolvido pelo worker): nunca gira entre salas.
    const home = bot.roomId === officeLayout.SUPPORT ? support
      : bot.roomId && bot.roomId !== officeLayout.CHIEF ? scenes.get(bot.roomId) ?? chief : chief;
    // Paradas livres ao lado das cadeiras; recalculadas quando armários ou móveis mudam.
    const stopsKey = `${officeFileCabinets.revision()}/${furnitureRevision}`;
    if (home.botStopsKey !== stopsKey) {
      home.botStops = officeBotNavigation.botStops(home);
      home.botStopsKey = stopsKey;
    }
    const stop = officeBotNavigation.pickStop(home.botStops, bot.id, time, reducedMotion.matches);
    const target = stop ? { x: home.x + stop.x, y: home.y + stop.y } : fixedPosition(home, 'bot-stop');
    const id = `bot:${bot.id}`;
    keep.add(id);
    const item = actor(id, true, entryPoint);
    item.bot = bot;
    if (!item.node.onclick) {
      item.node.onclick = () => { if (item.bot) void focusBot(item.bot); };
      item.node.oncontextmenu = (event) => { event.preventDefault(); if (item.bot) openBotMenu(item.bot, event.clientX, event.clientY); };
    }
    const moving = move(item, target, seconds * 0.65, { avoidSeats: true });
    const visual = botIconStore.visualFor(bot);
    item.ctx.clearRect(0, 0, 36, 43);
    officeArt.bot(item.ctx, 18, 28, moving ? Math.floor(time / 135) % 2 : 0, bot.state, visual, visual.kind === 'image' ? botImage(visual.src) : undefined);
    item.label.textContent = bot.name;
    const botDesc = `${bot.name}: clique para abrir o chat, botão direito para opções`;
    item.node.title = botDesc;
    item.meta3d = {
      id, rawId: bot.id, kind: 'bot',
      x: item.x, y: item.y, dir: item.direction || 'down',
      pose: moving ? 'walk' : 'idle', moving, seated: false, offsite: false,
      label: bot.name, description: botDesc,
      look: { shirt: '#5782AD', skin: '#96C8FA', hair: '#344e68' }, shirtColor: '#5782AD',
      state: bot.state, botVisual: visual,
    };
  }
  officeApartments.draw(sleepers, time, focus, {
    agents: snapshot.agents,
    labelFor: nameStore.labelFor,
    hasCustomName: nameStore.hasCustomName,
    customNameFor: nameStore.customNameFor,
    onRename: (target, value) => nameStore.setName(target, value),
    onFeedback: (message) => { feedback.textContent = message; },
  });
  for (const [id, item] of characters) {
    if (!keep.has(id)) {
      item.node.remove();
      characters.delete(id);
    }
  }
}

// T16b: estagiários (subagentes) e corujas (comandos em segundo plano) do agente sentado nesta estação.
function drawHelpers(agent, desk, index, seat, look, time, seconds) {
  const { scene } = desk;
  const station = scene.stations?.find((entry) => entry.worktreeId === agent.deskId && entry.index === index);
  const bounds = station && officeProjectArt.monitor(station);
  const center = bounds ? { x: scene.x + bounds.left + bounds.width / 2, y: scene.y + bounds.top + bounds.height / 2 }
    : { x: seat.x, y: seat.y - 16 };
  const revision = furnitureRevision + '/' + officeFileCabinets.revision();
  if (agent.helpers.subagents.length && scene.internRevision !== revision) {
    const plan = scene.projectPlan;
    scene.internPlaces = officeHelperGeometry.internPlaces(plan?.elements ?? [],
      plan?.floor ?? { x: 16, y: 48, w: scene.canvas.width - 32, h: scene.canvas.height - 64 },
      officePath.grid(scene, { avoidSeats: true }));
    scene.internRevision = revision;
  }
  officeHelpers.agent({
    agent, seat, center, time, seconds, zBase: mapBounds?.top ?? 0,
    look, shirtColor: agentShirtColor(agent),
    target() {
      const p = scene.internPlaces(scene.internIndex++, { x: seat.x - scene.x, y: seat.y - scene.y });
      return { ...p, x: scene.x + p.x, y: scene.y + p.y };
    },
    route: (from, to) => [...officePath.walk([...scenes.values()], from, to, floorMap), to],
    paint(fake, pose, at) {
      if (scene.projectPlan) officeProjectArt.person(fake, '', look, null, pose, at, agent, pose === 'sit' ? { seated: true } : undefined);
      else officeArt.person(fake.ctx, 18, 9, look, null, pose === 'use' ? 'idle' : pose, at, agent.provider);
    },
  });
}

function drawPerson(item, label, look, hat, pose, time, provider) {
  item.label.hidden = false;
  item.label.style.top = '';
  item.label.style.marginLeft = '';
  item.label.style.width = '';
  item.ctx.clearRect(0, 0, 36, 43);
  officeArt.person(item.ctx, 18, 9, look, hat, pose, time, provider);
  item.node.dataset.pose = pose;
  if (item.label.textContent !== label) item.label.textContent = label;
}

let finishTour;
custom = officeCustom.mount({
  agents: agentList,
  themeStore,
  labelFor: nameStore.labelFor,
  tour(leg) {
    introLeg = leg;
    return new Promise((resolve) => { finishTour = resolve; });
  },
});

const supportMenu = officeSupportMenu.create(
  () => snapshot,
  bridge ? (projectId) => bridge.request('office.supportLink', { projectId }) : async (projectId) => {
    mockSupportProject = projectId;
    update(demo(mockStep >= 0 ? mockStep : 0));
    return { ok: true };
  },
);

function syncComputers() {
  const stations = new Map([...scenes.values()].flatMap((scene) => (scene.stations ?? []).map((desk) => [desk.id, { desk, scene }])));
  for (const [id, computer] of computers) {
    if (stations.has(id)) continue;
    computer.button.remove();
    computer.ctx.canvas.remove();
    computers.delete(id);
  }
  for (const [id, { desk, scene }] of stations) {
    let computer = computers.get(id);
    if (!computer) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'desk-computer';
      const canvas = document.createElement('canvas');
      canvas.width = 21;
      canvas.height = 20;
      canvas.setAttribute('aria-hidden', 'true');
      const hint = document.createElement('span');
      hint.className = 'computer-hint';
      hint.textContent = 'Abas desta worktree (em breve)';
      hint.setAttribute('aria-hidden', 'true');
      button.append(hint);
      monitorLayer.append(canvas);
      computerLayer.append(button);
      computer = { button, ctx: canvas.getContext('2d') };
      computers.set(id, computer);
    }
    const { button } = computer;
    const bounds = officeProjectArt.monitor(desk);
    button.setAttribute('aria-label', `Computador de ${desk.name}`);
    button.style.left = `${scene.x + bounds.left}px`;
    button.style.top = `${scene.y + bounds.top}px`;
    button.style.width = `${bounds.width}px`;
    button.style.height = `${bounds.height}px`;
    const { canvas } = computer.ctx;
    canvas.style.left = button.style.left;
    canvas.style.top = button.style.top;
    if (canvas.width !== bounds.width) canvas.width = bounds.width;
    if (canvas.height !== bounds.height) canvas.height = bounds.height;
    computer.mode = desk.agent?.screen ?? (desk.terminalCount ? 'terminal' : 'off');
  }
}

function drawScene(scene, time) {
  const { ctx, canvas, kind } = scene;
  if (scene.dirty) {
    scene.dirty = false;
    if (scene.projectPlan) officeProjectArt.room(scene);
    else officeArt.interior(ctx, canvas.width, canvas.height, kind, scene.decor);
    for (const door of scene.doors ?? []) {
      const position = officePath.portal(door, tile).outer;
      officeArt.door(ctx, position.x - scene.x, position.y - scene.y, door.side);
    }
  }
  for (const desk of scene.stations ?? []) {
    const computer = computers.get(desk.id);
    const { ctx: screenCtx, mode } = computer;
    const { width, height } = screenCtx.canvas;
    screenCtx.clearRect(0, 0, width, height);
    officeProjectArt.screen(screenCtx, width, height, mode, time, hash(desk.id));
  }
}

function demo(step) {
  const rooms = [
    ['studio', 'Estúdio Shinier', 2], ['lab', 'Laboratório', 2], ['research', 'Pesquisa', 3],
    ['growth', 'Growth', 5], ['delivery', 'Operações', 8], ['design', 'Design', 4],
    ['product', 'Produto', 6], ['care', 'Atendimento', 1],
  ].map(([id, name, capacity], index) => ({ id, name, capacity, open: true, slot: index + 1 }));
  const desks = [
    { id: 'web', roomId: 'studio', name: 'Web', terminalCount: 0, tabCount: 2 },
    { id: 'data', roomId: 'studio', name: 'Dados', terminalCount: 0, tabCount: 1 },
    { id: 'tools', roomId: 'lab', name: 'Ferramentas', terminalCount: 0, tabCount: 3 },
    { id: 'ops', roomId: 'lab', name: 'Terminal', terminalCount: 1, tabCount: 1 },
    ...rooms.slice(2).flatMap((room) => Array.from({ length: room.capacity }, (_, i) => ({
      id: `${room.id}-${i}`, roomId: room.id, name: `Equipe ${i + 1}`, terminalCount: i % 3 === 0 ? 1 : 0,
    }))),
  ].map((desk) => ({ ...desk, hasOpenTabs: true }));
  const agents = [
    ['codex', 'web', 'Codex'],
    ['claude-web', 'web', 'Claude'],
    ['grok', 'web', 'Grok'],
    ['claude', 'data', 'Claude'],
    ['antigravity', 'tools', 'Antigravity'],
  ].map(([id, deskId, title], index) => {
    const hatIndex = (step + index) % exampleNames.length;
    const state = index === 1 && step % 4 === 1 ? 'waiting' : index === 2 && step % 4 === 2 ? 'idle' : 'working';
    const helpers = id === 'claude-web' ? {
      reliable: true,
      subagents: ['Revisar README', 'Testar painel', 'Pesquisar API', 'Gerar sprites', 'Checar privacidade', 'Medir build']
        .slice(0, 2 + step % 5).map((description, i) => ({ id: `sub:${i}`, description })),
      monitors: ['Vigiar testes', 'Aguardar deploy', 'Render final'].slice(0, 1 + step % 3)
        .map((description, i) => ({ id: `mon:${i}`, description })),
    } : id === 'claude' ? { reliable: true, subagents: [{ id: 'sub:a', description: 'Analisar dados' }],
      monitors: Array.from({ length: 7 }, (_, i) => ({ id: `mon:${i}`, description: `Comando ${i + 1}` })) } : undefined;
    const demoTools = ['Read', 'Edit', 'Bash', 'Grep', 'WebFetch'];
    const demoTasks = [
      'Implementar switch 2D/3D na toolbar',
      'Revisar modelos procedurais na paleta Shinier',
      'Validar testes do painel de detalhes',
      'Otimizar métricas do pipeline de dados',
      'Ajustar ferramentas e scripts de build',
    ];
    const now = Date.now();
    const currentTool = state === 'working' ? demoTools[(step + index) % demoTools.length] : undefined;
    const telemetry = {
      currentTask: demoTasks[index % demoTasks.length],
      toolCount: 4 + index * 3 + (step % 5),
      errorCount: index === 2 ? 1 : 0,
      ...(index === 2 ? { lastError: { tool: 'Bash', message: 'Timeout em verificação de rede local', ts: now - 42_000 } } : {}),
      lastEventAt: now - (index * 4 + 2) * 1000,
      recent: [
        ...(currentTool ? [{ id: `ev-${index}-1`, ts: now - 2000, kind: 'tool', text: `Usando ${currentTool}`, level: 'info' }] : []),
        { id: `ev-${index}-2`, ts: now - 14_000, kind: 'tool', text: `Usando ${demoTools[(index + 1) % demoTools.length]}`, level: 'info' },
        ...(index === 2 ? [{ id: `ev-${index}-err`, ts: now - 42_000, kind: 'error', text: 'Erro em Bash: Timeout em verificação de rede local', level: 'error' }] : []),
        { id: `ev-${index}-3`, ts: now - 58_000, kind: 'prompt', text: `Nova tarefa — ${demoTasks[index % demoTasks.length]}`, level: 'info' },
        { id: `ev-${index}-4`, ts: now - 95_000, kind: 'state', text: 'Turno anterior concluído', level: 'success' },
      ],
    };
    return { id, deskId, title, provider: id === 'claude-web' ? 'claude' : id, state, stateSince: now - (state === 'idle' ? sleepDelay : (18 + index * 11) * 1000),
      screen: screens[hatIndex], tool: currentTool, hat: exampleNames[hatIndex], skills: [exampleNames[hatIndex]], skillHash: String(hatIndex + 1).repeat(64),
      telemetry,
      ...(state === 'waiting' ? { awaiting: { question: 'Aprova aplicar a paleta Shinier também nas cadeiras de espera?', at: now - 15_000 } } : {}),
      ...(helpers && state === 'working' ? { helpers } : {}) };
  });
  return { rev: step, at: Date.now(), focusedDeskId: 'web', rooms, desks, agents,
    bots: [{ id: 'bot', name: 'Nina', state: 'working', targetDeskId: desks[step % desks.length].id }] };
}

function frame(time) {
  const elapsed = Math.min((time - previousTime) / 1000, 0.05);
  previousTime = time;
  if (!window.orca) {
    const step = Math.floor(time / 6000);
    if (step !== mockStep) {
      mockStep = step;
      update(demo(step));
    }
  }
  if (snapshot && mapBounds) {
    if (!is3D()) {
      for (const scene of scenes.values()) drawScene(scene, time);
    }
    drawActors(time, elapsed);
    if (is3D()) {
      const themeKey = `${themeStore.revision()}/${reducedMotion.matches}`;
      if (themeKey !== lastTheme3dKey) {
        lastTheme3dKey = themeKey;
        renderer3d.setTheme(currentTheme3D());
      }
      sync3DLayoutIfNeeded();
      renderer3d.syncFrame(buildFrame3DPayload(time, elapsed));
    } else if (followAgentId) {
      const followed = characters.get(`agent:${followAgentId}`);
      if (followed && !followed.offsite) {
        const targetX = viewport.clientWidth / 2 - followed.x * camera.scale;
        const targetY = viewport.clientHeight / 2 - followed.y * camera.scale;
        const factor = reducedMotion.matches ? 1 : Math.min(1, elapsed * 7);
        camera.x += (targetX - camera.x) * factor;
        camera.y += (targetY - camera.y) * factor;
        camera.saved = true;
        setCamera();
      }
    }
    drawMinimap();
  }
  requestAnimationFrame(frame);
}

if (!officeViewMode.detectWebGL(document) || !globalThis.office3D?.isWebGLAvailable?.()) {
  disable3D();
} else {
  const initialMode = viewModeStore.initSync();
  if (initialMode === '2d') syncViewModeUI('2d');
  void viewModeStore.syncFromOrca();
}

if (bridge) {
  const subscription = bridge.on('office.state', (next) => {
    eventCount++;
    update(next);
  });
  window.addEventListener('pagehide', () => subscription?.dispose?.(), { once: true });
  Promise.resolve().then(() => bridge.request('office.snapshot')).then((next) => {
    if (!eventCount) update(next);
  }).catch(() => { if (!snapshot) status.textContent = 'Sem conexão'; });
} else if (window.orca) {
  status.textContent = 'API do painel indisponível';
}
requestAnimationFrame(frame);
