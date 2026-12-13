# Mapeamento da API de Plugins do Orca (T2)

Pesquisa executada contra o **Orca CLI `1.4.309`** (`Host API 1.10`, `manifestVersion: 2`), utilizando a skill oficial `orca-plugin-authoring` (e seus references gerados: `manifest.md`, `host-api.md`, `events.md`, `components.md`, `recipes.md`, `workflow.md`, `cli.md`), typings gerados via `orca plugin types` (`.orca/types/orca-{host,frame,worker}/index.d.ts`), scaffolding e validação real via `orca plugin create` / `orca plugin validate` / `orca plugin inspect` em `/tmp`, e inspeção somente leitura de `stablyai/orca-plugins` e `stablyai/orca-community-plugins`.

---

## 1. Qual template serve (`panel`, `components`, `worker-panel`) e capacidades do painel

| Template | Perfil (`execution`) | UI do painel | Serve para o Shinier Office? | Motivo objetivo |
|---|---|---|---|---|
| `components` | `sandboxed-ui` | `"ui": "components"` (TSX declarativo) | **Não** | Não possui DOM, `<canvas>`, `style` nem `className`. Só renderiza componentes nativos do Orca (`Stack`, `Table`, `Image`, etc.) com teto de 5.000 nós / profundidade 64. |
| `panel` | `sandboxed-ui` | `"ui": "html"` (`panel/index.html`) | **Parcial** | Entrega o `<canvas>` e o loop de animação, mas o frame de painel **não** tem acesso a `workspace.list`, `project.list`, `terminal.list`, `terminal.focus`, `workspace.open`, `agent.listSessions`, hooks (`agent.tool.before`/`.after`), nem Node.js para consultar bots via CLI. |
| `worker-panel` **(adaptado para `ui: "html"`)** | `trusted-worker` | Padrão do scaffold é `components`, **mas aceita `"ui": "html"`** | **Sim (recomendado)** | Combina o processo Node (`main: "src/worker.ts"`) — que lê todos os projetos/worktrees/agentes, ouve eventos e hooks de tools e pode acionar o CLI para bots — com um painel HTML livre com `<canvas>`. |

### Evidências verificadas sobre o painel HTML (`ui: "html"`)
- **Iframe sandboxed:** sim. O painel roda em um frame isolado (`sandboxed-ui`) no sidebar direito do Orca, com a API global `window.orca` (`OrcaFrameApi`) injetada antes dos scripts do plugin, além das variáveis CSS `--orca-*` e classe `light`/`dark` no `<html>` (atualizadas via evento `orca.on('theme', ...)`).
- **`<canvas>` e JS/TS próprio:** sim. Aceita HTML + `<canvas>` (2D pixel-art ou WebGL/3D), JS puro ou `.ts`/`.tsx` transpilado pelo Orca sem build step. Bibliotecas externas não podem vir de CDN nem `import` bare de `node_modules` no frame, mas podem ser empacotadas no plugin (ex.: `./vendor/lib.js` com `<script type="importmap">` ou bundle com `--external:orca --external:'orca/*'`).
- **Sprites e imagens locais:** sim. Assets empacotados dentro da pasta do plugin são carregados por caminho relativo (ex.: `./sprites/...`, `./bg-lounge.jpg`, como verificado em `tornadodai/orca-bot-office` e na regra oficial *"Ship assets and load them relatively"*).
- **Loop de animação:** sim (`requestAnimationFrame` roda normalmente em `<canvas>`, como no jogo oficial `stablyai/orca-runner` e nos escritórios comunitários).
- **Persistência quando a aba fica oculta (`whenHidden`):** desde o Orca `>=1.4.291`, `contributes.panels[]` aceita `"whenHidden": "keep"` (o padrão é `"close"`, que destrói e recarrega a página ao trocar de aba). É um *hint* (o Orca ainda pode fechar a página se precisar liberar memória ou ficar oculta por muito tempo) e a página mantida pode não receber `visibilitychange`, então o estado oficial deve ficar no worker / `orca.storage`.
- **Validação prática:** um manifesto híbrido (`execution: "trusted-worker"`, `main: "src/worker.ts"`, painel `ui: "html"`, `whenHidden: "keep"`, `events` + `hooks`) foi validado em `/tmp` com `orca plugin validate --json` retornando `"valid": true, "errors": []`.

