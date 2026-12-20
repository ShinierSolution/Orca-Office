# Bots como robôs na sala certa — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bots do Orca aparecem como robôs fixos na sala do projeto vinculado (ou na Sala do Chefe), nunca criam sala/mesa/cama e passeiam sem pisar em mesas ou cadeiras.

**Architecture:** O worker identifica pastas de bot (`~/.orca/bots/*`), as remove de salas/mesas/agentes, resolve `roomId` do robô (override manual → vínculo lido do banco do Orca → Sala do Chefe) e entrega no `OfficeBot`. O painel desenha o robô na sala certa, com A* `avoidSeats`, ícone vindo do RPC `office.botIcon` e menu de botão direito.

**Tech Stack:** TypeScript (worker, `orca/testing`), JavaScript puro no painel (`node --test`), `node:sqlite` somente leitura.

**Spec:** `docs/superpowers/specs/2026-12-20-bots-robos-design.md`

## Global Constraints

- Nenhuma capability nova em `plugin/orca-plugin.json`.
- Zero dados pessoais/nomes reais em código, testes e docs; `node scripts/check-privacy.mjs` deve passar.
- O roteamento de agentes humanos em `plugin/panel/company-path.js` permanece idêntico quando `avoidSeats` não é passado.
- Sala do Chefe = `@chief`, Suporte = `@support`; `roomId` de projeto = id do projeto como em `OfficeRoom.id`.
- O leitor do banco do Orca (`bot-link.ts`) é opcional: qualquer falha devolve `undefined`, nunca lança, nunca loga conteúdo, lê só o domínio `bots` em modo `readOnly`.
- Decisão do usuário (2026-12-20): ler `profile-state.db` é aceito; se o Orca mudar o formato, o plugin é atualizado depois.

## Review Focus

- Bot sem vínculo e sem override: fica na Sala do Chefe, nunca gira entre salas.
- `projectId` do bot com prefixo `repo:` vs id de `project.list` sem prefixo: ambos casam com a mesma sala.
- Projeto vinculado sem aba aberta (sala fechada): robô espera na Sala do Chefe.
- `profile-state.db` ausente, travado ou com formato diferente, e `node:sqlite` indisponível: `readBotLinks()` devolve `undefined` e o bot cai no padrão.
- Pasta de bot já salva como sala fantasma em `office.roomSlots`/`office.companyLayout.v1`: some sem apagar salas reais.

---

### Task 1: Leitor opcional do vínculo (`bot-link.ts`)

**Files:**
- Create: `plugin/src/bot-link.ts`
- Test: `plugin/src/bot-link.test.ts`

**Interfaces:**
- Produces: `readBotLinks(dbPath?: string): Promise<Map<string, string> | undefined>` — mapa `botId → projectId` (valor como gravado, ex. `repo:<uuid>`); `defaultProfileDb(): string` (`~/.config/orca/profiles/local-default/profile-state.db`).

- [ ] **Step 1: Write failing tests** (`bot-link.test.ts`): cria um SQLite temporário com `profile_state_documents(domain, payload, domain_version, revision, updated_at, content_hash)` e a linha `bots` = `[{"id":"b1","projectId":"repo:p1"},{"id":"b2"}]`; espera `Map { b1 → 'repo:p1' }`. Casos extras: arquivo inexistente → `undefined`; payload não-JSON → `undefined`; payload objeto em vez de array → `undefined`; entrada sem `id` string ignorada; `projectId` vazio ignorado.
- [ ] **Step 2: Run** `orca plugin test plugin` — esperado: falha (módulo inexistente).
- [ ] **Step 3: Implement** `readBotLinks`: `import('node:sqlite')` dinâmico dentro de `try`, `new DatabaseSync(path, { readOnly: true })`, `select payload from profile_state_documents where domain = 'bots'`, fecha o banco em `finally`; qualquer exceção → `undefined`. Sem logs.
- [ ] **Step 4: Run** `orca plugin test plugin` — esperado: PASS.
- [ ] **Step 5: Commit** `feat: leitor opcional do vínculo bot→projeto`.

### Task 2: Módulo puro de bots (`bots.ts`) e contrato

