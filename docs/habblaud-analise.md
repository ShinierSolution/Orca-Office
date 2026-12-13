# Habblaud — análise para o Shinier Office

Referência local no commit `3c59c8d`. Análise estática do código.

## 1. Arquitetura

| Pasta | Responsabilidade |
| --- | --- |
| `server/` | Processo Node. `server/index.ts` reúne fontes por provedor. `server/model/office.ts` agrega presença, salas e atividades. `server/http/app.ts` expõe a API e `server/http/sse.ts` publica as mudanças. |
| `client/` | Aplicação TypeScript/Vite. `client/src/main.ts` inicia a página, `net/store.ts` consome os dados, `world/` simula e desenha o escritório, `art/` produz a arte e `ui/` cuida dos painéis. Esses caminhos são relativos a `client/src/`. |
| `shared/` | Contrato comum em `shared/types.ts`, normalização de atividades em `shared/activity.ts`, aparência em `shared/appearance.ts` e tipos da camada World em `shared/world/`. |
| `mod/` | Plugins do Claude Code em `mod/habblaud/`, `mod/habblaud-permissoes/` e `mod/habblaud-mensagens/`. O hook do Codex fica em `mod/habblaud-codex/hook.mjs`. Instalação e configuração em `scripts/`. |

## 2. Renderização do escritório

- **Engine.** Canvas 2D com loop de `requestAnimationFrame` em `client/src/world/index.ts` e composição em `client/src/world/render/renderer.ts`. `client/src/world/sim/sim.ts` concilia snapshots com as salas e os personagens. A movimentação usa a grade e o A* em `client/src/world/path/`.
- **Salas e mesas.** `client/src/world/layout/building.ts` monta o prédio. `client/src/world/layout/room.ts` define o layout, com uma ilha de seis lugares que vincula mesas `desk`/`desk_back` às cadeiras por `deskId`. `client/src/world/sim/spots.ts` gerencia os lugares e `client/src/art/furniture/office.ts` desenha o mobiliário.
- **Sprites.** Personagens, móveis, pisos, paredes e ícones são pixel art desenhada por código em `client/src/art/`. `core/pixbuf.ts` e `core/sprite.ts` dão suporte aos sprites. `character/render.ts` compõe a aparência e as poses, a partir da semente e das peças opcionais em `AgentInfo.parts`. Caminhos relativos a `client/src/art/`.
- **Monitores e acessórios.** `client/src/world/sim/behavior.ts` mapeia `activity.kind` para modos do PC, como `web` → `browser` e `skill` → `tasks`. `client/src/art/dynamic.ts` desenha telas dinâmicas. `shared/appearance.ts` e `client/src/art/character/render.ts` já suportam boné, gorro, fones, óculos, brincos e laço. A associação entre skill e acessório exigiria uma regra no Shinier Office.

## 3. Contrato de dados

`GET /api/stream` entrega JSON em eventos SSE nomeados. O cliente usa `EventSource` em `client/src/net/store.ts`. A conexão recebe um snapshot completo e até 50 itens recentes do feed. O servidor agrupa atualizações, com snapshots limitados a aproximadamente um por 200 ms. Contrato em `shared/types.ts` e emissão em `server/http/sse.ts`.

| Evento | Conteúdo |
| --- | --- |
| `snapshot` | `OfficeSnapshot` com revisão, relógio, salas, agentes, contas e metadados. Cada agente tem ID, sessão, sala, provedor, papel principal/subagente, estado, atividade atual ou mais recente, histórico breve, tarefas e aparência. |
| `feed` | Lote de `FeedItem` com agente, sala e a atividade correspondente. |
| `notice` | Aviso individual com nível, texto, horário e associação opcional a agente ou sala. |

Os estados são `working`, `waiting`, `idle`, `shell`, `done` e `offline`. A atividade inclui categoria, ícone, texto, horário e, quando disponível, ferramenta bruta e detalhe. A atividade recente pode permanecer visível após o uso da ferramenta. Cruzar atividade com estado evita tratar o último evento como uma execução ainda ativa.

- **Claude Code.** `server/sources/watcher.ts` observa os registros `~/.claude*/sessions/<pid>.json` e acompanha os transcripts `projects/**/*.jsonl`. Os registros dão presença e estado. `server/sources/transcript.ts`, `server/sources/subagents.ts` e `shared/activity.ts` extraem ferramentas, atividade e personagens vinculados ao agente principal. Os mods complementam o fluxo com uso, permissões e mensagens. O plugin de permissão fica em `mod/habblaud-permissoes/hooks/`.
- **Codex.** `scripts/codex-install.ts` registra hooks para início/fim de sessão, prompt, antes/depois de ferramenta, fim do turno, início/fim de subagente e permissão. `mod/habblaud-codex/hook.mjs` envia os eventos a `POST /api/codex/events`. `server/sources/codex/source-hooks.ts` e `live.ts` tratam o fluxo ao vivo. A fonte também acompanha rollouts JSONL e locks de threads, em `rollout.ts`, `locks.ts` e `source-scan.ts`, na mesma pasta.
- **Outras fontes.** `server/sources/source.ts` define a abstração de provedores. `server/external/http.ts` e `server/sources/external/source.ts` já aceitam eventos externos por HTTP e servem de referência para a normalização do Orca.

