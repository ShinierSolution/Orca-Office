# Catálogo ampliado de módulos de ambiente (mosaico)

Complementa `algoritmo-ambientes.md` seção 9. Tile = 16 px (`TILE` em `habblaud-ref/client/src/art/api.ts`).

## 0. Convenções do formato

```
{ id, nome, w, h, exige_parede: none|edge|corner, tapete: {w,h,cor}|null, assentos: n, pecas: [{tipo,x,y,rot}] }
```
- `x,y` = canto superior esquerdo do footprint, em tiles locais; `rot`: 0 = frente para baixo (sul), 180 = para cima (norte), 90 = leste, 270 = oeste (igual à seção 9.3).
- Peças `mount: wall` (tv, whiteboard, painting, window, poster, clock, mirror, shelf_wall, sign) vão na face da parede: `x` = coluna central, `y` = `wall`. Só existem em módulos `edge`/`corner`.
- Direção de poltrona/cadeira de café/sofá: no atlas do Habblaud é a `variant` (`up|down|left|right`; sofá `up|down`); `rot` do módulo é convertido para variant.
- Cadeira de mesa de trabalho: `office_chair` (de costas, olha para cima) ao sul da mesa; `office_chair_front` (olha para baixo) ao norte de `desk_back`.
- **REGRA OBRIGATÓRIA mantida**: módulos `W*` têm `#office_chair == #desk(+desk_back)` e cada cadeira encosta em exatamente uma mesa. Mesa de pé (`WS`) não tem cadeira e não conta como lugar sentado.
- Marcação de arte: `[OK]` = sprite já existe no atlas do Habblaud; `[NOVO]` = sprite a desenhar (lista na seção 6).

## 1. Ambientes do Habblaud (core.ts / room.ts)

Salas do núcleo: 16x12 tiles cada (interior jogável 14x9). Sala de projeto: 16x12 (interior 14x9, colunas 1-14, linhas 2-10).

| Ambiente | Tamanho | Peças (tipo x qtd) | Pontos de uso (spots) |
|---|---|---|---|
| Recepção (`core:recepcao`) | 16x12 | elevator x2, sign, clock, painting (parede); plant_tall x3, plant_small x2, reception_desk (3x1), filing_cabinet, armchair x2 (assentos), coffee_table, bench (2x1, 2 assentos), water_cooler, glass_partition x6; piso marble, 2 tapetes | elevator, water, talk x2 |
| Banheiros (`core:banheiros`) | 16x12 | mirror x3, clock, poster (parede); sink x3, toilet_stall x3 (2x2), trash_bin x2, plant_small x4, plant_tall x2, bench (2 assentos); piso tile_white | sink, stall |
| Copa (`core:copa`) | 16x12 | fridge, counter x3 (plain/drawers), counter_sink, coffee_machine x2, microwave, vending_machine, water_cooler, shelf_wall, poster(coffee), clock, window x2; meeting_table x2 (3x2) + 12 cafe_chair; cafe_table x2 + 4 cafe_chair; plant_small, plant_tall x2, trash_bin, glass_partition x10; piso tile_check | fridge, sink, coffee x2, snack, water, window x2, talk |
| Lounge (`core:lounge`) | 16x12 | tv, painting (parede); sofa (3x1, 3 assentos), coffee_table, armchair x2, pingpong_table (3x2), arcade x2, bookshelf (2x1), binder_shelf, beanbag x3, plant_small, plant_tall x3, printer, floor_lamp; piso wood, 2 tapetes | pingpong x2, arcade x2, shelf, watch x2, talk |
| Copa/Lounge compacto (`layoutBreakRoom`) | 16x12 | fridge, counter_sink, coffee_machine x2, vending_machine, water_cooler, poster, tv; cafe_table x2 + 4 cafe_chair; sofa, coffee_table, armchair x2, beanbag x3, floor_lamp, trash_bin, plantas | idem |
| Sala de projeto (`room.ts`) | 16x12 | ilha 3x2 (desk x3, desk_back x3, office_chair x3, office_chair_front x3 = 6 lugares); whiteboard, sign, clock, poster, window, light_switch (parede); bookshelf, plant_tall, binder_shelf/printer/floor_lamp/filing_cabinet (coluna); canto de reunião (meeting_table+4 stool, OU 2 cafe_table+4 stool, OU coffee_table+2 armchair+3 beanbag) e 2 cantos sorteados: `rest` (2 beanbag), `print` (printer, binder_shelf x2, filing_cabinet, trash_bin), `green` (plantas, floor_lamp, armchair), `standdesk` (cafe_table + spot stand), `stands` (filing_cabinet + 2 stand) | desk x6, stool x4, nook, stand x3, shelf, whiteboard, switch, window |

