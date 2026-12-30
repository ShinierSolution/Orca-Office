# Shinier Office

Painel local do Orca que mostra projetos como salas, worktrees como mesas e agentes e bots como personagens. A demonstração offline abre em [plugin/panel/index.html](plugin/panel/index.html).

> Todas as imagens abaixo vêm do **modo de demonstração**, com projetos e agentes fictícios.

![Visão geral do escritório](docs/screens/readme-visao-geral-mock.png)

![Modo 3D com troca instantânea 2D | 3D](docs/screens/readme-modo-3d-mock.png)

## O que já funciona

### Escritório
- **Cada projeto do Orca vira uma sala** e **cada worktree vira uma estação de trabalho**. As salas ficam ligadas por corredores, e o mapa se reorganiza quando projetos abrem ou fecham.
- **Cenários montados por módulos**, com a arte do Habblaud recolorida na marca Shinier: ilhas de mesas, estações em pares, copa, plantas, bancos e tapetes. A decoração é sempre a mesma para a mesma sala e respeita regras de bom senso: nada encavalado, nada cobrindo portas, no máximo uma planta por ilha.
- **Arquivos na parede direita:** cada pasta do projeto vira um arquivo de gavetas. Clicar abre a pasta e os arquivos no Orca; "Mais…" só aparece quando não cabem todos.
- **Navegação:** arrastar move a visão (sem selecionar texto sem querer), zoom com os botões ou a roda do mouse, "Centralizar", "Visão geral" e minimapa no canto.
- **Modo 3D com troca instantânea (`2D | 3D`):** alterna em tempo real entre o mapa 2D em pixel art e a cena 3D procedural em Three.js com a identidade visual da Shinier (móveis e decoração adaptados de Agent Office 3D + sinuca, robôs, corujas, estagiários, chapéus, quadros de logo HD e gaveteiros remodelados em 3D). Inclui órbita 360° (`⟲` `⟳`), inclinação vertical (`↑` `↓`), recorte automático de paredes frontais e fallback automático para 2D sem WebGL.
- **Janela flutuante e tela cheia (`⛶`):** clicar em `⛶` no painel do Orca abre o escritório ao vivo em uma janela flutuante limpa (modo app do navegador, sem barra de abas/URL, arrastável para outro monitor); dentro da janela flutuante, o mesmo botão `⛶` (ou `F11`) alterna tela cheia real, mantendo todos os cliques e focos sincronizados com o Orca.

![Sala de projeto com agentes e corujas](docs/screens/readme-sala-projeto-mock.png)

### Agentes como personagens
- **Cada agente (Claude, Codex, Grok, Antigravity…) é um personagem** sentado na estação da sua worktree. O nome mostrado é o início do título do chat.
- **Estados visíveis:** trabalhando (tela do computador acesa), ocioso (fica na mesa e, depois de 3 minutos, vai dormir no apartamento) e aguardando você (vai para a Sala do Chefe).
- **Aguardando resposta:** quando o agente termina a vez com uma pergunta, ele vai para a Sala do Chefe e mostra a pergunta numa dica. Volta para a mesa assim que começa a processar a resposta.
- **Estagiários:** cada subagente aberto pelo agente aparece como um mini-personagem com a mesma camiseta, sem limite visual. Ocupa um assento livre com tablet, usa um livro na estante ou uma folha na impressora. Sem vaga, fica em pé com tablet perto da mesa do agente. Some quando termina.
- **Corujas:** cada comando em segundo plano aparece como uma coruja voando em volta da mesa. Ela some quando o comando termina.
- **Bots viram robôs:** cada bot criado no Orca aparece como um robô com o ícone dele no visor, sem sala, mesa nem cama própria. Ele fica na sala do projeto vinculado (ou na Sala do Chefe, se o bot for geral) e passeia só dentro dela, parando ao lado das cadeiras sem pisar em mesas ou móveis. Clique no robô para abrir o chat do bot; com o botão direito você abre o chat, troca ou restaura o ícone (imagem PNG, JPEG ou WebP de até 128 KiB) e escolhe a sala (ou volta para "Automático").
- **Clicar** num personagem ou estação foca o terminal ou abre a worktree no Orca e abre o **Painel de Detalhes do Agente** (em 2D e 3D) com estado e duração ao vivo, tarefa/prompt atual, ferramenta em uso, contagem de chamadas (`tool calls`) e erros, estagiários e corujas ativos, linha do tempo recente e botões **Seguir com a câmera**, **Focar**, **Abrir no Orca** e **Renomear**.

![Robô 3D em detalhe na Sala do Chefe](docs/screens/readme-robo-3d-zoom.png)

![Painel de detalhes do agente no modo 3D](docs/screens/readme-painel-detalhes-mock.png)

![Estações de trabalho de uma sala grande](docs/screens/readme-estacoes-mock.png)

