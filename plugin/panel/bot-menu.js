'use strict';

// Menu de botão direito do robô: abrir o chat do bot, trocar/restaurar o ícone e escolher a sala.
const officeBotMenu = (() => {
  const MARGIN = 8;

  // Chefe e Suporte sempre existem no escritório; depois vêm as salas de projeto abertas, sem repetir ids.
  function roomChoices(rooms) {
    const choices = [{ id: '@chief', name: 'Sala do Chefe' }, { id: '@support', name: 'Suporte' }];
    const seen = new Set(choices.map(({ id }) => id));
    for (const room of rooms ?? []) {
      if (!room.open || seen.has(room.id)) continue;
      seen.add(room.id);
      choices.push({ id: room.id, name: room.name });
    }
    return choices;
  }

  function itemsFor({ bot, rooms, hasIconOverride }) {
    const items = [
      { id: 'open', label: 'Abrir chat do bot', disabled: !bot.workspaceId },
      { id: 'icon', label: 'Trocar ícone do robô…' },
    ];
    if (hasIconOverride) items.push({ id: 'icon-reset', label: 'Restaurar ícone padrão' });
    items.push({ id: 'heading', label: 'Sala do robô', heading: true });
    items.push({ id: 'room', roomId: null, label: 'Automático', current: !bot.roomOverride });
    for (const room of roomChoices(rooms)) {
      items.push({ id: 'room', roomId: room.id, label: room.name, current: Boolean(bot.roomOverride) && bot.roomId === room.id });
    }
    return items;
  }

  function clampPosition(x, y, width, height, viewWidth, viewHeight) {
    const maxX = Math.max(MARGIN, viewWidth - width - MARGIN);
    const maxY = Math.max(MARGIN, viewHeight - height - MARGIN);
    return { x: Math.max(MARGIN, Math.min(maxX, x)), y: Math.max(MARGIN, Math.min(maxY, y)) };
  }

  function createMenu({ element, doc = globalThis.document, win = globalThis.window }) {
    function close() {
      if (!element || element.hidden) return;
      element.hidden = true;
      element.replaceChildren();
    }

    function open({ bot, rooms, hasIconOverride, x, y, handlers }) {
      if (!element) return;
      element.replaceChildren();
      const title = doc.createElement('div');
      title.className = 'bed-menu-header';
      const name = doc.createElement('span');
      name.className = 'bed-menu-title';
      name.textContent = bot.name;
      title.append(name);
      element.append(title);
      let first;
      for (const item of itemsFor({ bot, rooms, hasIconOverride })) {
        if (item.heading) {
          const heading = doc.createElement('div');
          heading.className = 'bot-menu-heading';
          heading.textContent = item.label;
          element.append(heading);
          continue;
        }
        const button = doc.createElement('button');
        button.type = 'button';
        button.setAttribute('role', item.id === 'room' ? 'menuitemradio' : 'menuitem');
        if (item.id === 'room') button.setAttribute('aria-checked', String(Boolean(item.current)));
        button.textContent = item.current ? `✓ ${item.label}` : item.label;
        button.disabled = Boolean(item.disabled);
        button.onclick = () => {
          close();
          handlers[item.id]?.(item);
        };
        element.append(button);
        if (!first && !button.disabled) first = button;
      }
      element.hidden = false;
      const at = clampPosition(x, y, element.offsetWidth, element.offsetHeight, win.innerWidth, win.innerHeight);
      element.style.left = `${at.x}px`;
      element.style.top = `${at.y}px`;
      first?.focus();
    }

    doc?.addEventListener?.('keydown', (event) => { if (event.key === 'Escape') close(); });
    doc?.addEventListener?.('pointerdown', (event) => { if (element && !element.hidden && !element.contains(event.target)) close(); });
    win?.addEventListener?.('resize', close);
    return { open, close };
  }

  return { roomChoices, itemsFor, clampPosition, createMenu };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeBotMenu;
globalThis.officeBotMenu = officeBotMenu;