### 1.1 Peças de `FURNITURE` ainda NÃO usadas

Conferido por grep de `'<tipo>'` em `core.ts` + `room.ts` (verificar também `corridor.ts`/`exterior.ts` se necessário): **todos os 45 tipos de `FURNITURE` aparecem em pelo menos um ambiente** (incluindo `light_switch`, `door_frame`, `glass_partition`, `toilet_stall`, `mirror`, `shelf_wall`). Nenhuma peça órfã.
Subutilizadas (1 uso): `arcade` (só lounge), `pingpong_table` (só lounge), `painting`, `tv` (só núcleo), `stool` (só sala de projeto), `microwave`, `vending_machine`, `fridge`. Variantes não usadas: `glass_partition` `v`/`end`, `desk` variantes `white`/`dark` só via tema.

**Correção importante ao `algoritmo-ambientes.md` §9.2:** o texto diz que `tv`/`tv_stand`, `pingpong_table`, `coffee_machine`, `water_cooler`, `sofa`, `bench` "não existem no atlas". **Existem**: `tv` (wall, 2 tiles), `pingpong_table` (3x2), `coffee_machine`, `water_cooler`, `sofa` (3x1), `bench` (2x1), `arcade`, `vending_machine`. O que realmente falta no atlas: `console` (videogame), `tv_stand` (a `tv` do atlas é de parede; num módulo `edge` serve), e tudo da seção 6.

## 2. Fontes abertas pesquisadas

| Fonte | Licença | Formato | Ambientes que oferece | Uso no plugin |
|---|---|---|---|---|
| **pablodelucca/pixel-agents** (clonado) | Código MIT; README diz que os assets de escritório (móveis, pisos, paredes) estão no repo em `webview-ui/public/assets/` (conferir licença da arte por pasta antes de copiar) | `default-layout-1.json` (grade 21x22, lista `furniture` com `type,col,row`) + PNG por móvel com `manifest.json` | Layout padrão: 2 estações de trabalho, sala de estar (sofá + mesa de centro + banco), estantes duplas, café, plantas | Layout: livre (MIT, citar). Arte: só após confirmar licença; nosso estilo é próprio (16px) |
| **shahar061/the-office** (clonado) | Código ISC; arte de personagens e tilesets **LimeZu** (licença própria, paga, não redistribuível) | Tiled JSON `.tmj` (28x21 e 16x12, tile 16) com camadas floor/walls/furniture/collision + zonas | Sala do CEO 7x9, sala de reunião (boardroom) 11x5 com mesa longa e 8 assentos, área de trabalho aberta 8x12 (6 mesas em 2 colunas), war-room, lobby 16x12 | Só como **referência de layout** (proporções/zonas). Não copiar tiles |
| **geezerrrr/agent-town** (clonado) | Código MIT; tilesets LimeZu "Modern Interiors/Office" (48px) incluídos no repo (provável redistribuição irregular) | Tiled `.tmx` + JSON exportado (27x20, tile 48), objetos `props`, `pois`, `collisions` | Escritório com 2 salas de reunião (quadros brancos), estantes, sofá, bebedouro, impressora, bancada ("workbench"), tilesets de sala de música, academia, sala de conferência, biblioteca, arte, banheiro, quarto | Só referência de layout/POIs. **Não** usar os PNG (LimeZu) |
| **SurasitOrganize/ai-town** (clonado) | Código sem licença declarada; arte Kenney CC0 | Mapa Tiled + Kenney Roguelike Indoor/RPG Urban | Escritório simples com mesas e Kanban | Sem layouts úteis (mapa gerado em runtime); só confirma que Kenney serve |
| **GreenSheep01201/claw-empire** (clonado) | Apache-2.0 (código) | PixiJS procedural, sprites de personagens PNG | 6 departamentos (planejamento, dev, design, QA, DevSecOps, operações), sala de reunião | Sem mapas em arquivo; só inspiração de "departamentos" -> temas de módulo |
| **Kenney - Roguelike Indoors** | **CC0** (atribuição opcional) | PNG atlas 16x16, 480 tiles (sem .tmx oficial) | Cozinha, mesas, cadeiras, sofás, estantes, camas, plantas | Compatível. Bom como base de desenho de sprites novos (sofá, estante, geladeira). Atribuição recomendada |
| **Kenney - Furniture Kit / RPG Urban Pack** | CC0 | 3D (kit) / PNG | Móveis diversos | Compatível; Furniture Kit é 3D (só serve para renderizar para sprite) |
| **OpenGameArt "Roguelike Indoor pack"** | CC0 | PNG | idem Kenney | Compatível |
| **Imersa Studios "Office Pixel Art"** (itch) | Versão grátis exige crédito; uso comercial conforme página | PNG 32x32 + mapa "Meeting Room" | Sala de reunião, mesas, cadeiras | Atribuição obrigatória; tamanho 32px difere do nosso 16px |
| **Kelano "Pixel Furniture"**, **RehanDev 1000+ furniture** (itch) | Licença própria: uso livre mas **sem redistribuir** os assets | PNG | Móveis diversos | Não usar (nosso plugin distribui os sprites) |
| **LPC interiors (OpenGameArt)** | CC-BY-SA 3.0 / GPL (maioria) | PNG 32px | Interiores de casa | Evitar (copyleft/ShareAlike) |
| **Pixel Modern Life (itch)** | CC0 (conforme listagem) | PNG 16x16, 671 itens | Itens modernos e de escritório | Candidato a referência/base; conferir página |

