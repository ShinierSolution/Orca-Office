import type { OfficeSnapshot } from './office-types'

export const SNAPSHOT_BUDGET = 200 * 1024
const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value), 'utf8')

export function limitSnapshot(snapshot: OfficeSnapshot, budget = SNAPSHOT_BUDGET): OfficeSnapshot {
  if (size(snapshot) <= budget) return snapshot
  const compact: OfficeSnapshot = {
    ...snapshot,
    warning: 'O painel está exibindo uma visão reduzida do escritório.',
    rooms: snapshot.rooms.map(({ id, name, open, slot, projectId }) => ({ id, projectId, name: name.slice(0, 48), open, slot })),
    desks: snapshot.desks.map(({ id, roomId, name, terminalCount, hasOpenTabs, main }) => ({ id, roomId, name: name.slice(0, 48), terminalCount, hasOpenTabs, main })),
    agents: snapshot.agents.map(({ id, identity, kind, deskId, provider, customName, state, stateSince, awaiting, screen, hat, skillHash, telemetry }) => ({
      id, identity, kind, deskId, provider, customName, state, stateSince, awaiting, screen, hat, skillHash, skills: [],
      ...(telemetry && { telemetry: {
        toolCount: telemetry.toolCount, errorCount: telemetry.errorCount, lastEventAt: telemetry.lastEventAt,
        currentTask: telemetry.currentTask?.slice(0, 48), recent: [],
      } }),
    })),
    bots: snapshot.bots.map(({ id, name, state, roomId, roomOverride, workspaceId, avatar, paused }) => ({
      id, name: name.slice(0, 48), state,
      ...(roomId !== undefined ? { roomId } : {}), ...(roomOverride !== undefined ? { roomOverride } : {}),
      ...(workspaceId !== undefined ? { workspaceId } : {}), ...(avatar !== undefined ? { avatar: avatar.slice(0, 64) } : {}),
      ...(paused !== undefined ? { paused } : {}),
    })),
  }
  if (size(compact) <= budget) return compact

  const limited: OfficeSnapshot = { ...compact, rooms: [], desks: [], agents: [], bots: [] }
  if (compact.layout && size(compact.layout) > budget / 3) {
    const { layout } = compact
    const prefix = { ...layout, rooms: layout.rooms.slice(0, 2), corridors: layout.corridors.slice(0, 1),
      doors: [...layout.corridors[0].doors, ...layout.exit.doors] }
    let bytes = size(prefix)
    for (let i = 2; i < layout.rooms.length; i++) {
      const room = layout.rooms[i]
      const link = layout.corridors[i - 1]
      bytes += size(room) + size(link) + size(link.doors) + 4
      if (bytes > budget / 3) break
      prefix.rooms.push(room)
      prefix.corridors.push(link)
      prefix.doors.push(...link.doors)
    }
    limited.layout = prefix
  }
  const retainedRooms = limited.layout ? new Set(limited.layout.rooms.map((room) => room.id)) : undefined
  let left = budget - size(limited)
  function add<T>(list: T[], item: T): boolean {
    const bytes = size(item) + Number(list.length > 0)
    if (bytes > left) return false
    left -= bytes
    list.push(item)
    return true
  }
  const activeDesks = new Set(compact.agents.map((agent) => agent.deskId))
  const rooms = new Set<string>()
  const roomsById = new Map(compact.rooms.map((room) => [room.id, room]))
  const byDesk = new Map<string, OfficeSnapshot['agents']>()
  for (const agent of compact.agents) {
    const list = byDesk.get(agent.deskId) ?? []
    list.push(agent)
    byDesk.set(agent.deskId, list)
  }
  const ordered = [...compact.desks].sort((a, b) =>
    Number(activeDesks.has(b.id)) - Number(activeDesks.has(a.id)) || Number(b.hasOpenTabs) - Number(a.hasOpenTabs))
  for (const desk of ordered) {
    const room = roomsById.get(desk.roomId)
    if (!room || (room.open && retainedRooms && !retainedRooms.has(room.id))) continue
    const newRoom = !rooms.has(room.id)
    if (size(desk) + 1 + (newRoom ? size(room) + 1 : 0) > left) continue
    if (newRoom && add(limited.rooms, room)) rooms.add(room.id)
    if (add(limited.desks, desk)) {
      for (const agent of byDesk.get(desk.id) ?? []) add(limited.agents, agent)
    }
  }
  for (const room of compact.rooms) if (!rooms.has(room.id)) add(limited.rooms, room)
  for (const bot of compact.bots) add(limited.bots, bot)
  return limited
}
