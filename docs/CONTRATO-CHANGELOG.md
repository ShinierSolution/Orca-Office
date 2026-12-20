# Alterações no contrato do escritório

T5 adiciona campos opcionais ao snapshot. `OfficeRoom.slot` registra a posição persistente da sala em relação ao Chefe. `OfficeDesk.tabCount` informa a estimativa de abas disponível via Orca. `OfficeAgent.stateSince` permite contar três minutos após a mudança de estado. `OfficeAgent.skillHash` guarda o SHA-256 do conteúdo de SKILL.md quando o hook disponibiliza esse conteúdo. `OfficeAgent.identity` fornece uma semente estável quando o Orca informa o ID de sessão.

T7 adiciona `OfficeSnapshot.warning` opcional para falha na primeira leitura ou redução do snapshot para caber no canal. A sala aberta sem `slot` aparece na fila do painel.

T8 adiciona a forma derivada `OfficeApartment` (projeto, quartos por worktree e camas por agente), `focusedDeskId` a partir de workspace.changed e `unavailable` para integrações opcionais do CLI. O prédio é renderizado fora do viewport da empresa.

T9 adiciona `office.projectIcon({projectId})`. A resposta separada contém ícone raster ou `none: true`, com nome/cor opcionais para o fallback. O worker relaciona IDs da Host API aos IDs do catálogo e aos `sourceRepoIds`.

T10 adiciona `OfficeSnapshot.layout` opcional com salas, corredores, portas e saída em tiles. A planta é gravada em `office.companyLayout.v1`. Os slots antigos fornecem a ordem de abertura durante a migração.

Personalização do Office adiciona `OfficeAgent.customName?: string` (preservado com `identity` em snapshots compactados) e o RPC `office.agentName.set` (`{ agentId, identity?, name } -> { ok, key?, customName? }`), persistindo nomes fixos de agentes em `office.agentNames.v1` no armazenamento do plugin.

Bots como robôs adiciona a `OfficeBot` os campos opcionais `roomId` (id da sala, `@chief` ou `@support`), `roomOverride`, `workspaceId`, `avatar` e `paused`, todos preservados em snapshots compactados. Novos RPCs: `office.botIcon({ botId }) -> OfficeBotIcon` (ícone fora do snapshot), `office.botOverride.set({ botId, roomId | null }) -> { ok, roomId? }` (escolha manual de sala, gravada em `office.botOverrides.v1`) e `office.focus` passa a aceitar `botId`.