Não achei fonte aberta com sala pronta de academia, estúdio, servidor ou laboratório em 16px com licença limpa: a arte desses módulos deve ser desenhada por nós (seção 6), usando Kenney/Modern Life só como referência de silhueta.

## 3. Layouts extraídos dos mapas (para calibrar proporções)

Clones em `<pasta-mãe>/Orca-Office/referencias/refs/office-*`.

- **the-office `office.tmj` (28x21)**: sala do CEO 7x9 (mesa + estante + 2 cadeiras de visita), **sala de reunião 11x5** (mesa comprida ao centro, ~8 lugares), **área aberta 8x12** com 6 estações em 2 colunas (mesas a cada 4 tiles em Y, colunas separadas por 4 tiles) -> confirma o nosso `W4`/`W2` com corredor de 1-2 tiles. Corredor central de 3 tiles.
- **agent-town `office2` (27x20, tile 48)**: duas salas de reunião 9x2 de mesa (ocupação 13x2 de mesas), bloco de estantes + quadros brancos na parede norte, sala de espera/sofá ao sul-oeste, bebedouros duplicados, impressora isolada junto à parede.
- **pixel-agents `default-layout-1` (21x22)**: faixa de estantes duplas + plantas penduradas na parede norte; 2 estações (mesa + PC + 2 cadeiras laterais); sala de estar: sofá em U (back/side/front) + mesa de centro + 2 bancos acolchoados.

Esses mapas confirmam: estantes sempre na parede norte; reunião sempre 4:1 a 5:2 em proporção; convivência com tapete e mesa de centro; peças de apoio (impressora, bebedouro) isoladas junto à parede.

## 4. Catálogo (30 módulos)

Legenda de esforço de arte: **0** = só reuso do atlas; **S** = 1 sprite simples (<=1 h); **M** = 2-3 sprites ou 1 animado; **L** = >=4 sprites ou cenário completo.

### 4.1 Trabalho (1-4 estações, UMA cadeira por mesa)

