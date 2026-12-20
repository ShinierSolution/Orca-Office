// Converte a referência `avatar` do bot (texto do bot.json do Orca) em um ícone seguro para o painel.
// Imagens só passam como data URI raster validada; a arte interna dos mascotes do Orca não é exposta
// pela API de plugins, então `mascot:*` vira um código que o painel transforma em cor e emblema.
import type { OfficeBotIcon } from './office-types'
import { lucideName, validateProjectIcon } from './project-icons'

const MASCOT = /^mascot:([A-Za-z0-9_-]{1,16})$/
const EMOJI = /^\p{Extended_Pictographic}[\p{Extended_Pictographic}\u200d\ufe0f\p{Emoji_Modifier}]{0,15}$/u

export function botIconFor(avatar: string | undefined): OfficeBotIcon {
  if (typeof avatar !== 'string' || !avatar) return { none: true }
  const ref = avatar.slice(0, 64)
  const mascot = MASCOT.exec(avatar)
  if (mascot) return { kind: 'mascot', code: mascot[1]!, avatar: ref }
  if (avatar.startsWith('lucide:')) {
    const name = lucideName(avatar.slice('lucide:'.length))
    return name ? { kind: 'lucide', name, avatar: ref } : { none: true, avatar: ref }
  }
  if (avatar.startsWith('data:')) {
    const src = validateProjectIcon(avatar)
    return src ? { src, avatar: ref } : { none: true, avatar: ref }
  }
  if (EMOJI.test(avatar)) return { kind: 'emoji', emoji: avatar, avatar: ref }
  return { none: true, avatar: ref }
}
