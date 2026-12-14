import { sessionKey } from './cli-agents'

export const AGENT_NAMES_KEY = 'office.agentNames.v1'
export const MAX_AGENT_NAME_LENGTH = 60
export const MAX_AGENT_NAMES = 500

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function isSafeKey(key: string): boolean {
  return key.length > 0 && !FORBIDDEN_KEYS.has(key)
}

/** Normaliza o nome fixo removendo caracteres de controle e limitando o comprimento. */
export function normalizeAgentName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const collapsed = value
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!collapsed) return undefined
  const limited = [...collapsed].slice(0, MAX_AGENT_NAME_LENGTH).join('').trim()
  return limited || undefined
}

/** Calcula a chave canônica persistida para o agente. */
export function agentNameKey(agent: { id: string; identity?: string }): string {
  const raw = agent.identity?.trim() || agent.id.trim()
  return sessionKey(raw)
}

/** Carrega e valida o mapa de nomes fixos a partir do armazenamento do plugin. */
export function loadAgentNames(raw: unknown): Map<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return new Map()
  const entries: [string, string][] = []
  for (const [key, value] of Object.entries(raw)) {
    if (!isSafeKey(key)) continue
    const normalized = normalizeAgentName(value)
    if (normalized) entries.push([key, normalized])
  }
  return new Map(entries.slice(-MAX_AGENT_NAMES))
}

/** Serializa o mapa de nomes fixos em um objeto JSON seguro dentro do limite configurado. */
export function serializeAgentNames(map: ReadonlyMap<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  const entries = [...map.entries()].slice(-MAX_AGENT_NAMES)
  for (const [key, value] of entries) {
    if (!isSafeKey(key)) continue
    const normalized = normalizeAgentName(value)
    if (normalized) out[key] = normalized
  }
  return out
}

/** Resolve o nome fixo do agente priorizando `identity` e mantendo fallback por `id`. */
export function resolveAgentCustomName(
  map: ReadonlyMap<string, string>,
  agent: { id: string; identity?: string },
): string | undefined {
  const identity = agent.identity?.trim()
  if (identity) {
    const byIdentity = map.get(sessionKey(identity)) ?? map.get(identity)
    if (byIdentity) return byIdentity
  }
  const id = agent.id.trim()
  if (!id) return undefined
  return map.get(sessionKey(id)) ?? map.get(id)
}

/** Aplica ou remove o nome fixo no mapa, limpando alias antigo e respeitando o limite FIFO. */
export function applyAgentName(
  map: Map<string, string>,
  input: { agentId: string; identity?: string; name: string | null },
): { key: string; customName?: string; changed: boolean } {
  const rawId = input.agentId.trim()
  const rawIdentity = input.identity?.trim()
  const canonical = sessionKey(rawIdentity || rawId)
  const alias = sessionKey(rawId)
  if (!isSafeKey(canonical)) return { key: canonical, changed: false }

  const customName = normalizeAgentName(input.name)
  const previous = map.get(canonical)
  const hadAlias = isSafeKey(alias) && alias !== canonical && map.has(alias)

  if (customName) {
    if (isSafeKey(alias) && alias !== canonical) map.delete(alias)
    map.delete(canonical)
    map.set(canonical, customName)
    while (map.size > MAX_AGENT_NAMES) {
      const oldest = map.keys().next().value
      if (oldest === undefined) break
      map.delete(oldest)
    }
    return { key: canonical, customName, changed: previous !== customName || hadAlias }
  }

  const deletedCanonical = map.delete(canonical)
  const deletedAlias = isSafeKey(alias) && alias !== canonical ? map.delete(alias) : false
  return { key: canonical, changed: deletedCanonical || deletedAlias }
}