| id | w x h | parede | assentos | tapete | peças | esforço | origem |
|---|---|---|---|---|---|---|---|
| `W1` estação 1 lugar | 2x2 | none | 1 | 3x3 (cor da worktree) | desk(0,0,0) · office_chair(0,1,180) · plant_small(1,1) | 0 | Habblaud + §9.2 |
| `W1W` estação 1 lugar na parede | 3x2 | edge | 1 | null | desk(0,0) · office_chair(0,1,180) · whiteboard(wall,x=1.5) · plant_small(2,0) | 0 | novo arranjo, peças Habblaud |
| `W2` 2 lugares frente a frente | 2x4 | none | 2 | 4x6 | office_chair_front(0,0,0) · desk_back(0,1) · desk(0,2) · office_chair(0,3,180) · trash_bin(1,3) | 0 | §9.2 / room.ts |
| `W2S` 2 lugares lado a lado | 4x2 | none | 2 | 5x3 | desk(0,0) · desk(2,0) · office_chair(0,1,180) · office_chair(2,1,180) | 0 | the-office (colunas de mesas) |
| `W3` 3 lugares (par + ponta) | 4x4 | none | 3 | 6x6 | par W2 em x=0..1 · desk vertical(2,1,rot90) · office_chair(3,1,270) | S (precisa sprite lateral de `desk`/cadeira rot 90/270; fallback: `W2S`+1) | §9.2 |
| `W3S` 3 lugares em fileira | 6x2 | none | 3 | 7x3 | desk x3 em x=0,2,4 y=0 · office_chair x3 em y=1 rot 180 | 0 | fileira da ilha de room.ts |
| `W4` 4 lugares (2 pares) | 4x4 | none | 4 | 6x6 | dois W2 em x=0..1 e 2..3 | 0 | §9.2 |
| `W6` ilha de 6 (como room.ts) | 6x4 | none | 6 | 7x5 | 3x(desk_back+desk) em x=0,2,4; office_chair_front y=0; office_chair y=3 | 0 | room.ts (ilha atual) |
| `WS` mesa de pé (standing) | 2x2 | corner/edge | 0 sentados + 1 stand | null | cafe_table(0,1) (hoje usada como mesa de pé) · spot `stand`(0,0) · trash_bin(1,1) · plant_small(1,0) | S (sprite `standing_desk` com notebook, para trocar a cafe_table) | room.ts `standdesk` |

### 4.2 Convivência e lazer

