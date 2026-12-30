import officeLayout, { type CompanyLayout } from '../panel/layout.js'
import { createHash } from 'node:crypto'
import type { OrcaWorkerApi } from 'orca/worker'
import { homedir } from 'node:os'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { OfficeAgent, OfficeBot, OfficeRoom, OfficeSnapshot, ScreenMode } from './office-types'
import './protocol'
import { createAgentTelemetry } from './agent-telemetry'
import { createPopoutServer, resolvePanelDir } from './popout-server'
import { scanSkillHats, type HatRequest } from './skill-hats'
import { limitSnapshot } from './snapshot-limit'
import { stabilize, type StableAgent } from './agent-stability'
import { archivedIndex, listArchivedWorktrees, orcaJSON } from './orca-cli'
import { projectIcons } from './project-icons'
import { AGENT_LIMIT, cachedCliAgents, listCliAgents, sessionKey, supplementalAgents } from './cli-agents'
import { selectSupportProject, type SupportProject } from './support-project'
import { workspaceFiles, type WorkspaceRoot } from './workspace-files'
import { createDebugProbe } from './debug-probe'
import { createAwaitingPoller } from './awaiting-poller'
import { createHelperPoller, HELPER_SESSIONS_PER_CYCLE } from './helper-poller'
import { readBotLinks } from './bot-link'
import { botIconFor } from './bot-icons'
import {
  BOT_OVERRIDES_KEY, CHIEF_ROOM, SUPPORT_ROOM, isBotFolder, parseBotOverrides, resolveBotRoom, serializeBotOverrides,
} from './bots'
import {
  AGENT_NAMES_KEY,
  applyAgentName,
  loadAgentNames,
  resolveAgentCustomName,
  serializeAgentNames,
} from './agent-names'

const ROOM_SLOTS = 'office.roomSlots'
const COMPANY_LAYOUT = 'office.companyLayout.v1'
const SUPPORT_PROJECT = 'supportProjectId'
const COALESCE_MS = 150
const POLL_MS = 5_000
const NO_BOTS: OfficeBot[] = []

interface Activity {
  screenAt: number
  screen: ScreenMode
  tool?: string
  callId?: string
  skills: string[]
  skillHash?: string
}

export function screenFor(tool: string, input: unknown): ScreenMode {
  const details = JSON.stringify(input ?? '')?.slice(0, 2000) ?? ''
  const name = tool.toLowerCase()
  if (/sheet|spreadsheet|xlsx|csv/.test(name) || /\.(xlsx?|csv|ods)\b/i.test(details)) return 'sheet'
  if (/web|fetch|browser/.test(name)) return 'browser'
  if (/docs?|document/.test(name) || /\.(md|docx?|pdf|txt)\b/i.test(details)) return 'docs'
  if (/edit|write|patch|read/.test(name)) return 'code'
  if (/bash|shell|terminal|exec_command/.test(name)) return 'terminal'
  return 'off'
}

function telemetryId(event: unknown): string | undefined {
  if (!event || typeof event !== 'object') return
  const { terminalId, sessionId, agentId } = event as Record<string, unknown>
  return [terminalId, sessionId, agentId].find((id): id is string => typeof id === 'string' && !!id)
}

export function hookFields<K extends string>(event: unknown, field: K): event is { terminalId: string } & Record<K, string> {
  if (!event || typeof event !== 'object') return false
  const payload = event as Record<string, unknown>
  return typeof payload.terminalId === 'string' && payload.terminalId.length > 0 && typeof payload[field] === 'string'
}

export function promptSkills(prompt: string, installed: ReadonlyMap<string, string>): string[] {
  const skills = new Set<string>()
  for (const match of prompt.matchAll(/(?:^|\s)[$/]([\w][\w-]{0,79})(?=$|[\s,;:!?\)\]\}])/g)) {
    const name = installed.get(match[1].toLowerCase())
    if (name) skills.add(name)
  }
  return [...skills].slice(-12)
}

function short(value: string): string {
  return value.slice(0, 80)
}

function skillPath(value: unknown): string | undefined {
  if (typeof value === 'string') return /(?:^|[\\/])([\w-]{1,80})[\\/]SKILL\.md\b/i.exec(value)?.[1]
  if (value && typeof value === 'object') {
    for (const [key, part] of Object.entries(value)) {
      if (!/^(path|file_path|file|command|cmd|input)$/i.test(key)) continue
      const skill = skillPath(part)
      if (skill) return skill
    }
  }
}

// T16b: histórico do chat (subagentes e comandos em segundo plano). Máx. 100 entradas (~50 KB), buffer 8 MiB.
export function readChatHistory(session: string): Promise<unknown> {
  return orcaJSON(['agent', 'read', `orca_session_id:${session}`, '--limit', '100'], 5000, 8 * 1024 * 1024)
}

