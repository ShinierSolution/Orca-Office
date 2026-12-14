# Agente aguardando você → sala do Chefe (modelo 1)

Aprovado pelo usuário em 2026-12-13.

## Intenção
Quando um agente termina a vez com uma pergunta para o usuário, o personagem dele deve ir para a sala do Chefe e
ficar esperando, mesmo que ainda tenha trabalho em paralelo (comandos em segundo plano). Hoje isso só acontece com os
estados `waiting`/`blocked` do Orca (pedidos de permissão); uma pergunta comum deixa o estado `done` e o personagem
fica na mesa até ir dormir no apartamento.

## Abordagens consideradas
1. **Plugin deduz pelo histórico (escolhida).** Funciona para todos os provedores sem instalar nada além do plugin.
2. Agente avisa de propósito (skill/instrução global + comando do Orca). Rejeitada: o `plugin dev load --approve` não
   concede escrita nas configurações de outros agentes, fazê-lo pelo worker seria agir fora do que foi aprovado, e
   instrução a modelo não é garantia de cumprimento.
3. Os dois juntos. Adiado; só se o modelo 1 der falsos positivos demais.

## Comportamento
- **Aguardando** = a vez do agente terminou (estado diferente de `working`) **e** a última entrada relevante do
  histórico é uma mensagem `role: assistant` cuja pergunta está no último parágrafo (há `?` no último parágrafo de texto,
  ignorando blocos de código cercados por ``` e código inline), **ou** há uma ferramenta de pergunta pendente
  (`AskUserQuestion`/equivalente em `state: running`).
- Mensagem `role: user` depois da pergunta, ou o agente voltar a `working`, encerra a espera. Ler sem responder
  (o `unread` do Orca) NÃO encerra a espera.
- Estados `waiting`/`blocked` do Orca continuam levando ao Chefe como hoje.
- Prioridade: aguardando vence o descanso (não vai para o apartamento após 3 min).
- Corujas e estagiários continuam na mesa do agente enquanto ele está no Chefe.
- Tooltip do personagem no Chefe: início da pergunta (até ~80 caracteres).

## Abrangência
Chats Claude, Codex e Antigravity e agentes de terminal cujo histórico `orca agent read` devolve. Formato verificado
em 2026-12-13: `entries[]` com `{kind:'message', role:'assistant'|'user'|'system', text}` e `{kind:'tool', name, state}`
para os três provedores.

## Custo e limites
- Reaproveitar o poller da T16b (`plugin/src/helper-poller.ts`): ler o histórico também de agentes não-`working`,
  mas só quando o estado ou o carimbo de atividade do agente mudou desde a última leitura (cache por sessão); manter
  ≤ 6 leituras por ciclo e TTL de 4 s para os `working`.
- Falha de leitura mantém o último valor por um TTL (mesma política da T16b).

## Fora do escopo
Instalar instruções nos agentes (modelo 2); marcar a worktree no Orca; detectar perguntas retóricas.

## Decisões do orquestrador (corrigíveis)
- Critério do `?` no último parágrafo; volta à mesa só com mensagem nova do usuário ou retomada do trabalho.
