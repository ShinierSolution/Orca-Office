// Leitor OPCIONAL do vínculo bot → projeto. O Orca não expõe esse dado por API pública
// (nem `orca bot list` nem `workspace.list`); ele só existe no banco interno do perfil.
// Decisão do usuário (2026-12-20): ler é aceito; se o formato mudar, o plugin é atualizado.
// Regras: só leitura, só o domínio `bots`, nunca lança, nunca loga conteúdo.
import { homedir } from 'node:os'
import { join } from 'node:path'

export function defaultProfileDb(): string {
  return join(homedir(), '.config', 'orca', 'profiles', 'local-default', 'profile-state.db')
}

export async function readBotLinks(dbPath: string = defaultProfileDb()): Promise<Map<string, string> | undefined> {
  try {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(dbPath, { readOnly: true })
    try {
      const row = db.prepare("select payload from profile_state_documents where domain = 'bots'").get() as { payload?: unknown } | undefined
      if (!row || typeof row.payload !== 'string') return undefined
      const parsed: unknown = JSON.parse(row.payload)
      if (!Array.isArray(parsed)) return undefined
      const links = new Map<string, string>()
      for (const bot of parsed) {
        if (!bot || typeof bot !== 'object') continue
        const { id, projectId } = bot as { id?: unknown; projectId?: unknown }
        if (typeof id === 'string' && id && typeof projectId === 'string' && projectId) links.set(id, projectId)
      }
      return links
    } finally {
      db.close()
    }
  } catch {
    return undefined
  }
}
