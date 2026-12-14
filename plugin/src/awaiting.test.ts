import { assert, test } from 'orca/testing'
import { detectAwaiting } from './awaiting'

const msg = (text: string, role = 'assistant') => ({ kind: 'message', role, text })
const question = msg('Feito.\n\nPosso seguir?')
test('a última mensagem relevante decide a espera', () => {
  assert.deepEqual(detectAwaiting([question, msg('fim', 'system'), { kind: 'tool', state: 'completed' }]), { question: 'Posso seguir?' })
  assert.equal(detectAwaiting([question, msg('ok', 'user')]), null)
  assert.equal(detectAwaiting([question, msg('Pergunta antes? Sim.\n\nPronto.')]), null)
  for (const value of [undefined, [], {}, [null]]) assert.equal(detectAwaiting(value), null)
})
test('ignora código e limita o texto da pergunta a 80 caracteres', () => {
  for (const text of ['```js\na ? b : c\n```', 'Veja `x?`', 'Veja ``a ? b``']) assert.equal(detectAwaiting([msg(text)]), null)
  assert.deepEqual(detectAwaiting([msg('a'.repeat(200) + '?')]), { question: 'a'.repeat(79) + '…' })
  assert.deepEqual(detectAwaiting([msg('Pode\nseguir?')]), { question: 'Pode seguir?' })
})
test('ferramenta de pergunta pendente e resposta posterior', () => {
  for (const name of ['AskUserQuestion', 'request_user_input']) {
    const tool = { kind: 'tool', name, state: 'running' }
    assert.deepEqual(detectAwaiting([tool]), { question: name })
    assert.equal(detectAwaiting([tool, msg('sim', 'user')]), null)
  }
})
test('a dica mostra a frase da pergunta, mesmo no meio de um tópico', () => {
  const lista = msg('Resumo.\n\n- Primeiro tópico sem pergunta.\n- Para fechar, você quer o commit agora? Eu sigo do seu jeito.\n- Depois volto à T20.')
  assert.deepEqual(detectAwaiting([lista]), { question: 'Para fechar, você quer o commit agora?' })
  assert.deepEqual(detectAwaiting([msg('Veja. Isto funciona? Sim.')]), { question: 'Isto funciona?' })
})