### Sala do Chefe interativa
Planta fixa com o Chefe no centro. Quem está aguardando você ocupa os lugares **por ordem de chegada**, e a fila anda quando alguém sai:

1. 4 cadeiras em frente à mesa do Chefe;
2. sinuca (2 jogando nas pontas, 2 de taco na mão);
3. sofá e poltronas vendo TV (a TV só acende com alguém sentado);
4. mesa de reunião com 6 lugares;
5. estantes de leitura;
6. 3 fliperamas, com passagem entre eles;
7. fila perto da saída, sem limite.

![Sala do Chefe com 30 agentes aguardando](docs/screens/readme-sala-do-chefe-mock.png)

![Sinuca original em pixel art](docs/screens/readme-sinuca-galeria.png)

### Suporte, apartamentos e personalização
- **Sala de Suporte** ligada a um projeto do Orca (menu "Vincular a outro projeto…"), com atalhos para personalizar o escritório, refazer o Chefe, pedir mudança no plugin e gerar chapéus.
- **Personalizar escritório:** botão "Personalizar" na barra de ferramentas para trocar o nome do painel, o logo principal e as cores de fundo do sistema e do mapa de forma independente, salvando no armazenamento local do plugin.
- **Apartamentos** na barra lateral: um por projeto, um quarto por worktree e uma cama por agente. Clicar abre a worktree, e o botão direito em qualquer cama permite definir um nome fixo para o agente no lugar do título do chat (ou voltar ao título do chat).
- **Chapéus por skill:** descritores 16×16 importados como JSON, com prévia e aprovação antes de salvar.
- **Prévia do Chefe:** escolha de até 4 fotos que ficam só no armazenamento local do plugin. A geração ainda é simulada.
- **Item na barra de status** do Orca para abrir o painel.

## Requisitos
- Orca >= 1.4.309 (Host API 1.10, `manifestVersion: 2`).
- `git` e a CLI `orca` no PATH. Para clonar o repositório privado, `gh auth login` ou chave SSH.
- **Para apenas usar o plugin:** nenhuma dependência `npm` adicional é necessária — o bundle 3D (`plugin/panel/vendor/office-3d.js`) já vai pré-compilado offline no repositório.
- **Para janela flutuante limpa (`⛶`):** opcionalmente um navegador Chromium (Chrome, Chromium, Brave, Edge, Vivaldi ou Opera) instalado para abrir sem barra de abas/URL; sem eles, abre no navegador padrão do sistema.
- **Para desenvolver ou editar o motor 3D (`plugin/panel/vendor/office-3d-src/`):** Node.js >= 22 e as dependências isoladas em `tools/office-3d/` (`three`, `esbuild`, `typescript`, `@types/three`, fora da pasta `plugin/`):

```bash
npm --prefix tools/office-3d ci
bash scripts/build-3d.sh
```

## Passo a passo
1. Crie uma pasta vazia, por exemplo `~/orca/shinier-office-instalador`.
2. No Orca, adicione essa pasta como projeto novo.
3. Abra um primeiro agente (Claude, Codex etc.) nesse projeto.
4. Dê a ele o **PROMPT MESTRE** de [docs/PROMPT-MESTRE.md](docs/PROMPT-MESTRE.md). Ele clona o repositório, valida, testa e, com sua confirmação, roda `orca plugin dev load plugin`.
5. O Orca pede consentimento com uma impressão digital. **A aprovação é sempre feita por você**, no seu terminal (`--approve` com a impressão digital mostrada). O agente nunca aprova.
6. Verifique: "Shinier Office" aparece na barra lateral do Orca e `orca plugin list` lista `shinier-office` ativo. Abra o painel e confira se seus projetos aparecem como salas.

## Permissões

| Permissão | Uso |
| --- | --- |
| `workspace:read` | Consultar projetos, worktrees e terminais. |
| `agent:read` | Consultar agentes e acompanhar mudanças de estado. |
| `workspace:write` | Focar o terminal ou abrir a worktree ao selecionar. |
| `storage:own` | Guardar posições, pedidos e descritores de chapéus e as prévias locais do Chefe. |

## Privacidade
Nada sai da sua máquina: o plugin não envia dados a servidores externos. As fotos do Chefe ficam só no armazenamento local do plugin (`storage:own`) e a geração é simulada. Quando você clica em `⛶` para destacar a janela, o worker sobe sob demanda um servidor HTTP/SSE vinculado exclusivamente a `127.0.0.1` (somente loopback local), protegido por token aleatório da sessão e checagem de origem/cabeçalho anti-CSRF, encerrado automaticamente quando o plugin desativa.