---

## 2. Eventos e hooks que o worker recebe (nomes exatos e payloads)

Verificado em `.orca/types/orca-host/index.d.ts` (Host API 1.10) e `references/events.md` / `references/host-api.md`.

### 2.1 Eventos oficiais (`contributes.events` → `orca.events.on`)
Máximo de **5** entradas no manifesto (cobrindo todos os 5 eventos existentes hoje):

| Evento exato | Capability | Desde | Payload exato |
|---|---|---|---|
| `workspace.created` | `workspace:read` | 1.4.245 | `{ workspaceId: string; workspaceListId?: string; kind: "worktree" \| "folder"; path: string; branch: string }` |
| `workspace.removed` | `workspace:read` | 1.4.245 | `{ workspaceId: string; workspaceListId?: string; kind: "worktree" \| "folder"; path: string }` |
| `workspace.changed` | `workspace:read` | 1.4.246 | `{ context: { workspaceId?: string; branch: string; displayName: string; terminals: { id: string; title?: string }[] } \| null }` *(dispara imediatamente com o contexto atual ao assinar; depois quando muda o foco ou terminais abrem/fecham/renomeiam)* |
| `agent.status.changed` | `agent:read` | 1.4.160 | `{ workspaceId: string \| null; workspaceListId?: string; paneKey: string; terminalId?: string; title?: string; state: "working" \| "blocked" \| "waiting" \| "done"; receivedAt: number; mainAgent?: { state: "working" \| "blocked" \| "waiting" \| "done"; outcome?: "success" \| "failure" \| "cancellation" \| "superseded" \| "interruption" \| "unconfirmed"; stateStartedAt: number }; sessionId?: string }` |
| `editor.typography.changed` | *(nenhuma)* | 1.4.257 | `{ fontFamily: string; cssFontFamily: string; fontSize: number; fontWeight: string; lineHeight: number; fontLigatures: boolean; wordWrap: "on" \| "off"; minimap: boolean }` |

*(Nota: painéis HTML também podem assinar esses mesmos 5 eventos diretamente com `orca.on(event, handler)` enquanto estiverem abertos, desde que o manifesto declare a capability correspondente.)*

### 2.2 Hooks oficiais relevantes para observabilidade (`contributes.hooks` → `orca.hooks.on`)
Disponíveis desde `>=1.4.248` (máx. **8** hooks no manifesto, `trusted-worker` + `main`). Retornar `undefined` apenas observa sem bloquear:

| Hook exato | Modo | Payload exato |
|---|---|---|
| `agent.launch.before` | interceptável (`next` / `{ deny }`) | `{ agent: string; workspaceId: string \| null; workspaceKind: "worktree" \| "folder" \| null; terminalId?: string; command: string; env: Record<string, string> }` *(restores de sessões salvas não disparam)* |
| `agent.prompt.before` | interceptável | `{ agent: string \| null; terminalId: string; prompt: string; inputKind: "driving" \| "orchestration" \| "launch" }` *(prompts digitados manualmente por humanos não disparam)* |
| `agent.tool.before` | interceptável no Claude Code; observe-only nos demais | `{ agent: string; workspaceId: string \| null; terminalId?: string; tool: string; input: JsonValue; callId?: string }` *(SSH/WSL ainda não suportados)* |
| `agent.tool.after` | observe-only | `{ agent: string; workspaceId: string \| null; terminalId?: string; tool: string; input: JsonValue; callId?: string; output?: JsonValue }` |
| `workspace.create.before` | interceptável | `{ kind: "worktree" \| "folder"; projectId: string; name: string; branch?: string; base?: string }` |
| `workspace.create.after` | observe-only | `{ workspaceId: string; kind: "worktree" \| "folder"; path: string; branch: string }` |
| `terminal.send` | interceptável | `{ terminalId: string; text: string; enter: boolean; inputKind: "driving" \| "orchestration" \| "launch" }` |
| `editor.save.before` | interceptável | `{ workspaceId: string \| null; path: string; languageId?: string; text: string }` |

