# Design: Modo 3D com Switch Instantâneo (`2D | 3D`) e Painel de Detalhes do Agente

Data: 2026-12-29  
Status: Pronto para aprovação do dono (revisado tecnicamente)  
Escopo: Projeto completo (entregue em duas fatias verticais)

---

## 1. Intenção e Porquê

O **Shinier Office** já oferece um escritório 2D em pixel art integrado ao Orca (projetos como salas ligadas por corredores, worktrees como mesas, Sala do Chefe com fila interativa, Suporte, robôs de bots, estagiários, corujas, gaveteiros de arquivos, chapéus por skill e personalização de marca).

Esta entrega adiciona duas evoluções integradas inspiradas no `agent-office-3d` (MIT):

1. **Modo 3D com switch instantâneo `2D | 3D` na toolbar**, reaproveitando os modelos procedurais de Three.js do `agent-office-3d` (mesas, mesinhas, plantas, fliperamas, estantes, sofás, pufes, luminárias, canecas e demais elementos decorativos), recoloridos na **identidade visual oficial da Shinier** e complementados pela remodelagem em 3D dos elementos exclusivos do nosso pixel art.
2. **Painel lateral de detalhes e estatísticas do agente** (inspirado no `DetailPanel.tsx` do `agent-office-3d`), funcionando **tanto no 2D quanto no 3D** ao clicar em qualquer agente — mantendo o comportamento imediato de focar o terminal/worktree no Orca no mesmo clique.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos
- **Switch instantâneo `2D | 3D` na toolbar**, persistido localmente (`orca.storage` com fallback em `localStorage`), preservando o ponto de foco da câmera, o estado vivo dos agentes e o modo demonstração offline (`plugin/panel/index.html`).
- **Fonte única de verdade:** `office.js`, `layout.js`, `project-room.js`, `room-mosaic.js`, `chief-room.js`, `company-path.js`, `bot-navigation.js` e `office-theme.js` continuam sendo os únicos donos do estado, planta das salas, rotas e interações. O modo 3D é um renderizador alternativo sobre esse mesmo modelo de mundo.
- **Identidade visual Shinier coerente em 3D:** iluminação clara e limpa de estúdio dentro do fundo configurável (`mapBg`), pisos em mármore claro `#F5F2EE`, paredes e frisos em `#5782AD` / `#96C8FA` / `#B3D9FF`, móveis em `#AE8E3E` / `#FEDA9B`, destaques/espera em `#FEDA9B` e logo oficial (`brand/logo-cubo-nome.png`) sem distorção nem redesenho.
- **Câmera híbrida:** abre sempre em projeção isométrica alinhada à orientação do 2D (norte no topo, oeste à esquerda), com pan, zoom, "Centralizar", "Visão geral" e minimapa sincronizados; permite rotação orbital opcional com **recorte automático das paredes frontais** para nunca obstruir o interior.
- **Planta horizontal completa em 3D:** Sala do Chefe, Suporte e todas as salas de projeto no mesmo piso ligadas por corredores 3D com portas.
- **Reaproveitamento máximo do `agent-office-3d` + remodelagem dos itens exclusivos:** reaproveitar integralmente as mesas, mesinhas, todas as variantes de plantas, fliperamas, estantes, sofás, pufes, luminárias e objetos decorativos do projeto de referência (recoloridos para a paleta Shinier), remodelando em 3D procedural apenas o que é exclusivo do Shinier Office (sinuca + tacos, robôs com visor, corujas, estagiários mini-3D, gaveteiros clicáveis, chapéus de skill + voxels JSON 16×16, móveis pontuais faltantes, emblemas de provedor e placas de projeto).
- **Painel de detalhes do agente (2D e 3D):** clicar em um agente abre o painel lateral direito com estatísticas, tarefa atual, ferramenta, contagem de chamadas/erros, subagentes/estagiários, corujas e atividade recente **e** já foca o terminal/worktree no Orca ao mesmo tempo.

### Não-Objetivos
- Não introduzir modo primeira pessoa (FP) caminhável nem teto fechado.
- Não empilhar salas como andares de prédio (Building mode do `agent-office-3d`).
- Não baixar nem carregar arquivos `.glb`/`.gltf`, texturas externas ou fontes via CDN.
- Não implementar agora o modo de edição de móveis nem novas APIs do host Orca.
- Não substituir nem degradar o modo 2D existente — o 2D continua íntegro e atua como fallback automático caso WebGL não esteja disponível.