| id | w x h | parede | assentos | tapete | peças | esforço | origem |
|---|---|---|---|---|---|---|---|
| `L_TV` sofá + TV + videogame | 5x4 | edge | 3 (sofá) + 2 puffs | 5x3 | tv(wall,x=2.5) · console(2,0) **[NOVO]** · coffee_table(2,2) · sofa(1,3,variant up) · beanbag(0,2) · beanbag(4,2) · floor_lamp(0,3) | S (console + 2 controles sobre a mesa) | lounge Habblaud |
| `L_TV2` sofá + TV compacto | 4x3 | edge | 3 | 4x2 | tv(wall,x=2) · coffee_table(1,1) · sofa(0,2) · floor_lamp(3,2) · plant_small(3,0) | 0 | breakroom Habblaud |
| `L_GAME` cantinho de videogame | 5x3 | edge | 3 puffs | 5x3 | tv(wall,x=2.5) · console(2,0) **[NOVO]** · beanbag x3 (0,2),(2,2),(4,2) variantes red/blue/yellow | S | pixel-agents (sala de estar) + lounge |
| `L_HOME` home theater | 6x5 | edge | 2 sofás (6) | 6x4 | tv(wall,x=3) grande **[NOVO: `projector_screen` 4 tiles]** · coffee_table(2,2) · sofa(0,3,up) · sofa(3,3,up) · floor_lamp x2 · speaker x2 **[NOVO]** | M | lounge + agent-town (sala de estar) |
| `L_PINGPONG` ping-pong | 5x4 | none/edge | 2 jogadores + 2 torcida | 5x4 | pingpong_table(1,1) · plant_tall(0,0) · trash_bin(4,3) · spots pingpong(0,1,dir 90),(4,1,dir 270), watch(1,0),(3,0) | 0 | lounge Habblaud |
| `L_ARCADE` fliperama | 4x2 | edge | 2 em pé | null | arcade(0,0) · arcade(1,0) · arcade(2,0) · stool(3,1) · poster(wall) | S (variantes de cor do `arcade`: 2 skins) | lounge Habblaud |
| `L_MUSIC` sala de música | 5x4 | edge | 2 | 5x3 | piano_eletrico(0,0) **[NOVO]** · drum_kit(3,0) 2x2 **[NOVO]** · guitar_stand(2,0) **[NOVO]** · amp(2,1) **[NOVO]** · stool(0,1) · poster(wall x=2) · sound_panel(wall) **[NOVO]** | L | agent-town (tileset música) |
| `L_LIB` biblioteca | 5x3 | edge | 2 poltronas | 4x2 | bookshelf(0,0) · bookshelf(2,0) · binder_shelf(4,0) · armchair(0,2,variant right) · armchair(3,2,variant left) · coffee_table(1,2) · floor_lamp(4,2) · ladder **[opcional NOVO]** | S (ladder) / 0 sem ela | room.ts + the-office |
| `L_REST` sala de descanso / soneca | 4x3 | corner | 3 | 4x3 | beanbag x2 (0,1),(2,1) · armchair(0,2... ) · plant_tall(3,0) · floor_lamp(3,2) · plant_small(2,0) · hammock **[opcional NOVO]** | 0 (S com `daybed` NOVO) | room.ts `rest` |
| `L_MEET` reunião 4 lugares | 4x4 | none | 4 | 6x4 | meeting_table(0,1) 3x2 · stool(0,0),(2,0),(0,3),(2,3) | 0 | §9.2 |
| `L_MEETL` reunião grande | 6x5 | edge | 8-10 | 8x5 | whiteboard(wall x=3) · meeting_table(0,1) · meeting_table(3,1) (6x2) · cafe_chair x6 (y=0 down, y=3 up) · cafe_chair(−1/6 cabeceiras) · tv(wall) para videoconferência | 0 | copa (mesa comunitária) + the-office boardroom 11x5 |
| `L_MEETR` reunião redonda | 4x4 | none | 4 | 5x5 | cafe_table(1,0) · cafe_table(1,3) · stool x4 · plant_small(2,1) | 0 | room.ts `round` |
| `L_BOARD` mural / kanban | 4x2 | edge | 0 (4 spots stand) | null | whiteboard(wall x=1.5) · whiteboard(wall x=3.5) variante `kanban` **[NOVO: post-its]** · spots stand x4 · plant_small(0,1) | S (variante de whiteboard) | room.ts + the-office |

### 4.3 Apoio, copa e circulação

