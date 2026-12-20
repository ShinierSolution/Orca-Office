# Bots como robôs na sala certa (Abordagem A)

Aprovado pelo usuário em 2026-12-20.

## Intenção
Tratar bots criados no Orca como robôs no escritório, nunca como salas próprias, mesas, agentes humanos ou camas nos Apartamentos. Cada robô exibe o ícone/avatar do próprio bot, fica na sala do projeto vinculado (ou na Sala do Chefe quando for geral) e passeia dentro da sala sem nunca entrar em mesas ou cadeiras, parando sempre ao lado das cadeiras.

## Escopo
- **Remoção de sala fantasma e apartamento:**
  - Pastas de bot em `~/.orca/bots/<slug>` (cruzadas com `bot.json` e `orca bot list`) são excluídas antes de montar `rooms`, `desks`, `agents` e `supplementalAgents`.
  - Salas fantasmas de bots salvas anteriormente em `office.roomSlots` e `office.companyLayout.v1` são removidas automaticamente (`ignoredRoomIds` em `layout.js`).
  - Bots nunca aparecem no prédio de Apartamentos nem nas camas.
- **Posicionamento por vínculo:**
  - Override manual (quando definido pelo usuário pelo botão direito no robô);
  - Vínculo lido do Orca (`workspace.projectId`, `bot.json` e `orca bot list`);
  - Se o projeto vinculado for o projeto do Suporte, o robô fica em `@support`;
  - Se a sala do projeto não estiver aberta ou se o bot for geral (sem vínculo), o robô fica na **Sala do Chefe** (`@chief`).
- **Navegação sem invadir mesas nem cadeiras:**
  - O A* ganha modo `avoidSeats: true` para bots (sem alterar em nada o comportamento atual dos agentes humanos), bloqueando mesas, cadeiras (`assento`, `chiefChair`), sofás, poltronas, sinuca, fliperamas, estantes, armários e âncoras fixas com margem de segurança.
  - Em salas com estações, os pontos de parada ficam sempre em célula livre **ao lado das cadeiras**, nunca em cima da cadeira ou dentro da mesa.
  - Na Sala do Chefe, os pontos de parada usam áreas livres de circulação fora de móveis e assentos.
  - Com `prefers-reduced-motion: reduce`, o robô permanece parado em um ponto livre.
- **Avatar do bot e menu de botão direito (Abordagem A):**
  - Novo RPC `office.botIcon({ botId })` (sem trafegar imagens em base64 no `OfficeSnapshot`): suporta data URI raster, arquivo de imagem local dentro da pasta do bot (PNG/JPEG/WEBP), ícone Lucide, emoji ou emblema/cor determinísticos derivados de `mascot:*`.
  - Clique esquerdo no robô abre o chat do bot no Orca (`office.focus({ botId })`).
  - Clique direito no robô abre menu com **Abrir chat do bot**, **Trocar ícone do robô…** (salvo em `storage:own` + `localStorage` em `office.botIcons.v1`), **Restaurar ícone padrão** e **Alterar sala do robô…** (persistido no worker via `office.botOverride.set` em `office.botOverrides.v1`, com opção *Automático*).

## Contrato
- `OfficeBot`: campos opcionais `roomId`, `roomOverride`, `workspaceId`, `avatar`, `paused` (preservados em `limitSnapshot`).
- `OfficeBotIcon`: `{ src, avatar? } | { kind: 'lucide', name, color?, avatar? } | { kind: 'emoji', emoji, avatar? } | { kind: 'mascot', code, avatar? } | { none: true, avatar? }`.
- RPCs:
  - `'office.botIcon'`: `{ botId: string } -> OfficeBotIcon`
  - `'office.botOverride.set'`: `{ botId: string; roomId: string | null } -> { ok: boolean; roomId?: string }`
  - `'office.focus'`: aceita `{ botId?: string }` além de `deskId` e `agentId`.

## Restrições
- Nenhuma nova capability em `plugin/orca-plugin.json`.
- Zero dados pessoais ou nomes reais em código, testes ou docs (`scripts/check-privacy.mjs`).
- O roteamento padrão de agentes humanos em `company-path.js` permanece inalterado bit-a-bit.
- O item anterior da fila (investigação de subagente/monitor sem estagiário/coruja) permanece separado para a próxima etapa.

## Decisões posteriores (2026-12-20)
- O vínculo bot → projeto não é exposto por `orca bot list`, `bot.json` nem `workspace.list`; fica só no banco interno do perfil (`profile_state_documents`, domínio `bots`, campo `projectId`). O usuário aceitou que o plugin leia esse registro em modo somente leitura (`plugin/src/bot-link.ts`) e disse que atualiza o plugin se o Orca mudar o formato. Leitura que falha nunca lança nem loga conteúdo: o robô cai na escolha manual ou na Sala do Chefe.
- Ordem de decisão da sala: escolha manual > vínculo lido do banco > Sala do Chefe (sala do projeto fechada também espera na Sala do Chefe).
