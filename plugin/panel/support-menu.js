'use strict';

const officeSupportMenu = {
  create(current, link) {
    const byId = (id) => document.getElementById(id);
    const dialog = byId('support-dialog');
    const form = byId('support-link-form');
    const select = byId('support-project');
    const save = byId('support-save');
    const draft = byId('support-draft');
    const textarea = draft.querySelector('textarea');
    const status = byId('support-status');
    const draftKey = 'office.supportChangeDraft';
    const storage = window.orca?.storage;

    function forward(id) {
      dialog.close();
      byId(id).click();
    }
    byId('support-office').onclick = () => forward('office-settings');
    byId('support-chief').onclick = () => forward('boss-settings');
    byId('support-hat').onclick = () => forward('hat-settings');
    byId('support-change').onclick = async () => {
      form.hidden = true;
      draft.hidden = false;
      status.textContent = '';
      try {
        textarea.value = (storage ? await storage.get(draftKey) : localStorage.getItem(draftKey)) ?? '';
      } catch { /* The visible draft can still be edited. */ }
      textarea.focus();
    };
    byId('support-draft-save').onclick = async () => {
      try {
        if (storage) await storage.set(draftKey, textarea.value);
        else localStorage.setItem(draftKey, textarea.value);
        status.textContent = 'Rascunho salvo neste painel.';
      } catch {
        status.textContent = 'Não foi possível salvar o rascunho.';
      }
    };
    byId('support-link').onclick = () => {
      const snapshot = current();
      const projects = new Map((snapshot?.rooms ?? []).filter((room) => room.id !== '@support')
        .map((room) => [room.id, room.name]));
      if (snapshot?.linkedProject) projects.set(snapshot.linkedProject.id, snapshot.linkedProject.name);
      const ordered = [...projects].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
      select.replaceChildren(...ordered.map(([id, name]) => new Option(name, id)));
      if (snapshot?.linkedProject) select.value = snapshot.linkedProject.id;
      draft.hidden = true;
      form.hidden = false;
      save.disabled = ordered.length === 0;
      status.textContent = ordered.length ? '' : 'Nenhum projeto disponível.';
      if (ordered.length) select.focus();
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!select.value) return;
      save.disabled = true;
      status.textContent = 'Salvando vínculo…';
      try {
        const result = await link(select.value);
        if (result?.ok) {
          form.hidden = true;
          status.textContent = 'Vínculo salvo.';
        } else status.textContent = 'Projeto indisponível. Reabra a lista e tente novamente.';
      } catch {
        status.textContent = 'Não foi possível salvar o vínculo.';
      } finally {
        save.disabled = false;
      }
    };
    return {
      open() {
        if (dialog.open) return;
        form.hidden = true;
        draft.hidden = true;
        status.textContent = '';
        dialog.showModal();
      },
    };
  },
};