async function listBots(): Promise<OfficeBot[] | undefined> {
  try {
    const result = await orcaJSON(['bot', 'list'], 3500, 512_000) as { bots?: Record<string, unknown>[] }
    return (Array.isArray(result?.bots) ? result.bots : []).flatMap((bot) => {
      const id = bot.id ?? bot.botId
      if (typeof id !== 'string') return []
      const name = typeof bot.name === 'string' ? bot.name : id
      const status = bot.state ?? bot.status
      const state: OfficeBot['state'] = status === 'asking' || status === 'waiting' ? 'asking'
        : status === 'working' || status === 'running' || status === 'busy' ? 'working' : 'idle'
      const targetDeskId = bot.targetDeskId ?? bot.workspaceId
      return [{ id, name: short(name), state, ...(typeof targetDeskId === 'string' ? { targetDeskId } : {}),
        ...(typeof bot.paused === 'boolean' ? { paused: bot.paused } : {}) }]
    })
  } catch {
    return undefined
  }
}

export interface BotMeta { id: string; folder: string; avatar?: string }
export interface BotDeps {
  home: string
  list: () => Promise<OfficeBot[] | undefined>
  links: () => Promise<Map<string, string> | undefined>
  metas: () => Promise<BotMeta[]>
}

// Lê ~/.orca/bots/<slug>/bot.json (pequenos arquivos do Orca): id, pasta e referência do avatar.
async function readBotMetas(home: string): Promise<BotMeta[]> {
  try {
    const root = join(home, '.orca', 'bots')
    const folders = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory()).slice(0, 100)
    const metas = await Promise.all(folders.map(async (folder): Promise<BotMeta[]> => {
      try {
        const bot = JSON.parse(await readFile(join(root, folder.name, 'bot.json'), 'utf8')) as { id?: unknown; avatar?: unknown }
        return typeof bot.id === 'string'
          ? [{ id: bot.id, folder: folder.name, ...(typeof bot.avatar === 'string' ? { avatar: bot.avatar } : {}) }] : []
      } catch {
        return []
      }
    }))
    return metas.flat()
  } catch {
    return []
  }
}

const defaultBotDeps = (): BotDeps => ({
  home: homedir(), list: listBots, links: () => readBotLinks(), metas: () => readBotMetas(homedir()),
})

let stop: (() => Promise<void> | void) | undefined

export default function activate(orca: OrcaWorkerApi): void {
  activateOffice(orca, listArchivedWorktrees, projectIcons(), listCliAgents, readChatHistory)
}

