import { execFile } from 'node:child_process'

import { accessSync, constants } from 'node:fs'
import { basename, dirname, join } from 'node:path'

function cliExecutable(): string {
  if (process.env.ORCA_CLI_COMMAND) return process.env.ORCA_CLI_COMMAND
  if (process.platform === 'linux' && basename(process.argv[1] ?? '') === 'plugin-host-entry.js') {
    // The worker PATH can resolve orca-ide to the GUI executable. The packaged
    // launcher selects the CLI entrypoint and enables Electron's Node mode itself.
    const launcher = join(dirname(process.execPath), 'resources', 'bin', 'orca-ide')
    try {
      accessSync(launcher, constants.X_OK)
      return launcher
    } catch { /* Non-AppImage package. Use the configured CLI on PATH. */ }
  }
  return process.platform === 'linux' ? 'orca-ide' : 'orca'
}

export function orcaJSON(args: string[], timeout: number, maxBuffer: number): Promise<unknown> {
  const executable = cliExecutable()
  return new Promise((resolve, reject) => {
    const env: Record<string, string> = {}
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined && /^(PATH|HOME|USER|LOGNAME|LANG|LC_\w+|TMPDIR|XDG_\w+|ORCA_\w+|SystemRoot|ComSpec|USERPROFILE|TEMP|TMP)$/i.test(key)) env[key] = value
    }
    execFile(executable, [...args, '--environment', 'local', '--json'], { timeout, maxBuffer, windowsHide: true, env }, (error, stdout) => {
      if (error) return reject(error)
      try {
        const result = JSON.parse(stdout)
        if (result.ok === false) throw new Error('A consulta local ao Orca falhou.')
        resolve(result.result)
      } catch (parseError) {
        reject(parseError)
      }
    })
  })
}

interface WorkspaceReference { id: string; kind: string; hostId: string | null; path: string }
type WorkspaceIndex = ((workspace: WorkspaceReference) => boolean) & { isMain?: (workspace: WorkspaceReference) => boolean }

export function archivedIndex(list: unknown): WorkspaceIndex {
  const archived = new Set<string>()
  const main = new Set<string>()
  const pathKey = (host: string, path: string) => JSON.stringify([host, path])
  if (Array.isArray(list)) {
    for (const row of list) {
      if (!row) continue
      for (const index of [row.isArchived === true ? archived : null, row.isMainWorktree === true ? main : null]) {
        if (!index) continue
        if (typeof row.id === 'string') index.add(row.id)
        if (typeof row.hostId === 'string' && typeof row.path === 'string') index.add(pathKey(row.hostId, row.path))
      }
    }
  }
  const includes = (index: Set<string>, workspace: WorkspaceReference) => workspace.kind === 'worktree' &&
    (index.has(workspace.id) || index.has(pathKey(workspace.hostId ?? 'local', workspace.path)))
  return Object.assign((workspace: WorkspaceReference) => includes(archived, workspace),
    { isMain: (workspace: WorkspaceReference) => includes(main, workspace) })
}

export async function listArchivedWorktrees() {
  const result = await orcaJSON(['worktree', 'list', '--limit', '1000'], 3500, 8_000_000) as { worktrees?: unknown }
  if (!Array.isArray(result?.worktrees)) throw new Error('O Orca não retornou a lista de worktrees.')
  return archivedIndex(result.worktrees)
}