### 2.3 Cobertura dos cenários pedidos para o Shinier Office
- **Projeto aberto/fechado:** **não há** evento `project.opened`/`project.closed`. Deve-se combinar `workspace.changed` + snapshot via `project.list` / `workspace.list`.
- **Worktree criado/removido:** **nativo** via `workspace.created` e `workspace.removed` (e `workspace.create.after`).
- **Agente iniciado / finalizado / status (`working`/`done`/`blocked`/`waiting`):** **nativo** via `agent.launch.before` (início) e `agent.status.changed` (todas as transições + `mainAgent.outcome` ao concluir).
- **Ferramenta em uso:** **nativo** via `agent.tool.before` e `agent.tool.after` (traz `agent`, `workspaceId`, `terminalId`, `tool`, `input`, `callId`, `output`). Limitação verificada: **agentes em hosts SSH ou WSL ainda não disparam esses hooks**.
- **Bot (Orca Bots):** **não existe evento nem método na Host API 1.10** dedicado a bots. A solução usada pelos plugins comunitários de escritório de bots (`ddochi-nyang/bot-world-plugin`, `tornadodai/orca-bot-office`) é o worker Node consultar o CLI do Orca (`orca bot list --json`, `orca bot chats --json`, `orca bot asks --json`) com polling controlado.
- **Skill aplicada ao agente:** **não existe evento nem campo na Host API 1.10** (e `contributes.skills` é campo reservado/não implementável). Só é possível:
  1. inferir indiretamente observando `agent.tool.before` (ex.: leitura de `SKILL.md` ou tool de skill) e `agent.prompt.before` (menção `$skill`/`/skill`); e/ou
  2. listar skills instaladas no host via CLI `orca skills installed --json`.

---

## 3. Comunicação painel ↔ worker e leitura de estado atual

### 3.1 Canal painel ↔ worker
- **Request/Response (painel → worker):**
  - Painel HTML: `const data = await orca.plugin.request('office.snapshot', input, { signal, timeoutMs })` (inicia o worker se estiver parado; timeout padrão 30 s, máx. 120 s; resposta JSON de até **1 MiB**).
  - Worker: `orca.panels.handle('office.snapshot', async (input, { panel, signal }) => output)`.
- **Push (worker → painel):**
  - Worker: `orca.panels.post('office.state', payload, { panel?: panel.id })` (envia para todos os painéis abertos ou um `panel.id` específico; fire-and-forget; **máx. 256 KiB** por post e **200 posts a cada 10 s** — importante fazer coalescing/debounce de rajadas de `agent.tool.before`, ex. 150 ms).
  - Painel HTML: `const sub = orca.plugin.on('office.state', (payload) => ...)`.
- **Tipagem compartilhada:** um único `src/protocol.ts` com `declare module 'orca' { interface PluginRequests { ... } interface PluginPanelEvents { ... } }` tipa ambos os lados.
- **Estado persistente compartilhado:** `orca.storage` (`storage:own`), `orca.settings` (`settings:own`) e `orca.secrets` (`secrets:own`) são acessíveis tanto no worker quanto no painel, com `onDidChange(({ key }) => ...)`.
- **Ciclo de vida do worker:** o worker precisa exportar `export default function activate(orca)` (opcional `export function deactivate()`). Um worker ocioso é encerrado pelo Orca e reiniciado no próximo evento/request. **Truque oficial documentado em `host-api.md`:** declarar um `contributes.statusBarItems` junto com `main` mantém o worker iniciado e rodando continuamente enquanto o plugin estiver habilitado.

