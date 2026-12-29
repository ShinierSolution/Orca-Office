'use strict';

// T16b: desenha os ajudantes de cada agente. Estagiários (subagentes) = mini-personagem com metade do tamanho e a
// mesma camiseta do dono, sem limite visual.
// Corujas (comandos em segundo plano) = voam em órbita sobre a mesa, sem limite. Somem quando o item some do snapshot.
const officeHelpers = (() => {
  const geometry = globalThis.officeHelperGeometry;
  const owlArt = globalThis.officeOwlSprite;
  const actorLayer = document.querySelector('#actors');
  const owlLayer = document.querySelector('#owls') ?? actorLayer;
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const interns = new Map();
  const owls = new Map();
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

  function drawProp(ctx, prop, y) {
    const rect = (color, x, dy, w, h) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y + dy, w, h);
    };
    const book = prop === 'book', paper = prop === 'paper';
    rect(book ? '#923c24' : '#18233b', 5, 0, 8, 6);
    rect(book ? '#ffe2a1' : paper ? '#fff' : '#52cff5', 6, 1, 6, 4);
    if (book) rect('#b96937', 9, 1, 1, 4);
    else rect(paper ? '#698098' : '#dbfbff', 7, 2, 4, 1);
    for (const x of [4, 12]) rect('#e3ab83', x, 3, 2, 2);
  }

  function begin() {
    keep = new Set();
  }

  // options: { agent, seat, center, time, seconds, route(from, to), paint(fake, pose, time), zBase }
  function agent(options) {
    const { agent: owner, seat, center, time, seconds } = options;
    const helpers = owner.helpers;
    if (!helpers?.reliable) return;
    const still = reduced();
    helpers.subagents.forEach((item, index) => {
      const key = `${owner.id}|${item.id}`;
      keep.add(key);
      let intern = interns.get(key);
      const target = options.target();
      if (!intern) {
        const start = still ? target : geometry.internSpawn(seat, index);
        intern = { ...element(actorLayer, 'helper-intern', 18, 22), x: start.x, y: start.y, route: [], targetKey: '',
          fake: { ctx: document.createElement('canvas').getContext('2d'), label: { style: {}, hidden: false, textContent: '' }, node: { dataset: {} } } };
        intern.fake.ctx.canvas.width = 36;
        intern.fake.ctx.canvas.height = 43;
        interns.set(key, intern);
      }
      const targetKey = `${still}/${Math.round(target.x)}/${Math.round(target.y)}`;
      if (intern.targetKey !== targetKey) {
        intern.targetKey = targetKey;
        intern.route = still ? [] : options.route(intern, target);
        if (still) Object.assign(intern, target);
      }
      const step = geometry.advance({ x: intern.x, y: intern.y, facing: intern.facing }, intern.route, seconds * INTERN_SPEED);
      Object.assign(intern, { x: step.x, y: step.y, route: step.route, facing: step.facing });
      const pose = step.moving ? 'walk' : target.seated ? 'sit' : 'stand';
      intern.fake.direction = step.moving ? step.facing : 'down';
      const fakeCtx = intern.fake.ctx;
      fakeCtx.clearRect(0, 0, 36, 43);
      options.paint(intern.fake, pose, still ? 0 : time + index * 170);
      intern.ctx.clearRect(0, 0, 18, 22);
      intern.ctx.drawImage(fakeCtx.canvas, 0, 0, 36, 43, 0, 0, 18, 22);
      const prop = step.moving ? '' : target.prop;
      intern.node.dataset.prop = prop;
      if (prop) drawProp(intern.ctx, prop, target.seated ? 14 : 13);
      intern.node.style.transform = `translate(${Math.round(intern.x - 9)}px,${Math.round(intern.y - 20)}px)`;
      intern.node.style.zIndex = String(Math.round(intern.y - (options.zBase ?? 0)));
      intern.node.dataset.pose = pose;
      const desc = `Estagiário (subagente): ${item.description}`;
      describe(intern.node, desc);
      intern.meta = {
        id: key,
        ownerId: owner.id,
        x: intern.x,
        y: intern.y,
        dir: intern.fake.direction || 'down',
        pose,
        moving: step.moving,
        seated: Boolean(target.seated && !step.moving),
        prop: prop || '',
        shirtColor: options.shirtColor || options.look?.shirt || '#5782AD',
        skin: options.look?.skin || '#eeba94',
        hair: options.look?.hair || '#4a3728',
        provider: owner.provider,
        description: desc,
      };
    });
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
      const desc = `Comando em segundo plano: ${item.description}`;
      describe(owl.node, desc);
      owl.meta = {
        id: key,
        ownerId: owner.id,
        x: at.x,
        y: at.y,
        facing: at.facing === 'left' ? 'left' : 'right',
        frame: at.frame,
        description: desc,
      };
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
  }

  function snapshot() {
    return {
      interns: [...interns.values()].map((item) => item.meta).filter(Boolean),
      owls: [...owls.values()].map((item) => item.meta).filter(Boolean),
    };
  }

  return { begin, agent, end, snapshot };
})();

globalThis.officeHelpers = officeHelpers;
