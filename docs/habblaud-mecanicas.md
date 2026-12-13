# Mecânicas de sala do Habblaud

O bundle clássico `plugin/panel/vendor/habblaud.js` expõe `habblaudArt` e `habblaudWorld`. Gere-o com `bash scripts/build-art.sh`. Rode o teste de fumaça com `node scripts/smoke-habblaud-world.mjs`.

## Descrição da sala

`habblaudWorld.layoutProjectRoom({id, slot, seed}, theme)` devolve um `AreaLayout` de 16 × 12 tiles. Cada tile corresponde a 16 pixels. O slot determina o endereço na planta do Habblaud e a semente controla o espelhamento e a decoração. `floors`, `rugs` e `walls` são retângulos em pixels do mundo. `furniture`, `walkable`, `blocked` e `door` usam tiles. As peças apresentam largura e profundidade de ocupação em `habblaudArt.FURNITURE`. `wallItems` usam centro e rodapé em pixels.

A ilha tem três pares face a face, com três mesas `desk_back` na fileira norte e três `desk` na fileira sul. Os pés das cadeiras permanecem em tiles caminháveis. `SpotDef.tx/ty` é o destino inteiro do A*. `SpotDef.x/y` é o ponto final onde os pés se encaixam no sprite. O `deskId` do spot aponta para a peça da mesa e `furnitureId` para a cadeira. `dir` orienta o personagem em direção à mesa. `SpotRegistry` fornece a reserva de spots para fluxos que precisem de ocupação dinâmica.

`habblaudWorld.mountRoom({id, slot, seed, palette, desks})` associa até três worktrees às colunas por ordem recebida. Cada `desks[i]` de entrada contém `id` e `agentIds`. O `deskId` no nível da associação identifica a worktree, enquanto o `deskId` dentro do spot identifica a peça. Cada grupo recebe até dois assentos. Os demais agentes aparecem com `spot: null`, permitindo que o chamador distribua o excedente antes de desenhar.

## Decoração e camadas

A semente seleciona o canto de reunião, a decoração dos cantos inferiores, plantas e itens de apoio. Paredes recebem itens via `wallItems`. Tapetes são camadas sobre o mármore, sob a ilha e na entrada. O `AreaBuilder` reúne descrições locais de piso, tapete, parede, móveis, spots e bloqueios e resolve as coordenadas absolutas.

`WalkGrid` e `PathFinder.find(sx, sy, gx, gy, out)` recebem coordenadas inteiras. A busca usa quatro direções e penaliza curvas e assentos intermediários. O vetor plano exclui a partida e inclui o destino. A grade de `mountRoom` cobre o endereço da sala na planta do Habblaud. Use `paintArea` sobre uma grade comum para conectar áreas.

`seatedPose(spot, pose)` devolve os pés, direção, pose e profundidade. `compareDepth` ordena por Y e resolve empates entre partes. Para a cadeira, ordene a base no Y da âncora, o personagem no `sortY` do spot (base + 0,25 na ilha) e o encosto em base + 0,5. `buildAreaVis` prepara piso, tapetes, paredes e âncoras da mobília para Canvas 2D. `redrawSet` ajuda a redesenhar móveis que passam à frente da região ocupada por um ator.

## Encaixe no snapshot

- `rooms[].id` identifica a área e alimenta uma semente estável. O `slot` da demonstração segue a referência e precisa de adaptação para os retângulos procedurais do Shinier Office.
- Agrupe `desks` por `roomId` e `agents` por `deskId`. Use IDs estáveis para vincular a worktree aos pares e as sessões às cadeiras. A ordem de entrada decide quais worktrees ocupam primeiro as colunas disponíveis.
- O snapshot do Shinier continua sendo a origem de foco, estados, telas e agentes dormindo. O dimensionamento para salas maiores, corredores, portas e apartamentos continua em `layout.js` e `company-path.js` até a integração.

O renderer completo do Habblaud usa câmera, simulação global, tráfego e ciclo de vida de salas. O servidor e o store alimentam presença, atividade, sessões e o manifesto de arte de parede. A cópia seleciona as funções locais de montagem, navegação, spots e camadas. Foram preservados os tipos de arte opcional, sem o carregador de manifesto, acesso a servidor ou store. A galeria passa `null` para a arte opcional e desenha tudo localmente.
