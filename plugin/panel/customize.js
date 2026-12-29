'use strict';

const officeCustom = (() => {
  const byId = (id) => document.getElementById(id);
  const palette = { k: '#241932', w: '#fff4df', y: '#ffc76b', p: '#eb8bb4', v: '#a486f4', g: '#8ff4c5', b: '#8fccf1' };
  const examples = JSON.parse(byId('hat-examples').textContent);
  const cached = new Map();
  const photosKey = 'office.chiefPhotos';
  const introKey = 'office.introSeen';
  let chiefPreview;

  async function storage(method, key, value) {
    if (window.orca?.storage) return window.orca.storage[method](key, value);
    if (method === 'get') return JSON.parse(localStorage.getItem(key) ?? 'null');
    if (method === 'set') localStorage.setItem(key, JSON.stringify(value));
    if (method === 'delete') localStorage.removeItem(key);
  }

  const descriptor = officeHatSchema.validate;

  function paint(ctx, x, y, value) {
    if (!value) return;
    for (const [dy, row] of value.pixels.entries()) {
      for (const [dx, color] of [...row].entries()) {
        if (color !== '.') officeArt.rect(ctx, x + dx, y + dy, 1, 1, palette[color]);
      }
    }
  }

  function loadHat(hash) {
    if (!/^[a-f0-9]{64}$/.test(hash ?? '') || cached.has(hash)) return;
    cached.set(hash, null);
    storage('get', 'office.hat.' + hash).then((saved) => {
      if (saved && !cached.get(hash)) cached.set(hash, descriptor(saved));
    }).catch(() => {});
  }

  function customHatFor(agent) {
    if (agent.hat === 'none') return null;
    return cached.get(agent.skillHash) ?? null;
  }

  function hatFor(agent) {
    if (agent.hat === 'none') return null;
    if (!window.orca) return cached.get(agent.skillHash) ?? examples[agent.hat];
    return cached.get(agent.skillHash);
  }

  function renderOptions(select, choices, current) {
    select.replaceChildren(...choices.map(([id, name]) => new Option(name, id)));
    if (choices.some(([id]) => id === current)) select.value = current;
  }

  function mount({ agents, tour, themeStore, labelFor }) {
    const boss = byId('boss-dialog');
    const chooser = byId('chief-agent');
    const agentField = byId('chief-agent-field');
    const savePhotos = byId('save-photos');
    const deletePhotos = byId('delete-photos');
    const photoStatus = byId('photo-status');
    const preview = byId('photo-preview');
    const hat = byId('hat-dialog');
    const skills = byId('hat-skill');
    const hatStatus = byId('hat-status');
    const sample = byId('hat-preview').getContext('2d');
    const promptField = byId('hat-prompt');
    const requestLabel = byId('hat-prompt-label');
    let photos = [];
    let photoStage = 'edit';
    let photoBusy = false;
    let continuing = false;
    let draft;
    let photoRequest = 0;
    let hatRequest = 0;

    function showPhotos() {
      preview.replaceChildren(...photos.map((src, index) => {
        const img = new Image();
        img.alt = `Foto ${index + 1}`;
        img.src = src;
        return img;
      }));
      savePhotos.disabled = photoBusy || !photos.length || (photoStage !== 'collect' && !chooser.value);
      deletePhotos.disabled = photoBusy;
    }

    function provider() {
      const agent = agents().find((person) => person.id === chooser.value);
      byId('provider-notice').hidden = photoStage === 'collect';
      byId('provider-notice').textContent = agent
        ? `Provedor escolhido: ${agent.provider}. Nesta prévia, o painel guarda as imagens no armazenamento local e simula a geração.`
        : 'A seleção de agente estará disponível quando houver um agente no mapa.';
      showPhotos();
    }

    function refreshAgents() {
      if (!boss.open) return;
      renderOptions(
        chooser,
        agents().map((agent) => [agent.id, labelFor ? labelFor(agent) : (agent.title || agent.provider)]),
        chooser.value,
      );
      provider();
    }

    function setStage(stage) {
      photoStage = stage;
      agentField.hidden = stage === 'collect';
      for (const input of boss.querySelectorAll('[data-photo-input]')) input.hidden = stage === 'choose';
      savePhotos.textContent = stage === 'collect' ? 'Continuar' : 'Salvar prévia local';
    }

    async function showBoss(stage = 'edit') {
      if (boss.open) return;
      const request = ++photoRequest;
      try {
        const saved = await storage('get', photosKey);
        if (request !== photoRequest || boss.open) return;
        photos = Array.isArray(saved?.photos) ? saved.photos : [];
      } catch {
        photos = [];
      }
      photoStatus.textContent = '';
      setStage(stage);
      boss.showModal();
      refreshAgents();
    }

    async function selectPhotos(input) {
      if (photoBusy) return;
      const request = ++photoRequest;
      const selected = Array.from(input.files).filter((file) => file.type.startsWith('image/'));
      const images = [];
      photoStatus.textContent = 'Preparando prévias…';
      savePhotos.disabled = true;
      for (const file of selected.slice(0, 4)) {
        try {
          const bitmap = await createImageBitmap(file);
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          bitmap.close();
          images.push(canvas.toDataURL('image/jpeg', 0.7));
        } catch {
          // Some image formats cannot be decoded by the desktop browser.
        }
      }
      if (request !== photoRequest) return;
      photos = images;
      input.value = '';
      showPhotos();
      photoStatus.textContent = images.length ? `${images.length} prévia(s) preparada(s).` : 'O navegador não conseguiu ler as imagens selecionadas.';
    }

    byId('boss-settings').onclick = () => void showBoss();
    byId('photos').onchange = (event) => void selectPhotos(event.target);
    byId('photo-folder').onchange = (event) => void selectPhotos(event.target);
    chooser.onchange = provider;
    byId('skip-boss').onclick = () => { if (!photoBusy) boss.close(); };
    boss.addEventListener('cancel', (event) => { if (photoBusy) event.preventDefault(); });
    boss.addEventListener('close', () => {
      if (continuing) return;
      photoRequest++;
      void storage('set', introKey, true).catch(() => {});
      if (photoStage === 'collect') void tour('return');
    });
    byId('boss-form').onsubmit = async (event) => {
      event.preventDefault();
      if (photoBusy || !photos.length) return;
      if (photoStage === 'collect') {
        continuing = true;
        boss.close();
        await tour('return');
        continuing = false;
        setStage('choose');
        photoStatus.textContent = '';
        boss.showModal();
        refreshAgents();
        return;
      }
      const agent = agents().find((item) => item.id === chooser.value);
      if (!agent) return;
      photoBusy = true;
      showPhotos();
      photoStatus.textContent = 'Salvando prévias locais…';
      try {
        // This descriptor is a visual stand-in. The images are never passed to a provider.
        const mock = agent.provider === 'claude'
          ? { shirt: '#a36b89', skin: '#eeba94', hair: '#805136', style: 1 }
          : { shirt: '#8a70b9', skin: '#ad765d', hair: '#352338', style: 2 };
        await storage('set', photosKey, { photos, preview: mock });
        chiefPreview = mock;
        boss.close();
      } catch {
        photoStatus.textContent = 'Não foi possível salvar as fotos.';
      } finally {
        photoBusy = false;
        showPhotos();
      }
    };
    deletePhotos.onclick = async () => {
      if (photoBusy) return;
      photoRequest++;
      photoBusy = true;
      showPhotos();
      try {
        await storage('delete', photosKey);
        photos = [];
        chiefPreview = undefined;
        photoStatus.textContent = 'Fotos apagadas.';
      } catch {
        photoStatus.textContent = 'Não foi possível apagar as fotos.';
      } finally {
        photoBusy = false;
        showPhotos();
      }
    };

    function previewHat() {
      sample.clearRect(0, 0, 16, 16);
      paint(sample, 0, 0, draft);
      byId('save-hat').disabled = !draft || !skills.value;
      byId('reject-hat').disabled = !skills.value || (!draft && requestLabel.hidden);
    }

    async function matchHat() {
      const request = ++hatRequest;
      const agent = agents().find((item) => item.skillHash === skills.value);
      draft = undefined;
      requestLabel.hidden = true;
      promptField.value = '';
      previewHat();
      hatStatus.textContent = skills.value ? 'Carregue o descritor para conferir os pixels antes de aprovar.' : 'Aguardando uma skill com conteúdo identificado.';
      try {
        const hash = skills.value;
        const [saved, proposal, decision] = hash ? await Promise.all([
          storage('get', 'office.hat.' + hash),
          storage('get', 'office.hat.request.' + hash),
          storage('get', 'office.hat.decision.' + hash),
        ]) : [];

        if (request !== hatRequest) return;
        if (proposal?.hash === hash && typeof proposal.prompt === 'string') {
          requestLabel.hidden = false;
          promptField.value = proposal.prompt;
          if (decision === 'rejected') hatStatus.textContent = 'Pedido rejeitado. Você pode carregar outra prévia.';
        }
        draft = saved ? descriptor(saved) : (!window.orca ? examples[agent?.hat] : undefined);
        previewHat();
      } catch {
        hatStatus.textContent = 'Não foi possível ler o chapéu salvo.';
      }
    }

    byId('hat-settings').onclick = async () => {
      const choices = new Map();
      for (const agent of agents()) {
        if (/^[a-f0-9]{64}$/.test(agent.skillHash ?? '')) choices.set(agent.skillHash, agent.hat);
      }
      try {
        const requests = await storage('get', 'office.hat.requests');
        if (Array.isArray(requests)) {
          for (const item of requests) {
            if (typeof item?.name === 'string' && /^[a-f0-9]{64}$/.test(item.hash)) {
              choices.set(item.hash, `${item.name} · ${item.hash.slice(0, 7)}`);
            }
          }
        }
      } catch { /* Active agent skills remain available. */ }
      if (hat.open) return;
      renderOptions(skills, [...choices], skills.value);
      hat.showModal();
      void matchHat();
    };
    skills.onchange = () => void matchHat();
    byId('reject-hat').onclick = async () => {
      const hash = skills.value;
      if (!hash) return;
      try {
        await storage('set', 'office.hat.decision.' + hash, 'rejected');
        if (skills.value !== hash) return;
        hatRequest++;
        draft = undefined;
        previewHat();
        hatStatus.textContent = 'Pedido rejeitado.';
      } catch {
        hatStatus.textContent = 'Não foi possível marcar o pedido.';
      }
    };
    byId('close-hat').onclick = () => hat.close();
    byId('hat-file').onchange = async (event) => {
      const input = event.target;
      const file = input.files[0];
      const request = ++hatRequest;
      if (!file) return;
      draft = undefined;
      try {
        if (file.size > 8192) throw new Error('O descritor deve ter até 8 KiB.');
        const parsed = descriptor(JSON.parse(await file.text()));
        if (request !== hatRequest) return;
        draft = parsed;
        hatStatus.textContent = 'Confira a prévia e aprove para usar com esta skill.';
      } catch (error) {
        if (request === hatRequest) hatStatus.textContent = error.message;
      } finally {
        input.value = '';
        if (request === hatRequest) previewHat();
      }
    };
    byId('hat-form').onsubmit = async (event) => {
      event.preventDefault();
      if (!draft || !skills.value) return;
      const hash = skills.value;
      const approved = draft;
      try {
        await storage('set', 'office.hat.' + hash, approved);
        cached.set(hash, approved);
        await storage('set', 'office.hat.decision.' + hash, 'approved');
        if (skills.value === hash) hat.close();
      } catch {
        hatStatus.textContent = 'Não foi possível gravar o chapéu.';
      }
    };

    const officeDialog = byId('office-settings-dialog');
    if (themeStore && officeDialog) {
      const officeBtn = byId('office-settings');
      const officeForm = byId('office-settings-form');
      const nameInput = byId('office-name-input');
      const nameReset = byId('office-name-reset');
      const logoPreview = byId('office-logo-preview');
      const logoInput = byId('office-logo-input');
      const logoReset = byId('office-logo-reset');
      const uiBgInput = byId('office-ui-bg');
      const uiBgHex = byId('office-ui-bg-hex');
      const uiBgReset = byId('office-ui-bg-reset');
      const mapBgInput = byId('office-map-bg');
      const mapBgHex = byId('office-map-bg-hex');
      const mapBgReset = byId('office-map-bg-reset');
      const officeStatus = byId('office-settings-status');
      const officeSave = byId('office-settings-save');
      const officeResetAll = byId('office-settings-reset');
      const officeClose = byId('office-settings-close');
      let officeDraft = {};
      let officeBusy = false;
      let officeSaved = false;
      let logoRequest = 0;

      function syncOfficeFields() {
        nameInput.value = officeDraft.name ?? officeTheme.DEFAULTS.name;
        logoPreview.src = officeDraft.logoDataUrl || officeTheme.DEFAULTS.headerLogo;
        uiBgInput.value = officeDraft.uiBg || officeTheme.DEFAULTS.uiBg;
        uiBgHex.textContent = uiBgInput.value;
        mapBgInput.value = officeDraft.mapBg || officeTheme.DEFAULTS.mapBg;
        mapBgHex.textContent = mapBgInput.value;
        themeStore.preview(officeDraft);
      }

      officeBtn.onclick = () => {
        if (officeDialog.open) return;
        const current = themeStore.get();
        officeDraft = {
          name: current.name,
          logoDataUrl: current.logoDataUrl,
          uiBg: current.uiBg,
          mapBg: current.mapBg,
        };
        officeSaved = false;
        officeStatus.textContent = '';
        logoInput.value = '';
        syncOfficeFields();
        officeDialog.showModal();
        nameInput.focus();
      };
      nameInput.oninput = () => {
        officeDraft.name = nameInput.value;
        themeStore.preview(officeDraft);
      };
      nameReset.onclick = () => {
        officeDraft.name = officeTheme.DEFAULTS.name;
        syncOfficeFields();
      };
      uiBgInput.oninput = () => {
        officeDraft.uiBg = uiBgInput.value;
        uiBgHex.textContent = uiBgInput.value;
        themeStore.preview(officeDraft);
      };
      uiBgReset.onclick = () => {
        officeDraft.uiBg = officeTheme.DEFAULTS.uiBg;
        syncOfficeFields();
      };
      mapBgInput.oninput = () => {
        officeDraft.mapBg = mapBgInput.value;
        mapBgHex.textContent = mapBgInput.value;
        themeStore.preview(officeDraft);
      };
      mapBgReset.onclick = () => {
        officeDraft.mapBg = officeTheme.DEFAULTS.mapBg;
        syncOfficeFields();
      };
      logoReset.onclick = () => {
        logoRequest++;
        officeDraft.logoDataUrl = undefined;
        logoInput.value = '';
        syncOfficeFields();
        officeStatus.textContent = 'Logo restaurado na prévia.';
      };
      logoInput.onchange = async (event) => {
        const input = event.target;
        const file = input.files?.[0];
        if (!file || officeBusy) return;
        const request = ++logoRequest;
        officeStatus.textContent = 'Preparando logo…';
        try {
          const encoded = await officeTheme.encodeLogoFile(file);
          if (request !== logoRequest) return;
          officeDraft.logoDataUrl = encoded;
          syncOfficeFields();
          officeStatus.textContent = 'Logo pronto. Clique em Salvar para manter.';
        } catch (error) {
          if (request === logoRequest) {
            officeStatus.textContent = error?.message || 'Não foi possível carregar a imagem selecionada.';
          }
        } finally {
          input.value = '';
        }
      };
      officeClose.onclick = () => { if (!officeBusy) officeDialog.close(); };
      officeDialog.addEventListener('cancel', (event) => { if (officeBusy) event.preventDefault(); });
      officeDialog.addEventListener('close', () => {
        logoRequest++;
        if (!officeSaved) themeStore.applyCurrent();
      });
      officeForm.onsubmit = async (event) => {
        event.preventDefault();
        if (officeBusy) return;
        officeBusy = true;
        officeSave.disabled = true;
        officeResetAll.disabled = true;
        officeStatus.textContent = 'Salvando…';
        try {
          await themeStore.save({
            name: officeDraft.name,
            logoDataUrl: officeDraft.logoDataUrl,
            uiBg: officeDraft.uiBg,
            mapBg: officeDraft.mapBg,
          });
          officeSaved = true;
          officeDialog.close();
        } catch {
          officeStatus.textContent = 'Não foi possível salvar a personalização.';
        } finally {
          officeBusy = false;
          officeSave.disabled = false;
          officeResetAll.disabled = false;
        }
      };
      officeResetAll.onclick = async () => {
        if (officeBusy) return;
        officeBusy = true;
        officeSave.disabled = true;
        officeResetAll.disabled = true;
        officeStatus.textContent = 'Restaurando padrão…';
        try {
          await themeStore.reset();
          officeSaved = true;
          officeDialog.close();
        } catch {
          officeStatus.textContent = 'Não foi possível restaurar o padrão.';
        } finally {
          officeBusy = false;
          officeSave.disabled = false;
          officeResetAll.disabled = false;
        }
      };
    }

    storage('get', photosKey).then((saved) => { chiefPreview = saved?.preview; }).catch(() => {});
    return {
      refreshAgents,
      async firstVisit() {
        try {
          if (await storage('get', introKey)) return;
          await tour('visit');
          await showBoss('collect');
        } catch {
          // A storage failure leaves the visual settings accessible from the toolbar.
        }
      },
    };
  }

  return { mount, paint, loadHat, hatFor, customHatFor, chiefPreview: () => chiefPreview };
})();