### 3.2 Como ler o estado atual no worker (equivalente a `orca worktree list` e `orca agent list`)

**A) Via Host API nativa (preferível — rápida, tipada, sem spawnar processo):**
- `orca.host.call('project.list')` (`workspace:read`, API 1.7) → todos os projetos (`id`, `name`, `kind`, `hostId`, `path`, `hidden`).
- `orca.host.call('workspace.list', { includeStatus: true })` (`workspace:read`, API 1.3 / `includeStatus` API 1.7) → equivalente a `orca worktree list`: todos os worktrees e pastas em todos os hosts (`local`, `ssh:...`, `runtime:...`), já com `status: { state: "working" | "permission" | "done" | "active" | "inactive", unread, terminalCount, lastActivityAt }`.
- `orca.host.call('workspace.readContext')` (`workspace:read`, API 1.0) → workspace focado + lista de terminais.
- `orca.host.call('terminal.list', { workspaceId })` (`workspace:read`, API 1.7) → até 50 terminais de qualquer workspace.
- `orca.host.call('agents.list', { workspaceId })` (`agent:read`, API 1.2; **`workspaceId` adicionado na API 1.10**) → lista agentes do workspace focado ou de qualquer `workspaceId` específico: `{ terminalId, title, agent, state, stateStartedAt, sessionId, task }[]`.
- `orca.host.call('agent.listSessions', { workspaceId?, limit? })` (`history:read`, API 1.9) → histórico de sessões locais com `messageCount`, `totalTokens`, `running`.
- `orca.host.call('automation.list')` (`automation:read`, API 1.8) → automações agendadas.
- **Interação útil ao clicar no personagem no canvas:** `orca.host.call('workspace.open', { workspaceId })` e `orca.host.call('terminal.focus', { terminalId })` (`workspace:write`).

**B) Via CLI `orca` executado pelo worker Node.js (para dados fora da Host API):**
- Como o worker é Node.js, pode rodar `execFile` no binário do Orca para consultar:
  - `orca worktree ps --json` (usado por `palulabs/orca-tycoon` para visão consolidada de agentes/worktrees em hosts locais e remotos);
  - `orca agent list --json` (lista agentes, chats e terminais com Orca session IDs);
  - `orca bot list --json`, `orca bot chats --json`, `orca bot asks --json` (usado por `ddochi-nyang/bot-world-plugin` para estado de bots).

---

## 4. Limites: aprovações (`--approve`), tamanhos e rede

### 4.1 Permissões e `--approve`
- Apenas plugins `execution: "data"` (temas, ícones, sintaxes, idiomas) carregam sem aprovação.
- Tanto `sandboxed-ui` quanto `trusted-worker` exigem aprovação explícita do usuário (via UI ou `--approve <fingerprint>`; sem ela, a CLI retorna `approval_required`, exit code `3`).
- Com `trusted-worker`, o Orca exibe ao usuário: *"Runs its own code in a separate Node.js process on the Orca host, with your user account's access to that machine."*
- Cada capability listada no manifesto é apresentada na tela de consentimento. Para o Shinier Office:
  - **Essenciais (read-only + estado):** `workspace:read`, `agent:read`, `storage:own` (e `settings:own` se tiver preferências na tela de Settings).
  - **Opcionais:** `workspace:write` (para clicar em um personagem no escritório e focar o workspace/terminal correspondente), `history:read` (para mostrar contagem de tokens/mensagens ou histórico), `notifications:show` (alertas desktop).
- Qualquer adição de capability ou alteração de comandos invalida a aprovação anterior e exige novo consentimento.
- O usuário precisa estar com o sistema de plugins ligado (*Settings → Plugins → Turn on plugins*; caso contrário `plugin_system_disabled`).

