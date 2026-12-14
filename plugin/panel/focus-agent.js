'use strict';

function createAgentFocus(request, show, schedule = setTimeout, cancel = clearTimeout) {
  let serial = 0;
  let timer;

  return async function focus(agent) {
    const sequence = ++serial;
    if (timer !== undefined) {
      cancel(timer);
      timer = undefined;
    }
    const name = agent.customName || agent.title || agent.provider;
    function feedback(message, temporary = false) {
      if (serial !== sequence) return;
      show(message);
      if (temporary) timer = schedule(() => {
        if (serial === sequence) show('');
        timer = undefined;
      }, 6500);
    }
    if (!request) {
      feedback(`Selecionado na demonstração · ${name}`, true);
      return;
    }
    show('');
    try {
      const result = await request('office.focus', { agentId: agent.id });
      if (result?.ok === false) feedback('Agente não encontrado (talvez tenha terminado).');
      else if (result?.ok && result.chatFallback) {
        feedback(`Abri a worktree de ${name}. O chat não pode ser focado pela API do Orca (host API 1.10).`, true);
      }
    } catch {
      feedback('O Orca não conseguiu abrir o agente.');
    }
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createAgentFocus;
else globalThis.officeCreateAgentFocus = createAgentFocus;