### Anti-Objetivos
- **Divergência entre 2D e 3D:** alternar o switch e ver salas desalinhadas, agentes fora das cadeiras, móveis flutuando longe da parede ou rotas quebradas.
- **Estética "verde neon escuro" copiada do `agent-office-3d`:** o interior 3D deve parecer o escritório Shinier, não um clone escuro do repositório de referência.
- **Consumo constante de GPU em 2D:** quando o usuário estiver em 2D, o loop WebGL deve ficar pausado (0% renderização 3D).
- **Bundle pesado, quebra de CSP ou regressão de `file://`:** o painel roda em `sandboxed-ui` sem rede (limite 16 MiB por script, alvo < 1 MiB) e também abre diretamente em `file://` no modo demonstração.
- **Vazamento de privacidade ou atribuição faltante:** `node scripts/check-privacy.mjs` deve continuar passando e as licenças MIT de `agent-office-3d` e `three` devem estar registradas em `NOTICE.md` e `plugin/panel/THIRD_PARTY.md`.

---

## 3. Restrições Técnicas e de Marca

1. **Ambiente Orca (`sandboxed-ui`, `ui: "html"`):** zero acesso à rede; todo código e dependência embarcada em arquivo local (`plugin/panel/vendor/office-3d.js`, alvo < 1 MiB minificado). Sem `eval`.
2. **Abertura offline direta (`file://`):** `plugin/panel/index.html` deve abrir em modo demonstração sem servidor HTTP, sem erros fatais de CORS/tainted canvas no WebGL.
3. **Marca Shinier (`docs/MARCA-SHINIER.md`):**
   - Paleta: azul escuro `#5782AD`, azul principal `#96C8FA`, azul claro `#B3D9FF`, amarelo claro `#FEDA9B`, bege escuro `#AE8E3E`, fundo operacional `#F5F2EE`.
   - Logo oficial (`brand/logo-cubo-nome.png`, ou logo customizado em `officeTheme`) mantido exclusivamente fora de `vendor/` (todos os direitos reservados), nunca redesenhado nem esticado.
   - Camisetas dos agentes exibem o emblema do provedor (Claude, Codex, Antigravity, Grok), nunca o logo Shinier.
4. **Acessibilidade e conforto:** respeitar `prefers-reduced-motion: reduce` e manter fallback silencioso para 2D quando `WebGLRenderingContext` / `WebGL2RenderingContext` falhar ou perder contexto.
5. **Privacidade:** nenhum caminho absoluto local, dado pessoal ou nome real de projeto em arquivos versionados (`node scripts/check-privacy.mjs`).

---

## 4. Abordagens Consideradas e Decisão

| Abordagem | Resumo | Trade-offs | Decisão |
|---|---|---|---|
| **1. Motor 3D em Three.js puro acoplado ao `office.js` (fatias verticais)** | Porta `Kit`, materiais e geometrias procedurais do `agent-office-3d` (Three.js puro, sem React/R3F) para `plugin/panel/vendor/office-3d-src/`, gera bundle IIFE `vendor/office-3d.js` com `esbuild` e lê o estado/layout direto do `office.js`. | Bundle enxuto (~650–800 KB), zero React no painel Vanilla JS, paridade total de estado/rotas/cliques; requer traduzir `Character.tsx` para Three.js imperativo. | **Escolhida** |
| **2. Sub-app React + React Three Fiber (`R3F`)** | Empacota React 19 + R3F + Drei + Three num bundle separado para reaproveitar `.tsx` do `agent-office-3d`. | Bundle ~2–2,5 MB, introduz segunda stack (React) só para o 3D e ainda exige reescrever toda a montagem multi-salas/corredores. | Descartada |
| **3. Protótipo descartável (*spike*) primeiro** | Construir versão descartável só com Sala do Chefe + 1 sala de projeto antes do design/plano. | Valida visual antes, mas gera retrabalho ao descartar e reescrever; o dono optou por ir direto ao design e entrega em fatias reais. | Descartada |

---

## 5. Arquitetura e Design Detalhado

