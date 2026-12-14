# Sala do Chefe interativa (T23) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sala do Chefe com arte Habblaud/Shinier em disposição fixa, onde os agentes que aguardam o usuário ocupam vagas numa ordem fixa e interagem com os móveis.

**Architecture:** Um módulo puro `chief-room.js` descreve a planta fixa (peças + vagas ordenadas); o desenho reaproveita o renderizador por profundidade de `project-art.js`; a atribuição de vagas é uma função pura com ordem estável por chegada; sinuca e taco são sprites originais num módulo próprio.

**Tech Stack:** JS do painel (`plugin/panel`, testes `*.test.mjs` rodados por `orca plugin test plugin`), canvas 2D, atlas Habblaud vendorizado.

**Spec:** `docs/superpowers/specs/2026-12-13-sala-do-chefe-design.md`

## Global Constraints
- Sala 22 × 16 tiles (TILE 16 px), saída sul e corredor leste para o Suporte (`layout.js:146-153`); não mudar `layout.js`.
- Paleta Shinier: `#5782AD #96C8FA #B3D9FF #FEDA9B #AE8E3E`; feltro da sinuca `#5782AD`.
- Vagas, na ordem: 4 cadeiras (sentar) → sinuca 4 (2 tacada nas pontas, 2 em pé com taco) → sofá 3 + poltronas 2 (sentar assistindo) → reunião 6 (sentar conversando) → estantes 4 (em pé lendo, `book`) → fila perto da porta (em pé, ilimitada).
- Regras de cenário aprovadas (T18g–T18n): sala de estar com 2 linhas livres diante da TV e 1 linha entre mesa de centro e sofá; plantas só encostadas; nada sobre a faixa da porta ±1; ordem de desenho por profundidade.
- Tooltip/aria-label de quem espera: `Aguardando você: <pergunta>` (T22). `prefers-reduced-motion`: poses paradas.
- Sem novas capabilities, sem `--approve`, sem commit (o orquestrador commita), sem arte LimeZu/Kelano/RehanDev/LPC.

## Review Focus
- 30 agentes aguardando: 25 nas vagas, 5 na fila, ninguém sobreposto nem fora da sala.
- Agente da 2ª vaga sai → todos de trás sobem uma vaga; ninguém "pula" de móvel sem necessidade.
- Suporte trazendo alguém usa a vaga de visitante, nunca uma das 25.
- TV desligada com sofá vazio; ligada com ≥1 no sofá.
- Zoom baixo e alto: rótulos/tooltip continuam legíveis e clicáveis.

---

### Task 1: Planta fixa e vagas (dados puros)

**Files:** Create `plugin/panel/chief-room.js`; Test `plugin/panel/chief-room.test.mjs`

**Interfaces — Produces:**
- `officeChiefRoom.pieces`: `[{ tipo, variante?, x, y, w, h, dir?, parede? }]` em tiles do interior (mesmo formato de `elements` do mosaico).
- `officeChiefRoom.slots`: array ordenado de `{ x, y, dir, pose, prop?, group }` em px locais da cena; `group ∈ 'chairs'|'pool'|'sofa'|'meeting'|'shelves'`; `pose ∈ 'sit'|'cue'|'stand'|'read'|'talk'|'watch'`.
- `officeChiefRoom.queue(index): { x, y, dir, pose:'stand' }` para índices ≥ `slots.length`.
- `officeChiefRoom.anchors`: `{ chief, guest }` (substituem os de `office.js:274`).

- [ ] **Step 1: Testes que falham** — contagem por grupo `{chairs:4,pool:4,sofa:5,meeting:6,shelves:4}` e ordem dos grupos; nenhuma peça sobre outra nem sobre a faixa da porta sul ±1 nem sobre o acesso leste; toda vaga alcançável a partir da porta (use `officeRoomMosaic.reach`); vaga de visitante ≠ qualquer vaga; sala de estar com as folgas aprovadas; `queue(25..60)` dentro da sala, sem colisão com peças, sem repetir posição.
- [ ] **Step 2: Rodar** `$ORCA_CLI_COMMAND plugin test plugin` — FAIL.
- [ ] **Step 3: Implementar** os dados conforme o croqui da spec.
- [ ] **Step 4: Rodar** — PASS.

### Task 2: Sinuca, taco e pose de tacada (arte original)

**Files:** Create `plugin/panel/pool-sprite.js`; Modify `plugin/panel/index.html` (script), `plugin/panel/art-gallery.html`/`.js` (exibir na galeria); Test `plugin/panel/pool-sprite.test.mjs`

**Interfaces — Produces:** `officePool.table(ctx, x, y)` (mesa 4×2 tiles, base no rodapé), `officePool.cue(ctx, x, y, dir, phase)` (taco na mão, `phase` 0–2 para a tacada), constantes `officePool.size = { w: 64, h: 32 }`.

- [ ] **Step 1: Testes que falham** — desenho num canvas falso usa só cores da paleta Shinier + madeira/contorno escuros documentados; feltro `#5782AD` é a cor dominante do tampo; `cue` com `phase` diferente muda pixels.
- [ ] **Step 2: Rodar** — FAIL. **Step 3: Implementar** (pixel art própria, bolas e caçapas visíveis). **Step 4: Rodar** — PASS.
- [ ] **Step 5:** gerar `docs/tasks/T23-sinuca.png` (galeria a 4×) e olhar.

### Task 3: Desenhar a sala com a arte nova

**Files:** Modify `plugin/panel/sprites.js:179-188` (remover o desenho antigo do Chefe), `plugin/panel/project-art.js` (aceitar `pieces` fixas e TV ligada/desligada), `plugin/panel/office.js:269-274` (usar `officeChiefRoom.anchors`)

**Interfaces — Consumes:** Task 1 `pieces`, `anchors`; Task 2 `officePool.table`.

- [ ] **Step 1: Teste que falha** (em `project-art.test.mjs`): renderizar `pieces` do Chefe chama o desenho na ordem por profundidade e a TV usa a variante "ligada" só quando `sofaOccupied === true`.
- [ ] **Step 2–4:** rodar FAIL → implementar → PASS.

### Task 4: Ocupação em ordem estável e interação

**Files:** Modify `plugin/panel/agent-state.js` (substituir `chiefSeat(index)`), `plugin/panel/office.js:~667-700`; Test `plugin/panel/agent-state.test.mjs`

**Interfaces — Produces:** `officeAgentState.chiefOrder(previous: string[], waiting: {id, since}[]): string[]` — mantém a ordem anterior dos que continuam, remove quem saiu (os de trás sobem), anexa os novos ordenados por `since` e depois `id`.

- [ ] **Step 1: Testes que falham** — novos entram no fim por chegada; saída da posição 2 faz 3→2, 4→3…; empate de `since` desempata por `id`; lista vazia → `[]`.
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5:** em `office.js`, posição `i` → `slots[i]` ou `queue(i)`; desenhar pose/prop (taco via `officePool.cue`, livro `book`, sentar/assistir/conversar com poses do Habblaud); Suporte usa `anchors.guest`.
- [ ] **Step 6: Verificação** — `validate`, `test` (todos), `node scripts/check-privacy.mjs`, `node docs/tasks/T18j-timeplan.js plugin/panel`; mock `docs/tasks/T23-mock-cheia.png` (30 agentes aguardando, zoom 3×) e `T23-mock-vazia.png`, olhados por você; captura nativa `docs/tasks/T23-real.png`.