## Limites conhecidos
- Projetos com apenas abas de arquivo, diff ou navegador podem ficar ausentes. A Host API expõe terminais e agentes para esta detecção.
- Hooks de ferramentas podem estar indisponíveis em SSH/WSL. O painel usa os estados que o Orca publicar.
- Skills não têm evento nativo de aplicação. O worker usa menções em prompts observáveis ou leitura de `SKILL.md`, e gera pedidos locais para arquivos que consegue associar sem ambiguidade ao catálogo instalado.
- Os chapéus são importados como JSON e aprovados no painel. A geração de imagens do Chefe é simulada.
- **Sala do robô:** o Orca não expõe por API pública a qual projeto o bot está vinculado. O plugin tenta ler esse vínculo do banco interno do Orca (somente leitura, só o registro de bots). Se uma versão futura do Orca mudar esse formato, o robô fica na Sala do Chefe até você escolher a sala pelo botão direito (a escolha manual sempre vale).

## Atualizar
Na pasta clonada: `git pull`, depois `orca plugin validate plugin` e `orca plugin test plugin`. Para uma cópia estável com backup, use `scripts/aplicar.sh DIRETORIO_DEV DIRETORIO_ESTAVEL` (veja [docs/FLUXO-ESTAVEL-DEV.md](docs/FLUXO-ESTAVEL-DEV.md)). Se a versão pedir novas permissões, o Orca pedirá novo consentimento.

## Desinstalar / voltar
`scripts/voltar.sh DIRETORIO_ESTAVEL` restaura a cópia anterior guardada em `DIRETORIO_ESTAVEL.previous`. Para remover o plugin por completo, use a gestão de plugins do Orca (`orca plugin --help`) e apague a pasta clonada.

## Contribuir
Abra uma issue ou PR. Antes, rode `orca plugin validate plugin` e `orca plugin test plugin`. Não inclua imagens pessoais nem a marca Shinier em forks (veja `NOTICE.md`).

## Licença
MIT (`LICENSE`, © 2026 Shinier Soluções Empresariais Tecnológicas LTDA), com atribuições em [NOTICE.md](NOTICE.md). Marca e logotipos Shinier (`brand-assets/`, `plugin/panel/brand/`): todos os direitos reservados.

## Pastas e caminhos

```
Orca-Office/                 ← pasta-mãe (projeto no Orca)
  Orca-Office-Github/        ← este repositório (plugin, docs, scripts)
  referencias/               ← repositórios clonados só para leitura (Habblaud, agent-office-3d etc.; fora do Git)
```

Nenhum caminho absoluto fica no código do plugin. Os scripts de desenvolvimento resolvem as referências por `scripts/paths.mjs`: variável `ORCA_OFFICE_REFS`, depois `orca-office.config.json` (relativo à raiz do repositório), depois `../referencias`. Para conferir: `node scripts/paths.mjs`.

## Privacidade antes de publicar

O `.gitignore` deixa de fora tudo o que é do ambiente de quem desenvolve: capturas do painel real, diário de tarefas e diagnósticos (nomes de projetos, títulos de chats, ids), fotos, configuração local e estado do plugin. O plugin guarda posições, vínculo do Suporte e descritores do Chefe no `orca.storage` do próprio Orca, não neste repositório. Antes de cada commit rode:

```bash
node scripts/check-privacy.mjs
```

Ele falha se achar caminhos locais, e-mails, ids do Orca, imagens embutidas, segredos ou os nomes reais dos seus projetos (lidos com `orca project list`).

## Próximas sprints

1. **Modo de edição** — lápis no canto da sala para mover e girar móveis, trocar arquivos de lugar e mudar o piso, salvando por sala no armazenamento do plugin. Regras: móvel nunca cobre porta e cada estação mantém o espaço da cadeira.
2. **Pisos, paredes e catálogo** — tipos de piso por sala (mármore, madeira, carpete, xadrez, cimento queimado), paredes e uma biblioteca de móveis.
3. **Sprites novos** — os módulos do catálogo que ainda não têm arte: console de videogame, mesa de pé, quadro kanban, módulos laterais e outros.
4. **Chefe a partir de fotos** — até 4 fotos suas viram o personagem do Chefe. As fotos ficam só na sua máquina, e um aviso diz qual serviço vai recebê-las antes de qualquer envio.
5. **Chapéus por skill** — revisar a geração e a aprovação e completar os scripts de aplicar e voltar.
6. **Abas no computador da mesa** — clicar no computador de uma estação lista as abas daquela worktree. Depende de uma API do Orca para listar abas de documentos.
7. **Focar um chat específico** — clicar no personagem abre exatamente o chat dele. Depende de uma API do Orca para focar um chat por id.
8. **Aguardando para todos os provedores** — hoje a ida à Sala do Chefe usa o histórico do chat. Alguns provedores (como o Grok) aparecem como "concluído" em vez de "aguardando" e ainda não vão para lá.
9. **Polimento** — aviso transitório de worktrees arquivadas, gavetas dos arquivos com visual próprio e ajustes finos de desempenho em salas muito grandes.