### 5.1 Switch `2D | 3D`, Persistência e Ciclo de Vida
- **Controle na toolbar (`plugin/panel/index.html`):** segmented switch acessível (`role="group"` com botões `2D` e `3D`, `aria-pressed`) na `.toolbar`.
- **Persistência:** chave `office.viewMode.v1` (`'2d' | '3d'`, padrão `'2d'`) salva via `orca.storage` + espelho em `localStorage` (mesmo padrão de `office-theme.js`).
- **Controles extras exclusivos do 3D:** quando em `3D`, exibir botões discretos de rotação (`⟲` / `⟳` em passos de 45° e reset para o ângulo padrão) junto ao canto de controles do mapa, ocultos no `2D`.
- **Troca instantânea sem perda de estado:**
  - `2D → 3D`: inicializa `office3d` sob demanda (*lazy init* no primeiro clique em `3D`), sincroniza o alvo/zoom da câmera 3D a partir da câmera 2D atual, aplica `data-view-mode="3d"` no `#viewport` (ocultando `#world`) e ativa `<canvas id="viewport-3d">` + `#labels-3d`.
  - `3D → 2D`: projeta o alvo e o zoom atuais da câmera 3D de volta para `camera.x`, `camera.y`, `camera.scale` do 2D, pausa a renderização WebGL (mantendo geometrias em memória para volta instantânea) e reexibe `#world`.
- **Fallback WebGL:** se a criação do `WebGLRenderer` falhar ou ocorrer `webglcontextlost` irrecuperável, volta automaticamente para `2D`, desabilita o botão `3D` com `title="WebGL indisponível neste ambiente"` e registra aviso em `#feedback`.

### 5.2 Sistema de Coordenadas, Faixa da Parede Norte e Câmera Híbrida
- **Mapeamento 2D → 3D determinístico:**
  - Unidade base: `1 tile (16 px do 2D) = 1.0 unidade 3D (metro)`.
  - Eixos: `X_3d = x_2d / 16`, `Z_3d = y_2d / 16`, `Y_3d = altura acima do piso (0 = piso)`.
  - Norte = `-Z`, Sul = `+Z`, Oeste = `-X`, Leste = `+X`.
- **Resolução da faixa de 3 tiles da Parede Norte (`y = 0..48 px` no 2D) — decisão de engenharia:**
  - No 2D (projeção oblíqua), os 3 tiles superiores (`48 px`) de toda sala representam a **face vertical** da parede Norte, não piso caminhável — todos os móveis encostados ao Norte (`tv`, `whiteboard`, `bookshelf`, `fridge`, `counter`, `desk_back`), os gaveteiros (`y = 48 px`), a planta da Sala do Chefe e o limite interno de caminhada (`y >= 44 px`) começam em `room.y + 48`.
  - No 3D, a parede Norte já possui altura vertical real ao longo de `+Y`. Portanto:
    1. O piso interno e a **parede Norte 3D** de cada sala ficam alinhados exatamente em `z = (room.y + 48) / 16` (mesma regra para salas `passage`), garantindo que TVs, quadros brancos, estantes, balcões, geladeiras e placas fiquem **100% rentes à parede Norte** sem vão vazio nem distorção de coordenadas.
    2. **Corredores conectados ao Norte** de uma sala estendem seu piso e muretas laterais mais 3 tiles para o Sul (`+3.0` em Z) até encontrar a porta na parede Norte em `z = (room.y + 48) / 16`. Assim, o trajeto 2D `outer → inner` calculado por `company-path.js` atravessa o corredor e a porta Norte de forma completamente contínua.
    3. O retângulo do minimapa permanece idêntico ao 2D; cliques no minimapa e centralização de sala miram o centro do piso caminhável.
- **Câmera isométrica híbrida (`OrthographicCamera`):**
  - **Ângulo padrão alinhado ao 2D:** azimute inicial `yaw ≈ +38°–45°` (Sudeste olhando para Noroeste) e elevação `pitch = 35.26°`. "Centralizar" e "Visão geral" restauram esse ângulo padrão e enquadram `focusScene` ou `mapBounds`.
  - **Controles no 3D:**
    - Arrastar botão esquerdo (ou setas do teclado): **pan** no plano do piso (`XZ`).
    - Roda do mouse ou `+`/`−`: **zoom** centrado no cursor/viewport.
    - Arrastar botão direito (`> 4 px`), `Shift + arrastar` esquerdo, ou botões `⟲`/`⟳`: **rotacionar** 360° (com leve inclinação opcional de elevação entre `25°` e `60°`). Clique seco com botão direito (`<= 4 px`) sobre um robô continua abrindo o menu de contexto do bot sem girar a câmera.
  - **Recorte automático de paredes (*wall cutaway*):** cada sala gera 4 segmentos de parede (`north`, `south`, `east`, `west`) recortados ao redor das portas (`scene.doors`). Conforme o azimute da câmera, paredes voltadas para longe da lente ficam com altura total (`H ≈ 2.6`); paredes voltadas para a lente rebaixam suavemente para mureta (`h = 0.22`). Os gaveteiros na parede Leste ficam sempre visíveis apoiados no piso (`h ≈ 1.15`), mesmo quando a parede Leste está rebaixada.
  - **Modo "Seguir agente" (acionado pelo Painel de Detalhes):** quando ativo, tanto no 2D quanto no 3D a câmera acompanha suavemente a posição `(x, y)` do agente selecionado; qualquer arraste manual (pan) ou clique em "Visão geral" desativa o modo seguir automaticamente.

