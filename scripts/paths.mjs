// Resolve caminhos do projeto sem valores fixos: variável de ambiente > orca-office.config.json > padrão.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function read(name) {
  try {
    return JSON.parse(readFileSync(resolve(root, name), 'utf8'))
  } catch {
    return {}
  }
}

// orca-office.config.local.json (ignorado pelo Git) sobrescreve o arquivo versionado.
function config() {
  return { ...read('orca-office.config.json'), ...read('orca-office.config.local.json') }
}

const cfg = config()
export const referencias = resolve(root, process.env.ORCA_OFFICE_REFS || cfg.referencias || '../referencias')
export const pluginDir = resolve(root, cfg.plugin || 'plugin')

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify({ root, referencias, pluginDir }, null, 2))
}
