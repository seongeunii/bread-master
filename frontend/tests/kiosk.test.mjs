import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MENU, MISSIONS, addLine, cartTotal, changeQuantity, differences, josa, lineKey, menuItem, nextHint } from '../src/features/kiosk/order.ts'

const [first, pair, mixed] = MISSIONS
const hot = { itemId: 'americano', temp: 'hot', size: 'regular', quantity: 1 }

test('every mission can be ordered from the menu', () => {
  assert.equal(new Set(MENU.map(m => m.id)).size, MENU.length)
  for (const mission of MISSIONS) {
    for (const line of mission.lines) {
      const item = menuItem(line.itemId)
      assert.equal(item.temps.length > 0, Boolean(line.temp && line.size))
      if (line.temp) assert.ok(item.temps.includes(line.temp))
    }
    assert.deepEqual(differences(mission, mission.place, mission.lines), [])
  }
})
test('same options merge, different options stay separate, large cup costs more', () => {
  let cart = addLine(addLine([], hot), hot)
  assert.equal(cart.length, 1)
  assert.equal(cart[0].quantity, 2)
  cart = addLine(cart, { ...hot, size: 'large' })
  assert.equal(cart.length, 2)
  assert.equal(cartTotal(cart), 3000 * 2 + 3500)
  assert.equal(changeQuantity(cart, lineKey(hot), -5)[0].quantity, 1)
})
test('differences explain wrong place, option, quantity and extra items', () => {
  assert.equal(differences(first, 'here', [hot]).length, 1)
  assert.equal(differences(first, 'togo', [{ ...hot, temp: 'ice' }]).length, 2)
  assert.match(differences(pair, 'here', [{ ...pair.lines[0], quantity: 1 }])[0], /2잔인데 1잔을/)
  assert.match(differences(mixed, 'here', [mixed.lines[0]])[0], /치즈케이크 1개가 빠졌어요/)
})
test('hints lead to the next correct press', () => {
  const at = (mission, step, extra = {}) => nextHint({ mission, step, cart: [], category: 'coffee', draft: null, ...extra })
  assert.match(at(first, 'place'), /포장하기/)
  assert.match(at(first, 'menu'), /‘아메리카노’를/)
  assert.match(at(mixed, 'menu'), /위쪽의 ‘차·음료’를/)
  assert.match(at(first, 'temp', { draft: { itemId: 'latte', quantity: 1 } }), /이전/)
  assert.match(at(pair, 'cart', { cart: [{ ...pair.lines[0], quantity: 1 }] }), /‘\+’를 눌러 2잔으로/)
  assert.match(at(first, 'cart', { cart: [hot, { itemId: 'chococake', quantity: 1 }] }), /빼기/)
  assert.match(at(first, 'cart', { cart: [hot] }), /결제하기/)
})
test('particles follow the final consonant', () => {
  assert.equal(josa('보통 컵', '을', '를'), '을')
  assert.equal(josa('녹차', '을', '를'), '를')
})
