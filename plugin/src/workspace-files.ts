import { opendir, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import type { OfficeFileList } from './office-types'

const LIMIT = 300
const TIMEOUT = 3000
const sorted = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

export interface WorkspaceRoot { path: string; hostId: string | null }

export function safeRelative(value: unknown, allowRoot = false): value is string {
  if (value === '') return allowRoot
  if (typeof value !== 'string' || value.length > 1024 || /^[A-Za-z]:/.test(value) ||
      isAbsolute(value) || /^[\\/]/.test(value) || /[\u0000\\]/.test(value)) return false
  return value.split('/').every((part) => part && part !== '..' && part !== '.')
}

function local(root: WorkspaceRoot): boolean {
  return (root.hostId === 'local' || root.hostId === null) &&
    !/^(?:\\\\|\/\/)(?:wsl\$|wsl\.localhost)[\\/]/i.test(root.path)
}

function inside(root: string, target: string): boolean {
  const path = relative(root, target)
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path)
}

async function resolve(rootPath: string, requested: string) {
  const root = await realpath(rootPath)
  const target = await realpath(join(root, requested))
  if (!inside(root, target)) throw new Error('Caminho fora da worktree.')
  return { root, target }
}

function bounded<T>(run: (deadline: number) => Promise<T>, failure: T): Promise<T> {
  const deadline = Date.now() + TIMEOUT
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([
    new Promise<T>((done) => { timer = setTimeout(() => done(failure), TIMEOUT); timer.unref?.() }),
    run(deadline).catch(() => failure),
  ]).finally(() => clearTimeout(timer))
}

function compare(a: OfficeFileList['entries'][number], b: OfficeFileList['entries'][number]) {
  return (a.kind === b.kind ? 0 : a.kind === 'dir' ? -1 : 1) || sorted.compare(a.name, b.name) ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
}

export function workspaceFiles(rootFor: (id: string) => WorkspaceRoot | undefined, openEditor: (id: string, file: string) => Promise<boolean>) {
  const cache = new Map<string, { expires: number; result: Promise<OfficeFileList> }>()
  const unavailable = { entries: [], unavailable: true, error: 'Os arquivos desta worktree estão em outro host.' }
  async function list(deskId: unknown, path: unknown, hidden = false): Promise<OfficeFileList> {
    const workspace = typeof deskId === 'string' ? rootFor(deskId) : undefined
    if (!workspace) return { entries: [], error: 'Worktree indisponível.' }
    if (!local(workspace)) return unavailable
    const requested = path ?? ''
    if (!safeRelative(requested, true)) return { entries: [], error: 'Caminho inválido.' }

    const key = JSON.stringify([deskId, workspace.path, requested, hidden])
    const prior = cache.get(key)
    if (prior && Date.now() < prior.expires) return prior.result
    const result = bounded<OfficeFileList>(async (deadline) => {
      const { root, target } = await resolve(workspace.path, requested)
      const entries: OfficeFileList['entries'] = []
      let total = 0
      let partial = false
      for await (const entry of await opendir(target)) {
        if (Date.now() >= deadline - 40) {
          partial = true
          break
        }
        if (!hidden && (entry.name.startsWith('.') || entry.name === 'node_modules')) continue
        let directory = entry.isDirectory()
        let file = entry.isFile()
        if (entry.isSymbolicLink()) {
          try {
            const linkTarget = await realpath(join(target, entry.name))
            if (!inside(root, linkTarget)) continue
            const info = await stat(linkTarget)
            directory = info.isDirectory()
            file = info.isFile()
          } catch { continue }
        }
        if (!directory && !file) continue
        entries.push({ name: entry.name, kind: directory ? 'dir' : 'file' })
        total++
        if (entries.length >= LIMIT * 2) entries.sort(compare).splice(LIMIT)
      }
      entries.sort(compare).splice(LIMIT)
      return { entries, ...(partial ? {} : { total }), ...(partial || total > LIMIT ? { truncated: true } : {}) }
    }, { entries: [], error: 'Não foi possível acessar a pasta dentro da worktree.' })
    cache.set(key, { expires: Date.now() + 5000, result })
    if (cache.size > 64) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    return result
  }

  async function open(deskId: unknown, path: unknown) {
    const workspace = typeof deskId === 'string' ? rootFor(deskId) : undefined
    if (!workspace || typeof deskId !== 'string') return { ok: false, error: 'Worktree indisponível.' }
    if (!local(workspace)) return { ok: false, error: unavailable.error }
    if (!safeRelative(path)) return { ok: false, error: 'Caminho inválido.' }
    return bounded(async (deadline) => {
      const { root, target } = await resolve(workspace.path, path)
      if (!(await stat(target)).isFile() || Date.now() >= deadline) return { ok: false, error: 'Arquivo indisponível.' }
      const opened = await openEditor(deskId, relative(root, target))
      return opened ? { ok: true } : { ok: false, error: 'O Orca não abriu o arquivo.' }
    }, { ok: false, error: 'Não foi possível abrir o arquivo no Orca.' })
  }

  return { list, open }
}