| id | w x h | parede | assentos | tapete | peças | esforço | origem |
|---|---|---|---|---|---|---|---|
| `D_SHELF` estantes/arquivo | 4x1 | edge | 0 | null | bookshelf(0,0) · filing_cabinet(2,0) · filing_cabinet(3,0) | 0 | §9.2 |
| `D_PRINT` impressão/arquivo | 5x1 | edge | 0 | null | printer(0,0) · binder_shelf(1,0) · binder_shelf(2,0) · filing_cabinet(3,0) · trash_bin(4,0) | 0 | room.ts `print` |
| `D_COFFEE` cantinho do café | 3x1 | edge | 0 | null | coffee_machine(0,0) · water_cooler(1,0) · printer->microwave(2,0) · poster coffee (wall x=1) | 0 | copa |
| `K_COPA` copa completa | 9x2 | edge | 0 | null | fridge(0,0) · counter(1,0,drawers) · counter_sink(2,0) · counter(3,0) · coffee_machine(4,0) · coffee_machine(5,0) · microwave(6,0) · counter(7,0) · vending_machine(8,0) · shelf_wall(wall x=3) · poster(wall x=4.5) · tapete tile_check | 0 | copa Habblaud |
| `K_BISTRO` mesa bistrô | 3x3 | none | 2 | 4x3 | cafe_table(1,1) · cafe_chair(0,1,variant right) · cafe_chair(2,1,variant left) · plant_small(0,0) | 0 | copa |
| `K_COMM` mesa comunitária | 6x4 | none | 12 | 8x4 | meeting_table(0,1) · meeting_table(3,1) · cafe_chair x6 em y=0 (down) e x6 em y=3 (up) · plant_small(-) | 0 | copa |
| `K_BAR` bar / balcão | 5x3 | edge | 3 | null | shelf_wall(wall x=1.5) · shelf_wall(wall x=3.5) · counter x5 (y=1) · coffee_machine(1,1) · cafe_chair as bar_stool x3 (y=2) **[NOVO: `bar_stool` ou reuso de `stool`]** · fridge(4,0) | 0 com `stool`; S com `bar_stool` | copa |
| `K_SNACK` canto de lanches | 3x2 | edge | 0 | null | vending_machine(0,0) · vending_machine(1,0) variante cor **[S: skin]** · trash_bin(2,0) · stool(2,1) | S | copa |
| `R_RECEP` recepção | 6x4 | edge | 3 | 4x2 | sign(wall x=3) · reception_desk(1,0) 3x1 · filing_cabinet(0,0) · plant_small(4,0) · plant_tall(5,0) · armchair(0,3) · coffee_table(1,3) · armchair(3,3) · bench(4,2) | 0 | recepção Habblaud |
| `R_WAIT` sala de espera | 4x2 | edge | 2-3 | 4x2 | bench(0,0) 2x1 · plant_small(2,0) · coffee_table(2,1) · armchair(0,1) · water_cooler(3,0) | 0 | recepção Habblaud |
| `D_GREEN` canto verde | 2x2 | corner | 0-1 | null | plant_tall(0,0) · plant_tall(1,0) · plant_small(0,1) · bench(1,1)->armchair | 0 | §9.2 / room.ts `green` |
| `D_GARDEN` jardim interno | 5x4 | none | 2 | piso `grass` 5x4 | planter(0,0) 2x1 **[NOVO]** · planter(3,0) · plant_tall x3 · fountain(2,1) **[NOVO]** · bench(0,3) · bench(3,3) · floor kind `grass` (já existe em FloorKind) | M (planter + fountain) | Habblaud (piso grass) |
| `D_PLANT1` enchimento | 1x1 | corner/edge | 0 | null | plant_tall | 0 | §9.2 |

### 4.4 Especiais (sprite novo necessário)

| id | w x h | parede | assentos | tapete | peças | esforço | origem |
|---|---|---|---|---|---|---|---|
| `S_SERVER` sala de servidores / datacenter | 4x3 | edge | 0 | piso `concrete` | server_rack(0,0) · server_rack(1,0) · server_rack(2,0) · server_rack(3,0) **[NOVO, luzes animadas, 2 estados]** · cable_tray(wall) **[NOVO]** · fan/AC(wall) **[NOVO]** · workbench: desk(0,2)+office_chair? (apenas se `W1`, 1 cadeira) | M | referência: the-office (war-room), arte própria |
| `S_LAB` laboratório / bancada de testes | 5x3 | edge | 2 | piso `tile_white` | lab_bench(0,0) 2x1 · lab_bench(3,0) **[NOVO]** · device_wall (wall) · stool x2 · whiteboard(wall) | M | arte própria |
| `S_STUDIO` estúdio / podcast | 4x3 | edge | 2 | 4x3 | desk(1,1) · microphone prop sobre a mesa **[NOVO]** · office_chair(0,2)... 1 cadeira por mesa: 2 mesas = `desk`(0,1) e `desk`(2,1) cada com `office_chair` · sound_panel(wall x=1),(wall x=3) **[NOVO]** · on_air_sign(wall) **[NOVO]** | M | arte própria |
| `S_GYM` academia | 5x3 | edge | 0 (3 spots exercício) | 5x3 | treadmill x2 **[NOVO]** · dumbbell_rack **[NOVO]** · yoga_mat(2,2) **[NOVO, tapete]** · water_cooler · mirror(wall) x2 | L | agent-town (tileset academia, só referência) |

## 5. Regras de composição sugeridas ao mosaico