### 5.3 Contrato de Cena (`office.js` → `office3d`)
`office.js` permanece como única fonte de verdade e alimenta `office3d` somente quando o modo `3d` está ativo:

1. **Estrutura Estática (`syncLayout`, disparada apenas quando `layoutRevision`, `furnitureRevision` ou `themeRevision` muda):**
   - `bounds`, `corridors`, `exit`.
   - `rooms`: `{ id, kind, title, x, y, w, h, seed, doors, wallReserved, elements, stations, cabinets, sofaOccupied, markCanvas, logoSrc }`.
   - `theme`: `{ mapBg, plaqueLogo, name, reducedMotion }` (expondo `mapBg` explicitamente em `office-theme.js` além das CSS vars).
   - Pequenas pontes somente-leitura nos módulos existentes:
     - `officeHelpers.snapshot()` para expor as posições/props/frames ativos de estagiários e corujas sem duplicar simulação;
     - `officeFileCabinets.entriesFor(roomId)` / `openCabinet(roomId, index)` para o 3D renderizar e clicar os gaveteiros da parede Leste;
     - `officeProjectMarks` notificando revisão de ícone quando o carregamento assíncrono termina.
2. **Estado Dinâmico por Frame (`syncFrame(state, time, elapsed)`):**
   - `actors` (Chefe, Suporte, Agentes, Robôs) com posição `(x, y)`, direção, pose, `moving`, `seated`, `offsite`, `label`, `description`, `look`, `shirtColor` (alinhada aos `SWATCHES` do 2D para consistência visual), `provider`, `hat`, `state`, `awaiting`, `botVisual`, `selected`.
   - `helpers`: `interns` e `owls` vindos de `officeHelpers.snapshot()`.
   - `monitors`: modo de tela por estação + `sofaOccupied` para a TV da Sala do Chefe.
3. **Callbacks de Interação (`handlers`):**
   - `onAgentClick(agentId)` → abre o Painel de Detalhes **e** chama `focus(agent)` (foca terminal/worktree no Orca).
   - `onBotClick(botId)` / `onBotContextMenu(botId, clientX, clientY)` → `focusBot` / `openBotMenu`.
   - `onCabinetClick(roomId, cabinetIndex)` → abre o modal de arquivos daquela pasta.
   - `onSupportRoomClick()` → `supportMenu.open()`.
   - `onComputerClick(stationId)` → feedback/dica equivalente ao 2D.
   - `onEmptyClick()` → não fecha acidentalmente o painel durante drag; clique limpo fora de agentes pode desmarcar seleção se desejado (botão `X` / `Esc` sempre fecha o painel).
   - `onHoverChange(tooltipText | null, cursor)` → atualiza `title` e cursor no `#viewport`.

### 5.4 Tema Shinier, Iluminação e Placas de Logo (`file://` vs Orca)
- **Fundo (`scene.background`):** acompanha `mapBg` do `office-theme.js` (padrão `#1c1827`).
- **Iluminação limpa de estúdio (sem bloom pesado):** `HemisphereLight` (`#eef6ff` / `#e8dfd0`), `DirectionalLight` principal quente-neutra (`#fffdf8`) + fill azul suave (`#b3d9ff`), e *blob shadows* no piso sob personagens e móveis para manter alto FPS em mapas grandes.
- **Paleta `SHINIER` (substituindo a paleta escura/verde neon do `agent-office-3d`):**
  - Piso de sala: textura canvas procedural de mármore `#F5F2EE` com veios sutis `#dde4ec`; piso de corredor: azul-ardósia listrado `#89adc9` / `#6c92b6`.
  - Laje/base: `#314c6a` / `#233850`; paredes internas: `#B3D9FF` com barra/rodapé `#5782AD` e topo `#314c6a`.
  - Portas: batente `#AE8E3E`, folha `#FEDA9B`, soleira `#96C8FA`.
  - Móveis: tampo `#FEDA9B`, madeira/bege `#AE8E3E`, estruturas `#344e68` / `#5782AD`; tapetes herdam a cor do plano 2D.
