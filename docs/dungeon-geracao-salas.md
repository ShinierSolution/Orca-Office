# Geração de salas do dungeon-night-ref e adaptação para o Shinier Office

Fonte: `dungeon-night-ref/src/game/dungeon.ts` (225 linhas). `floorFactory.ts` só chama `generateDungeon(seed)` (linha 12) e depois posiciona escadas; não gera layout.

## 1. Algoritmo (generateDungeon, dungeon.ts:143-225)
O jogo NÃO usa BSP nem sala central. É "random room placement" + corredores em cadeia.
1. :144-145 `rng = rngFactory(seed)`; grade 60x60 (`GRID_W/H`, :1-2) toda `wall` (`makeEmpty`, :46).
2. :147-174 laço de tentativas: alvo 22 salas, máx. 5000 tentativas (`attempts`).
   - Tamanho sorteado: `w = 8 + floor(rng()*9)`, `h` idem (8..16) (:152-153).
   - Posição sorteada: `x = 2 + floor(rng()*(60-w-4))`, `y` idem (:154-155) => borda de 2 tiles.
   - Colisão (:157-163): AABB com `margin = 1`; rejeita se qualquer sala existente tocar/ficar a <=1 tile. Rejeitada = `continue` (sem reposicionar).
   - Aceita: `Room{id, x, y, w, h, opened:false}` (:165), tiles viram `floor` e recebem `roomId` (:168-173).
3. :176-200 corredores: para i=1..n-1 liga o CENTRO da sala i-1 ao centro da sala i com um "L": primeiro horizontal (:192-195), depois vertical (:196-199). `carve` (:186) só transforma `wall` em `floor` (não grava roomId).
4. :202-216 baús (40% por sala exceto a 0), escada "down" no centro da última sala. Jogador nasce no centro da sala 0 (:218-221), que é a PRIMEIRA sorteada (aleatória, não central).
5. Parada: 22 salas OU 5000 tentativas (pode terminar com menos salas, sem erro).

## 2. Estruturas e conectividade
- `Tile {x,y,type: wall|floor|door|stairs|chest|trap, visible, revealed, roomId?}` (:6-17); `tiles[y][x]`.
- `Room {id,x,y,w,h,opened}` (:19-26); `Dungeon {width,height,tiles,rooms,player}` (:28-34).
- Não há lista de portas/arestas. O tipo `door` existe mas o gerador nunca o cria; a "porta" é só o corredor furando a parede.
- Conectividade: garantida só pela CADEIA 0-1-2-...-n (grafo é um caminho). Como cada L liga dois centros e carve só abre paredes, sempre há caminho. Consequência: salas vizinhas no espaço podem não ser vizinhas na cadeia; corredores longos e cruzando outras salas.
- Utilitários: `getRoomAt` (:65), `revealRoom` (:91, revela sala + 1 tile de borda).

## 3. Aleatoriedade
- LCG próprio (:36-42): `s = (s*9301+49297) % 233280; return s/233280`. Determinístico para a mesma seed (mesma sequência de chamadas). Período curto (<=233280), qualidade baixa.
- A seed vem do save (`save.seed`); `saveStorageAdapter.ts:25` regenera o dungeon com `generateDungeon(save.seed)`. Outro RNG, `makeRng(seed+9999)` com `rngStep` (saveStorageAdapter.ts:12-15), é para combate/loot, separado do layout.
- Mesma seed = mesmo mapa, mas o layout depende da ordem EXATA das chamadas a `rng()`; mudar qualquer coisa antes muda tudo.

## 4. Pseudocódigo adaptado ao Shinier Office
Princípios: (a) sem RNG de posição; tudo é função pura de (lista ordenada por `ordemDeAbertura`); (b) sala existente nunca se move: o layout de N salas é prefixo do layout de N+1; (c) folga reservada para crescimento.

