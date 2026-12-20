import { assert, test } from 'orca/testing'
import { botIconFor } from './bot-icons'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jqFkAAAAASUVORK5CYII='

test('mascote interno vira { kind: mascot, code } e preserva o avatar', () => {
  assert.deepEqual(botIconFor('mascot:K2'), { kind: 'mascot', code: 'K2', avatar: 'mascot:K2' })
})

test('data URI raster válida vira { src }', () => {
  assert.deepEqual(botIconFor(png), { src: png, avatar: png.slice(0, 64) })
})

test('SVG, URL externa, esquema perigoso e base64 inválido viram none', () => {
  for (const value of ['data:image/svg+xml;base64,PHN2Zz4=', 'https://exemplo.test/a.png', 'javascript:alert(1)', 'data:image/png;base64,@@@']) {
    assert.equal('none' in botIconFor(value), true)
  }
})

test('emoji e nome Lucide são reconhecidos; ausência vira none', () => {
  assert.deepEqual(botIconFor('🤖'), { kind: 'emoji', emoji: '🤖', avatar: '🤖' })
  assert.deepEqual(botIconFor('lucide:Wrench'), { kind: 'lucide', name: 'wrench', avatar: 'lucide:Wrench' })
  assert.deepEqual(botIconFor('lucide:../x'), { none: true, avatar: 'lucide:../x' })
  assert.deepEqual(botIconFor(undefined), { none: true })
})

test('código de mascote malformado vira none', () => {
  assert.equal('none' in botIconFor('mascot:<script>'), true)
})
