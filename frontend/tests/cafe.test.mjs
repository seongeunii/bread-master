import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MENU, menuItem } from '../src/features/kiosk/order.ts'
import { ROUND, TERMS, createEntry, createOrder, gradeOrder, needsTemp } from '../src/features/cafe/cafe.ts'

function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647 }

test('generated orders are valid, say what they expect, and grade as correct', () => {
  const random = seeded(7)
  for (let i = 0; i < 2000; i++) {
    const order = createOrder(i % ROUND, random)
    assert.equal(new Set(order.lines.map(l => l.itemId)).size, order.lines.length)
    for (const line of order.lines) {
      const { temps, name } = menuItem(line.itemId)
      assert.equal(Boolean(line.temp), temps.length > 0)
      if (line.temp) assert.ok(temps.includes(line.temp))
      if (!temps.length) assert.ok(order.speech.includes(name))
    }
    const cups = order.lines.filter(l => l.size === 'large').length
    assert.equal(order.speech.split('큰 컵으로').length - 1, cups)
    assert.equal(order.speech.includes('포장이요'), order.place === 'togo')
    assert.equal(order.speech.includes('현금'), order.payment === 'cash')
    assert.deepEqual(gradeOrder(order, order.place, order.payment, order.lines), [])
  }
})
test('grading merges split lines and reports place, option and payment mistakes', () => {
  const order = { speech: '', place: 'togo', payment: 'card', lines: [{ itemId: 'americano', temp: 'ice', size: 'regular', quantity: 2 }] }
  const one = { key: 1, itemId: 'americano', temp: 'ice', size: 'regular', quantity: 1 }
  assert.deepEqual(gradeOrder(order, 'togo', 'card', [one, { ...one, key: 2 }]), [])
  assert.equal(gradeOrder(order, 'here', 'cash', [one]).length, 3)
  assert.match(gradeOrder(order, 'togo', 'cash', [{ ...one, quantity: 2 }])[0], /카드로 결제/)
})
test('a new line asks for temperature only when there is a choice', () => {
  for (const item of MENU) assert.equal(needsTemp(createEntry(0, item)), item.temps.length > 1)
})
test('every quiz term has three different answers', () => {
  assert.ok(TERMS.length >= ROUND)
  for (const term of TERMS) assert.equal(new Set([term.answer, ...term.wrong]).size, 3)
})
