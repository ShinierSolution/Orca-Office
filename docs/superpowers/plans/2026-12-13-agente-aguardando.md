# Agente aguardando você → Chefe — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quando a última mensagem de um agente (que já terminou a vez) faz uma pergunta, o personagem vai para a sala do Chefe e espera até o usuário responder.

**Architecture:** Função pura detecta a pergunta no histórico (`orca agent read`); o worker lê o histórico também de agentes não-`working` (só quando algo mudou) e anexa `awaiting` ao snapshot; o painel trata `awaiting` como ida ao Chefe, com prioridade sobre o descanso.

**Tech Stack:** TypeScript no worker (`plugin/src`, testes `node --test` via `orca plugin test plugin`), JS no painel (`plugin/panel`, testes `*.test.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-13-agente-aguardando-design.md`

## Global Constraints
- Sem novas capabilities no manifesto; nunca `--approve`; sem dados pessoais em arquivos versionados (`node scripts/check-privacy.mjs`).
- Formato do histórico: `entries[]` com `{kind:'message', role:'assistant'|'user'|'system', text}` e `{kind:'tool', name, state}`.
- ≤ 6 leituras de histórico por ciclo no total (helpers + aguardando); TTL 4 s para `working`.
- Tooltip da pergunta: até 80 caracteres, reticências `…`.
- Estados `waiting`/`blocked` do Orca continuam indo ao Chefe.

## Review Focus
- Pergunta dentro de bloco de código (```` ``` ````) ou código inline não conta como pergunta.
- Usuário lê sem responder (`unread` some) → continua aguardando.
- Agente com comando em segundo plano que terminou a vez com pergunta → vai ao Chefe e as corujas seguem na mesa.
- Falha ao ler o histórico de um agente `done` → mantém o último `awaiting` por um TTL, não pisca.
- Muitos agentes `done` parados → nenhuma releitura enquanto estado/atividade não mudarem (sem custo contínuo).

---

### Task 1: Detectar pergunta pendente no histórico

**Files:**
- Create: `plugin/src/awaiting.ts`
- Test: `plugin/src/awaiting.test.ts`

**Interfaces:**
- Produces: `export interface Awaiting { question: string }` e `export function detectAwaiting(entries: unknown): Awaiting | null`

- [ ] **Step 1: Write the failing tests** (`awaiting.test.ts`)
  - `detectAwaiting([{kind:'message',role:'assistant',text:'Feito.\n\nPosso seguir?'}])` → `{question:'Posso seguir?'}`
  - pergunta seguida de `{kind:'message',role:'user',text:'ok'}` → `null`
  - último parágrafo sem `?` (`'Pergunta antes? Sim.\n\nPronto.'`) → `null`
  - `?` só dentro de ```` ```js\na ? b : c\n``` ```` ou de `` `x?` `` no último parágrafo → `null`
  - ferramenta `{kind:'tool',name:'AskUserQuestion',state:'running'}` como última entrada relevante → `{question:'AskUserQuestion'}` (ou texto da última mensagem assistant, se houver)
  - entradas `{kind:'tool', state:'completed'}` e mensagens `system` depois da pergunta são ignoradas (pergunta continua valendo)
  - pergunta com 200 caracteres → `question.length === 80` e termina em `…`
  - entrada inválida (`undefined`, `[]`, objeto) → `null`
- [ ] **Step 2: Run** `$HOME/.config/orca/linux-orca-cli-shim/orca plugin test plugin` — Expected: FAIL (`detectAwaiting` não existe)
- [ ] **Step 3: Implement `detectAwaiting(entries: unknown): Awaiting | null`** — percorre de trás para frente pulando `system` e `tool` concluídas; para na primeira `user` (→ null) ou `assistant` com texto (remove blocos cercados e código inline, pega o último parágrafo não vazio, exige `?`). `question` = último parágrafo achatado em uma linha, cortado em 80.
- [ ] **Step 4: Run tests** — Expected: PASS
- [ ] **Step 5: Commit** `feat: detecta pergunta pendente no histórico do agente`

### Task 2: Worker lê histórico dos agentes parados e anexa `awaiting`

**Files:**
- Create: `plugin/src/awaiting-poller.ts`
- Modify: `plugin/src/office-types.ts` (campo `awaiting?: Awaiting` no agente), `plugin/src/worker.ts:~111` e `~403-404`, `plugin/src/helper-poller.ts` (corujas de agente parado)
- Test: `plugin/src/awaiting-poller.test.ts`, `plugin/src/helper-poller.test.ts`

**Interfaces:**
- Consumes: `detectAwaiting` (Task 1); `HelperCandidate` de `helper-poller.ts`
- Produces: `createAwaitingPoller({ read, log, onChange, now? })` com `update(agents: (HelperCandidate & { stateSince?: number })[]): void`, `get(agent): Awaiting | undefined`, `idle(): Promise<void>`; snapshot com `agent.awaiting?: { question: string }`

- [ ] **Step 1: Write the failing tests** (`awaiting-poller.test.ts`, com `read`/`now` falsos)
  - agente `done` de qualquer provedor (`claude`, `codex`, `antigravity`, `kind` chat ou terminal) cujo histórico termina em pergunta → `get()` devolve `{question}` depois de `update` + `idle()`
  - agente `working` → `get()` = `undefined` e não lê o histórico
  - mesmo agente `done` com o mesmo `stateSince` em ciclos seguintes → `read` chamado UMA vez só
  - `stateSince` mudou → relê
  - `read` falha uma vez → mantém o valor anterior; falhas seguidas → `undefined`
  - 10 agentes elegíveis → no máximo 6 leituras no ciclo
  - em `helper-poller.test.ts`: agente que passou de `working` para `done` com monitores ativos na última leitura continua sendo lido (TTL 4 s) e `get()` devolve as corujas até elas terminarem
- [ ] **Step 2: Run tests** — Expected: FAIL
- [ ] **Step 3: Implement `createAwaitingPoller`** no mesmo estilo de `createHelperPoller` (uma leitura por vez, cache por sessão com chave `state + stateSince`); no `worker.ts`, ligar ao mesmo `read` (`orca agent read "orca_session_id:<id>" --limit 100 --json`, buffer 8 MiB) e dividir o limite de 6 leituras por ciclo entre os dois pollers (helpers têm prioridade); preencher `agent.awaiting`. Em `helper-poller.ts`, tornar elegível o agente não-`working` cujo último valor tem `monitors.length > 0`.
- [ ] **Step 4: Run tests** — Expected: PASS (todos, incluindo os 104 atuais)
- [ ] **Step 5: Commit** `feat: worker marca agentes aguardando resposta`

### Task 3: Painel leva o agente aguardando ao Chefe

**Files:**
- Modify: `plugin/panel/agent-state.js:4-14`, `plugin/panel/office.js:~667-690` (tooltip), `plugin/panel/helpers-layer.js` se as corujas dependerem da posição do personagem
- Test: `plugin/panel/agent-state.test.mjs`

**Interfaces:**
- Consumes: `agent.awaiting?: { question: string }` (Task 2)

- [ ] **Step 1: Write the failing tests** (`agent-state.test.mjs`)
  - `next(undefined, {state:'done', awaiting:{question:'Posso?'}}, now, now)` → `{location:'chief'}`
  - mesmo com `stateSince` de 10 min atrás (passaria do limite de 180 000 ms) → `chief`, não `apartment`
  - `{state:'done'}` sem `awaiting` → comportamento atual (mesa/apartamento)
  - `{state:'waiting'}` → `chief` (regressão)
  - anterior `apartment` + `awaiting` → `chief`
- [ ] **Step 2: Run** `$HOME/.config/orca/linux-orca-cli-shim/orca plugin test plugin` — Expected: FAIL
- [ ] **Step 3: Implement** em `next`: `if (agent.awaiting || agent.state === 'waiting' || agent.state === 'blocked') return { location: 'chief' }`. No `office.js`, quando o agente está no Chefe por `awaiting`, `title`/`aria-label` = `Aguardando você: <question>`. Corujas/estagiários continuam ancorados na mesa da worktree (não seguem o personagem).
- [ ] **Step 4: Run tests** — Expected: PASS
- [ ] **Step 5: Verificação real** — `validate`, `test`, `node scripts/check-privacy.mjs`, e captura nativa `orca plugin shot local.shinier-office --width 1400 --out docs/tasks/T22-real.png` com um chat que terminou em pergunta: personagem no Chefe, tooltip com a pergunta.
- [ ] **Step 6: Commit** `feat: agente que fez pergunta espera na sala do Chefe`
