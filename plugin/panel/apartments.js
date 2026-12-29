'use strict';

const officeApartments = (() => {
  const list = document.getElementById('apartments');
  const building = document.getElementById('apartment-building');
  const menu = document.getElementById('bed-context-menu');
  const menuTitle = document.getElementById('bed-menu-title');
  const menuSubtitle = document.getElementById('bed-menu-subtitle');
  const menuRename = document.getElementById('bed-menu-rename');
  const menuClear = document.getElementById('bed-menu-clear');
  const renameDialog = document.getElementById('rename-agent-dialog');
  const renameForm = document.getElementById('rename-agent-form');
  const renameInput = document.getElementById('rename-agent-input');
  const renameChatNote = document.getElementById('rename-agent-chat-title');
  const renameStatus = document.getElementById('rename-agent-status');
  const renameSave = document.getElementById('rename-agent-save');
  const renameClear = document.getElementById('rename-agent-clear');
  const renameCancel = document.getElementById('rename-agent-cancel');

  const beds = new Map();
  let layoutKey = '';
  let latestOptions = {};
  let menuTarget;
  let menuAnchor;
  let renameTarget;
  let renameBusy = false;

  function closeMenu() {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    menuTarget = undefined;
    menuAnchor = undefined;
  }

  async function applyRename(agent, rawName) {
    if (!latestOptions.onRename) return { ok: false, error: 'Ação indisponível.' };
    const result = await latestOptions.onRename(agent, rawName);
    if (result && result.ok === false && result.error) {
      latestOptions.onFeedback?.(result.error);
    }
    return result;
  }

  function openRenameDialog(agent) {
    if (!renameDialog || renameDialog.open || !agent) return;
    renameTarget = agent;
    const customName = latestOptions.customNameFor?.(agent) ?? agent.customName ?? '';
    const chatTitle = agent.title?.trim() || (agent.kind === 'chat' ? 'Chat sem título' : agent.provider);
    renameInput.value = customName;
    renameInput.placeholder = chatTitle;
    renameChatNote.textContent = `Título do chat: ${chatTitle}`;
    renameClear.hidden = !customName;
    renameStatus.textContent = '';
    renameDialog.showModal();
    renameInput.focus();
    renameInput.select();
  }

  function openContextMenu(event, agent, anchor) {
    if (!menu || !agent) return;
    menuTarget = agent;
    menuAnchor = anchor;
    const customName = latestOptions.customNameFor?.(agent) ?? agent.customName;
    const displayName = latestOptions.labelFor
      ? latestOptions.labelFor(agent)
      : (customName || agent.title?.trim() || agent.provider);
    const chatTitle = agent.title?.trim() || (agent.kind === 'chat' ? 'Chat sem título' : agent.provider);
    const hasCustom = Boolean(latestOptions.hasCustomName ? latestOptions.hasCustomName(agent) : customName);

    menuTitle.textContent = displayName;
    if (hasCustom && chatTitle && chatTitle !== displayName) {
      menuSubtitle.hidden = false;
      menuSubtitle.textContent = `Chat: ${chatTitle}`;
    } else {
      menuSubtitle.hidden = true;
      menuSubtitle.textContent = '';
    }
    menuClear.hidden = !hasCustom;

    let x = event.clientX;
    let y = event.clientY;
    if (x === 0 && y === 0 && anchor) {
      const rect = anchor.getBoundingClientRect();
      x = rect.right;
      y = rect.bottom;
    }
    menu.hidden = false;
    const maxX = Math.max(8, window.innerWidth - menu.offsetWidth - 8);
    const maxY = Math.max(8, window.innerHeight - menu.offsetHeight - 8);
    menu.style.left = `${Math.max(8, Math.min(maxX, x))}px`;
    menu.style.top = `${Math.max(8, Math.min(maxY, y))}px`;
    menuRename.focus();
  }

  if (menu) {
    menuRename.onclick = () => {
      const target = menuTarget;
      closeMenu();
      if (target) openRenameDialog(target);
    };
    menuClear.onclick = () => {
      const target = menuTarget;
      closeMenu();
      if (target) void applyRename(target, null);
    };
    document.addEventListener('pointerdown', (event) => {
      if (!menu.hidden && !menu.contains(event.target)) closeMenu();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !menu.hidden) {
        event.preventDefault();
        const anchor = menuAnchor;
        closeMenu();
        anchor?.focus();
      }
    });
    building?.addEventListener('scroll', closeMenu, { passive: true });
    window.addEventListener('resize', closeMenu);
    window.addEventListener('blur', closeMenu);
  }

  if (renameDialog) {
    async function submitRename(value) {
      if (renameBusy || !renameTarget) return;
      renameBusy = true;
      renameSave.disabled = true;
      renameClear.disabled = true;
      renameStatus.textContent = 'Salvando…';
      try {
        const result = await applyRename(renameTarget, value);
        if (result?.ok === false) {
          renameStatus.textContent = result.error || 'Não foi possível salvar o nome do agente.';
        } else {
          renameDialog.close();
        }
      } finally {
        renameBusy = false;
        renameSave.disabled = false;
        renameClear.disabled = false;
      }
    }

    renameForm.onsubmit = (event) => {
      event.preventDefault();
      void submitRename(renameInput.value);
    };
    renameClear.onclick = () => void submitRename(null);
    renameCancel.onclick = () => { if (!renameBusy) renameDialog.close(); };
    renameDialog.addEventListener('cancel', (event) => { if (renameBusy) event.preventDefault(); });
    renameDialog.addEventListener('close', () => {
      renameTarget = undefined;
      renameStatus.textContent = '';
    });
  }

  function structure(state) {
    const agentsByDesk = new Map();
    for (const agent of state.agents) {
      const set = agentsByDesk.get(agent.deskId) ?? new Set();
      set.add(agent.id);
      agentsByDesk.set(agent.deskId, set);
    }
    const apartments = state.rooms.flatMap((project) => {
      const rooms = state.desks.filter((desk) => desk.roomId === project.id).map((desk) => ({
        deskId: desk.id, name: desk.name, beds: [...(agentsByDesk.get(desk.id) ?? [])].sort(),
      }));
      return rooms.length ? [{ projectId: project.projectId ?? project.id, name: project.name, rooms }] : [];
    });
    return apartments;
  }

  function update(state) {
    const projects = structure(state);
    const key = JSON.stringify(projects);
    if (layoutKey === key) return;
    layoutKey = key;
    closeMenu();
    const fragment = document.createDocumentFragment();
    beds.clear();
    for (const apartment of projects) {
      const section = document.createElement('section');
      section.className = 'apartment';
      const name = document.createElement('h3');
      name.textContent = apartment.name;
      name.title = apartment.name;
      const heading = document.createElement('div');
      heading.className = 'apartment-heading';
      const mark = document.createElement('canvas');
      officeProjectMarks.mount(mark, apartment.projectId, apartment.name);
      heading.append(mark, name);
      section.append(heading);
      for (const room of apartment.rooms) {
        const bedroom = document.createElement('div');
        bedroom.className = 'bedroom';
        const roomName = document.createElement('h4');
        roomName.textContent = room.name;
        const row = document.createElement('div');
        row.className = 'beds';
        for (const id of room.beds) {
          const canvas = document.createElement('canvas');
          canvas.width = 22;
          canvas.height = 28;
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', 'Cama vazia');
          const ctx = canvas.getContext('2d');
          if (id) {
            const button = document.createElement('button');
            button.className = 'bed-button';
            button.type = 'button';
            button.setAttribute('aria-label', 'Cama vazia');
            canvas.setAttribute('aria-hidden', 'true');
            const nameTag = document.createElement('span');
            nameTag.className = 'bed-custom-name';
            nameTag.hidden = true;
            const bed = { id, button, ctx, nameTag, worktree: room.name, occupant: '' };
            beds.set(id, bed);
            button.append(canvas, nameTag);
            row.append(button);
          } else row.append(canvas);
          officeArt.bed(ctx);
        }
        bedroom.append(roomName, row);
        section.append(bedroom);
      }
      fragment.append(section);
    }
    if (!projects.length) {
      const empty = document.createElement('p');
      empty.className = 'apartment-empty';
      empty.textContent = 'Nenhum projeto com quartos.';
      fragment.append(empty);
    }
    list.replaceChildren(fragment);
  }

  function draw(sleepers, time, focus, options = {}) {
    latestOptions = options;
    const agentsById = new Map((options.agents ?? []).map((agent) => [agent.id, agent]));
    const phase = Math.floor(time / 900) % 2;
    for (const [id, bed] of beds) {
      const sleeper = sleepers.get(id);
      const owner = sleeper ?? agentsById.get(id);
      const customName = owner ? options.customNameFor?.(owner) ?? owner.customName : undefined;
      const displayName = owner
        ? (options.labelFor ? options.labelFor(owner) : (customName || owner.title?.trim() || owner.provider))
        : '';
      const resolvedOwner = owner && customName ? { ...owner, customName } : owner;
      const hasCustom = Boolean(owner && (options.hasCustomName ? options.hasCustomName(owner) : customName));
      const sleeping = Boolean(sleeper);
      const label = owner
        ? `${displayName} · ${sleeping ? 'Dormindo' : 'No escritório'} · ${bed.worktree} (botão direito para renomear)`
        : 'Cama vazia';
      bed.agent = resolvedOwner;
      const frame = owner ? `${label}|${sleeping ? phase : 'awake'}|${hasCustom ? displayName : ''}` : 'empty';
      if (bed.occupant === frame) continue;
      bed.occupant = frame;
      bed.button.title = label;
      bed.button.setAttribute('aria-label', label);
      bed.button.dataset.sleeping = sleeping ? 'true' : 'false';
      bed.nameTag.hidden = !hasCustom;
      bed.nameTag.textContent = hasCustom ? displayName : '';
      bed.button.onclick = owner ? () => { if (bed.agent) void focus(bed.agent); } : null;
      bed.button.oncontextmenu = owner ? (event) => {
        event.preventDefault();
        event.stopPropagation();
        openContextMenu(event, bed.agent, bed.button);
      } : null;
      officeArt.bed(bed.ctx, sleeper?.look.skin, sleeper?.look.hair, phase);
    }
  }

  return { update, draw, openRenameDialog };
})();