## 4. Reaproveitamento para o Orca

**Quase direto.** Canvas, composição de sprites, mobiliário, poses sentadas, grade e A*, animações e modos de monitor. O protocolo SSE e o store também podem ser mantidos se o adaptador produzir snapshots compatíveis.

| Entidade do Orca | Adaptação necessária |
| --- | --- |
| Projeto aberto → sala | Usar a identidade do projeto fornecida pelo Orca. Hoje a sala deriva do caminho normalizado associado às sessões e o ciclo de vida acompanha os agentes. Um projeto aberto precisa continuar visível quando estiver vazio. Ver `server/model/office.ts`, `server/model/rooms.ts` e `client/src/world/sim/sim.ts`. |
| Worktree → mesa | Associar mesas a IDs estáveis de worktree e adaptar o layout e a ocupação quando a quantidade exceder a ilha padrão. Definir assentos quando houver vários agentes na mesma worktree. Ver `client/src/world/layout/room.ts` e `client/src/world/sim/spots.ts`. |
| Agente → personagem sentado | Vincular o personagem à mesa da worktree e adaptar as transições de comportamento. Hoje, em descanso, um agente pode sair da mesa. Reutilizar o modo de navegador do PC. Para planilhas, acrescentar um modo de tela ou mapear a categoria para o modo de documentos na primeira versão. Ver `client/src/world/sim/behavior.ts` e `client/src/art/dynamic.ts`. |
| Bot → personagem entre janelas | Modelar bot como entidade distinta e fornecer destinos de janela ao simulador. Reutilizar os sprites de caminhada e o A*. |
| Skill aplicada → acessório | Usar o evento de aplicação do Orca para sobrepor temporariamente o acessório à aparência escolhida. `activity.kind = 'skill'` representa atividade recente e, por si só, não informa a vigência da skill. |

Os pontos acoplados são descoberta de contas/sessões, leitores de transcripts e rollouts, hooks e ações de permissão, terminal e mensagens de cada provedor. Para o escritório do Orca, o adaptador precisa fornecer a topologia e o ciclo de vida de projeto, worktree, janela, agente, bot e skill. Os leitores do Habblaud são candidatos a enriquecer a atividade de Claude/Codex se o Orca não publicar o detalhe necessário. A disponibilidade desses eventos no Orca fica fora desta análise do repositório de referência.

## 5. Assets e licenças

| Item | Formato e localização |
| --- | --- |
| Quadros e pôsteres | 28 PNGs em `client/public/assets/art/`: 11 quadros, 11 versões emolduradas em `framed/` e seis pôsteres. |
| Marca e interface | Dez PNGs em `client/public/assets/brand/` (logos, ícones e placas), mais `illustrations/empty-office.png` e `og-image.png`. `client/public/assets/manifest.json` inventaria os assets. |
| Arte procedural | Sprites, personagens, acessórios, móveis, superfícies, telas e ícones gerados por TypeScript em `client/src/art/`. A fonte pixel do canvas também é definida em código, em `client/src/art/pixelfont.ts`. |
| Tipografia da interface | Pixelify Sans via `@fontsource/pixelify-sans` em `package.json` e fontes do sistema definidas em `client/src/ui/styles.css`. |
| Sons | Web Audio com osciladores e ruído sintetizado em `client/src/audio/synth.ts`, com agendamento em `scheduler.ts` na mesma pasta. |
| Material de documentação | Capturas PNG e GIF em `docs/screenshots/`. |

- **Código e arte procedural.** A referência publica o projeto sob MIT em `LICENSE`. Preservar o aviso de copyright e o texto da licença ao redistribuir código reaproveitado, inclusive o código que gera sprites e sons.
- **Imagens e marca.** A seção License do `README.md` identifica os PNGs como gerados por IA e convertidos em pixel art. `scripts/assets/specs.json` e `scripts/assets/generation-log.json` registram modelos e prompts. Em imagens reaproveitadas, conferir os termos aplicáveis à geração e eventuais referências reconhecíveis. Usar marca e sinalização próprias da Shinier.
- **Fontes.** Pixelify Sans usa SIL OFL 1.1. Se a fonte for distribuída com o plugin, incluir seu aviso de copyright e sua licença. [Licença da Pixelify Sans](https://raw.githubusercontent.com/google/fonts/main/ofl/pixelifysans/OFL.txt)
