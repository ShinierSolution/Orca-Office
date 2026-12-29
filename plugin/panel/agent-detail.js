'use strict';

const officeAgentDetail = (() => {
  const PANEL_ID = 'agent-detail-panel';
  const MAX_RECENT = 15;
  const DEFAULT_COLOR = '#96C8FA';
  const STATE_LABELS = Object.freeze({
    working: 'Trabalhando', waiting: 'Aguardando', blocked: 'Bloqueado', idle: 'Ocioso', done: 'Concluído',
  });
  const KIND_LABELS = Object.freeze({ chat: 'Chat', terminal: 'Terminal' });
  const LEVELS = new Set(['error', 'warning', 'success', 'info']);

  // ---------- Pure helpers ----------

  const pad = (value) => String(value).padStart(2, '0');
  const text = (value) => (typeof value === 'string' ? value.trim() : '');
  const count = (value) => (Number.isFinite(value) && value >= 0 ? Math.floor(value) : null);
  const list = (value) => (Array.isArray(value) ? value : []);

  function formatElapsed(ms) {
    const seconds = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ${pad(seconds % 60)}s`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ${pad(minutes % 60)}m`;
    return `${Math.floor(hours / 24)}d ${pad(hours % 24)}h`;
  }

  function formatAgo(ts, now = Date.now()) {
    if (!Number.isFinite(ts)) return '';
    const ms = now - ts;
    return ms < 2000 ? 'agora' : `há ${formatElapsed(ms).split(' ')[0]}`;
  }

  function formatClock(ts) {
    const date = new Date(Number.isFinite(ts) ? ts : NaN);
    if (Number.isNaN(date.getTime())) return '--:--:--';
    return [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':');
  }

  function capitalize(value) {
    const [first = '', ...rest] = [...value];
    return first.toUpperCase() + rest.join('');
  }

  function normalizeColor(value) {
    const hex = text(value);
    return /^#[0-9a-f]{6}$/i.test(hex) ? hex.toUpperCase() : DEFAULT_COLOR;
  }

  // Telemetry entries carry their time as `ts` or `at`, and their words as `text`, `message` or `label`.
  const timeOf = (entry) => [entry?.ts, entry?.at].find(Number.isFinite);
  const wordsOf = (entry) => text(entry?.text) || text(entry?.message) || text(entry?.label);

  function recentEntries(value) {
    return list(value)
      .map((entry) => ({ ts: timeOf(entry), text: wordsOf(entry), level: LEVELS.has(entry?.level) ? entry.level : 'info' }))
      .filter((entry) => entry.text && entry.ts !== undefined)
      .sort((a, b) => b.ts - a.ts)
      .slice(0, MAX_RECENT);
  }

  function errorSummary(error, now) {
    if (!error) return null;
    const ts = timeOf(error);
    const summary = [text(error.tool), text(error) || wordsOf(error) || text(error.kind)].filter(Boolean).join(' · ');
    if (!summary && ts === undefined) return null;
    return { text: summary, clock: ts === undefined ? '' : formatClock(ts), ago: formatAgo(ts, now) };
  }

  const helperItems = (value) => list(value)
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({ id: String(item.id ?? ''), description: text(item.description) || 'Sem descrição' }));

  function buildDetailModel({ agent, room, desk, displayName, color, now = Date.now() } = {}) {
    const source = agent ?? {};
    const telemetry = source.telemetry ?? {};
    const id = String(source.id ?? '');
    const sessionId = (text(source.identity) || id).replace(/^orca_session_id:/, '');
    const provider = capitalize(text(source.provider)) || 'Agente';
    const awaitingQuestion = text(source.awaiting?.question);
    // A question left at the end of a turn keeps the agent waiting, exactly as in the Chefe room queue.
    const state = source.awaiting && source.state !== 'blocked' ? 'waiting' : text(source.state) || 'idle';
    const recent = recentEntries(telemetry.recent);
    const lastEventAt = [telemetry.lastEventAt, recent[0]?.ts, source.screenAt, source.stateSince].find(Number.isFinite);
    const hat = text(source.hat);
    return {
      id,
      shortId: [...sessionId].slice(0, 8).join(''),
      sessionId,
      name: text(displayName) || text(source.customName) || text(source.title) || provider,
      provider,
      kindLabel: KIND_LABELS[source.kind] ?? 'Agente',
      state,
      stateLabel: STATE_LABELS[state] ?? state,
      stateDuration: Number.isFinite(source.stateSince) ? formatElapsed(now - source.stateSince) : '',
      awaitingQuestion,
      currentTask: text(telemetry.currentTask) || awaitingQuestion,
      currentTool: text(source.tool),
      projectName: text(room?.name),
      deskName: text(desk?.name),
      branch: text(desk?.branch),
      color: normalizeColor(color),
      // null means "not measured", which is different from zero.
      toolCount: count(telemetry.toolCount),
      errorCount: count(telemetry.errorCount),
      lastError: errorSummary(telemetry.lastError, now),
      skills: list(source.skills).map(text).filter(Boolean),
      hat: hat === 'none' ? '' : hat,
      lastEventAgo: formatAgo(lastEventAt, now),
      lastEventClock: lastEventAt === undefined ? '' : formatClock(lastEventAt),
      subagents: helperItems(source.helpers?.subagents),
      monitors: helperItems(source.helpers?.monitors),
      recent: recent.map((entry) => ({ clock: formatClock(entry.ts), text: entry.text, level: entry.level })),
    };
  }

  function inkFor(hex) {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
    return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#15131F' : '#FFFFFF';
  }

  // ---------- DOM ----------
  // Agent text is untrusted: it only ever reaches the page through textContent, title and aria-label.

  function el(doc, tag, className, content) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  }

  // Writing only what changed keeps focus and text selection alive across the one-second refresh.
  function setText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function setTitle(node, value) {
    if (node.title !== value) node.title = value;
  }

  function setValue(node, value) {
    setText(node, value || '—');
    node.classList.toggle('is-empty', !value);
  }

  function setOptional(node, value) {
    setText(node, value);
    node.hidden = !value;
  }

  async function copyText(doc, value) {
    try {
      await doc.defaultView.navigator.clipboard.writeText(value);
      return true;
    } catch { /* Clipboard API can be denied inside a plugin frame. */ }
    const area = el(doc, 'textarea', 'agent-detail-copy-source');
    const previous = doc.activeElement;
    area.value = value;
    doc.body.append(area);
    area.select();
    let copied = false;
    try { copied = doc.execCommand('copy'); } catch { /* Reported to the user by the caller. */ }
    area.remove();
    previous?.focus?.({ preventScroll: true });
    return copied;
  }

  function createView(doc, panel) {
    const button = (className, label) => {
      const node = el(doc, 'button', className, label);
      node.type = 'button';
      return node;
    };

    const avatar = el(doc, 'span', 'agent-detail-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const name = el(doc, 'h2', 'agent-detail-name');
    name.id = 'agent-detail-title';
    name.tabIndex = -1;
    const rename = button('agent-detail-rename', 'Renomear');
    const subtitle = el(doc, 'p', 'agent-detail-subtitle');
    const badge = el(doc, 'span', 'agent-detail-badge');
    const internTag = el(doc, 'span', 'agent-detail-tag');
    const owlTag = el(doc, 'span', 'agent-detail-tag');
    const close = button('agent-detail-close', '×');
    close.setAttribute('aria-label', 'Fechar detalhes do agente');
    close.title = 'Fechar (Esc)';
    const nameRow = el(doc, 'div', 'agent-detail-name-row');
    nameRow.append(name, rename);
    const tags = el(doc, 'div', 'agent-detail-tags');
    tags.append(badge, internTag, owlTag);
    const identity = el(doc, 'div', 'agent-detail-identity');
    identity.append(nameRow, subtitle, tags);
    const head = el(doc, 'div', 'agent-detail-head');
    head.append(avatar, identity, close);

    const follow = button('agent-detail-follow', 'Seguir com a câmera');
    follow.setAttribute('aria-pressed', 'false');
    const focus = button('', 'Focar');
    focus.title = 'Enquadrar o agente na cena';
    const openInOrca = button('', 'Abrir no Orca');
    openInOrca.title = 'Focar o terminal ou a worktree no Orca';
    const actions = el(doc, 'div', 'agent-detail-actions');
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', 'Ações do agente');
    actions.append(follow, focus, openInOrca);

    const grid = el(doc, 'dl', 'agent-detail-grid');
    const field = (label, ...nodes) => {
      const value = el(doc, 'dd');
      value.append(...nodes);
      grid.append(el(doc, 'dt', '', label), value);
    };
    const value = (className = '') => el(doc, 'span', className);
    const note = () => el(doc, 'span', 'agent-detail-note');

    const state = value();
    const question = el(doc, 'span', 'agent-detail-question');
    const duration = note();
    field('Estado', state, question, duration);
    const shortId = el(doc, 'code');
    const copy = button('agent-detail-copy', 'Copiar');
    copy.setAttribute('aria-live', 'polite');
    field('ID', shortId, copy);
    const swatch = el(doc, 'span', 'agent-detail-swatch');
    swatch.setAttribute('aria-hidden', 'true');
    const hex = el(doc, 'code');
    field('Cor', swatch, hex);
    const task = value();
    field('Tarefa', task);
    const tool = el(doc, 'code', 'agent-detail-tool');
    field('Ferramenta', tool);
    const project = value();
    field('Projeto', project);
    const desk = value();
    const branch = el(doc, 'code', 'agent-detail-note');
    field('Estação', desk, branch);
    const toolCount = el(doc, 'code');
    field('Tool calls', toolCount);
    const errorCount = el(doc, 'code');
    const lastError = note();
    field('Erros', errorCount, lastError);
    const skills = value();
    const hat = note();
    field('Skills / Chapéu', skills, hat);
    const lastEvent = el(doc, 'code');
    field('Último evento', lastEvent);

    const body = el(doc, 'div', 'agent-detail-body');
    body.append(grid);
    const section = (id, listTag, emptyText) => {
      const node = el(doc, 'section', 'agent-detail-section');
      const heading = el(doc, 'h3');
      heading.id = `agent-detail-${id}`;
      node.setAttribute('aria-labelledby', heading.id);
      const items = el(doc, listTag, `agent-detail-${id}-list`);
      const empty = el(doc, 'p', 'agent-detail-empty', emptyText);
      node.append(heading, items, empty);
      body.append(node);
      let signature;
      return (title, entries, build) => {
        setText(heading, title);
        const next = JSON.stringify(entries);
        if (next === signature) return;
        signature = next;
        items.replaceChildren(...entries.map(build));
        items.hidden = !entries.length;
        empty.hidden = entries.length > 0;
      };
    };
    const paintInterns = section('interns', 'ul', 'Nenhum estagiário ativo');
    const paintOwls = section('owls', 'ul', 'Nenhum comando em segundo plano');
    const paintRecent = section('recent', 'ol', 'Nenhuma atividade registrada');
    const helperRow = (item) => el(doc, 'li', '', item.description);
    const recentRow = (item) => {
      const row = el(doc, 'li');
      row.dataset.level = item.level;
      row.append(el(doc, 'time', '', item.clock), el(doc, 'span', '', item.text));
      return row;
    };

    panel.replaceChildren(head, actions, body);

    function paint(model) {
      setText(avatar, ([...model.name][0] ?? '?').toUpperCase());
      avatar.style.backgroundColor = model.color;
      avatar.style.color = inkFor(model.color);
      setText(name, model.name);
      setTitle(name, model.name);
      setText(subtitle, model.kindLabel === model.provider ? model.provider : `${model.provider} · ${model.kindLabel}`);
      setText(badge, model.stateLabel);
      badge.dataset.state = model.state;
      setOptional(internTag, model.subagents.length ? `Estagiários ${model.subagents.length}` : '');
      setOptional(owlTag, model.monitors.length ? `Corujas ${model.monitors.length}` : '');

      setText(state, model.stateLabel);
      setOptional(question, model.awaitingQuestion);
      setOptional(duration, model.stateDuration && `por ${model.stateDuration}`);
      setValue(shortId, model.shortId);
      setTitle(shortId, model.sessionId);
      copy.disabled = !model.sessionId;
      swatch.style.backgroundColor = model.color;
      setText(hex, model.color);
      setValue(task, model.currentTask);
      setValue(tool, model.currentTool);
      setValue(project, model.projectName);
      setValue(desk, model.deskName);
      setOptional(branch, model.branch);
      setValue(toolCount, model.toolCount === null ? '' : String(model.toolCount));
      setValue(errorCount, model.errorCount === null ? '' : String(model.errorCount));
      errorCount.classList.toggle('has-errors', model.errorCount > 0);
      const error = model.lastError;
      const when = error?.clock ? `${error.clock} (${error.ago})` : '';
      setOptional(lastError, error ? `Último: ${[error.text, when].filter(Boolean).join(' · ')}` : '');
      setValue(skills, model.skills.join(', '));
      setOptional(hat, model.hat && `Chapéu: ${model.hat}`);
      setValue(lastEvent, model.lastEventAgo);
      setTitle(lastEvent, model.lastEventClock);

      paintInterns(`Estagiários (${model.subagents.length})`, model.subagents, helperRow);
      paintOwls(`Corujas (${model.monitors.length})`, model.monitors, helperRow);
      paintRecent('Atividade recente', model.recent, recentRow);
    }

    return { name, rename, close, follow, focus, openInOrca, copy, body, paint };
  }

  // Callbacks: onFollow(agent, following), onFocusCamera(agent), onOpenInOrca(agent), onRename(agent), onClose().
  // `container` may be the panel itself or the element that will hold it.
  function mount({ container, onFollow, onFocusCamera, onOpenInOrca, onRename, onClose } = {}) {
    const doc = container.ownerDocument;
    const existing = container.id === PANEL_ID ? container : container.querySelector(`#${PANEL_ID}`);
    const panel = existing ?? el(doc, 'aside');
    panel.id = PANEL_ID;
    panel.setAttribute('aria-labelledby', 'agent-detail-title');
    if (!existing) container.append(panel);
    const host = panel.closest('main');
    const view = createView(doc, panel);
    let context = null;
    let model = null;
    let followingId = null;
    let opener = null;
    let timer = 0;
    let copyTimer = 0;

    const selectedId = () => context?.agent.id ?? null;

    function show(open) {
      panel.dataset.open = String(open);
      panel.inert = !open;
      if (host) host.dataset.agentDetail = open ? 'open' : 'closed';
    }

    function render() {
      model = buildDetailModel({ ...context, now: Date.now() });
      view.paint(model);
      view.follow.setAttribute('aria-pressed', String(followingId === context.agent.id));
    }

    function resetCopy() {
      clearTimeout(copyTimer);
      view.copy.textContent = 'Copiar';
      delete view.copy.dataset.copied;
    }

    function open(next) {
      if (!next?.agent) return;
      const wasOpen = Boolean(context);
      const switched = selectedId() !== next.agent.id;
      if (!wasOpen) opener = doc.activeElement;
      context = { ...next };
      if (switched) resetCopy();
      render();
      if (switched) view.body.scrollTop = 0;
      if (wasOpen) return;
      show(true);
      timer = setInterval(render, 1000);
      view.name.focus({ preventScroll: true });
    }

    // Refreshes the open agent only; selecting another one is always an explicit open().
    function update(next) {
      if (!context || !next) return;
      const agent = next.agent ?? context.agent;
      const sameSession = agent.identity && agent.identity === context.agent.identity;
      if (agent.id !== context.agent.id && !sameSession) return;
      if (followingId === context.agent.id) followingId = agent.id;
      context = { ...context, ...next, agent };
      render();
    }

    function close() {
      if (!context) return;
      context = null;
      clearInterval(timer);
      resetCopy();
      const hadFocus = panel.contains(doc.activeElement);
      show(false);
      if (hadFocus && opener?.isConnected) opener.focus?.({ preventScroll: true });
      opener = null;
      onClose?.();
    }

    function setFollowing(flag) {
      followingId = flag ? selectedId() : null;
      view.follow.setAttribute('aria-pressed', String(Boolean(followingId)));
    }

    // Capture phase: dialogs and context menus still count as open here, and they own Esc before the panel does.
    function onKeydown(event) {
      if (event.key !== 'Escape' || !context || event.defaultPrevented) return;
      if (doc.querySelector('dialog[open], [role="menu"]:not([hidden])')) return;
      close();
    }

    view.follow.onclick = () => {
      if (!context) return;
      const next = followingId !== context.agent.id;
      setFollowing(next);
      onFollow?.(context.agent, next);
    };
    view.focus.onclick = () => { if (context) onFocusCamera?.(context.agent); };
    view.openInOrca.onclick = () => { if (context) onOpenInOrca?.(context.agent); };
    view.rename.onclick = () => { if (context) onRename?.(context.agent); };
    view.rename.hidden = !onRename;
    view.close.onclick = close;
    view.copy.onclick = async () => {
      const id = selectedId();
      const copied = await copyText(doc, model.sessionId);
      if (!context || selectedId() !== id) return;
      resetCopy();
      view.copy.textContent = copied ? 'Copiado' : 'Não copiou';
      view.copy.dataset.copied = String(copied);
      copyTimer = setTimeout(resetCopy, 1600);
    };
    doc.addEventListener('keydown', onKeydown, true);
    show(false);

    function dispose() {
      context = null;
      clearInterval(timer);
      clearTimeout(copyTimer);
      doc.removeEventListener('keydown', onKeydown, true);
      if (host) delete host.dataset.agentDetail;
      if (existing) panel.replaceChildren();
      else panel.remove();
    }

    return { open, update, close, getSelectedId: selectedId, isOpen: () => Boolean(context), setFollowing, dispose };
  }

  return Object.freeze({ PANEL_ID, MAX_RECENT, formatElapsed, formatAgo, formatClock, buildDetailModel, mount });
})();

globalThis.officeAgentDetail = officeAgentDetail;
if (typeof module !== 'undefined' && module.exports) module.exports = officeAgentDetail;
