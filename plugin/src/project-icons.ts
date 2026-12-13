import { createHash } from 'node:crypto'
import { orcaJSON } from './orca-cli'
import type { OfficeProjectIcon } from './office-types'

const MAX_URI_BYTES = 1024 * 1024
const TTL_MS = 60_000
const FAILED_TTL_MS = 10_000

export function validateProjectIcon(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_URI_BYTES) return
  const header = /^data:image\/(png|jpeg|webp);base64,/.exec(value)
  if (!header) return
  const data = value.slice(header[0].length)
  if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return
  const signature = Buffer.from(data.slice(0, 16), 'base64')
  const type = header[1]
  const valid = type === 'png' ? signature.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    : type === 'jpeg' ? signature.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
    : signature.toString('ascii', 0, 4) === 'RIFF' && signature.toString('ascii', 8, 12) === 'WEBP'
  if (valid) return value
}

export function lucideName(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(value)) return
  const name = value
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/([a-zA-Z])(\d)/g, '$1-$2')
    .replace(/(\d)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
  return name
}

export function projectIcons(
  load: () => Promise<unknown> = () => orcaJSON(['project', 'list'], 5000, 16 * 1024 * 1024),
  now = Date.now,
) {
  const empty = { none: true } as const
  let entries = new Map<string, { fingerprint: string; output: OfficeProjectIcon }>()
  let expiresAt = 0
  let pending: Promise<void> | undefined
  let invalidations = 0

  async function refresh(generation: number) {
    try {
      const result = await load() as { projects?: unknown }
      if (!Array.isArray(result?.projects)) throw new Error('Lista de projetos indisponível.')
      const next = new Map<string, { fingerprint: string; output: OfficeProjectIcon }>()
      const aliases = new Map<string, string | null>()
      for (const project of result.projects) {
        if (!project || typeof project.id !== 'string') continue
        const displayName = typeof project.displayName === 'string' ? project.displayName.slice(0, 80) : undefined
        const badgeColor = typeof project.badgeColor === 'string' && /^#[0-9a-f]{6}$/i.test(project.badgeColor) ? project.badgeColor : undefined
        const src = project.repoIcon?.type === 'image' ? validateProjectIcon(project.repoIcon.src) : undefined
        const name = project.repoIcon?.type === 'lucide' ? lucideName(project.repoIcon.name) : undefined
        const metadata = { ...(displayName ? { displayName } : {}), ...(badgeColor ? { badgeColor } : {}) }
        // Leave space for the JSON response envelope under the Orca bridge's 1 MiB cap.
        const output: OfficeProjectIcon = src && src.length <= MAX_URI_BYTES - 2048 ? { src, ...metadata }
          : name ? { kind: 'lucide', name, ...metadata } : { ...empty, ...metadata }
        const fingerprint = createHash('sha256').update(JSON.stringify([project.updatedAt, output])).digest('hex')
        const previous = entries.get(project.id)
        next.set(project.id, previous?.fingerprint === fingerprint ? previous : { fingerprint, output })
        const sourceIds: unknown[] = Array.isArray(project.sourceRepoIds) ? [...project.sourceRepoIds] : []
        if (project.id.startsWith('repo:')) sourceIds.push(project.id.slice(5))
        for (const id of sourceIds) {
          if (typeof id !== 'string' || !id) continue
          const target = aliases.get(id)
          aliases.set(id, target === undefined || target === project.id ? project.id : null)
        }
      }
      for (const [id, target] of aliases) {
        if (!target || next.has(id)) continue
        const entry = next.get(target)
        if (entry) next.set(id, entry)
      }
      entries = next
      if (invalidations === generation) expiresAt = now() + TTL_MS
    } catch {
      if (invalidations === generation) expiresAt = now() + FAILED_TTL_MS
    }
  }

  return {
    invalidate() { invalidations++; expiresAt = 0 },
    async get(projectId: unknown): Promise<OfficeProjectIcon> {
      if (typeof projectId !== 'string' || !projectId || projectId.length > 512) return empty
      if (now() >= expiresAt) {
        pending ??= refresh(invalidations).finally(() => { pending = undefined })
        await pending
      }
      return entries.get(projectId)?.output ?? empty
    },
  }
}