```
CONST CORREDOR = 2 (largura), PAREDE = 1, FOLGA = 2   // folga de crescimento por lado
tamanho(mesas):  area = max(mesas,1) * CELULA_POR_MESA        // ex. 12 tiles/mesa
                 w = ceil(sqrt(area * ASPECTO)) + 2*PAREDE ; h = ceil(area / (w-2*PAREDE)) + 2*PAREDE
                 // 'ASPECTO' fixo (1.4). Arredondar p/ múltiplos de 2 evita jitter.
slot(mesas):     usa tamanho(ceil_para_degrau(mesas)) + 2*FOLGA   // degraus: 4,8,12,16,24... => crescer
                 // dentro do degrau NÃO muda o slot; só o conteúdo interno da sala.

layout(salas ordenadas por ordemDeAbertura):
  chefe = {id:'chefe', x:-w/2, y:-h/2, w, h}  // origem (0,0) = centro; coordenadas podem ser negativas
  placed = [chefe]; corredores = []; portas = []
  para cada s em salas:                           // ordem fixa => determinístico
    (w,h) = slot(s.mesas)
    candidatos = para cada sala p em placed (ordem de id) e cada lado L em [N,E,S,W,...]:
                   para cada deslocamento ao longo do lado (passo 1 tile, alinhado ao centro primeiro):
                     rect = encostar_em(p, L, distancia = CORREDOR, alinhamento)
    ordenar candidatos por (distancia_ao_centro(0,0) crescente, indice_p, indice_lado, deslocamento)  // desempate fixo
    escolhe = primeiro candidato com rect sem colisao (AABB c/ margem CORREDOR contra TODAS as salas e corredores ja colocados)
    se nenhum: aumentar "anel" (distancia += passo) e repetir      // sempre termina: espaco infinito
    placed.add(rect, id=s.id)
    corredor = segmento reto de 'CORREDOR' tiles entre a face de p e a face de rect (sobreposicao >= 3 tiles
               de largura entre as faces, senao ajustar deslocamento) ; porta em cada ponta (no centro da sobreposicao)
    // validar: o corredor reto NAO intersecta nenhuma outra sala (checar AABB do corredor tambem)
    corredores.add(...); portas.add(...)
  retorna placed (x,y,w,h do SLOT; sala visivel = slot menos FOLGA), corredores, portas
```
Crescimento seguro:
- Mesa nova dentro do degrau: nada muda no layout (folga absorve).
- Mudou de degrau: tentar expandir NO LUGAR para o lado livre (checar colisão do novo rect contra todos). Se colidir, NÃO mover vizinhas antigas: reserva = ao colocar cada sala, reservar já o slot do PRÓXIMO degrau (ou do máximo esperado) para salas "quentes". Se ainda colidir, mover apenas salas com `ordemDeAbertura` MAIOR (mais novas) e os corredores delas, recomputando `layout` só para o sufixo; salas mais antigas ficam fixas. Persistir posições já calculadas (cache `{id,x,y,w,h}`) e só calcular para ids ausentes; assim o layout não depende de recomputar o passado.
- Preferir persistir o resultado e tratá-lo como fonte de verdade; o algoritmo só roda para ids novos.
- Grade lógica em tiles inteiros, sem limite (ou limite grande e centrado no chefe), ao contrário de 60x60 fixo.

## 5. Pegadinhas do original que NÃO servem
- Sala inicial não é central (é a 1ª sorteada); aqui o chefe é fixo em (0,0).
- Tamanho sorteado (8..16) e posição sorteada: perde proporcionalidade e estabilidade. Trocar por f(mesas) e busca determinística.
- Sem encaixe garantido: tentativa/erro com 5000 tentativas pode terminar com menos salas (sem erro) e depende da ordem de `rng()`. Nosso busca-por-anel sempre acha lugar.
- Corredores em L entre centros em cadeia: atravessam outras salas, ficam longos e formam grafo-caminho (sala 7 só chega ao chefe via 6 salas). Usar corredor reto curto entre salas ADJACENTES (árvore: cada sala liga ao pai que a recebeu), com portas explícitas.
- `carve` não grava `roomId` e não cria `door`; precisamos de lista de portas/corredores explícita para renderizar e para colisão.
- Grade 60x60 fixa limita o número de projetos; com muitas salas falha silenciosamente.
- Adicionar uma sala muda o RNG consumido depois (baús, etc.) e, num replace da lógica, o layout inteiro. Salas antigas mudariam de lugar: inaceitável. LCG de período curto (233280) e `seed` sem mistura: evitar; se precisar de desempate pseudoaleatório, use hash de `id` (ex. FNV-1a) e não uma sequência global.
- Margem 1 entre salas é só 1 tile de parede, sem espaço para corredor: precisamos de margem >= largura do corredor + paredes.
