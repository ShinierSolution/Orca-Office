import assert from 'node:assert/strict';
import test from 'node:test';
import './office-theme.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
    dump: () => Object.fromEntries(data),
  };
}

function mockOrcaStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const calls = [];
  return {
    calls,
    async get(key) { calls.push(['get', key]); return data.get(key) ?? null; },
    async set(key, value) { calls.push(['set', key, value]); data.set(key, structuredClone(value)); },
    async delete(key) { calls.push(['delete', key]); data.delete(key); },
    dump: () => Object.fromEntries(data),
  };
}

function mockDocument() {
  const styles = new Map();
  const titleEl = { textContent: '' };
  const logoEl = { src: '' };
  const plaqueA = { src: '' };
  const plaqueB = { src: '' };
  const doc = {
    title: '',
    documentElement: {
      style: {
        colorScheme: '',
        setProperty: (key, val) => styles.set(key, val),
        removeProperty: (key) => styles.delete(key),
        getPropertyValue: (key) => styles.get(key) ?? '',
      },
    },
    getElementById: (id) => (id === 'office-title' ? titleEl : id === 'office-logo' ? logoEl : null),
    querySelectorAll: (selector) => (selector === '[data-brand-plaque]' ? [plaqueA, plaqueB] : []),
    styles,
    titleEl,
    logoEl,
    plaques: [plaqueA, plaqueB],
  };
  return doc;
}

test('padrão preserva todas as cores originais do Shinier Office', () => {
  const { DEFAULTS, derivePalette, STORAGE_KEY } = globalThis.officeTheme;
  assert.equal(STORAGE_KEY, 'office.branding.v1');
  assert.deepEqual(DEFAULTS, {
    name: 'Shinier Office',
    headerLogo: 'brand/logo-circulo.png',
    plaqueLogo: 'brand/logo-cubo-nome.png',
    uiBg: '#15131f',
    mapBg: '#1c1827',
  });

  const palette = derivePalette({});
  assert.equal(palette.colorScheme, 'dark');
  assert.equal(palette.minimapBg, '#21182e');
  assert.equal(palette.minimapStroke, '#fff1bc');
  assert.deepEqual(palette.vars, {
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
    '--map-bg': '#1c1827',
    '--map-grid': '#242032',
    '--map-minimap-border': '#9f83b0',
  });
});

test('cores separadas: uiBg e mapBg são completamente independentes e garantem contraste WCAG AA', () => {
  const { derivePalette, contrastRatio } = globalThis.officeTheme;

  const onlyUi = derivePalette({ uiBg: '#f5f2ee' });
  assert.equal(onlyUi.colorScheme, 'light');
  assert.equal(onlyUi.vars['--ui-bg'], '#f5f2ee');
  assert.equal(onlyUi.vars['--map-bg'], '#1c1827');
  assert.equal(onlyUi.vars['--map-grid'], '#242032');
  assert.equal(onlyUi.minimapBg, '#21182e');
  assert.equal(onlyUi.minimapStroke, '#fff1bc');

  const onlyMap = derivePalette({ mapBg: '#e8eef5' });
  assert.equal(onlyMap.colorScheme, 'dark');
  assert.equal(onlyMap.vars['--ui-bg'], '#15131f');
  assert.equal(onlyMap.vars['--ui-sidebar'], '#20192d');
  assert.equal(onlyMap.vars['--map-bg'], '#e8eef5');
  assert.notEqual(onlyMap.vars['--map-grid'], '#242032');
  assert.notEqual(onlyMap.minimapBg, '#21182e');

  for (const bg of ['#000000', '#ffffff', '#f5f2ee', '#808080', '#feda9b', '#152942', '#15131f']) {
    const p = derivePalette({ uiBg: bg });
    assert.ok(contrastRatio(bg, p.vars['--ui-text']) >= 4.5, `contraste uiBg ${bg}`);
    assert.ok(contrastRatio(p.vars['--ui-sidebar'], p.vars['--ui-text']) >= 4.5, `contraste sidebar ${bg}`);
    assert.ok(contrastRatio(p.vars['--ui-surface'], p.vars['--ui-text']) >= 4.5, `contraste surface ${bg}`);
    assert.ok(contrastRatio(p.vars['--ui-control'], p.vars['--ui-text']) >= 4.5, `contraste control ${bg}`);
    assert.ok(contrastRatio(p.vars['--ui-dialog'], p.vars['--ui-text']) >= 4.5, `contraste dialog ${bg}`);
    assert.ok(contrastRatio(p.vars['--ui-sidebar'], p.vars['--ui-text-muted']) >= 4.5, `contraste muted ${bg}`);
  }
});

