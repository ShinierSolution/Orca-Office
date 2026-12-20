// Regras puras dos bots do Orca no escritório: reconhecer a pasta do bot, resolver a sala do robô
// e validar os overrides manuais. Sem I/O; o worker injeta os dados.
import { homedir } from 'node:os'

export const CHIEF_ROOM = '@chief'
export const SUPPORT_ROOM = '@support'
export const BOT_OVERRIDES_KEY = 'office.botOverrides.v1'
export const MAX_BOT_OVERRIDES = 100
const MAX_ID_LENGTH = 128
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function normalizeProjectId(id: string): string {
  return id.startsWith('repo:') ? id.slice('repo:'.length) : id
}

/** True para `<home>/.orca/bots/<slug>` e qualquer subpasta; a raiz `bots` em si não conta. */
export function isBotFolder(path: string, home: string = homedir()): boolean {
  const root = `${home.replace(/\/+$/, '')}/.orca/bots/`
  return path.startsWith(root) && path.length > root.length
}

export function resolveBotRoom(input: {
  override?: string
  projectId?: string
  rooms: { id: string; open: boolean }[]
  supportProjectId?: string
}): string {
  const { override, projectId, rooms, supportProjectId } = input
  if (override) {
    if (override === CHIEF_ROOM || override === SUPPORT_ROOM) return override
    return rooms.some((room) => room.id === override) ? override : CHIEF_ROOM
  }
  if (!projectId) return CHIEF_ROOM
  const wanted = normalizeProjectId(projectId)
  if (supportProjectId && normalizeProjectId(supportProjectId) === wanted) return SUPPORT_ROOM
  const room = rooms.find((item) => normalizeProjectId(item.id) === wanted)
  return room?.open ? room.id : CHIEF_ROOM
}

export function parseBotOverrides(raw: unknown): Map<string, string> {
  const map = new Map<string, string>()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return map
  for (const [key, value] of Object.entries(raw)) {
    if (map.size >= MAX_BOT_OVERRIDES) break
    if (!key || key.length > MAX_ID_LENGTH || FORBIDDEN_KEYS.has(key)) continue
    if (typeof value !== 'string' || !value || value.length > MAX_ID_LENGTH) continue
    map.set(key, value)
  }
  return map
}

export function serializeBotOverrides(map: Map<string, string>): Record<string, string> {
  return Object.fromEntries(map)
}
