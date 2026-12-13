'use strict';

const officeApartments = (() => {
  const list = document.getElementById('apartments');
  const beds = new Map();
  let layoutKey = '';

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
        const name = document.createElement('h4');
        name.textContent = room.name;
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
            button.disabled = true;
            button.setAttribute('aria-label', 'Cama vazia');
            canvas.setAttribute('aria-hidden', 'true');
            const bed = { button, ctx, worktree: room.name, occupant: '' };
            beds.set(id, bed);
            button.append(canvas);
            row.append(button);
          } else row.append(canvas);
          officeArt.bed(ctx);
        }
        bedroom.append(name, row);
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

  function draw(sleepers, time, focus) {
    const phase = Math.floor(time / 900) % 2;
    for (const [id, bed] of beds) {
      const agent = sleepers.get(id);
      const label = agent ? `${agent.label} · Dormindo · ${bed.worktree}` : 'Cama vazia';
      bed.agent = agent;
      const frame = agent ? label + phase : label;
      if (bed.occupant === frame) continue;
      bed.occupant = frame;
      bed.button.title = label;
      bed.button.setAttribute('aria-label', label);
      bed.button.disabled = !agent;
      bed.button.onclick = agent ? () => { if (bed.agent) void focus(bed.agent); } : null;
      officeArt.bed(bed.ctx, agent?.look.skin, agent?.look.hair, phase);
    }
  }

  return { update, draw };
})();
