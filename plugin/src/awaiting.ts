export interface Awaiting { question: string }

const questionTools = new Set(['askuserquestion', 'requestuserinput', 'requestuserinputasync', 'askuser'])

export function detectAwaiting(entries: unknown): Awaiting | null {
  if (!Array.isArray(entries)) return null
  for (let i = entries.length - 1; i >= 0; i--) {
    const item = entries[i]
    if (item?.kind === 'tool' && item.state === 'running' && typeof item.name === 'string' &&
        questionTools.has(item.name.split('__').pop().replaceAll('_', '').toLowerCase())) {
      return { question: item.name.slice(-80) }
    }
    if (item?.kind !== 'message') continue
    if (item.role === 'user') return null
    if (item.role !== 'assistant' || typeof item.text !== 'string' || !item.text.trim()) continue
    const paragraph = item.text.replace(/```[\s\S]*?(?:```|$)/g, ' ')
      .replace(/(`+)[^`\n]*?\1/g, ' ').trim().split(/\n\s*\n/).pop()
    if (!paragraph.includes('?')) return null
    // A dica mostra a frase que contém a pergunta, sem marcador de lista.
    const marker = /^\s*(?:[-*+]|\d+[.)])\s+/
    const items = paragraph.split('\n').reduce((list, row) => {
      if (marker.test(row) || !list.length) list.push(row.replace(marker, ''))
      else list[list.length - 1] += ' ' + row
      return list
    }, [])
    const line = items.filter((item) => item.includes('?')).pop().replace(/\s+/g, ' ').trim()
    const sentence = line.split(/(?<=[.!?…])\s+/).filter((part) => part.includes('?')).pop()
    return { question: sentence.length > 80 ? sentence.slice(0, 79).trimEnd() + '…' : sentence }
  }
  return null
}