**Files:**
- Create: `plugin/src/bots.ts`, `plugin/src/bots.test.ts`
- Modify: `plugin/src/office-types.ts:51-55`, `plugin/src/protocol.ts`, `plugin/src/snapshot-limit.ts:16,68`, `docs/CONTRATO-CHANGELOG.md`

**Interfaces:**
- Produces:
  - `OfficeBot` ganha `roomId?: string; roomOverride?: boolean; workspaceId?: string; avatar?: string; paused?: boolean`.
  - `isBotFolder(path: string, home?: string): boolean` — true para `<home>/.orca/bots/<slug>` e subpastas.
  - `resolveBotRoom(input: { override?: string; projectId?: string; rooms: { id: string; open: boolean }[]; supportProjectId?: string }): string` — retorna `'@chief' | '@support' | <room.id>`.
  - `normalizeProjectId(id: string): string` — remove prefixo `repo:`.
  - `parseBotOverrides(raw: unknown): Map<string, string>` (até 100 entradas, ids ≤ 128 chars) e `serializeBotOverrides(map): Record<string, string>`.
  - Protocol: `'office.botIcon': { botId } -> OfficeBotIcon`, `'office.botOverride.set': { botId; roomId: string | null } -> { ok: boolean; roomId?: string }`, `'office.focus'` aceita `botId?`.

- [ ] **Step 1: Write failing tests** em `bots.test.ts`: `isBotFolder('/h/.orca/bots/x', '/h')` true, `'/h/.orca/bots'` false, `'/h/proj'` false; `resolveBotRoom` — override vence; `projectId:'repo:p1'` com sala `{id:'p1',open:true}` → `'p1'`; sala fechada → `'@chief'`; sem projectId → `'@chief'`; projeto igual a `supportProjectId` (com/sem prefixo) → `'@support'`; override para sala inexistente → `'@chief'`; `parseBotOverrides` rejeita valores não-string e limita a 100.
- [ ] **Step 2: Run** `orca plugin test plugin` — esperado: falha.
- [ ] **Step 3: Implement** as funções acima em `bots.ts`; atualizar tipos e protocolo; em `snapshot-limit.ts` preservar os novos campos opcionais de `OfficeBot` (truncando `avatar` a 64 chars); registrar mudança em `CONTRATO-CHANGELOG.md`.
- [ ] **Step 4: Run** `orca plugin validate plugin && orca plugin test plugin` — esperado: PASS (inclui `snapshot-limit` existentes).
- [ ] **Step 5: Commit** `feat: contrato e regras puras de bots`.

### Task 3: Worker — excluir pasta de bot, resolver sala, RPCs

**Files:**
- Modify: `plugin/src/worker.ts` (`listBots` ~87, `scan` ~258–330, handlers ~533–543, `bots` ~146/667)
- Create: `plugin/src/bot-icons.ts`, `plugin/src/bot-icons.test.ts`
- Test: `plugin/src/worker-bots.test.ts`

**Interfaces:**
- Consumes: `isBotFolder`, `resolveBotRoom`, `parseBotOverrides` (Task 2); `readBotLinks` (Task 1).
- Produces: `botIcons(readBotJson?)` com `lookup(botId): Promise<OfficeBotIcon>`; `OfficeBotIcon = { src: string; avatar?: string } | { kind: 'lucide'; name: string; avatar?: string } | { kind: 'emoji'; emoji: string; avatar?: string } | { kind: 'mascot'; code: string; avatar?: string } | { none: true; avatar?: string }`.

