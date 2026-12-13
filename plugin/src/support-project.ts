export interface SupportProject { id: string; name: string }

export function normalizeProjectName(name: string): string {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase()
}

export function selectSupportProject(projects: SupportProject[], saved?: string | null): SupportProject | undefined {
  return projects.find(({ id }) => id === saved || `repo:${id}` === saved) ??
    projects.find(({ name }) => normalizeProjectName(name) === 'suporte')
}