- **Renderização do logo oficial (`brand/logo-cubo-nome.png`) em WebGL e `file://` — decisão de engenharia:**
  - Logos enviados pelo usuário via `Personalizar` (`data:image/...`) e o logo oficial servido *same-origin* no Orca ou via HTTP local são carregados diretamente como `THREE.Texture` sobre a moldura 3D da parede Norte (proporção travada, sem redesenhar).
  - Em `file://` puro (modo demonstração aberto direto do disco, onde o Chromium bloqueia `gl.texImage2D` em `<img>` relativo por *tainted cross-origin*): se o upload para textura WebGL lançar `SecurityError`, o `office3d` ativa automaticamente um **fallback de placa `<img>` projetada na âncora 3D da parede** (mantendo o PNG oficial intacto em `plugin/panel/brand/`, sem embutir base64 da marca dentro do `vendor/` MIT e sem alterar regras de `check-privacy.mjs`).

### 5.5 Catálogo Procedural 3D (Reaproveitamento Integral + Remodelagem Exclusiva)
Toda geometria estática de salas e corredores é agrupada em lote via `Kit` (`InstancedMesh`) para manter baixo número de *draw calls*.

#### A. Reaproveitados diretamente do `referencias/agent-office-3d` (recoloridos na paleta Shinier)
Todo o acervo decorativo e de mobiliário do projeto de referência é portado diretamente (mantendo o charme visual, proporções e detalhes como canecas, post-its, livros coloridos e itens de mesa):
- **Estações e mesas:** `desk`, `desk_back`, `office_chair`, `office_chair_front`, `meeting_table`, `coffee_table` (mesinhas de centro com livros/caneca/vasinho), `cafe_table`, `cafe_chair`, `stool`.
- **Lounge e lazer:** `sofa` (com almofadas), `armchair`, `floor_lamp`, `beanbag` / pufes, `pingpong_table`, `arcade` (fliperamas completos com joystick, botões iluminados, marquee e tela), `tv`, `whiteboard` / `rollingBoard` kanban com post-its.
- **Copa e decoração:** `fridge`, `counter`, `counter_sink`, `coffee_machine`, `water_cooler`, `bookshelf` (com livros e ornamentos), **todas as 6 variantes de `plant`** (`plant_tall`, `plant_small`), `poster` com moldura, `clock`, `serverRack` (para apoio/Suporte) e itens decorativos de mesa (caneca, suculenta, cadernos, luminária, post-its).

#### B. Remodelados em 3D procedural (itens exclusivos do Shinier Office que não existem no `agent-office-3d`)
1. **Mesa de Sinuca + Tacos (`pool` na Sala do Chefe):** feltro `#5782AD`, bordas `#784831` / `#AE8E3E`, 6 caçapas com detalhe `#FEDA9B`, 9 bolas na paleta Shinier e tacos 3D nas poses `cue` (jogando) e `stand` (aguardando).
2. **Robôs 3D (Bots do Orca):** corpo metálico-azul arredondado (`#5782AD` / `#96C8FA`), antena com LED de estado, pernas/rodinhas animadas e visor frontal exibindo a textura do ícone do bot (`botIconStore` — ícone padrão ou PNG/JPEG/WebP customizado, com o mesmo fallback seguro se necessário).
3. **Corujas 3D (`helpers.monitors`):** coruja estilizada na paleta Shinier (`#5782AD` / `#B3D9FF` / `#FEDA9B` / `#AE8E3E`) com duas asas articuladas (`#96C8FA`) orbitando em `Y ≈ 2.0–2.4` sobre a mesa do dono.
4. **Estagiários 3D (`helpers.subagents`):** rig do personagem em escala `~0.58×`, mesma camiseta + emblema de provedor do dono, segurando prop 3D (`tablet`, `book` ou `paper`).
5. **Gaveteiros de Arquivos (`file-cabinets`):** armário vertical de 3 gavetas clicável na parede Leste com etiqueta legível (`Raiz`, `src`, `Mais…`).
6. **Chapéus por Skill 3D (`hat-schema.js`):** 6 chapéus clássicos modelados em 3D (`chef`, `cartola`, `capacete`, `oculos`, `coroa`, `bone`) + `voxelizeHatDescriptor()` que extruda automaticamente qualquer JSON 16×16 importado pelo usuário em mini-voxels 3D sobre a cabeça.
7. **Móveis pontuais do 2D ausentes no `agent-office-3d`:** `reception_desk` (mesa do Chefe / recepção / Suporte), `printer`, `microwave`, `vending_machine`, `bench`, `trash_bin`, `shelf_wall` e `rug`.
8. **Identidade nos detalhes:** emblema do provedor (Claude, Codex, Antigravity, Grok) como decal 32×32 no peito da camiseta e placa na parede Norte com o ícone de cada projeto (`officeProjectMarks`).