- [ ] **Step 1: Write failing tests** (`worker-bots.test.ts`, no estilo de `project-icons.test.ts` com `mockHost`/`mountWorker`): (a) `workspace.list` com `folder:` em `<home>/.orca/bots/x` não gera sala, mesa nem agente; (b) bot com vínculo `repo:p1` e sala `p1` aberta → `bots[0].roomId === 'p1'`; (c) sem vínculo → `'@chief'`; (d) `office.botOverride.set { botId, roomId: 'p1' }` → `{ ok:true, roomId:'p1' }`, snapshot traz `roomOverride:true`, e `roomId:null` limpa; (e) `office.focus { botId }` chama `workspace.open` com o `workspaceId` do bot; (f) `bot-icons.test.ts`: `mascot:K2` → `{ kind:'mascot', code:'K2' }`, data URI PNG válida → `{ src }`, SVG/URL externa rejeitadas → `{ none:true }`, emoji → `{ kind:'emoji' }`.
- [ ] **Step 2: Run** `orca plugin test plugin` — esperado: falha.
- [ ] **Step 3: Implement** — em `scan()` filtrar `workspaces` com `isBotFolder(workspace.path)` antes de montar `rooms/desks/agents`; guardar o `id` do workspace do bot para `workspaceId`; `listBots()` passa a ler também `bot.json` (avatar/folder) e `paused`; resolver `roomId` com `resolveBotRoom` usando overrides (`orca.storage` chave `office.botOverrides.v1`, mesmo padrão de fila/retry de `agent-names.ts`) e `readBotLinks()` (cache de 5 s); registrar handlers `office.botOverride.set`, `office.botIcon` e estender `office.focus`.
- [ ] **Step 4: Run** `orca plugin validate plugin && orca plugin test plugin` — esperado: PASS.
- [ ] **Step 5: Commit** `feat: worker trata bots como robôs sem sala própria`.

### Task 4: Painel — limpar sala fantasma e fixar o robô na sala

**Files:**
- Modify: `plugin/panel/layout.js` (+ `layout.d.ts`), `plugin/panel/office.js:771-785`
- Test: `plugin/panel/layout.test.mjs`

**Interfaces:**
- Consumes: `OfficeBot.roomId` (Task 2).
- Produces: `layout.plan(projects, saved, { ignoredRoomIds?: string[] })` — ignora e remove do layout salvo essas salas sem renumerar slots das demais.

- [ ] **Step 1: Write failing tests** em `layout.test.mjs`: layout salvo com sala `ghost` no slot 9; `plan(projects, saved, { ignoredRoomIds:['ghost'] })` não contém `ghost`, e `rooms`/`corridors` das outras salas ficam `deepEqual` ao plano sem a fantasma; sem a opção o resultado é idêntico ao atual.
- [ ] **Step 2: Run** `node --test plugin/panel/layout.test.mjs` — esperado: falha.
- [ ] **Step 3: Implement** `ignoredRoomIds` em `layout.js`; em `office.js` passar como ignoradas as salas cuja única mesa é de pasta de bot (o worker já deixa de enviá-las; o painel só limpa o salvo). Substituir o `openDesks[round % …]` por: destino = estação fixa da sala `bot.roomId` (`@chief` → âncora da Sala do Chefe, `@support` → sala de Suporte); sem rotação por tempo.
- [ ] **Step 4: Run** `node --test plugin/panel/*.test.mjs` — esperado: PASS.
- [ ] **Step 5: Commit** `fix: robô fica na sala vinculada e remove sala fantasma de bot`.

### Task 5: Navegação sem pisar em mesas e cadeiras

**Files:**
- Modify: `plugin/panel/company-path.js`
- Create: `plugin/panel/bot-navigation.js`, `plugin/panel/bot-navigation.test.mjs`
- Modify: `plugin/panel/office.js` (movimento do robô)
- Test: `plugin/panel/company-path.test.mjs`

**Interfaces:**
- Produces: `findPath(from, to, room, { avoidSeats?: boolean })` — com `avoidSeats` bloqueia também assentos (`assento`, `chiefChair`); sem a opção o resultado é bit-a-bit o atual. `botStops(room): { x: number; y: number }[]` — células livres adjacentes às cadeiras (nunca sobre cadeira/mesa) e alcançáveis com `avoidSeats`; Sala do Chefe usa pontos livres de circulação.

