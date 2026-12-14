# Sala do Chefe interativa (T23)

Aprovado pelo usuário em 2026-12-13.

## Intenção
A sala do Chefe é a única ainda no estilo antigo (retângulos em `sprites.js:179-188`). Ela deve ganhar a arte do
Habblaud e a marca Shinier, com **disposição fixa** (não usa o gerador de mosaico), e ficar **interativa**: os agentes
que aguardam o usuário ocupam a sala numa ordem definida e cada um faz algo com o móvel em que está.

## Abordagens
1. **Planta fixa descrita como dados + mesmo renderizador das salas de projeto (escolhida).** Uma lista fixa de peças
   (`tipo, variante, x, y, w, h, dir`) desenhada por `project-art.js` (ordem por profundidade da T18l), com uma lista fixa
   de vagas. Reaproveita sprites, profundidade e caminhos.
2. Usar o gerador de mosaico com semente fixa. Rejeitada: o usuário quer disposição fixa e controle exato.
3. Desenhar à mão em canvas como hoje. Rejeitada: não usa a arte do Habblaud.

## Sala (22 × 16 tiles, saída ao sul, corredor a leste para o Suporte — `layout.js:146-153`)
- Cantos da parede norte: estantes (2 por canto). Meio da parede: TV (sobre o sofá) e logo Shinier (placa já existente).
- Esquerda: sala de estar na regra aprovada — TV na parede, 2 linhas livres, mesa de centro, 1 linha livre, sofá `up`,
  poltronas nas pontas da mesa viradas para ela, abajur afastado do sofá; plantas só encostadas em contexto.
- Centro: mesa do Chefe virada para baixo (o Chefe atrás, âncora atual ajustada ao novo móvel) com **4 cadeiras** na frente.
- Direita: mesa de reunião com 6 cadeiras, sem bloquear a passagem leste para o Suporte.
- Embaixo: **mesa de sinuca** (sprite novo) com a faixa da porta sul livre.
- Vaga de visitante do Suporte separada das 4 cadeiras.

## Vagas, na ordem (decisão do usuário: ordem em que listou os móveis)
| Ordem | Lugar | Ação | Vagas |
|---|---|---|---|
| 1 | 4 cadeiras diante da mesa | sentado esperando | 4 |
| 2 | Sinuca | 2 jogando (pontas, com taco, pose de tacada) + 2 em pé com taco esperando a vez | 4 |
| 3 | Sofá com TV | sentado assistindo; TV ligada se houver alguém no sofá | 3 sofá + 2 poltronas |
| 4 | Mesa de reunião | sentado conversando | 6 |
| 5 | Estantes | em pé lendo com livro | 4 (2 por canto) |
| depois | Fila perto da porta | em pé esperando | ilimitado |

- Vagas fixas; ordem estável por chegada (quem chegou antes fica na vaga melhor); quando alguém sai, os de trás sobem
  uma posição (a fila anda). Tooltip igual em todas: "Aguardando você: …".

## Arte nova (original, paleta Shinier #5782AD #96C8FA #B3D9FF #FEDA9B #AE8E3E)
Mesa de sinuca (feltro azul Shinier #5782AD, borda de madeira, detalhes dourados, bolas), taco e pose de tacada.
Sem arte LimeZu/Kelano/RehanDev/LPC. Poses existentes do Habblaud: sentar, ler (`book`), jogar (`play`), conversar (`talk`).

## Restrições
Sem novas capabilities; sem `--approve`; sem dados pessoais; desempenho do painel sem regressão; acessibilidade
(tooltip/aria-label) mantida; `prefers-reduced-motion` deixa as poses paradas.

## Decisões do orquestrador (corrigíveis)
Vagas por móvel, fila andando, TV ligada só com alguém no sofá, feltro azul.

## Atualização após revisão com o usuário (2026-12-13)

- Sem estantes à esquerda: só o par do canto direito, com 2 leitores.
- Sala de estar no eixo da TV: TV livre na parede → uma mesinha → sofá de frente; poltronas dos lados da mesinha.
- 3 fliperamas no canto inferior direito, com 1 ladrilho de passagem entre eles; grupo `arcade` depois das estantes.
- Anel livre de 1 ladrilho em volta do tapete do Chefe; mesa de reunião afastada para a direita.
- Cadeiras do Chefe e da reunião centralizadas na mesa e equidistantes.
- Logo da Shinier e título da sala nunca se sobrepõem.
- Total final: 24 vagas (4 cadeiras, 4 sinuca, 5 sofá/poltronas, 6 reunião, 2 estantes, 3 fliperamas) + fila ilimitada.