### 4.2 Limites de tamanho e quotas
- **Pacote total do plugin:** até **2.000 arquivos** e **50 MiB** totais.
- **Arquivos transpilados (`.ts`, `.tsx`, `.mts`, `.jsx`):** até **1 MiB** por arquivo.
- **Scripts JS no frame (vendored/importmap):** até **16 MiB** por script (evitar `eval`, que gera warning/bloqueio).
- **IPC Worker ↔ Painel:**
  - `plugin.request` resposta JSON: até **1 MiB**; timeout padrão 30 s, máx. **120 s**.
  - `orca.panels.post`: até **256 KiB** por evento; máx. **200 posts / 10 s**.
- **Hooks:** até **8** hooks declarados; timeout de **2 s** por hook (se estourar ou lançar erro, Orca continua normalmente com `onError: "pass"` padrão).
- **Eventos / Painéis / Capabilities / StatusBar:** máx. 5 `events`, 64 `panels`, 32 `capabilities`, 8 `statusBarItems`.
- **Assets de vitrine/catálogo (se publicar):** `icon` PNG/WEBP estático quadrado ≥128×128 ≤256 KiB; `cover` ≥800×500 ≤1024 KiB; até 6 `screenshots` ≤1536 KiB cada (total das imagens de vitrine ≤8 MiB); fontes WOFF/WOFF2 ≤2 MiB cada / ≤8 MiB total.

### 4.3 Rede
- **No painel HTML (`sandboxed-ui`):** **zero acesso à rede**. A documentação oficial é explícita (*"No network: requests outside the plugin's files fail. Ship assets and load them relatively."*), e a CSP bloqueia `connect-src` externo. Todo sprite, tileset, fonte e biblioteca precisa ir embarcado no plugin.
- **Links externos no painel:** somente via `orca.shell.openExternal(url)` disparado por clique/tecla do usuário (com confirmação do Orca).
- **No worker (`trusted-worker`):** por ser um processo Node.js local com permissões do usuário, não sofre a CSP do iframe; ainda assim, manter o plugin 100% offline/local evita atrito de segurança e facilita aprovação/publicação.

---

## 5. Plugins existentes parecidos (verificados nos catálogos do Orca)

Nos repositórios `https://github.com/stablyai/orca-plugins` (46 plugins oficiais) e `https://github.com/stablyai/orca-community-plugins` (~1.000 plugins comunitários), **já existem vários escritórios virtuais pixel-art / 2.5D / 3D para agentes e bots do Orca**:

1. **Pixel Base** (`chantawatthanyaphattharin.pixel-base`) — Escritório virtual pixel-art isométrico onde cada agente vira um funcionário numa mesa (trabalha, mostra `?` aguardando, `!` bloqueado, passeia no lounge quando ocioso; clique foca o terminal). Usa `trusted-worker` + `panel/index.html` + `agent.status.changed` + `agent.tool.after`.
   - Link: https://github.com/chantawatthanyaphattharin/pixel-base
2. **The Lobby** (`lilykos.the-lobby`) — Uma sala pixel-art por projeto mostrando todos os agentes em todos os worktrees, com atenção/tokens/org chart. Usa `trusted-worker` + `panel/index.html` + `agent.status.changed`, `workspace.changed`, `workspace.removed`, `agent.tool.before` e `agent.tool.after` (com coalescing de 150 ms no `panels.post`).
   - Link: https://github.com/lilykos/orca-the-lobby
3. **Pixel Office** (`lielinah.pixel-office`) — Escritório pixel-art onde cada agente do Orca é um personagem e cada projeto ganha uma sala. Usa `trusted-worker` + `panel/index.html` + `agent.status.changed` + `agent.tool.after`.
   - Link: https://github.com/lielinah/orca-pixel-office
4. **Office Tycoon** (`palulabs.office-tycoon`) — Agentes do Orca como pixel workers em escritório estilo tycoon. Usa `trusted-worker` + `src/panel.html` e lê `orca worktree ps --json` no worker.
   - Link: https://github.com/palulabs/orca-tycoon