- [ ] **Step 1: Write failing tests**: (a) `company-path.test.mjs` — sem `avoidSeats` os caminhos existentes ficam `deepEqual` (snapshot dos casos atuais); com `avoidSeats` nenhum ponto da rota cai em célula de assento/mesa; (b) `bot-navigation.test.mjs` — para uma sala de 5 mesas, todo ponto de `botStops` é livre, vizinho (4-conexo) de ao menos uma cadeira e alcançável; sala sem estações devolve ao menos 1 ponto; `prefers-reduced-motion` usa o primeiro ponto.
- [ ] **Step 2: Run** `node --test plugin/panel/*.test.mjs` — esperado: falha.
- [ ] **Step 3: Implement** `avoidSeats` e `botStops`; em `office.js` o robô percorre `botStops` em ordem pseudo-aleatória estável por `hash(bot.id)`, parando ~2 s em cada, sempre dentro da própria sala.
- [ ] **Step 4: Run** `node --test plugin/panel/*.test.mjs` — esperado: PASS.
- [ ] **Step 5: Commit** `feat: robô passeia ao lado das cadeiras sem invadir móveis`.

### Task 6: Visual do robô, ícone e menu de botão direito

**Files:**
- Modify: `plugin/panel/sprites.js` (robô com visor para ícone), `plugin/panel/office.js`
- Create: `plugin/panel/bot-menu.js`, `plugin/panel/bot-menu.test.mjs`, `plugin/panel/bot-icons.js`, `plugin/panel/bot-icons.test.mjs`
- Modify: `plugin/panel/index.html` (menu/diálogos), `plugin/panel/customize.js` se reaproveitar o upload de imagem

**Interfaces:**
- Consumes: RPCs `office.botIcon`, `office.botOverride.set`, `office.focus { botId }` (Tasks 2–3).
- Produces: `botIcons.get(botId)` com cache e `botIcons.set(botId, dataUrl|null)` em `localStorage` `office.botIcons.v1` (+ `storage:own`); `botMenu.open(bot, x, y, handlers)` com itens "Abrir chat do bot", "Trocar ícone do robô…", "Restaurar ícone padrão", "Alterar sala do robô…" (lista de salas + "Automático").

- [ ] **Step 1: Write failing tests**: `bot-icons.test.mjs` — override local vence o ícone do RPC; `mascot` gera cor/emblema determinísticos (mesmo código → mesma cor); imagem acima de 128 KiB ou tipo inválido é recusada; `bot-menu.test.mjs` — menu abre dentro da viewport (clamp), Esc fecha, "Automático" envia `roomId: null`.
- [ ] **Step 2: Run** `node --test plugin/panel/*.test.mjs` — esperado: falha.
- [ ] **Step 3: Implement** os módulos; clique esquerdo no robô chama `office.focus({ botId })`; `contextmenu` abre o menu; a troca de sala chama `office.botOverride.set` com atualização otimista e aviso em `#feedback` se falhar.
- [ ] **Step 4: Run** `node --test plugin/panel/*.test.mjs` — esperado: PASS; smoke em Chrome headless sem erros no console.
- [ ] **Step 5: Commit** `feat: ícone do bot e menu de botão direito no robô`.

### Task 7: Documentação e verificação final

**Files:**
- Modify: `README.md`, `docs/CONTRATO-CHANGELOG.md`, `docs/superpowers/specs/2026-12-20-bots-robos-design.md` (registrar a decisão sobre o leitor do banco)

- [ ] **Step 1:** Documentar no README o comportamento dos bots e o aviso de que o vínculo automático depende do formato interno do Orca (com fallback manual).
- [ ] **Step 2: Run** `orca plugin validate plugin`, `orca plugin test plugin`, `node --test plugin/panel/*.test.mjs`, `node scripts/check-privacy.mjs` — esperado: todos passam, sem falhas.
- [ ] **Step 3:** Conferir no Orca ao vivo (`orca plugin dev reload`): bot vinculado fica só na sala do projeto; bot geral na Sala do Chefe; sem sala nova ao criar bot.
- [ ] **Step 4: Commit** `docs: bots como robôs`.

---

**Atalhos das etapas:** `/superpowers:subagent-driven-development` · `/superpowers:executing-plans` · `/superpowers:test-driven-development` · `/mattpocock-skills:tdd` · `/superpowers:verification-before-completion` · `/superpowers:requesting-code-review` · `/mattpocock-skills:code-review`