### 5.6 Painel de Detalhes e Estatísticas do Agente (`2D` e `3D`)
Novo componente UI em Vanilla JS/CSS (`plugin/panel/agent-detail.js` + estilos em `plugin/panel/office.css`), acoplado à direita do `<main>` (sobreposição em telas estreitas, coluna fixa em telas largas), respeitando todas as variáveis `--ui-*` do `office-theme.js`:

- **Acionamento (decisão do dono):** **1 clique em qualquer agente (no 2D ou no 3D)** abre/atualiza o painel lateral para aquele agente **e** dispara imediatamente `focus(agent)` para focar o terminal ou abrir a worktree no Orca.
- **Cabeçalho:** avatar colorido com inicial/ícone do provedor, nome atual (com botão rápido para abrir o diálogo `Renomear agente`), provedor + tipo (`Chat` / `Terminal`), badge de estado (`Trabalhando`, `Aguardando`, `Ocioso`, `Concluído`, `Bloqueado`) e botão fechar (`×` / `Esc`).
- **Barra de ações:**
  - **Seguir com a câmera** (toggle ativo — acompanha o agente em movimento no 2D e no 3D);
  - **Focar** (centraliza a câmera no agente uma vez);
  - **Abrir no Orca** (reaciona `focus(agent)` a qualquer momento).
- **Grade de estatísticas e contexto:**
  - **Estado:** nome do estado + motivo/pergunta (`awaiting.question`, se aguardando) + tempo decorrido (`há 14s`, atualizado a cada 1s);
  - **ID / Sessão:** ID curto com botão **Copiar** (e ID completo em `title`);
  - **Tarefa atual:** último prompt resumido (via `agent.prompt.before`, quando disponível) ou pergunta pendente;
  - **Ferramenta:** ferramenta em uso ou última ferramenta (`agent.tool`, destaque visual);
  - **Projeto e Worktree (Estação):** nome da sala/projeto e da worktree/branch;
  - **Chamadas de ferramenta (`Tool calls`):** contador acumulado na sessão do worker;
  - **Erros:** contador de erros + resumo/horário do último erro (quando observável em `agent.tool.after`);
  - **Skills / Chapéu:** skills detectadas e chapéu ativo;
  - **Último evento:** tempo relativo (`agora`, `há 12s`).
- **Seções de lista:**
  - **Estagiários (Subagentes)** ativos (`agent.helpers.subagents`) com descrição;
  - **Corujas (Comandos em segundo plano)** ativos (`agent.helpers.monitors`) com descrição;
  - **Atividade recente:** linha do tempo cronológica (últimos 12–15 eventos com horário `HH:MM:SS`: início de turno/prompt, uso de ferramenta, mudança de estado, aguardando resposta, erro).
- **Extensão no `worker.ts` e `office-types.ts`:**
  - Novo campo opcional `telemetry?: AgentTelemetry` em `OfficeAgent` (`currentTask?`, `toolCount`, `errorCount`, `lastError?`, `lastEventAt?`, `recent`: máx. 15 itens curtos).
  - Alimentado em memória pelos hooks já registrados em `worker.ts` (`agent.prompt.before`, `agent.tool.before`, `agent.tool.after`, `agent.status.changed`) — sem novas permissões no `orca-plugin.json` e truncando textos curtos para respeitar `snapshot-limit.ts`.
  - Modo demonstração (`demo(step)` em `office.js`) popula telemetria fictícia realista para todos os agentes, permitindo inspecionar o painel completo offline.