5. **Bot World** (`ddochi-nyang.bot-world`) — Escritório virtual + Boss Raid + Pocket Pet focado em **Orca bots** e sub-workers, combinando `agent.status.changed` com chamadas ao CLI `orca` no worker.
   - Link: https://github.com/ddochi-nyang/bot-world-plugin
6. **Bot Office** (`tornadodai.bot-office`) — Torre de escritório 2.5D ilustrada para bots com backgrounds locais (`panel/bg-*.jpg`) e `<canvas>` (`office-canvas.js`).
   - Link: https://github.com/tornadodai/orca-bot-office
7. **Bitlings** (`maartennieuwelink.bitlings`) — Orca bots como personagens pixel-art em uma praça, usando `trusted-worker` + `src/panel.html` + `statusBarItems`.
   - Link: https://github.com/maartennieuwelink/bitlings
8. **Agent Headquarters** (`ozzy-e.agent-headquarters`) — Escritório 3D com cada workspace como uma pessoa em uma mesa (`trusted-worker` + `panel/index.html`).
   - Link: https://github.com/ozzy-e/agent-headquarters
9. **Agent World** (`vdhoangson.agent-world`) — Cada agente como criatura pixel-art (aquário, fazenda ou estação espacial; `trusted-worker` + `src/panel.html`).
   - Link: https://github.com/vdhoangson/orca-agent-world
10. **Orca Run** (`stablyai.orca-runner`, **oficial**) — Jogo pixel-art em `<canvas>` com loop `requestAnimationFrame` na sidebar; ótima referência mínima da Stably para renderização pixelada (`image-rendering: pixelated`) e CSP em `sandboxed-ui`.
    - Link: https://github.com/stablyai/orca-plugins/tree/main/plugins/orca-runner
11. Outros no catálogo comunitário (https://github.com/stablyai/orca-community-plugins): `hoon25.pixel-office` (mirror do catálogo), `ivanmunozruiz.agent-town`, `gouz.tiny-crew`, `li363920783.office-panel`.

---

## 6. Veredito

- **Viável?** **SIM — totalmente viável** (e já validado em produção por quase uma dezena de plugins de escritório pixel-art no próprio ecossistema Orca).
- **Template recomendado:** começar com **`--template worker-panel`** (para aproveitar `execution: "trusted-worker"`, `main: "src/worker.ts"`, `src/protocol.ts`, `.orca/types` e testes de worker) e **trocar o painel em `orca-plugin.json` de `"ui": "components"` para `"ui": "html"`** (`entry: "panel/index.html"`, `"whenHidden": "keep"`, `engines.orca: ">=1.4.291"` — ou `">=1.4.309"` para depender de `agents.list({ workspaceId })` da Host API 1.10).
- **Arquitetura recomendada para o Shinier Office:**
  1. **Painel (`panel/index.html` + `<canvas>`):** engine pixel-art offline com spritesheets locais em `panel/assets/`, `image-rendering: pixelated`, loop `requestAnimationFrame` e escuta de `orca.plugin.on('office.state', ...)`.
  2. **Worker (`src/worker.ts`):** mantém o estado consolidado do escritório a partir de `project.list`, `workspace.list({ includeStatus: true })`, `agents.list({ workspaceId })`, eventos `workspace.{created,removed,changed}` + `agent.status.changed`, e hooks `agent.{launch.before,tool.before,tool.after}`; faz throttle/coalesce (~150 ms) antes de chamar `orca.panels.post`; opcionalmente adiciona um `statusBarItems` simples para manter o worker vivo continuamente e consulta `orca bot list/chats --json` via CLI caso o escritório também precise exibir Orca Bots.
  3. **Limitações conhecidas para considerar no design:** não há evento nativo de *skill* aplicada ao agente (apenas inferência via `agent.tool.before`/`agent.prompt.before`), `agent.tool.*` ainda não cobre SSH/WSL, o painel não tem acesso à rede, e a instalação exige `--approve` para `trusted-worker`.
