// Falha se algum arquivo que iria para o Git (versionado ou novo e não ignorado) tiver dados do ambiente de quem desenvolve.
// Uso: node scripts/check-privacy.mjs   (rode antes de cada commit)
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'
import { root } from './paths.mjs'

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter(Boolean)

const patterns = [
  ['caminho de usuário', /\/home\/(?!user\/|example\/)[a-z0-9_.-]+\//i],
  ['caminho de disco montado', /\/run\/media\/[^\s)'"`]+/i],
  ['caminho do Windows/macOS', /(?:[A-Z]:\\Users\\|\/Users\/[a-z0-9_.-]+\/)/],
  ['e-mail', /\b[\w.+-]+@(?!example\.|noreply\.)[\w-]+\.[a-z]{2,}\b/i],
  ['id de sessão/projeto do Orca', /\b(?:repo:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i],
  ['imagem embutida (data URI)', /data:image\/[a-z]+;base64,[A-Za-z0-9+/=]{200,}/i],
  ['token/segredo', /\b(?:ghp_|github_pat_|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-|AIza[0-9A-Za-z_-]{35})|-----BEGIN [A-Z ]+ PRIVATE KEY-----/],
  ['IP de rede local', /\b(?:192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/],
]

// Nomes reais dos seus projetos e bots no Orca (lidos na hora; nada é gravado).
const names = []
const orcaBin = process.env.ORCA_CLI_COMMAND || 'orca'
for (const args of [['project', 'list', '--json'], ['bot', 'list', '--json']]) {
  try {
    const out = JSON.parse(execFileSync(orcaBin, args, { encoding: 'utf8', timeout: 8000 }))
    const rows = out.result?.projects ?? out.result?.bots ?? out.result ?? []
    for (const row of rows) for (const key of ['displayName', 'name']) {
      const value = String(row?.[key] ?? '').trim()
      if (value.length >= 4 && !/^(suporte|shinier|plugin|site|main|master|sistema|comercial|blog|linkedin|instagram|youtube|orca-office)$/i.test(value)) names.push(value)
    }
  } catch { /* sem Orca disponível: só as verificações por padrão */ }
}

const binary = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2'])
const skipVendor = new Set([
  'plugin/panel/vendor/habblaud.js',
  'plugin/panel/vendor/lucide-icons.js',
  'plugin/panel/vendor/office-3d.js',
])
const hits = []
for (const file of files) {
  if (binary.has(extname(file).toLowerCase())) continue
  if (file.startsWith('plugin/panel/vendor/habblaud-art/') || skipVendor.has(file) || file === 'scripts/check-privacy.mjs') continue
  let text
  try { if (statSync(`${root}/${file}`).size > 3_000_000) continue; text = readFileSync(`${root}/${file}`, 'utf8') } catch { continue }
  for (const [label, regex] of patterns) {
    const match = text.match(regex)
    if (match) hits.push(`${file}: ${label} → ${match[0].slice(0, 60)}`)
  }
  for (const name of new Set(names)) {
    if (new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)) hits.push(`${file}: nome de projeto seu → ${name}`)
  }
}
if (hits.length) {
  console.error(`Dados pessoais encontrados (${hits.length}). Remova, anonimize ou coloque no .gitignore:\n- ` + hits.join('\n- '))
  process.exit(1)
}
console.log(`OK: ${files.length} arquivos verificados, nenhum dado pessoal encontrado.`)
