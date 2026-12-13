// T16b: conta ajudantes (subagentes) e monitores (comandos em segundo plano) ativos de um agente de chat,
// a partir de `orca agent read orca_session_id:<id> --limit 100 --json` (.result.entries). Função pura.
// Fatos verificados em docs/probe-subagentes.md: entradas `tool` só trazem {name,state}; o sinal útil está nas
// mensagens de sistema, que o Orca atualiza no lugar ("Kicked off subagent X" -> "Ran subagent X").

export interface HelperItem { id: string; description: string; startedAt?: number }
export interface HelperResult {
  subagents: HelperItem[]
  monitors: { id: string; description: string }[]
  reliable: boolean
}

const MAX_ITEMS = 8
const MAX_MONITORS = 24 // o usuário quer ver todas as corujas
const MAX_DESC = 80

const KICKED = /^Kicked off subagent ([\s\S]+)$/
const STARTED = /^Started background command "([\s\S]*)"$/
const FINISHED = /^Background command "([\s\S]*)" (?:completed|failed|was stopped|exited)/
const KNOWN_SYSTEM = /^(?:Ran subagent |Kicked off subagent |Started background command |Background command )/

function short(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_DESC ? flat.slice(0, MAX_DESC - 1) + '…' : flat
}

type Entry = { kind?: unknown; role?: unknown; text?: unknown; name?: unknown; state?: unknown }

// provider: só 'claude' expõe o formato esperado. Outros provedores -> reliable:false e listas vazias.
export function extractHelpers(entries: unknown, provider = 'claude', now?: number): HelperResult {
  const empty: HelperResult = { subagents: [], monitors: [], reliable: false }
  if (provider !== 'claude' || !Array.isArray(entries) || entries.length === 0) return empty
  const rows = entries.filter((e): e is Entry => !!e && typeof e === 'object')
  if (!rows.some((e) => e.kind === 'message' || e.kind === 'tool')) return empty

  const subs: HelperItem[] = []
  const mons: { id: string; description: string }[] = []
  const runningTools: { id: string; name: string }[] = []
  let sawKickoff = false

  rows.forEach((e, i) => {
    if (e.kind === 'tool' && e.state === 'running' && typeof e.name === 'string') {
      runningTools.push({ id: `tool:${i}`, name: e.name })
      return
    }
    if (e.kind !== 'message' || e.role !== 'system' || typeof e.text !== 'string') return
    const text = e.text
    let m = KICKED.exec(text)
    if (m) {
      sawKickoff = true
      subs.push({ id: `sub:${i}`, description: short(m[1]!), ...(now !== undefined ? { startedAt: now } : {}) })
      return
    }
    if ((m = STARTED.exec(text))) { mons.push({ id: `mon:${i}`, description: short(m[1]!) }); return }
    if ((m = FINISHED.exec(text))) {
      const at = mons.findIndex((x) => x.description === short(m![1]!))
      if (at >= 0) mons.splice(at, 1)
      return
    }
    // Heurística (não verificada): descrição de Monitor aparece como mensagem de sistema sem prefixo.
    if (!KNOWN_SYSTEM.test(text) && [rows[i - 2], rows[i - 1], rows[i + 1], rows[i + 2]].some((n) => n?.kind === 'tool' && n.name === 'Monitor')) {
      mons.push({ id: `mon:${i}`, description: short(text) })
    }
  })

  // Reserva para state:'running' (já visto em 13/12/2026). Bash em primeiro plano não é comando em segundo plano.
  for (const t of runningTools) {
    if (t.name === 'Agent' || t.name === 'Task') { if (!sawKickoff) subs.push({ id: t.id, description: t.name }) }
    else if (t.name === 'Monitor') mons.push({ id: t.id, description: t.name })
  }
  return { subagents: subs.slice(-MAX_ITEMS), monitors: mons.slice(-MAX_MONITORS), reliable: true }
}
