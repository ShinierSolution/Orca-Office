# Algoritmo de montagem de ambientes (Shinier Office)

Pesquisa de algoritmos abertos + proposta implementável em JS puro. Gerado em 2026-12-13.

## 0. Como o Habblaud faz (confirmado no código)

Fonte: `habblaud-ref/client/src/world/layout/{room.ts,builder.ts,geometry.ts,core.ts}`.

1. NÃO existe algoritmo geral de colocação. `layoutProjectRoom()` em `room.ts` é um template fixo, coordenadas escritas à mão.
2. A sala é 16x12 tiles (interior 14x9, colunas 1-14, linhas 2-10), com `AreaBuilder` (`builder.ts`) convertendo coordenadas locais em absolutas.
3. Sempre uma ilha de 6 lugares face a face (3 `desk` + 3 `desk_back`, cadeiras acima e abaixo), colunas 2-7, linhas 4-7.
4. A semente (`mulberry32(seed ^ ...)`) só escolhe variações: `mirror` (espelha X), `meeting` (`table` | `round` | `lounge`), cantos de baixo (`rest|print|green|standdesk|stands`) e a "coluna de apoio" junto à parede direita (3 receitas).
5. Plantas/pôsteres vêm de `pick()` em listas curtas. Tapete sob a ilha na cor do tema.
6. Passagem da porta: colunas 6-9 deixadas vazias por convenção (comentário), sem verificação.
7. `geometry.ts` só mapeia slots -> retângulos do prédio; `core.ts` monta o prédio, não mobília.
8. Não há validação de caminhos, densidade nem adjacência; funciona porque a sala tem tamanho fixo.
9. Consequência: serve para 1 tamanho; não escala para salas 22x19 com N ilhas espalhadas.
10. O que aproveitar: `mulberry32` determinístico, `AreaBuilder` (peças + spots + walkable), espelhamento, ordem de profundidade `order`.

## 1. Repositórios e papers estudados