- Pools por tamanho de sala (área W*H): <=150: W* + `D_COFFEE` + `D_SHELF`; 150-250: + `L_TV2`/`L_REST` + `D_PRINT`; 250-350: + `L_PINGPONG`/`L_ARCADE` + `L_MEET`; >=350: + um de `L_LIB`/`L_MUSIC`/`L_HOME`/`L_MEETL`/`S_GYM`; `K_COPA` e `R_RECEP` só em salas do núcleo.
- Sorteio por semente: um módulo "tema" por sala entre os de 4.2/4.4, sem repetir entre salas adjacentes.
- Todos os módulos de lazer/apoio com `tapete != null` herdam a cor do tema da sala (como `theme.carpet2`).
- Teste unitário dos W*: `#office_chair + #office_chair_front == #desk + #desk_back` e vizinhança 4 de cada cadeira com exatamente uma mesa.
- Lembrete: `tv` no atlas é peça de PAREDE (2 tiles); em módulos `edge` encaixa direto; em módulos `none` não usar.

## 6. Sprites novos a desenhar (tile = 16 px)

Prioridade P1 (módulos do pedido, esforço baixo), P2, P3.

| # | Sprite | Footprint | Observação | Prioridade |
|---|---|---|---|---|
| 1 | `console` (videogame + controles) | 1x1 | sobre a mesa / tapete; 2 estados (ligado/desligado) | P1 |
| 2 | `kanban` (variante de `whiteboard`) | wall 3 | colunas e post-its coloridos | P1 |
| 3 | `standing_desk` | 2x1 | mesa alta com notebook; substitui `cafe_table` em `WS` | P1 |
| 4 | skins de `arcade` (2 cores) e `vending_machine` (1 cor) | 1x1 | variantes, baixo custo | P1 |
| 5 | `desk` / `office_chair` laterais (rot 90/270) | 1x2 / 1x1 | para `W3` (ponta) | P1 |
| 6 | `piano_eletrico` | 3x1 | teclado + banqueta | P2 |
| 7 | `drum_kit` | 2x2 | | P2 |
| 8 | `guitar_stand` + `amp` | 1x1 cada | | P2 |
| 9 | `sound_panel` (parede, espuma acústica) | wall 1-2 | usado em música e estúdio | P2 |
| 10 | `projector_screen` (tela grande) + `speaker` | wall 4 / 1x1 | home theater | P2 |
| 11 | `planter` (canteiro) e `fountain` | 2x1 / 2x2 | jardim interno; piso `grass` já existe | P2 |
| 12 | `ladder` / `daybed` ou `hammock` | 1x1 / 2x1 | opcionais de biblioteca e descanso | P3 |
| 13 | `bar_stool` | 1x1 | ou reusar `stool` | P3 |
| 14 | `server_rack` (2 estados, LEDs piscando), `cable_tray`, `ac_unit` (parede) | 1x1 / wall 2 / wall 1 | datacenter | P3 |
| 15 | `lab_bench`, `device_wall` | 2x1 / wall 2 | laboratório | P3 |
| 16 | `microphone` (prop), `on_air_sign` | prop / wall 1 | estúdio/podcast | P3 |
| 17 | `treadmill`, `dumbbell_rack`, `yoga_mat` | 1x2 / 1x1 / 2x1 (não bloqueante) | academia | P3 |
| 18 | `tv_stand` (opcional) | 3x1 | só se quiser TV no chão em módulos `none`; hoje `tv` é de parede | P3 |

Total: ~18 itens de arte; P1 (5 itens) destrava os módulos de sofá+TV+videogame, mural/kanban, standing e `W3`. Os módulos 100% reuso (`W*`, `L_PINGPONG`, `L_MEET*`, `D_*`, `K_*`, `R_*`, `L_LIB`, `L_TV2`) já podem ir ao catálogo sem arte nova.

## 7. Licenças e atribuição

- Código/layout de referência: pixel-agents (MIT), the-office (ISC), agent-town (MIT), claw-empire (Apache-2.0): nada copiado; só proporções. Se algum JSON de layout for reaproveitado, manter o aviso de copyright MIT/ISC.
- Arte LimeZu (the-office, agent-town): licença paga, não redistribuível. **Não usar.**
- Kenney (Roguelike Indoors, RPG Urban, Furniture Kit): CC0, sem obrigação; incluir "Kenney.nl" em `CREDITS` por cortesia se usado como base de desenho.
- Imersa Studios (grátis): exige crédito. Kelano/RehanDev: sem redistribuição. LPC: CC-BY-SA/GPL. Evitar os três.