### 5.7 Build, Testes e Atribuições
- **Fontes 3D:** `plugin/panel/vendor/office-3d-src/` (TypeScript puro) + dependência `three` instalada fora de `plugin/` (ex.: `tools/office-3d/package.json` com `node_modules/` ignorado no `.gitignore`) para manter `plugin/` limpo para `orca plugin validate`.
- **Script de build:** `scripts/build-3d.sh` empacota `plugin/panel/vendor/office-3d.js` (IIFE, `--target=es2022`, `--legal-comments=none`, banner MIT).
- **Licenças:** atualizar `NOTICE.md` e `plugin/panel/THIRD_PARTY.md` com MIT completa de `Agent Office 3D` (© 2026 Vitor Menoli, commit `2972f1b`) e `Three.js` (MIT).
- **Testes automatizados (`node --test` + `orca plugin test plugin`):**
  - Testes puros de matemática 3D (mapeamento 2D↔3D, alinhamento da faixa de 3 tiles da parede Norte, recorte de paredes por azimute, voxelização de chapéus 16×16, cobertura de 100% dos tipos de móveis de `room-modules.js` + `chief-room.js`).
  - Testes do painel de detalhes (`agent-detail.test.mjs`) e da coleta de telemetria no worker (`worker.test.ts`).
  - Validação final: `orca plugin validate plugin`, `orca plugin test plugin`, `node --test plugin/panel/*.test.mjs` e `node scripts/check-privacy.mjs`.

---

## 6. Entrega em Duas Fatias Verticais

### Fatia 1 — Núcleo 3D + Switch `2D | 3D` + Painel de Detalhes do Agente
- Infraestrutura de build (`scripts/build-3d.sh` → `vendor/office-3d.js`) + atribuições (`NOTICE.md`, `THIRD_PARTY.md`).
- Telemetria em memória no `worker.ts` (`office-types.ts`) + dados demo em `office.js`.
- Painel lateral de detalhes do agente (`agent-detail.js`) funcionando em 2D e 3D (1 clique abre o painel + foca no Orca; ações Seguir/Focar/Abrir no Orca; estatísticas, estagiários, corujas e atividade recente).
- Switch `2D | 3D` na toolbar + persistência + fallback WebGL + botões de rotação 3D.
- Câmera híbrida + recorte automático de paredes + alinhamento da parede Norte (faixa de 3 tiles) + sincronização de minimapa e modo Seguir.
- Paleta `SHINIER`, iluminação de estúdio, piso de mármore, corredores/portas multi-salas, placa oficial (com fallback seguro em `file://`) e integração com `Personalizar`.
- Todos os móveis e decorações reaproveitados do `agent-office-3d`, personagens 3D animados (Chefe, Suporte, Agentes), monitores acesos, rótulos projetados e raycasting para cliques.

### Fatia 2 — Elementos Exclusivos Shinier Remodelados em 3D + Polimento
- Mesa de sinuca 3D + tacos + animações dos 4 lugares da Sala do Chefe.
- Robôs 3D dos bots com visor texturizado do ícone customizado + clique e menu de contexto (botão direito).
- Corujas 3D voadoras + Estagiários mini-3D com tablet/livro/folha.
- Gaveteiros de arquivos 3D clicáveis na parede Leste com rótulos.
- Chapéus de skill 3D (6 modelos clássicos + voxelizador automático para JSON 16×16).
- Móveis pontuais restantes (`reception_desk`, `printer`, `microwave`, `vending_machine`, `bench`, `trash_bin`, `shelf_wall`), emblemas de provedor na camiseta e placas/ícones Lucide de cada projeto.
- Validação de performance (pausa real em 2D, `prefers-reduced-motion`, 8+ salas) e checagem completa (`orca plugin validate`, `orca plugin test`, `check-privacy.mjs`).

---

## 7. O Que Fica a Critério do Implementador (Builder)
- Organização interna dos arquivos dentro de `plugin/panel/vendor/office-3d-src/`.
- Calibração fina do ângulo isométrico padrão (`38°–45°`), altura exata das paredes (`2.4–2.8`), intensidades de iluminação e curva de suavização do recorte de paredes.
- Estratégia interna de cache e `dispose()` de texturas canvas e geometrias ao reconstruir salas.
- Versão exata do pacote `three` no diretório de build compatível com o `esbuild` do repositório.