test('validação rejeita hex inválido, SVG/URL inseguros, logo gigante e normaliza nomes', () => {
  const { normalizeHex, normalizeLogo, normalizeName, normalizeBranding, MAX_NAME_LENGTH } = globalThis.officeTheme;

  assert.equal(normalizeHex('#123'), undefined);
  assert.equal(normalizeHex('red'), undefined);
  assert.equal(normalizeHex('#GGGGGG'), undefined);
  assert.equal(normalizeHex('#A1B2C3'), '#a1b2c3');

  assert.equal(normalizeName('  Shinier Office  '), undefined);
  assert.equal(normalizeName('  Minha   Empresa\n\t '), 'Minha Empresa');
  assert.equal(normalizeName('x'.repeat(MAX_NAME_LENGTH + 20)), 'x'.repeat(MAX_NAME_LENGTH));

  const validPng = 'data:image/png;base64,iVBORw0KGgo=';
  const oversized = 'data:image/png;base64,' + 'A'.repeat(140_000);
  assert.equal(normalizeLogo(validPng), validPng);
  assert.equal(normalizeLogo('data:image/svg+xml;base64,PHN2Zz4='), undefined);
  assert.equal(normalizeLogo('javascript:alert(1)'), undefined);
  assert.equal(normalizeLogo('https://example.com/logo.png'), undefined);
  assert.equal(normalizeLogo(oversized), undefined);

  const normalized = normalizeBranding({
    version: 1,
    name: '  Acme Lab  ',
    logoDataUrl: validPng,
    uiBg: '#15131f',
    mapBg: '#0E1726',
    extra: 'ignored',
  });
  assert.deepEqual(normalized, {
    version: 1,
    name: 'Acme Lab',
    logoDataUrl: validPng,
    mapBg: '#0e1726',
  });
});

test('createStore funciona offline, sincroniza com orcaStorage, faz preview e restaura padrão', async () => {
  const { createStore, STORAGE_KEY, DEFAULTS } = globalThis.officeTheme;
  const smallPng = 'data:image/png;base64,iVBORw0KGgo=';

  // 1. Modo demonstração (sem orcaStorage)
  const localDemo = memoryStorage();
  const docDemo = mockDocument();
  const demoStore = createStore({ localStorage: localDemo, doc: docDemo });
  demoStore.initSync();
  assert.equal(docDemo.title, DEFAULTS.name);
  assert.equal(docDemo.logoEl.src, DEFAULTS.headerLogo);
  assert.equal(docDemo.plaques[0].src, DEFAULTS.plaqueLogo);

  await demoStore.save({ name: 'Estúdio Azul', uiBg: '#102030', mapBg: '#08121e', logoDataUrl: smallPng });
  assert.equal(docDemo.title, 'Estúdio Azul');
  assert.equal(docDemo.titleEl.textContent, 'Estúdio Azul');
  assert.equal(docDemo.logoEl.src, smallPng);
  assert.equal(docDemo.plaques[1].src, smallPng);
  assert.equal(demoStore.getMapColors().minimapBg !== '#21182e', true);
  assert.ok(localDemo.getItem(STORAGE_KEY));

  demoStore.preview({ name: 'Prévia', uiBg: '#ffffff' });
  assert.equal(docDemo.titleEl.textContent, 'Prévia');
  assert.equal(docDemo.documentElement.style.colorScheme, 'light');
  demoStore.applyCurrent();
  assert.equal(docDemo.titleEl.textContent, 'Estúdio Azul');

  await demoStore.reset();
  assert.equal(localDemo.getItem(STORAGE_KEY), null);
  assert.equal(docDemo.titleEl.textContent, DEFAULTS.name);
  assert.equal(docDemo.logoEl.src, DEFAULTS.headerLogo);

  // 2. Modo Orca: orcaStorage prevalece sobre localStorage e espelha
  const localLive = memoryStorage({ [STORAGE_KEY]: { version: 1, name: 'Local Antigo' } });
  const orcaLive = mockOrcaStorage({ [STORAGE_KEY]: { version: 1, name: 'Orca Oficial', mapBg: '#112233' } });
  const docLive = mockDocument();
  const liveStore = createStore({ orcaStorage: orcaLive, localStorage: localLive, doc: docLive });
  liveStore.initSync();
  assert.equal(docLive.titleEl.textContent, 'Local Antigo');
  await liveStore.syncFromOrca();
  assert.equal(docLive.titleEl.textContent, 'Orca Oficial');
  assert.equal(JSON.parse(localLive.getItem(STORAGE_KEY)).name, 'Orca Oficial');

  await liveStore.reset();
  assert.equal(orcaLive.dump()[STORAGE_KEY], undefined);
  assert.equal(localLive.getItem(STORAGE_KEY), null);

  // 3. Promoção: orcaStorage vazio mas localStorage personalizado sobe para orcaStorage
  const localPromote = memoryStorage({ [STORAGE_KEY]: { version: 1, name: 'Migrado' } });
  const orcaEmpty = mockOrcaStorage();
  const docPromote = mockDocument();
  const promoteStore = createStore({ orcaStorage: orcaEmpty, localStorage: localPromote, doc: docPromote });
  promoteStore.initSync();
  await promoteStore.syncFromOrca();
  assert.equal(orcaEmpty.dump()[STORAGE_KEY].name, 'Migrado');
});