| Projeto | Linguagem / licença | O que faz | Onde está o código-chave | Uso para nós |
|---|---|---|---|---|
| [david-dot/FittingPlacer](https://github.com/david-dot/FittingPlacer) (clonado em `refs/FittingPlacer`) | C#, MIT **ou** CC0 | Coloca mobília em sala retangular por "faces" com relações espaciais (cadeira-mesa, parede), áreas de folga (clearance) e porta/janela; backtracking com teste de sobreposição. Tese Ringqvist 2018. | `Main/Furnisher.cs` (`GenerateFittingLayout`: registra faces, liga atacher->suporte pela face menos ocupada, `TestPlacementRecursive` backtracking), `Main/SpatialRelation.cs`, `FittingDatabase.xml` | Modelo mental: **relações declarativas** (cadeira "junto à" mesa, estante "na parede") + folga + backtracking. Portável (licença livre). |
| [BananaDigest/procedural-roguelike](https://github.com/BananaDigest/procedural-roguelike) (clonado em `refs/procedural-roguelike`) | TypeScript, MIT | Gera sala, prateleiras por WFC e caixas por **Poisson-disk (Bridson)**, valida conectividade, fallback para sala aberta | `src/generation/RoomGen.ts`: `placeCratesPoisson` (l.396), `placeShelvesWFC` (l.324), `placeFreeShelves` (fallback, l.469), `buildRoom(withShelves)` com retry | **Espalhar** itens sem aglomerar (Poisson), dilatar footprint em 1 tile, **fallback em degraus**. Mesma stack (TS). |
| [chubas/schrodinger](https://github.com/chubas/schrodinger) (clonado em `refs/schrodinger`) | TS, **LGPL-2.1** | Biblioteca WFC genérica (adjacência custom, passo a passo) | `src/` | Só referência: LGPL e WFC é exagero p/ mobília discreta. Se for usar, importar como dependência, não copiar. |
| [Joshimello/procedural-rooms](https://github.com/Joshimello/procedural-rooms) (lido por inspeção, depois removido de `refs/` para respeitar o limite de 4) | Unity C#, MIT | BSP de casa + `RoomFurniturePlacer.cs`: mesa no centro da sala, cadeiras em círculo, itens de parede por lado | `Assets/Scripts/RoomFurniturePlacer.cs` (`GetWallPlacement`, inset e clamp) | Só confirma o padrão simples "centro + parede por lado". |
| Make It Home (Yu et al., SIGGRAPH 2011) [paper](https://ww3.math.ucla.edu/camreport/cam11-49.pdf) | sem código oficial | Função de custo (acessibilidade, visibilidade, pares, parede) + simulated annealing (Metropolis-Hastings) | - | Fonte da ideia de **custo + annealing**; a etapa opcional "polimento" (seção 4.9). |
| Infinigen Indoors [arXiv 2406.11824](https://arxiv.org/html/2406.11824) | Python/Blender, BSD | Solver por constraints: casa -> móveis grandes -> objetos pequenos, annealing guloso | repo princeton-vl/infinigen | Ideia da **hierarquia grande -> pequeno** (usamos ilhas -> parede -> miúdos). |
| Fast & Flexible Indoor Scene Synthesis (Ritchie 2019) / FlairGPT | Python/aprendizado | Redes generativas / LLM | - | Não aplicável (precisa de dataset/modelo). Descartado. |
| Pesquisa direta no GitHub por gerador JS de escritório 2D pixel | - | Nada maduro encontrado (khrome/procedural-layouts só faz dungeons). Tiled/ROT.js/Kenney não trazem "room fillers" de mobília. | - | Implementar o nosso. |

Resumo da busca: não existe biblioteca JS pronta e reutilizável de "furnish room". O que há de útil são **padrões**: relações + folga + backtracking (FittingPlacer), Poisson + fallback (procedural-roguelike), custo + annealing (Make It Home).

## 2. Decisão

Pipeline **construtivo e guloso, hierárquico (grande -> pequeno), com verificação e fallback em degraus**; sem WFC e sem annealing no caminho crítico (em salas pequenas e peças discretas, o guloso com farthest-point sampling dá resultado natural e é determinístico). Annealing fica como passo opcional (seção 5).

## 3. Modelo de dados

- Grade do **piso interno** `W x H` tiles (a parede fica fora; itens "encostados" ficam na linha/coluna 0 ou W-1/H-1).
- `occ[y][x]`: 0 livre, 1 bloqueia (móvel), 2 reservado (passagem/zona, anda), 3 cadeira (anda, mas não pode ser invadida no posicionamento).
- Peça de saída: `{tipo, variante, x, y, rot}` (+ `zona`, `worktree`, `w/h` para tapete). `x,y` = canto superior esquerdo do footprint já rotacionado; `rot` em graus: 0 = de frente p/ baixo (sul), 90 = p/ direita, 180 = p/ cima, 270 = p/ esquerda. Itens de parede usam a rot de "frente para o interior": parede N = 0, S = 180, W = 90, E = 270.
- Footprints (rot 0): `desk` 2x1, `desk_back` 2x1, cadeiras 1x1 (não bloqueiam), `sofa` 3x1, `coffee_table` 2x1, `meeting_table` 4x2, `bookshelf` 2x1, demais 1x1, `rug` arbitrário (não bloqueia).
- **Ilha de k mesas (k=1..3)**: largura `2k`, altura 4: linha 0 `chair_front`, 1 `desk_back`, 2 `desk`, 3 `chair` (rot 180), repetido a cada 2 colunas. Tapete = ilha + 1 tile em volta (`(2k+2)x6`).

## 4. Algoritmo (pseudocódigo)

```
layoutOffice(W,H,doors,cabinets,worktrees,seed):
  para off em 0..3, para (aisle,kcap) em [(2,3),(2,2),(2,1),(1,3),(1,2),(1,1)]:   # fallback em degraus
      r = layoutOnce(..., seed + off*7919, aisle, kcap, semMeeting = (aisle==1))
      se r.ok e todas as ilhas colocadas: retorna r
  retorna melhor r (UI avisa "sala pequena")

layoutOnce:
  rng = mulberry32(seed)
  1. PASSAGENS: para cada porta, reserva faixa (porta±1) x profundidade 5 (occ=2). Ilhas e itens nunca entram.
  2. ARMÁRIOS informados (arquivo nas paredes): coloca como bloqueio fixo antes de tudo.
  3. ZONA DE CONVIVÊNCIA: canto mais longe da porta principal (70%) ou 2º mais longe (30%).
       retângulo LW x LH = min(7,W/3) x min(5,H/3). Peças:
       tapete 1 tile para dentro; sofá encostado na parede, virado ao centro; mesa de centro
       2 tiles à frente; ABAJUR no tile ao lado do sofá; PLANTA ALTA no canto; 2 puffs dos lados da mesa.
       Reserva o retângulo (occ 0->2).
  4. REUNIÃO (só se W*H >= 300): mesa 4x2 + 4 banquetas + tapete 6x4, longe da convivência (>9 tiles) e fora das passagens.
  5. ILHAS (zona de trabalho): ordem = maior k primeiro.
       para cada worktree: k = min(desks, kcap)
          enquanto não achou e k>=1:
             para cada (x,y) com x,y>=2, x+2k<=W-2, y+4<=H-2:
                 viável = região ilha inflada por `aisle` só tem occ ∈ {0,2}  E não cruza faixa de porta
                 score = min(dist ao centro das ilhas+convivência, 12) + 0.3*min(dist à borda,6) + rng*0.8   # farthest-point
             melhor = argmax score; se nenhum, k--
          coloca tapete + k*(cadeira, desk_back, desk, cadeira)
       (farthest-point sampling => ilhas ESPALHADAS em grade natural com corredor >= aisle tiles)
  6. PAREDES: n = round((W+H)/5) itens grandes em ciclo [estante, gaveteiro, bebedouro, impressora, armário, estante];
       cada um vai ao slot de perímetro livre MAIS DISTANTE dos itens de parede já postos (+ rng) => espalhados.
  7. CANTOS: planta alta em cada canto livre (80%).
  8. PREENCHIMENTO: enquanto densidade (tiles bloqueantes / W*H) < alvo mínimo (0.16): sorteia planta pequena / lixeira /
       binder numa parede livre. Se > máximo (0.24): remove por prioridade (lixeira, planta pequena, binder).
     ADJACÊNCIA: lixeira ao lado da 1ª/2ª ilha (80%).
  9. VALIDAÇÃO (BFS 4-conexo a partir da frente de cada porta; occ==1 bloqueia):
       - porta nunca bloqueada; toda cadeira alcançável ou com vizinho alcançável (o "A* alcança cada cadeira");
       - ok = sem problemas. No runtime, troque BFS por seu A* e rode uma vez por cadeira (mesmo resultado).
```

Regras de adjacência embutidas: cadeira sempre colada à mesa (parte do bloco da ilha); planta alta no canto; abajur ao lado do sofá; puffs ao lado da mesa de centro; lixeira junto à ilha; bebedouro/impressora só em parede; tapetes sob ilhas e zona.

## 5. Extensões opcionais (não necessárias para v1)

- **Polimento por custo** (Make It Home): depois do guloso, 200-500 iterações de annealing movendo só itens de parede e miúdos (nunca ilhas), custo = sobreposição + fora de passagem + penalidade de vizinhos iguais. Determinístico com o mesmo rng.
- **Poisson-disk** (Bridson, como em `placeCratesPoisson`) para plantas pequenas soltas no preenchimento, com footprint dilatado em 1.
- **Espelhamento** à la Habblaud (`mirror` por semente) aplicado no final: `x' = W - x - w`, rot 90<->270.

## 6. Resultados medidos (protótipo, rodado de verdade)

Protótipo abaixo, `node run.mjs` com portas 2 tiles na parede sul. Legenda ASCII: `D` mesa, `c` cadeira, `~` tapete, `.` passagem reservada, `B/b` estante/binder, `F` arquivo, `W` bebedouro, `P` impressora, `T/t` planta, `L` abajur, `S` sofá, `m` mesa de centro, `o` puff, `M/s` reunião, `x` lixeira.

Robustez: 300 sementes cada, todas válidas (porta livre, todas as ilhas, todas as cadeiras alcançáveis): 22x19 com 5 worktrees 300/300; 14x10 com 1 worktree 300/300; 16x12 com 3 worktrees 300/300. Falha esperada: 12x9 com 2 worktrees (não cabe com corredor >= 1; o algoritmo devolve o melhor e a UI deve avisar).
Densidade medida 0.16-0.17 (alvo 0.16-0.24; ajuste o alvo mínimo para 0.20 se quiser a sala mais cheia).

### 6.1 Sala 22x19, 5 worktrees (desks = 3,2,2,3,1), porta sul em x=10..11, semente 7 (tentativa: corredor 1, sem reunião)

```
 BB        BB  ..LSSST
 ~~~~~~~~      .......
 ~c~c~c~~      ..o.mmo
 ~DDDDDD~      .......
 ~DDDDDDx      .......
 ~c~c~c~~             
 ~~~~~~~~     ~~~~    
              ~c~~    
      ~~~~~~~~~DD~   F
      ~c~c~c~~~DD~    
      ~DDDDDD~~c~~    
b     ~DDDDDD~~~~~    
 ~~~~~~c~c~c~~ ~~~~~~ 
T~c~c~~~~~~~~~ ~c~c~~ 
 ~DDDD~  ....  ~DDDD~b
t~DDDD~  ....  ~DDDD~ 
 ~c~c~~  ....  ~c~c~~ 
B~~~~~~  ....  ~~~~~~ 
B     P  .... b     W 
```
Leitura: convivência no canto NE (oposto à porta S), 5 ilhas em zigue-zague (NO, centro, SO, SE...), corredor central livre de baixo (a porta) até o topo, estantes/binders nas paredes, plantas nos cantos. Com semente 1234 (kcap 2) e 99 (kcap 1) saem outras disposições; o fallback reduz o tamanho das ilhas antes de apertar o corredor. Melhoria v1.1: reduzir `k` apenas da ilha que não coube (hoje o `kcap` é global na tentativa) para manter as ilhas de 3 mesas quando possível.

### 6.2 Sala 14x10, 1 worktree (1 mesa dupla k=1), porta sul x=6..7, semente 7 (tentativa 1, corredor 2)

```
T    b   LSSST
           ~~ 
         o mmo
F~~~~        P
 ~c~~         
 ~DD~....     
 ~DDx....     
 ~c~~....     
 ~~~~....     
T W  ....  BBT
```
Peças (`tipo, variante, x, y, rot`) desse exemplo: sofá `vinho` (10,0,0), `coffee_table` (11,2,0), `floor_lamp` (9,0), `plant_tall monstera` (13,0), puffs (9,2) e (13,2), ilha: `chair_front` (2,4,0), `desk_back` (2,5,0), `desk` (2,6,0), `chair` (2,7,180), `bookshelf` (11,9,180), `binder_shelf` (5,0,0), `water_cooler` (2,9,180), `printer` (13,3,270), `filing_cabinet` (0,3,90), plantas nos cantos, `trash_bin` (4,6). A saída completa tem 19 peças + tapetes. (Pequenas variações de numeração entre execuções se devem à reserva da zona de convivência; reexecute o protótipo para os números exatos.)

Sala pequena: sem reunião; a ilha de 1 mesa fica no lado oposto ao sofá, deixando o corredor da porta (colunas 6-9) livre.

## 7. Integração com o Habblaud/Shinier Office

1. Mapear `tipo` -> `FurnitureKind` do atlas (`desk`, `desk_back`, `office_chair`, `office_chair_front`, `bookshelf`, `filing_cabinet`, `binder_shelf`, `printer`, `plant_tall`, `plant_small`, `floor_lamp`, `trash_bin`, `coffee_table`, `meeting_table`, `stool`, `beanbag`, `armchair`). Faltam arte: `sofa` (3x1), `water_cooler`.
2. `rot` -> variante/flip do sprite (hoje o Habblaud usa pares `desk`/`desk_back`, `chair`/`chair_front`; para paredes E/W precisa de sprite lateral ou espelhar).
3. Gerar `walkable` do `AreaBuilder` a partir de `occ !== 1`, e `spots` de cadeira a partir das peças `chair*` (ligadas por `worktree`).
4. Semente: `seed = hash(roomId)`; mesma sala = mesma montagem; mudou N worktrees = remonta (mas ilhas só somem/aparecem porque a ordem é estável por índice).

## 8. Código do protótipo (JS puro, sem dependências)

Cópias executáveis em `Shinier/refs/office-layout-prototype.mjs` e `office-layout-run.mjs` (`node office-layout-run.mjs`). Arquivo único `layout.mjs`; copie para `src/world/layout/officeLayout.ts` e tipar. Rodado com Node 20+.

```js
// layoutOffice.mjs — puro, determinístico por semente. Coordenadas = tiles do PISO interno (0..W-1, 0..H-1).
export function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const FP = { // footprint em rot 0 (w x h tiles); blocks=false => não bloqueia (tapete)
  desk:[2,1], desk_back:[2,1], chair:[1,1,false], chair_front:[1,1,false],
  bookshelf:[2,1], filing_cabinet:[1,1], binder_shelf:[1,1], water_cooler:[1,1], printer:[1,1],
  plant_tall:[1,1], plant_small:[1,1], floor_lamp:[1,1], trash_bin:[1,1],
  sofa:[3,1], armchair:[1,1], beanbag:[1,1], coffee_table:[2,1], meeting_table:[4,2], stool:[1,1], rug:[1,1,false] };
const DIRS = {N:[0,-1],S:[0,1],W:[-1,0],E:[1,0]};
function layoutOnce({W,H,doors,cabinets=[],worktrees,seed,density=[0.16,0.24],kcap=3,aisle=2,noMeeting=false}){
  const rng=mulberry32(seed), ri=(a,b)=>a+Math.floor(rng()*(b-a+1)), pick=a=>a[Math.floor(rng()*a.length)];
  const occ=Array.from({length:H},()=>Array(W).fill(0)); // 0 livre 1 bloqueia 2 reservado(passagem)
  const out=[]; const inb=(x,y)=>x>=0&&y>=0&&x<W&&y<H;
  const dimsOf=(t,rot)=>{const [w,h]=FP[t];return rot%180?[h,w]:[w,h]};
  const rectFree=(x,y,w,h,m=0,allow=[0])=>{for(let j=y-m;j<y+h+m;j++)for(let i=x-m;i<x+w+m;i++){if(!inb(i,j)){continue}if(!allow.includes(occ[j][i]))return false}return x>=0&&y>=0&&x+w<=W&&y+h<=H};
  const mark=(x,y,w,h,v)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)if(inb(i,j))occ[j][i]=v};
  const put=(tipo,x,y,rot=0,variante=null,extra={})=>{const [w,h]=dimsOf(tipo,rot);if(FP[tipo][2]!==false)mark(x,y,w,h,1);else if(tipo.startsWith('chair'))mark(x,y,w,h,3);out.push({tipo,variante,x,y,rot,...extra});return true};
  const tryPut=(tipo,x,y,rot,variante,m=0)=>{const [w,h]=dimsOf(tipo,rot);if(!rectFree(x,y,w,h,m))return false;return put(tipo,x,y,rot,variante)};
  // 1) passagens reservadas: faixa 2+2 tiles (porta±1) cruzando a sala
  const reserved=[];
  for(const d of doors){ // d={side:'N'|'S'|'W'|'E', pos, w}
    const v=d.side==='N'||d.side==='S';
    const r=v?{x:d.pos-1,y:0,w:d.w+2,h:H}:{x:0,y:d.pos-1,w:W,h:d.w+2};
    r.x=Math.max(0,r.x);r.y=Math.max(0,r.y); r.w=Math.min(r.w,W-r.x); r.h=Math.min(r.h,H-r.y);
    // faixa só até a profundidade 5 (porta) ou até a sala toda se sala pequena
    if(v){const dep=Math.min(H,5);r.y=d.side==='N'?0:H-dep;r.h=dep}else{const dep=Math.min(W,5);r.x=d.side==='W'?0:W-dep;r.w=dep}
    reserved.push(r); mark(r.x,r.y,r.w,r.h,2);
  }
  // 2) armários de arquivos informados (já fixos nas paredes)
  for(const c of cabinets) put('filing_cabinet',c.x,c.y,c.rot||0);
  // 3) zona de convivência: canto mais longe da porta principal
  const main=doors[0], dcx=main.side==='W'?0:main.side==='E'?W:main.pos, dcy=main.side==='N'?0:main.side==='S'?H:main.pos;
  const corners=[[0,0],[1,0],[0,1],[1,1]].map(([cx,cy])=>({cx,cy,d:Math.hypot((cx?W:0)-dcx,(cy?H:0)-dcy)})).sort((a,b)=>b.d-a.d);
  const cor=rng()<0.7?corners[0]:corners[1]; // 30% usa o 2º mais longe
  const wallOfSofa=rng()<0.5?'h':'v'; // sofá na parede horizontal ou vertical
  const LW=Math.min(7,Math.floor(W/3)), LH=Math.min(5,Math.floor(H/3));
  const lx=cor.cx?W-LW:0, ly=cor.cy?H-LH:0;
  const lounge={x:lx,y:ly,w:LW,h:LH};
  if(rectFree(lx,ly,LW,LH)){
    put('rug',lx+1,ly+(cor.cy?0:1),0,null,{w:LW-2,h:LH-1,zona:'convivencia'});
    // sofá encostado na parede de fundo da zona, de frente para o centro da sala
    const sy=cor.cy?H-1:0, sRot=cor.cy?180:0, sx=lx+(cor.cx?LW-4:1);
    put('sofa',sx,sy,sRot,pick(['azul','verde','vinho']),{zona:'convivencia'});
    // mesa de centro 1 tile à frente do sofá
    const cy=cor.cy?sy-2:sy+2; put('coffee_table',sx+1,cy,0,null,{zona:'convivencia'});
    // abajur ao lado do sofá (adjacência) e planta alta no canto
    const lampX=cor.cx?sx-1:sx+3; if(inb(lampX,sy)&&occ[sy][lampX]===0)put('floor_lamp',lampX,sy,0,null,{zona:'convivencia'});
    const px=cor.cx?W-1:0; if(occ[sy][px]===0)put('plant_tall',px,sy,0,pick(['palm','ficus','monstera']),{zona:'convivencia'});
    // puffs: 2 ao lado da mesa
    const by=cy; for(const bx of [sx-1,sx+3]){ if(inb(bx,by)&&occ[by][bx]===0&&!(bx===lampX&&by===sy))put('beanbag',bx,by,0,pick(['red','blue','yellow','green']),{zona:'convivencia'})}
    for(let j=ly;j<ly+LH;j++)for(let i=lx;i<lx+LW;i++)if(occ[j][i]===0)occ[j][i]=2; // reserva a zona (não bloqueia BFS)
  }
  // 4) mesa de reunião em salas grandes (W*H>=300)
  if(W*H>=300&&!noMeeting){ for(let t=0;t<40;t++){const x=ri(2,W-6),y=ri(2,H-4); const farL=Math.hypot(x-lx,y-ly)>9; if(farL&&rectFree(x-1,y-1,6,4,1)&&!reserved.some(r=>x<r.x+r.w&&x+4>r.x&&y<r.y+r.h&&y+2>r.y)){
    put('rug',x-1,y-1,0,null,{w:6,h:4,zona:'reuniao'});put('meeting_table',x,y,0,null,{zona:'reuniao'});
    for(const sx of [x,x+2]){put('stool',sx,y-1,0,null,{zona:'reuniao'});put('stool',sx,y+2,0,null,{zona:'reuniao'})}break}}}
  // 5) ilhas de trabalho: farthest-point sampling com corredor 2
  const islands=[]; const sizes=worktrees.map(w=>Math.min(kcap,Math.max(1,w.desks||ri(1,3))));
  const centers=[{x:lx+LW/2,y:ly+LH/2}];
  const iw=k=>2*k, IH=4;
  const feasible=(x,y,k)=>x>=2&&y>=2&&x+iw(k)<=W-2&&y+IH<=H-2&&rectFree(x,y,iw(k),IH,aisle,[0,2])&&!reserved.some(r=>x-1<r.x+r.w&&x+iw(k)+1>r.x&&y-1<r.y+r.h&&y+IH+1>r.y);
  const order=[...worktrees.keys()].sort((a,b)=>sizes[b]-sizes[a]);
  const placed=[];
  for(const idx of order){
    let k=sizes[idx],best=null;
    while(k>=1&&!best){
      for(let y=2;y<=H-2-IH;y++)for(let x=2;x<=W-2-iw(k);x++){
        if(!feasible(x,y,k))continue;
        const c={x:x+k,y:y+2}; let md=1e9; for(const o of centers)md=Math.min(md,Math.hypot(o.x-c.x,o.y-c.y));
        const edge=Math.min(c.x,W-c.x,c.y,H-c.y); // leve preferência por não colar na borda
        const s=Math.min(md,12)+Math.min(edge,6)*0.3+rng()*0.8; if(!best||s>best.s)best={x,y,k,s,c};
      } if(!best)k--;
    }
    if(!best)continue; // sem espaço -> fallback depois
    centers.push(best.c); placed.push({idx,...best});
    putIsland(best.x,best.y,best.k,worktrees[idx]);
  }
  function putIsland(x,y,k,wt){
    put('rug',x-1,y-1,0,null,{w:iw(k)+2,h:IH+2,zona:'trabalho',cor:wt.color});
    for(let i=0;i<k;i++){const dx=x+2*i;
      put('chair_front',dx,y,0,wt.chair||'padrao',{worktree:wt.id}); // cadeira norte olhando p/ baixo
      put('desk_back',dx,y+1,0,wt.desk||'padrao',{worktree:wt.id});
      put('desk',dx,y+2,0,wt.desk||'padrao',{worktree:wt.id});
      put('chair',dx,y+3,180,wt.chair||'padrao',{worktree:wt.id});}
    islands.push({x,y,k,id:wt.id});
  }
  // 6) itens grandes encostados nas paredes (perímetro, fora de portas)
  const wallSlots=[]; // {x,y,rot,side}
  for(let x=0;x<W;x++){wallSlots.push({x,y:0,rot:0,side:'N'});wallSlots.push({x,y:H-1,rot:180,side:'S'})}
  for(let y=1;y<H-1;y++){wallSlots.push({x:0,y,rot:90,side:'W'});wallSlots.push({x:W-1,y,rot:270,side:'E'})}
  const nWall=Math.max(2,Math.round((W+H)/5)); const kinds=['bookshelf','binder_shelf','water_cooler','printer','filing_cabinet','bookshelf'];
  const deck=[];for(let i=0;i<nWall;i++)deck.push(kinds[i%kinds.length]);
  for(const t of deck){ const cand=wallSlots.filter(s=>{const [w,h]=dimsOf(t,s.rot);const [ww,hh]=(s.rot%180?[h,w]:[w,h]);return rectFree(s.x,s.y,ww,hh,0)&&rectFree(s.x-(s.rot%180?0:1),s.y-(s.rot%180?1:0),ww+(s.rot%180?0:2),hh+(s.rot%180?2:0),0,[0,1])&&adjacentOk(s)});
    // espalha: escolhe o slot mais distante dos itens de parede já postos
    let bestS=null,bs=-1;for(const s of cand){let md=1e9;for(const o of out)if(o.tipo!=='rug'&&['bookshelf','binder_shelf','water_cooler','printer','filing_cabinet'].includes(o.tipo))md=Math.min(md,Math.hypot(o.x-s.x,o.y-s.y));const sc=Math.min(md,9)+rng();if(sc>bs){bs=sc;bestS=s}}
    if(bestS)put(t,bestS.x,bestS.y,bestS.rot,null,{zona:'parede'}); }
  function adjacentOk(s){ // não colar em quina com porta: já coberto pelo reservado; não ocupar a linha das cadeiras da ilha
    return true}
  // 7) plantas altas nos cantos livres
  for(const [cx,cy] of [[0,0],[W-1,0],[0,H-1],[W-1,H-1]])if(occ[cy][cx]===0&&rng()<0.8)put('plant_tall',cx,cy,0,pick(['palm','ficus','monstera','bonsai']),{zona:'canto'});
  // 8) preenchimento até densidade-alvo (blocos / piso)
  const dens=()=>{let b=0;for(const r of occ)for(const v of r)if(v===1)b++;return b/(W*H)};
  let guard=0; while(dens()<density[0]&&guard++<60){
    const t=pick(['plant_small','trash_bin','plant_tall','binder_shelf']); const s=pick(wallSlots);
    const [w,h]=dimsOf(t,s.rot); if(rectFree(s.x,s.y,w,h,0)&&!nearBlockingDoor(s))put(t,s.x,s.y,s.rot,t.startsWith('plant')?pick(['fern','succulent','flower','ficus']):null,{zona:'parede'});}
  // lixeira/planta junto à ilha (adjacência): lixeira ao lado da primeira ilha
  for(const il of islands.slice(0,2)){const bx=il.x+2*il.k, by=il.y+2; if(inb(bx,by)&&occ[by][bx]===0&&rng()<0.8)put('trash_bin',bx,by,0)}
  function nearBlockingDoor(){return false}
  // 9) validação
  const report=validate();
  function validate(){
    // BFS 4-conexa a partir da frente de cada porta; cadeiras contam como alvo (adjacente andável)
    const blocked=(x,y)=>!inb(x,y)||occ[y][x]===1;
    const starts=doors.map(d=>{const v=d.side==='N'||d.side==='S';return v?{x:d.pos,y:d.side==='N'?0:H-1}:{x:d.side==='W'?0:W-1,y:d.pos}});
    const seen=Array.from({length:H},()=>Array(W).fill(false)); const q=[];
    for(const s of starts){ if(!blocked(s.x,s.y)){seen[s.y][s.x]=true;q.push(s)} }
    for(let i=0;i<q.length;i++){const {x,y}=q[i];for(const [dx,dy] of Object.values(DIRS)){const nx=x+dx,ny=y+dy;if(!blocked(nx,ny)&&!seen[ny][nx]){seen[ny][nx]=true;q.push({x:nx,y:ny})}}}
    const problems=[];
    for(const o of out){ if(o.tipo==='chair'||o.tipo==='chair_front'){ if(!seen[o.y][o.x]){const adj=Object.values(DIRS).some(([dx,dy])=>inb(o.x+dx,o.y+dy)&&seen[o.y+dy][o.x+dx]); if(!adj)problems.push('cadeira inalcançável '+o.x+','+o.y)}}}
    for(const s of starts) if(blocked(s.x,s.y))problems.push('porta bloqueada');
    for(const d of doors){const v=d.side==='N'||d.side==='S';for(let k=0;k<d.w;k++){const x=v?d.pos+k:(d.side==='W'?0:W-1),y=v?(d.side==='N'?0:H-1):d.pos+k;if(occ[y][x]===1)problems.push('porta '+x+','+y)}}
    return {ok:problems.length===0,problems,placedIslands:placed.length,requested:worktrees.length,density:+dens().toFixed(3)};
  }
  return {pieces:out,report,occ};
}
export function ascii({pieces,occ},W,H){const g=Array.from({length:H},(_,y)=>Array.from({length:W},(_,x)=>occ[y][x]===2?'.':' '));
  const ch={desk:'D',desk_back:'D',chair:'c',chair_front:'c',bookshelf:'B',filing_cabinet:'F',binder_shelf:'b',water_cooler:'W',printer:'P',plant_tall:'T',plant_small:'t',floor_lamp:'L',trash_bin:'x',sofa:'S',armchair:'A',beanbag:'o',coffee_table:'m',meeting_table:'M',stool:'s'};
  for(const p of pieces){if(p.tipo==='rug'){const w=p.w,h=p.h;for(let j=p.y;j<p.y+h;j++)for(let i=p.x;i<p.x+w;i++)if(j>=0&&i>=0&&j<H&&i<W&&g[j][i]===' ')g[j][i]='~'; continue}}
  for(const p of pieces){if(p.tipo==='rug')continue;const [w0,h0]=FP[p.tipo];const [w,h]=p.rot%180?[h0,w0]:[w0,h0];for(let j=p.y;j<p.y+h;j++)for(let i=p.x;i<p.x+w;i++)g[j][i]=ch[p.tipo]||'?'}
  return g.map(r=>r.join('')).join('\n')}

// Orquestrador com fallback em degraus: reduz mesas/ilha, depois corredor 2->1, depois sem sala de reunião, depois semente+1.
export function layoutOffice(opts){
  let best=null;
  const tries=[];for(const aisle of [2,1])for(const kcap of [3,2,1])tries.push({aisle,kcap,noMeeting:aisle===1});
  for(let off=0;off<4;off++)for(const t of tries){
    const r=layoutOnce({...opts,seed:opts.seed+off*7919,...t});
    r.report.tentativa={off,...t}; r.report.todasIlhas=r.report.placedIslands===opts.worktrees.length;
    if(r.report.ok&&r.report.todasIlhas)return r;
    if(!best||(r.report.ok&&r.report.placedIslands>best.report.placedIslands))best=r;
  }
  return best; // ultimo recurso: devolve o melhor; UI mostra aviso "sala pequena"
}
```

### Runner

```js
import {layoutOffice,ascii} from './layout.mjs';
const wts=n=>Array.from({length:n},(_,i)=>({id:'wt'+i,desks:[3,2,2,3,1][i%5],color:'#3a6'}));
for(const [W,H,n,doors] of [[22,19,5,[{side:'S',pos:10,w:2}]],[14,10,1,[{side:'S',pos:6,w:2}]]]){
 for(const seed of [7,1234,99]){const r=layoutOffice({W,H,doors,worktrees:wts(n),seed,cabinets:[]});
  console.log(`${W}x${H} n=${n} seed=${seed}`,JSON.stringify(r.report));if(seed===7)console.log(ascii(r,W,H))}}
// robustez: 200 sementes
let bad=0;for(let s=1;s<=300;s++)for(const [W,H,n] of [[22,19,5],[14,10,1],[16,12,3],[12,9,2]]){const r=layoutOffice({W,H,doors:[{side:'S',pos:Math.floor(W/2)-1,w:2}],worktrees:wts(n),seed:s});if(!r.report.ok||r.report.placedIslands<n){bad++;if(bad<6)console.log('FALHA',W,H,n,s,JSON.stringify(r.report))}}
console.log('falhas',bad);
```

---

## 9. Abordagem preferida: mosaico de módulos pré-formatados (prefabs)

Decisão do usuário. Esta seção tem prioridade sobre as seções 3-4 onde houver conflito: a sala deixa de ser montada peça a peça e passa a ser um **mosaico de módulos** (pequenos retângulos já decorados) encaixados por empacotamento 2D em grade, determinístico por semente. As seções 3-8 continuam valendo para validação, fallback, densidade e o protótipo (as ilhas dele equivalem aos módulos de trabalho; a troca de "ilha" por "módulo" ainda NÃO foi implementada no protótipo).

### 9.1 REGRA OBRIGATÓRIA: uma estação = uma mesa = exatamente uma cadeira

- Estação = 1 `desk` (com monitor) + 1 cadeira. Nunca 2 cadeiras na mesma estação.
- Mais agentes na worktree = mais estações (módulos de 2, 3 ou 4 lugares), nunca mais cadeiras na mesma mesa.
- Garantias: (a) todo módulo de trabalho do catálogo é testado em unit test: `#cadeiras == #mesas` e cada cadeira encosta (4-vizinha) em exatamente uma mesa; (b) o `validate()` repete essa checagem na sala final; falha => descarta a tentativa.
- Cada cadeira é um spot de agente; `lugares = nº de cadeiras`; `lugares >= agentes da worktree` (sobra de 0 a 1 lugar é aceitável quando agentes = 5, 7...).

### 9.2 Catálogo mínimo

Formato: `{id, w, h, wall, aisle, pecas[]}`; coordenadas locais (x,y) no módulo, rot 0 = frente para baixo. `wall`: `none` (livre no meio), `edge` (um lado maior tem de encostar na parede, frente para a sala) ou `corner`. `aisle` = folga livre exigida ao redor (trabalho 2, convivência 1, parede 0 no lado da parede). Todo módulo traz o seu `rug` (tapete) como peça não bloqueante, 1 tile maior que o conteúdo nos lados livres.

| id | tamanho w x h | wall | peças (local) |
|---|---|---|---|
| `W1` estação 1 lugar | 2x2 | none | `desk`(0,0) · `chair`(0,1) rot 180 · `plant_small`(1,1) · rug 3x3 |
| `W2` 2 lugares frente a frente | 2x4 | none | `chair_front`(0,0) · `desk_back`(0,1) · `desk`(0,2) · `chair`(0,3) rot 180 · rug 4x6 (`trash_bin` em (1,3)) |
| `W3` 3 lugares (2 frente a frente + 1 na ponta) | 4x4 | none | par como W2 em x=0..1 · `desk`(2,1) vertical (1x2, rot 90) com `chair`(3,1) virada p/ oeste (rot 270). A ponta fica à direita, ao lado do par |
| `W4` 4 lugares (2 de frente para 2) | 4x4 | none | dois W2 lado a lado em x=0..1 e x=2..3 (4 mesas, 4 cadeiras) · rug 6x6 |
| `L_TV` sofá + TV + videogame | 5x4 | edge | `tv_stand`+`tv`(1,0) 3x1 na parede · `console`(0,0) · `coffee_table`(2,2) · `sofa`(1,3) 3x1 rot 180 (de frente para a TV) · `beanbag`x2 (0,2),(4,2) · `floor_lamp` ao lado do sofá (0,3) · rug 5x3 |
| `L_PINGPONG` ping-pong | 5x4 | none (ou edge) | `pingpong_table` 3x2 (1,1) · `plant_tall` (0,0) · `trash_bin` (4,3) · rug 5x4 |
| `D_SHELF` estantes/gaveteiros | 4x1 (ou 5x1) | edge | `bookshelf`(0,0) 2x1 · `filing_cabinet`(2,0) · `filing_cabinet`(3,0) · sem tapete |
| `L_MEET` reunião | 4x4 | none | `meeting_table`(0,1) 4x2 · `stool`(0,0),(2,0),(0,3),(2,3) · rug 6x4 |
| `D_COFFEE` café/bebedouro/impressora | 3x1 | edge | `coffee_machine`(0,0) · `water_cooler`(1,0) · `printer`(2,0) |
| `D_GREEN` canto verde | 2x2 | corner | `plant_tall`(0,0) · `plant_tall`(1,0) · `plant_small`(0,1) · `bench`(1,1) |
| `D_PLANT1` planta de enchimento | 1x1 | corner/edge | `plant_tall` (usado para fechar vazios e atingir densidade) |

Sprites ainda inexistentes no atlas: `tv`/`tv_stand`, `console`, `pingpong_table`, `coffee_machine`, `water_cooler`, `sofa`, `bench` (pedir arte ou usar `variante` de peças já existentes).

Escolha do módulo de trabalho pelo número de agentes `n` da worktree: `1->W1, 2->W2, 3->W3, 4->W4`; `n>=5` => `W4` + resto (`n-4`) em outro(s) módulo(s) do mesmo tamanho certo (5 = W4+W1, 6 = W4+W2, 7 = W4+W3, 8 = W4+W4). Módulos da mesma worktree formam um **cluster**: são colocados adjacentes (corredor 1 entre eles) e partilham a cor do tapete.

### 9.3 Rotação e espelhamento de módulos

```
variantes(m): { rot ∈ {0,90,180,270} } × { mirror ∈ {false,true} }, sem duplicatas (dedup por tamanho+peças)
girar90(m):   (w,h) -> (h,w); para cada peça p com (px,py,pw,ph):
                  px' = h - py - ph ;  py' = px ;  (pw,ph) = (ph,pw) ;  p.rot = (p.rot + 90) % 360
espelhar(m):  para cada peça: px' = w - px - pw ;  se p.rot ∈ {90,270}: p.rot = 360 - p.rot
```
Regras de orientação por `wall`: módulo `edge` só vale nas variantes em que o lado "traseiro" (y=0 em rot 0) cai na parede; módulo `corner` só em cantos. Estações de trabalho aceitam qualquer rot (o importante é cadeira de frente para a mesa, que a rotação preserva); preferir rot 0/180 para não exigir sprites laterais (rot 90/270 só como fallback ou para a ponta do W3).

### 9.4 Empacotamento (mosaico) e preenchimento

```
montarMosaico(W,H,portas,worktrees,armarios,seed,densidade=[0.20,0.28]):
  rng = mulberry32(seed);  occ = grade WxH (0 livre, 1 bloqueia, 2 reservado)
  1. reservar faixa de cada porta (porta±1, profundidade 5) como occ=2;  fixar `armarios` informados.
  2. lista_trabalho = para cada worktree w (ordem estável por índice): modulosDe(w.agentes)  # 9.2
  3. lista_convivencia = [L_TV]  +  [L_PINGPONG se W*H>=250]  +  [L_MEET se W*H>=300]  (todos opcionais, 1 de cada)
  4. lista_parede = [D_SHELF x ceil(W/8), D_COFFEE x1, D_GREEN x1..2 (cantos)]
  5. ORDEM DE COLOCAÇÃO (grande -> pequeno): convivência -> trabalho -> parede -> enchimento
  para cada módulo m na ordem:
      melhor = nulo
      para cada variante v de m:                       # rot × mirror
          para cada (x,y) candidato:                   # grade; para `edge`/`corner` só posições na parede/canto
              se !cabe(v,x,y) continue                 # footprint+aisle dentro da sala, só occ ∈ {0,2}, sem tocar faixa de porta
              score = scoreMod(m,v,x,y)
              se score > melhor.score: melhor = (v,x,y)
      se melhor: aplicar(melhor)  # marca occ=1 nas peças bloqueantes, 3 nas cadeiras, 2 no resto do footprint+aisle
      senão: m.tentarMenor()    # W4->W3->W2->W1 (mantendo nº de lugares: W4 -> W2+W2 no mesmo cluster)
  scoreMod:
     trabalho   : min(dist ao centro dos módulos já postos, 12)  (farthest-point => ESPALHADOS)
                  + 0.3*min(dist à borda, 6) + rng*0.8
                  - 3 se dentro de 3 tiles da frente de uma porta
     convivência: +dist à porta principal  (cantos longe da porta)  + rng*0.5
     parede     : min(dist ao item de parede mais próximo, 9) + rng           # espalha estantes
     enchimento : preferir vazios grandes (nº de tiles livres 4-vizinhos) + adjacência (planta no canto, lixeira junto à estação)
  6. ENCHIMENTO: enquanto densidade < alvo.min:   # densidade = tiles occ==1 / (W*H)
        sortear m ∈ {D_PLANT1, D_GREEN, D_SHELF curto, L_PINGPONG se ainda não, W1 decorativo NÃO}   # nunca criar estação extra sem agente
        colocar na melhor posição; parar se nenhuma cabe (sala "cheia o possível").
     se densidade > alvo.max: remover enchimentos na ordem inversa de prioridade.
  7. validar(); se falhar, fallback.
```

Complexidade: ~12 módulos x 8 variantes x (22*19=418) posições x custo de `cabe` (≈30 tiles) ≈ 1,2M operações, instantâneo.

### 9.5 Validação e fallback

```
validar(pecas, occ):
  - A* (ou BFS 4-conexo) a partir do tile de cada porta; occ==1 bloqueia, occ==3 (cadeira) é destino permitido;
  - para CADA cadeira: existe caminho até um vizinho andável (A* ok);
  - portas: nenhum tile da porta nem da faixa reservada com occ==1;
  - corredores: nenhum par de módulos de trabalho a menos de `aisle` (2) tiles (verificado por construção + conferido aqui);
  - REGRA 9.1: por estação, #cadeiras == 1; #cadeiras == #mesas por módulo; lugares >= agentes;
  - densidade em [min,max] (aviso, não erro).

fallback em degraus (para no primeiro que passar):
  1. mesma semente, tirar L_MEET, depois L_PINGPONG, depois enchimentos
  2. aisle 2 -> 1 nos módulos de convivência, depois nos de trabalho
  3. trocar módulos por equivalentes menores em nº de lugares IGUAL (W4 -> 2xW2 ; W3 -> W2+W1 ; W2 -> 2xW1)
  4. semente+7919 (até 4 vezes)
  5. último recurso: fileira simples de W1 ao longo da parede sul (nunca bloqueia a porta) + aviso "sala pequena"
```

### 9.6 Exemplos com números (dimensionamento, não saída do protótipo)

**Sala 22x19, 5 worktrees com 1, 2, 3, 4 e 2 agentes**: módulos de trabalho `W1`(2x2), `W2`(2x4), `W3`(4x4), `W4`(4x4), `W2`(2x4) = 12 estações/12 cadeiras. Área de trabalho (com tapete e corredor 2) ≈ 6+12+16+16+12 = 62 tiles de footprint mais tapetes; piso 418 tiles. Convivência: `L_TV` 5x4 (20) + `L_PINGPONG` 5x4 (20) + `L_MEET` 4x4 (16). Parede: `D_SHELF` x3 (≈12 tiles), `D_COFFEE` 3x1, `D_GREEN` x2. Bloqueio estimado ≈ 90-110 tiles => densidade ≈ 0,22-0,26, dentro do alvo [0,20-0,28]. Posições: convivência nos 2 cantos mais longes da porta sul (NO e NE), as 5 áreas de trabalho espalhadas por farthest-point em zigue-zague (ex.: W4 no centro-oeste, W3 centro-leste, W2/W2/W1 nas faixas restantes), corredor central da porta ao fundo livre.

**Sala 14x10, 1 worktree com 2 agentes**: `W2` 2x4 (+ tapete 4x6) junto à parede oposta ao sofá; `L_TV` 5x4 no canto NE; `D_SHELF` 4x1 na parede oeste; `D_COFFEE` 3x1 na parede norte; `D_GREEN` no canto SO. Piso 140 tiles, bloqueio ≈ 28-34 => densidade ≈ 0,20-0,24. Sem ping-pong e sem reunião (área < 250). Corredor de 2 tiles de largura da porta (colunas 6-7, sul) até o fundo reservado.

### 9.7 Próximos passos de implementação

1. Transformar o protótipo (`layout.mjs`): trocar `putIsland` por `aplicar(modulo)` com catálogo declarativo (JSON) + `girar90/espelhar`.
2. Unit tests do catálogo (regra 9.1, footprint sem sobreposição, simetria do espelhamento) e de propriedade (300 sementes x tamanhos de sala: portas livres, todas as cadeiras alcançáveis).
3. Pedir/gerar os sprites listados.

Atalhos dos estágios deste plano: `/superpowers:writing-plans`, `/superpowers:test-driven-development`, `/mattpocock-skills:tdd`, `/superpowers:subagent-driven-development`, `/superpowers:verification-before-completion`, `/mattpocock-skills:code-review`.