export function activateOffice(
  orca: OrcaWorkerApi,
  listArchived: typeof listArchivedWorktrees,
  icons = projectIcons(async () => ({ projects: [] })),
  readAgents: () => Promise<unknown> = async () => ({ agents: [] }),
  readHistory: (session: string) => Promise<unknown> = async () => ({ entries: [] }),
  botDeps: BotDeps = defaultBotDeps(),
): void {
  let active = true
  // Serializa os processos do CLI também quando uma atualização chega no meio do ciclo.
  let historyQueue = Promise.resolve()
  function queuedHistory(session: string) {
    const result = historyQueue.then(() => readHistory(session))
    historyQueue = result.then(() => {}, () => {})
    return result
  }
  const helperPoller = createHelperPoller({
    read: queuedHistory,
    log: (message) => orca.log(message),
    onChange: () => { if (active) schedule() },
  })
  const awaitingPoller = createAwaitingPoller({
    async read(session) {
      await helperPoller.idle()
      const result = await queuedHistory(session) as { entries?: unknown }
      if (Array.isArray(result?.entries)) helperPoller.observe(session, result.entries)
      return result
    },
    log: message => orca.log(message),
    onChange: () => { if (active) schedule() },
  })
  const probe = createDebugProbe(orca.storage)
  const observedTitles = new Map<string, string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let inFlight: Promise<OfficeSnapshot> | undefined
  let pending = false
  let pollingBots = false
  let rawBots = NO_BOTS
  let botLinks: Map<string, string> | undefined
  let botMetas: BotMeta[] = []
  let botOverrides = new Map<string, string>()
  let focusedDeskId: string | undefined
  const unavailable = new Set<NonNullable<OfficeSnapshot['unavailable']>[number]>()
  function integration(name: NonNullable<OfficeSnapshot['unavailable']>[number], ready: boolean) {
    if (ready) {
      if (unavailable.delete(name)) orca.log(`Integração local recuperada: ${name}.`)
    } else if (!unavailable.has(name)) {
      unavailable.add(name)
      orca.log(`Integração local indisponível: ${name}.`)
    }
  }
  let hatRequests: HatRequest[] = []
  let installedSkills = new Map<string, string>()
  let stabilityTimer: ReturnType<typeof setTimeout> | undefined
  const stableAgents = new Map<string, StableAgent>()
  let scanningHats = false
  let current: OfficeSnapshot | undefined
  let focusIds = new Map<string, string>()
  const telemetry = createAgentTelemetry()
  const activity = new Map<string, Activity>()
  const slots = new Map<string, number>()
  let isArchived = archivedIndex([])
  const archivesReady = listArchived().then((index) => {
    isArchived = index
    integration('archives', true)
  }).catch(() => integration('archives', false))
  let slotsLoaded = false
  let slotsDirty = false
  let companyLayout: CompanyLayout | undefined
  let layoutDirty = false
  let supportProjectId: string | undefined
  let supportDirty = false
  let supportWrites = Promise.resolve()
  const agentNames = new Map<string, string>()
  const agentNameEdits = new Map<string, string | null>()
  let agentNamesDirty = false
  let agentNamesVersion = 0
  let agentNamesWrites = Promise.resolve()
  let knownProjects: SupportProject[] = []
  let workspaceRoots = new Map<string, WorkspaceRoot>()
  const files = workspaceFiles((id) => workspaceRoots.get(id),
    async (workspaceId, path) => (await orca.host.call('editor.open', { workspaceId, path })).opened)

  function saveSupport(projectId: string | undefined) {
    supportProjectId = projectId
    supportDirty = true
    supportWrites = supportWrites.catch(() => {}).then(async () => {
      if (supportProjectId !== projectId) return
      if (projectId) await orca.storage.set(SUPPORT_PROJECT, projectId)
      else await orca.storage.delete(SUPPORT_PROJECT)
      if (supportProjectId === projectId) supportDirty = false
    })
    return supportWrites
  }

  function saveAgentNames() {
    const version = ++agentNamesVersion
    agentNamesDirty = true
    const payload = agentNames.size ? serializeAgentNames(agentNames) : undefined
    agentNamesWrites = agentNamesWrites.catch(() => {}).then(async () => {
      if (agentNamesVersion !== version) return
      if (payload) await orca.storage.set(AGENT_NAMES_KEY, payload)
      else await orca.storage.delete(AGENT_NAMES_KEY)
      if (agentNamesVersion === version) agentNamesDirty = false
    })
    return agentNamesWrites
  }
  let agentLimitWarning = false
  const getCliAgents = cachedCliAgents(readAgents, (message) => orca.log(message))

  async function loadSlots(): Promise<void> {
    if (slotsLoaded) return
    try {
      const [value, geometry, support, savedNames, savedOverrides] = await Promise.all([
        orca.storage.get(ROOM_SLOTS), orca.storage.get(COMPANY_LAYOUT), orca.storage.get(SUPPORT_PROJECT),
        orca.storage.get(AGENT_NAMES_KEY), orca.storage.get(BOT_OVERRIDES_KEY),
      ])
      botOverrides = parseBotOverrides(savedOverrides)
      if (typeof support === 'string') supportProjectId = support
      const loadedNames = loadAgentNames(savedNames)
      for (const [key, edit] of agentNameEdits) {
        if (edit === null) loadedNames.delete(key)
        else {
          loadedNames.delete(key)
          loadedNames.set(key, edit)
        }
      }
      agentNames.clear()
      for (const [key, customName] of loadedNames) agentNames.set(key, customName)
      if (agentNameEdits.size) agentNamesDirty = true
      agentNameEdits.clear()
      if (Array.isArray(value)) {
        for (const entry of value) {
          if (Array.isArray(entry) && typeof entry[0] === 'string' && Number.isSafeInteger(entry[1]) && entry[1] !== 0) {
            slots.set(entry[0], Number(entry[1]))
          }
        }
      }
      if (geometry && typeof geometry === 'object' && !Array.isArray(geometry) &&
          geometry.version === 1 && Array.isArray(geometry.rooms) && Array.isArray(geometry.corridors) &&
          geometry.rooms.every((item) => item && typeof item === 'object' && !Array.isArray(item) &&
            typeof item.id === 'string' && ['x', 'y', 'w', 'h', 'slot'].every((key) => Number.isSafeInteger(item[key]))) &&
          geometry.corridors.every((item) => item && typeof item === 'object' && !Array.isArray(item) &&
            typeof item.from === 'string' && typeof item.to === 'string' && Array.isArray(item.doors) &&
            item.doors.every((door) => door && typeof door === 'object' && !Array.isArray(door) && typeof door.side === 'string'))) {
        companyLayout = geometry as unknown as CompanyLayout
      }
      slotsLoaded = true
    } catch {
      orca.log('Posições indisponíveis. A próxima atualização tentará carregar novamente.')
    }
  }

  async function scan(): Promise<OfficeSnapshot> {
    const [projectResult, workspaceResult, cliResult] = await Promise.allSettled([
      orca.host.call('project.list'),
      orca.host.call('workspace.list', { includeStatus: true }),
      getCliAgents(),
      loadSlots(),
      archivesReady,
    ])
    const at = Date.now()
    if (projectResult.status === 'rejected' || workspaceResult.status === 'rejected') {
      orca.log('Projetos ou worktrees indisponíveis. A atualização será retomada no próximo scan.')
      return current ?? { rev: 0, at, rooms: [], desks: [], agents: [], bots: [],
        warning: 'O Orca ainda não conseguiu listar projetos e worktrees.' }
    }
    const botIds = new Set<string>()
    const projects = projectResult.value.projects.filter((project) => {
      const isBot = isBotFolder(String(project.path), botDeps.home)
      if (isBot) botIds.add(project.id)
      return !isBot
    })
    knownProjects = projects.map(({ id, name }) => ({ id, name }))
    if (!knownProjects.some(({ id }) => id === supportProjectId || `repo:${id}` === supportProjectId)) {
      knownProjects = await Promise.all(knownProjects.map(async (project) => ({
        ...project, name: (await icons.get(project.id)).displayName ?? project.name,
      })))
    }
    const linkedProject = selectSupportProject(knownProjects, supportProjectId)
    if (slotsLoaded && (linkedProject?.id !== supportProjectId || supportDirty)) {
      try {
        await saveSupport(linkedProject?.id)
      } catch {
        orca.log('O vínculo do Suporte será salvo novamente no próximo scan.')
      }
    }
    if (slotsLoaded && agentNamesDirty) {
      try {
        await saveAgentNames()
      } catch {
        orca.log('Os nomes fixos dos agentes serão salvos novamente no próximo scan.')
      }
    }
    const botWorkspaces = new Map<string, string>()
    const workspaces = workspaceResult.value.workspaces.filter((workspace) => {
      if (!isBotFolder(String(workspace.path), botDeps.home)) return true
      botWorkspaces.set(String(workspace.path).replace(/\/+$/, ''), workspace.id)
      botIds.add(workspace.id)
      if (workspace.projectId) botIds.add(workspace.projectId)
      return false
    }).filter((workspace) =>
      !isArchived(workspace) && !('archived' in workspace && workspace.archived === true) &&
      !('isArchived' in workspace && workspace.isArchived === true) && String(workspace.status?.state) !== 'archived')
    workspaceRoots = new Map(workspaces.map((workspace) => [workspace.id, { path: workspace.path, hostId: workspace.hostId }]))
    const rooms = new Map<string, OfficeRoom>(projects.map((project) => [
      project.id, { id: project.id, name: short(project.name), open: false },
    ]))
    const desks: OfficeSnapshot['desks'] = []
    const agents: OfficeAgent[] = []
    const terminalsByAgent = new Map<string, string>()
    const listedTerminals = new Set<string>()
    let retryAt = Infinity
    // Limit concurrent RPCs for installations with many archived worktrees.
    for (let offset = 0; offset < workspaces.length; offset += 8) {
      const results = await Promise.all(workspaces.slice(offset, offset + 8).map(async (workspace) => {
        const result = await Promise.allSettled([
          orca.host.call('terminal.list', { workspaceId: workspace.id }),
          orca.host.call('agents.list', { workspaceId: workspace.id }),
        ])
        return { workspace, terminals: result[0], people: result[1] }
      }))
      for (const { workspace, terminals, people } of results) {
        const roomId = workspace.projectId ?? workspace.id
        const room = rooms.get(roomId) ?? { id: roomId, name: short(workspace.project ?? workspace.name), open: false }
        rooms.set(roomId, room)
        const panes = terminals.status === 'fulfilled' ? terminals.value.terminals : []
        const runtimeAgents = people.status === 'fulfilled' ? people.value.agents : []
        const agentTerminals = new Set(runtimeAgents.flatMap((agent) => agent.terminalId ? [agent.terminalId] : []))
        const tabCount = Math.max(panes.length, workspace.status?.terminalCount ?? 0)
        const knownAgentPanes = panes.filter((pane) => agentTerminals.has(pane.id)).length
        const unknownPanes = Math.max(0, tabCount - panes.length)
        const terminalCount = Math.max(0, panes.length - knownAgentPanes + unknownPanes
          - Math.min(unknownPanes, agentTerminals.size - knownAgentPanes))
        const hasOpenTabs = tabCount > 0 || runtimeAgents.length > 0
        room.open ||= hasOpenTabs
        desks.push({ id: workspace.id, roomId, name: short(workspace.name), ...(workspace.branch ? { branch: short(workspace.branch) } : {}),
          terminalCount, hasOpenTabs, tabCount: Math.max(tabCount, runtimeAgents.length),
          ...(isArchived.isMain?.(workspace) ? { main: true as const } : {}) })
        for (const pane of panes) listedTerminals.add(pane.id)
        for (const agent of runtimeAgents) {
          const id = agent.terminalId ?? agent.sessionId
          if (!id) continue
          if (agent.terminalId) {
            listedTerminals.add(agent.terminalId)
            terminalsByAgent.set(id, agent.terminalId)
          }
          const details = activity.get(id)
          const title = agent.title?.trim() || observedTitles.get(id) || agent.task?.title?.trim()
          const skillName = details?.skills.at(-1)
          const hashes = new Set(hatRequests.filter((row) => row.name.toLowerCase() === skillName?.toLowerCase()).map((row) => row.hash))
          const skillHash = hashes.size === 1 ? hashes.values().next().value : details?.skillHash
          const disposition = stabilize(stableAgents.get(id), { state: agent.state, since: agent.stateStartedAt }, at)
          stableAgents.set(id, disposition.stable)
          retryAt = Math.min(retryAt, disposition.retryAt ?? Infinity)
          agents.push({
            id, kind: agent.terminalId ? 'terminal' : 'chat', ...(agent.sessionId ? { identity: agent.sessionId } : {}),
            deskId: workspace.id, provider: short(agent.agent ?? 'agent'), state: disposition.stable.state,
            stateSince: disposition.stable.since, ...(title ? { title: short(title) } : {}),
            screen: details?.screen ?? (agent.state === 'working' ? 'terminal' : 'off'),
            ...(details ? { screenAt: details.screenAt } : {}),
            ...(details?.tool ? { tool: details.tool } : {}),
            skills: details?.skills ?? [], hat: details?.skills.at(-1) ?? 'none',
            ...(skillHash ? { skillHash } : {}),
          })
        }
      }
    }

    const deskById = new Map(desks.map((desk) => [desk.id, desk]))
    const cli = cliResult.status === 'fulfilled' ? cliResult.value : { agents: [], truncated: false }
    // O CLI identifica a worktree por "repo::caminho"; a Host API usa outros ids (ex.: identity:wt2:…).
    // Casa pelo caminho para que chats de worktrees com id de identidade também ganhem ator e cama.
    const deskByPath = new Map(workspaces.map((workspace) => [String(workspace.path).replace(/\/+$/, ''), workspace.id]))
    const cliAgents = cli.agents.map((agent) => {
      if (deskById.has(agent.deskId)) return agent
      const path = agent.deskId.includes('::') ? agent.deskId.slice(agent.deskId.indexOf('::') + 2).replace(/\/+$/, '') : ''
      const deskId = deskByPath.get(path)
      return deskId ? { ...agent, deskId } : agent
    })
    const { additions, matches, capped } = supplementalAgents(cliAgents, agents, new Set(deskById.keys()))
    const counts = new Map<string, number>()
    const visibleAgents = agents.map((agent) => {
      if (agent.title?.trim()) return agent
      const ids = [agent.id, agent.identity].filter((id): id is string => Boolean(id)).map(sessionKey)
      const direct = cliAgents.find((entry) => entry.deskId === agent.deskId && ids.includes(entry.id) && entry.title?.trim())
      const title = matches.get(agent.id)?.title?.trim() || direct?.title?.trim()
      if (title) return { ...agent, title }
      return agent.kind === 'chat' ? { ...agent, title: 'Chat sem título' } : agent
    }).filter((agent) => {
      const count = counts.get(agent.deskId) ?? 0
      counts.set(agent.deskId, count + 1)
      return count < AGENT_LIMIT
    })
    for (const agent of additions) {
      const desk = deskById.get(agent.deskId)!
      if (agent.kind === 'chat' || (agent.state !== 'done' && agent.state !== 'idle')) {
        desk.hasOpenTabs = true
        const room = rooms.get(desk.roomId)
        if (room) room.open = true
      }
      const disposition = stabilize(stableAgents.get(agent.id), { state: agent.state, since: agent.since }, at)
      stableAgents.set(agent.id, disposition.stable)
      retryAt = Math.min(retryAt, disposition.retryAt ?? Infinity)
      visibleAgents.push({
        id: agent.id, identity: agent.id, kind: agent.kind, deskId: agent.deskId, provider: agent.provider,
        title: agent.title?.trim() || 'Chat sem título',
        state: disposition.stable.state, stateSince: disposition.stable.since,
        screen: agent.state === 'working' ? 'terminal' : 'off', skills: [], hat: 'none',
      })
    }
    if (capped && !agentLimitWarning) orca.log(`O escritório mostra até ${AGENT_LIMIT} agentes por worktree.`)
    agentLimitWarning = capped

    if (linkedProject) {
      rooms.delete(linkedProject.id)
      rooms.set(officeLayout.SUPPORT, { id: officeLayout.SUPPORT, projectId: linkedProject.id, name: 'Suporte', open: true })
      for (const desk of desks) if (desk.roomId === linkedProject.id) desk.roomId = officeLayout.SUPPORT
    }

    for (const id of botIds) if (slots.delete(id)) slotsDirty = true
    let nextOrder = Math.max(0, ...[...slots.values()].map((value) => Math.abs(value) * 2 - (value < 0 ? 1 : 0)))
    for (const room of rooms.values()) {
      if (slotsLoaded && room.open && room.id !== officeLayout.SUPPORT && !slots.has(room.id)) {
        nextOrder++
        slots.set(room.id, Math.ceil(nextOrder / 2) * (nextOrder % 2 ? -1 : 1))
        slotsDirty = true
      }
      const slot = slots.get(room.id)
      if (slot !== undefined) room.slot = slot
    }
    if (slotsDirty) {
      try {
        await orca.storage.set(ROOM_SLOTS, [...slots])
        slotsDirty = false
      } catch {
        orca.log('Posições mantidas em memória. A próxima atualização tentará gravar novamente.')
      }
    }
    if (slotsLoaded) {
      const deskUnits = officeLayout.tableUnits(desks, visibleAgents)
      const layoutInputs = [...rooms.values()].filter((room) => room.slot !== undefined).map((room) => ({
        id: room.id,
        mesas: deskUnits.get(room.id) ?? 1,
        // Legacy T5 slots carry opening order, not coordinates.
        ordemDeAbertura: Math.abs(room.slot!) * 2 - Number(room.slot! < 0),
      }))
      const nextLayout = officeLayout.plan(layoutInputs, companyLayout, {
        ignoredRoomIds: [...botIds], linkedProjectId: linkedProject?.id, supportTables: linkedProject ? Math.max(1, deskUnits.get(officeLayout.SUPPORT) ?? 0) : undefined,
      })
      if (JSON.stringify(nextLayout) !== JSON.stringify(companyLayout)) {
        companyLayout = nextLayout
        layoutDirty = true
      }
      if (layoutDirty) {
        try {
          await orca.storage.set(COMPANY_LAYOUT, JSON.parse(JSON.stringify(companyLayout)))
          layoutDirty = false
        } catch {
          orca.log('Planta mantida em memória. O próximo scan tentará salvá-la novamente.')
        }
      }
    }
    clearTimeout(stabilityTimer)
    if (active && Number.isFinite(retryAt)) {
      stabilityTimer = setTimeout(schedule, Math.max(0, retryAt - Date.now()))
      stabilityTimer.unref?.()
    }
    // O histórico só é lido pelo orca_session_id do CLI; o sessionId da Host API é o id do provedor.
    // Usa o pareamento já feito com a lista do CLI; agentes vindos só do CLI já têm esse id.
    const helperRows = visibleAgents.map(agent => {
      const identity = sessionKey(agent.identity ?? agent.id)
      let match = matches.get(agent.id) ?? cliAgents.find(a => a.kind === agent.kind &&
        a.deskId === agent.deskId && (a.id === identity || a.id === agent.id))
      if (!match && agent.kind === 'terminal') {
        const sameGroup = (a: { kind?: string; deskId: string; provider: string }) =>
          a.kind === 'terminal' && a.deskId === agent.deskId && a.provider.toLowerCase() === agent.provider.toLowerCase()
        const possible = cliAgents.filter(sameGroup)
        if (possible.length === 1 && visibleAgents.filter(sameGroup).length === 1) match = possible[0]
      }
      return { id: agent.id, session: match?.id ?? identity, kind: agent.kind, provider: agent.provider,
        state: agent.state, stateSince: agent.stateSince, updatedAt: match?.updatedAt ?? agent.screenAt }
    })
    const used = helperPoller.update(helperRows)
    awaitingPoller.update(helperRows, HELPER_SESSIONS_PER_CYCLE - used)
    visibleAgents.forEach((agent, index) => {
      const row = helperRows[index]!
      const stats = telemetry.snapshotFor([agent.id, agent.identity, row.session])
      if (stats) agent.telemetry = stats
      agent.helpers = helperPoller.get(row)
      const awaiting = awaitingPoller.get(row)
      if (awaiting) agent.awaiting = awaiting
      const customName = resolveAgentCustomName(agentNames, agent)
      if (customName) agent.customName = customName
    })
    const activeAgents = new Set(visibleAgents.map((agent) => agent.id))
    for (const id of stableAgents.keys()) if (!activeAgents.has(id)) stableAgents.delete(id)
    focusIds = terminalsByAgent
    for (const id of activity.keys()) {
      if (!listedTerminals.has(id)) activity.delete(id)
    }
    const roomChoices = [...rooms.values()].map(({ id, open }) => ({ id, open }))
    const bots: OfficeBot[] = rawBots.map((bot) => {
      const override = botOverrides.get(bot.id)
      const folder = botMetas.find((meta) => meta.id === bot.id)
      const workspaceId = folder ? botWorkspaces.get(join(botDeps.home, '.orca', 'bots', folder.folder)) : undefined
      const roomId = resolveBotRoom({
        ...(override ? { override } : {}), ...(botLinks?.get(bot.id) ? { projectId: botLinks.get(bot.id)! } : {}),
        rooms: roomChoices, ...(linkedProject ? { supportProjectId: linkedProject.id } : {}),
      })
      return {
        ...bot, roomId, ...(override && roomId === override ? { roomOverride: true } : {}),
        ...(workspaceId ? { workspaceId } : {}), ...(folder?.avatar ? { avatar: folder.avatar } : {}),
      }
    })
    const next = limitSnapshot({ ...(companyLayout ? { layout: companyLayout } : {}), ...(linkedProject ? { linkedProject } : {}), rooms: [...rooms.values()], desks, agents: visibleAgents, bots,
      ...(cli.truncated ? { warning: 'A lista de agentes do Orca está parcial.' } : {}),
      ...(focusedDeskId ? { focusedDeskId } : {}),
      ...(unavailable.size ? { unavailable: [...unavailable].sort() } : {}), rev: (current?.rev ?? 0) + 1, at })
    const stableJSON = ({ rev: _rev, at: _at, ...state }: OfficeSnapshot) => JSON.stringify(state)
    return current && stableJSON(next) === stableJSON(current) ? current : next
  }

  function refresh(): Promise<OfficeSnapshot> {
    if (inFlight) return inFlight
    inFlight = scan().then((next) => {
      if (active && next !== current) {
        current = next
        orca.panels.post('office.state', next)
        popout.broadcast('office.state', next)
      }
      return next
    }).finally(() => {
      inFlight = undefined
      if (pending) {
        pending = false
        schedule()
      }
    })
    return inFlight
  }

  function schedule(): void {
    if (!active || timer) return
    timer = setTimeout(() => {
      timer = undefined
      if (inFlight) {
        pending = true
        return
      }
      void refresh().catch((error) => orca.log(`Falha ao atualizar o escritório: ${String(error)}`))
    }, COALESCE_MS)
    timer.unref?.()
  }

  const rpcHandlers = new Map<string, (input: unknown) => unknown>()
  const handleRpc: typeof orca.panels.handle = ((name: string, handler: (input: unknown, ctx: unknown) => unknown) => {
    rpcHandlers.set(name, (input) => handler(input, undefined))
    return orca.panels.handle(name as never, handler as never)
  }) as typeof orca.panels.handle

  const popout = createPopoutServer({
    panelDir: resolvePanelDir(),
    getLastState: () => current,
    storage: orca.storage,
    handleRequest: async (name, input) => {
      const fn = rpcHandlers.get(name)
      if (!fn) throw Object.assign(new Error('unknown_method'), { code: 'unknown_method', status: 404 })
      return await fn(input)
    },
  })

  orca.panels.handle('office.popout', async (input) => {
    const result = await popout.open({
      maximize: input?.maximize === true,
      launch: input?.launch !== false,
    })
    if (!result.ok) orca.log(`Falha ao destacar janela: ${result.error ?? 'desconhecido'}`)
    return result
  })
  handleRpc('office.snapshot', () => refresh())
  handleRpc('office.debug', (input) => probe.read(input?.clear === true))
  handleRpc('office.debug.enable', (input) => probe.enable(input?.on))
  handleRpc('office.projectIcon', (input) => icons.get(input?.projectId))
  handleRpc('office.fs.list', async (input) => {
    if (!current) await refresh().catch(() => undefined)
    return files.list(input?.deskId, input?.path, input?.showHidden === true)
  })
  handleRpc('office.file.open', async (input) => {
    if (!current) await refresh().catch(() => undefined)
    return files.open(input?.deskId, input?.path)
  })
  handleRpc('office.supportLink', async (input) => {
    if (!input || typeof input.projectId !== 'string') return { ok: false }
    if (!current) await refresh()
    if (!knownProjects.some((project) => project.id === input.projectId)) return { ok: false }
    await saveSupport(input.projectId)
    if (inFlight) await inFlight
    await refresh()
    return { ok: true }
  })
  handleRpc('office.agentName.set', async (input) => {
    if (!input || typeof input !== 'object' || typeof input.agentId !== 'string' ||
        !input.agentId.trim() || (input.name !== null && typeof input.name !== 'string') ||
        (input.identity !== undefined && typeof input.identity !== 'string')) {
      return { ok: false }
    }
    await loadSlots()
    const rawId = input.agentId.trim()
    const inputIdentity = input.identity?.trim()
    const matched = current?.agents.find((candidate) =>
      candidate.id === rawId || candidate.identity === rawId ||
      (inputIdentity && (candidate.identity === inputIdentity || candidate.id === inputIdentity)))
    const identity = inputIdentity || matched?.identity
    const { key, customName } = applyAgentName(agentNames, { agentId: rawId, identity, name: input.name })
    if (!slotsLoaded) {
      const alias = sessionKey(rawId)
      if (alias !== key) agentNameEdits.set(alias, null)
      agentNameEdits.set(key, customName ?? null)
    }
    if (slotsLoaded) {
      try {
        await saveAgentNames()
      } catch {
        orca.log('Nome do agente mantido em memória. O próximo scan tentará salvar novamente.')
      }
    } else {
      agentNamesDirty = true
    }
    if (inFlight) await inFlight.catch(() => undefined)
    await refresh().catch(() => undefined)
    return { ok: true, key, ...(customName ? { customName } : {}) }
  })
  handleRpc('office.botIcon', (input) => {
    const meta = typeof input?.botId === 'string' ? botMetas.find((item) => item.id === input.botId) : undefined
    return botIconFor(meta?.avatar)
  })
  handleRpc('office.botOverride.set', async (input) => {
    if (!input || typeof input !== 'object' || typeof input.botId !== 'string' ||
        (input.roomId !== null && typeof input.roomId !== 'string')) return { ok: false }
    await loadSlots()
    const state = current ?? await refresh()
    if (!state.bots.some((bot) => bot.id === input.botId)) return { ok: false }
    const previous = new Map(botOverrides)
    if (input.roomId === null) botOverrides.delete(input.botId)
    else {
      const valid = input.roomId === CHIEF_ROOM || input.roomId === SUPPORT_ROOM || state.rooms.some((room) => room.id === input.roomId)
      if (!valid) return { ok: false }
      botOverrides.delete(input.botId)
      botOverrides.set(input.botId, input.roomId)
    }
    try {
      if (botOverrides.size) await orca.storage.set(BOT_OVERRIDES_KEY, serializeBotOverrides(botOverrides))
      else await orca.storage.delete(BOT_OVERRIDES_KEY)
    } catch {
      botOverrides = previous
      return { ok: false }
    }
    if (inFlight) await inFlight
    await refresh()
    return input.roomId === null ? { ok: true } : { ok: true, roomId: input.roomId }
  })
  handleRpc('office.focus', async (input) => {
    if (!input || typeof input !== 'object') return { ok: false }
    const state = current ?? await refresh()
    if (input.botId) {
      const workspaceId = state.bots.find((bot) => bot.id === input.botId)?.workspaceId
      if (!workspaceId) return { ok: false }
      await orca.host.call('workspace.open', { workspaceId })
      return { ok: true }
    }
    if (input.agentId) {
      const terminalId = focusIds.get(input.agentId)
      if (terminalId) {
        try {
          if ((await orca.host.call('terminal.focus', { terminalId })).focused) return { ok: true }
        } catch { /* cai para abrir a worktree */ }
      }
      // Agentes em chat não têm terminal e a Host API 1.10 não foca chats: abre a worktree do agente.
      const agent = state.agents.find((candidate) => candidate.id === input.agentId)
      if (!agent) return { ok: false }
      const desk = state.desks.find((candidate) => candidate.id === agent.deskId)
      if (!desk) return { ok: false }
      await orca.host.call('workspace.open', { workspaceId: desk.id })
      return terminalId || agent.kind === 'terminal' ? { ok: true } : { ok: true, chatFallback: true as const }
    }
    if (!input.deskId || !state.desks.some((desk) => desk.id === input.deskId)) return { ok: false }
    await orca.host.call('workspace.open', { workspaceId: input.deskId })
    return { ok: true }
  })

  function projectTopologyChanged() {
    icons.invalidate()
    schedule()
  }
  orca.events.on('workspace.created', projectTopologyChanged)
  orca.events.on('workspace.removed', projectTopologyChanged)
  orca.events.on('workspace.changed', ({ context }) => {
    focusedDeskId = context?.workspaceId
    schedule()
  })
  orca.events.on('agent.status.changed', (event) => {
    const seen = current?.agents.find((agent) =>
      (event.terminalId && agent.id === event.terminalId) ||
      (event.sessionId && (agent.id === event.sessionId || agent.identity === event.sessionId)))
    const id = seen?.id || telemetryId(event)
    if (id) telemetry.recordStateChange(id, event.state, Date.now(), seen?.awaiting?.question)
    probe.record('agent.status.changed', seen ? { ...event, agent: seen.provider } : event)
    const title = event.title?.trim()
    if (title) {
      for (const id of [event.terminalId, event.sessionId, seen?.id]) {
        if (id) observedTitles.set(id, short(title))
      }
      while (observedTitles.size > 512) observedTitles.delete(observedTitles.keys().next().value!)
    }
    schedule()
  })
  orca.hooks.on('agent.launch.before', (event) => {
    probe.record('agent.launch.before', event)
    schedule()
  })
  orca.hooks.on('agent.prompt.before', (event) => {
    probe.record('agent.prompt.before', event)
    const id = telemetryId(event)
    if (id && typeof event.prompt === 'string') {
      telemetry.recordPrompt(id, event.prompt, Date.now())
      schedule()
    }
    if (!hookFields(event, 'prompt')) return
    const { terminalId, prompt } = event
    activity.set(terminalId, { screenAt: Date.now(), screen: 'off', skills: promptSkills(prompt, installedSkills) })
  })
  orca.hooks.on('agent.tool.before', (event) => {
    probe.record('agent.tool.before', event)
    const id = telemetryId(event)
    if (id && typeof event.tool === 'string') {
      telemetry.recordToolBefore(id, event.tool, event.input, Date.now())
      schedule()
    }
    if (!hookFields(event, 'tool')) return
    const { terminalId, tool, input, callId } = event
    const prior = activity.get(terminalId)
    const skill = skillPath(input)
    const skills = skill ? [...new Set([...(prior?.skills ?? []).filter((name) => name !== skill), skill])] : prior?.skills ?? []
    activity.set(terminalId, {
      screenAt: Date.now(), screen: screenFor(tool, input), tool: short(tool), callId,
      skills: skills.slice(-12), skillHash: skill && skill !== prior?.skills.at(-1) ? undefined : prior?.skillHash,
    })
  })
  orca.hooks.on('agent.tool.after', (event) => {
    probe.record('agent.tool.after', event)
    const id = telemetryId(event)
    if (id && typeof event.tool === 'string') {
      telemetry.recordToolAfter(id, event.tool, event.output, Date.now(), 'error' in event ? event.error : undefined)
      schedule()
    }
    if (!hookFields(event, 'tool')) return
    const { terminalId, input, output, callId } = event
    const details = activity.get(terminalId)
    if (!details || (details.callId && details.callId !== callId)) return
    if (skillPath(input) && typeof output === 'string' && output.length <= 128_000) {
      activity.set(terminalId, { ...details, skillHash: createHash('sha256').update(output).digest('hex') })
    }
  })

  async function poll(): Promise<void> {
    if (!active || pollingBots) return
    pollingBots = true
    try {
      const [next, archived, links, metas] = await Promise.allSettled([botDeps.list(), listArchived(), botDeps.links(), botDeps.metas()])
      if (!active) return
      const received = next.status === 'fulfilled' ? next.value : undefined
      if (received) rawBots = received
      botLinks = links.status === 'fulfilled' ? links.value : undefined
      if (metas.status === 'fulfilled') botMetas = metas.value
      if (archived.status === 'fulfilled') isArchived = archived.value
      integration('bots', Boolean(received))
      integration('archives', archived.status === 'fulfilled')
      schedule()
    } finally {
      pollingBots = false
    }
  }
  async function pollHats() {
    if (!active || scanningHats) return
    scanningHats = true
    try {
      const latest = await scanSkillHats(orca, () => active)
      if (!active) return
      hatRequests = latest.requests
      installedSkills = new Map(latest.names.map((name) => [name.toLowerCase(), name]))
      integration('skills', true)
      schedule()
    } catch {
      if (active) {
        integration('skills', false)
        schedule()
      }
    } finally {
      scanningHats = false
    }
  }
  const initialHats = setTimeout(() => void pollHats(), 1000)
  initialHats.unref?.()
  const hatInterval = setInterval(() => void pollHats(), 60_000)
  hatInterval.unref?.()
  const interval = setInterval(() => void poll(), POLL_MS)
  void poll()
  interval.unref?.()
  schedule()
  stop = async () => {
    active = false
    clearInterval(interval)
    clearTimeout(initialHats)
    clearInterval(hatInterval)
    clearTimeout(timer)
    clearTimeout(stabilityTimer)
    await popout.close()
  }
}

export function deactivate(): Promise<void> | void {
  const closing = stop?.()
  stop = undefined
  return closing
}
