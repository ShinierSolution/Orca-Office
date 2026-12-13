'use strict';

// T16b: desenha os ajudantes de cada agente. Estagiários (subagentes) = mini-personagem com metade do tamanho e a
// mesma camiseta do dono, que anda da mesa até um armário de arquivos e fica "mexendo" nele (máx. 4 + selo "+N").
// Corujas (comandos em segundo plano) = voam em órbita sobre a mesa, sem limite. Somem quando o item some do snapshot.
const officeHelpers = (() => {
  const geometry = globalThis.officeHelperGeometry;
  const owlArt = globalThis.officeOwlSprite;
  const actorLayer = document.querySelector('#actors');
  const owlLayer = document.querySelector('#owls') ?? actorLayer;
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const interns = new Map();
  const owls = new Map();
  const badges = new Map();
  const INTERN_SPEED = 55;
  let keep = new Set();

  const reduced = () => Boolean(motion?.matches);

  function element(layer, className, width, height) {
    const node = document.createElement('span');
    node.className = className;
    node.setAttribute('role', 'img');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.setAttribute('aria-hidden', 'true');
    node.append(canvas);
    layer.append(node);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    return { node, canvas, ctx };
  }

  function describe(node, text) {
    if (node.title === text) return;
    node.title = text;
    node.setAttribute('aria-label', text);
  }

  function begin() {
    keep = new Set();
  }

  // options: { agent, seat, center, cabinets, time, seconds, route(from, to), paint(fake, pose, time), zBase }
  function agent(options) {
    const { agent: owner, seat, center, cabinets, time, seconds } = options;
    const helpers = owner.helpers;
    if (!helpers?.reliable) return;
    const still = reduced();
    const { shown, extra } = geometry.internLayout(helpers.subagents);
    shown.forEach((item, index) => {
      const key = `${owner.id}|${item.id}`;
      keep.add(key);
      let intern = interns.get(key);
      const target = geometry.internTarget(cabinets, index, seat);
      if (!intern) {
        const start = still ? target : geometry.internSpawn(seat, index);
        intern = { ...element(actorLayer, 'helper-intern', 18, 22), x: start.x, y: start.y, route: [], targetKey: '',
          fake: { ctx: document.createElement('canvas').getContext('2d'), label: { style: {}, hidden: false, textContent: '' }, node: { dataset: {} } } };
        intern.fake.ctx.canvas.width = 36;
        intern.fake.ctx.canvas.height = 43;
        interns.set(key, intern);
      }
      const targetKey = `${Math.round(target.x)}/${Math.round(target.y)}`;
      if (intern.targetKey !== targetKey) {
        intern.targetKey = targetKey;
        intern.route = still ? [] : options.route(intern, target);
        if (still) Object.assign(intern, target);
      }
      const step = geometry.advance({ x: intern.x, y: intern.y, facing: intern.facing }, intern.route, seconds * INTERN_SPEED);
      Object.assign(intern, { x: step.x, y: step.y, route: step.route, facing: step.facing });
      const pose = step.moving ? 'walk' : 'use';
      intern.fake.direction = step.moving ? step.facing : 'up';
      const fakeCtx = intern.fake.ctx;
      fakeCtx.clearRect(0, 0, 36, 43);
      options.paint(intern.fake, pose, still ? 0 : time + index * 170);
      intern.ctx.clearRect(0, 0, 18, 22);
      intern.ctx.drawImage(fakeCtx.canvas, 0, 0, 36, 43, 0, 0, 18, 22);
      intern.node.style.transform = `translate(${Math.round(intern.x - 9)}px,${Math.round(intern.y - 20)}px)`;
      intern.node.style.zIndex = String(Math.round(intern.y - (options.zBase ?? 0)));
      intern.node.dataset.pose = pose;
      describe(intern.node, `Estagiário (subagente): ${item.description}`);
    });
    const badgeKey = `${owner.id}|+`;
    if (extra > 0) {
      keep.add(badgeKey);
      let badge = badges.get(badgeKey);
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'helper-badge';
        actorLayer.append(badge);
        badges.set(badgeKey, badge);
      }
      const text = `+${extra}`;
      if (badge.textContent !== text) badge.textContent = text;
      describe(badge, `Mais ${extra} estagiários: ${helpers.subagents.slice(geometry.MAX_INTERNS).map((item) => item.description).join('; ')}`);
      badge.style.transform = `translate(${Math.round(seat.x + 10)}px,${Math.round(seat.y - 30)}px)`;
    }
    helpers.monitors.forEach((item, index) => {
      const key = `${owner.id}|${item.id}`;
      keep.add(key);
      let owl = owls.get(key);
      if (!owl) {
        owl = element(owlLayer, 'helper-owl', owlArt.WIDTH, owlArt.HEIGHT);
        owls.set(key, owl);
      }
      const at = geometry.owlPosition(center, index, time, still);
      if (owl.frame !== at.frame) {
        owl.frame = at.frame;
        owl.ctx.clearRect(0, 0, owlArt.WIDTH, owlArt.HEIGHT);
        owlArt.draw(owl.ctx, at.frame);
      }
      const flip = at.facing === 'left' ? ' scaleX(-1)' : '';
      owl.node.style.transform = `translate(${Math.round(at.x - owlArt.WIDTH / 2)}px,${Math.round(at.y - owlArt.HEIGHT / 2)}px)${flip}`;
      describe(owl.node, `Comando em segundo plano: ${item.description}`);
    });
  }

  function end() {
    for (const map of [interns, owls]) {
      for (const [key, item] of map) {
        if (keep.has(key)) continue;
        item.node.remove();
        map.delete(key);
      }
    }
    for (const [key, badge] of badges) {
      if (keep.has(key)) continue;
      badge.remove();
      badges.delete(key);
    }
  }

  return { begin, agent, end };
})();

globalThis.officeHelpers = officeHelpers;
