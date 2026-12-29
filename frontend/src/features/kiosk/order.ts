// 손님 모드의 가상 카페 메뉴와 주문 비교 규칙. 실제 브랜드의 메뉴·가격이 아닙니다.
export type Place = 'here' | 'togo'
export type Temp = 'hot' | 'ice'
export type Size = 'regular' | 'large'
export type Step = 'intro' | 'place' | 'menu' | 'temp' | 'size' | 'cart' | 'pay' | 'confirm' | 'done'
export type CategoryId = 'coffee' | 'drink' | 'dessert'
export type MenuItem = { id: string; name: string; category: CategoryId; price: number; temps: Temp[]; color: string }
export type Line = { itemId: string; temp?: Temp; size?: Size; quantity: number }
export type Mission = { id: string; level: string; text: string; place: Place; lines: Line[] }

export const CATEGORIES: { id: CategoryId; name: string }[] = [
  { id: 'coffee', name: '커피' }, { id: 'drink', name: '차·음료' }, { id: 'dessert', name: '디저트' },
]
export const PLACE_LABEL: Record<Place, string> = { here: '매장에서 먹기', togo: '포장하기' }
export const TEMP_LABEL: Record<Temp, string> = { hot: '따뜻하게', ice: '차갑게' }
export const SIZE_LABEL: Record<Size, string> = { regular: '보통 컵', large: '큰 컵' }
export const LARGE_PRICE = 500
export const MAX_QUANTITY = 9

export const MENU: MenuItem[] = [
  { id: 'americano', name: '아메리카노', category: 'coffee', price: 3000, temps: ['hot', 'ice'], color: '#5b3421' },
  { id: 'latte', name: '카페라테', category: 'coffee', price: 3800, temps: ['hot', 'ice'], color: '#c49a6c' },
  { id: 'vanilla', name: '바닐라라테', category: 'coffee', price: 4200, temps: ['hot', 'ice'], color: '#dcbd8b' },
  { id: 'mocha', name: '카페모카', category: 'coffee', price: 4300, temps: ['hot', 'ice'], color: '#7b4a32' },
  { id: 'cappuccino', name: '카푸치노', category: 'coffee', price: 3900, temps: ['hot', 'ice'], color: '#e0c39c' },
  { id: 'coldbrew', name: '콜드브루', category: 'coffee', price: 4000, temps: ['ice'], color: '#3a2119' },
  { id: 'yuja', name: '유자차', category: 'drink', price: 4000, temps: ['hot', 'ice'], color: '#efb52e' },
  { id: 'greentea', name: '녹차', category: 'drink', price: 3500, temps: ['hot', 'ice'], color: '#9bb05a' },
  { id: 'choco', name: '초코라테', category: 'drink', price: 4200, temps: ['hot', 'ice'], color: '#6d3d2a' },
  { id: 'strawberry', name: '딸기주스', category: 'drink', price: 4800, temps: ['ice'], color: '#e4616b' },
  { id: 'lemontea', name: '레몬차', category: 'drink', price: 4000, temps: ['hot', 'ice'], color: '#f2d75c' },
  { id: 'lemonade', name: '레몬에이드', category: 'drink', price: 4500, temps: ['ice'], color: '#f6e27a' },
  { id: 'cheesecake', name: '치즈케이크', category: 'dessert', price: 5500, temps: [], color: '#f3d98b' },
  { id: 'chococake', name: '초코케이크', category: 'dessert', price: 5800, temps: [], color: '#70412d' },
  { id: 'carrotcake', name: '당근케이크', category: 'dessert', price: 5700, temps: [], color: '#c9793a' },
]

export const MISSIONS: Mission[] = [
  { id: 'first', level: '처음이에요', text: '따뜻한 아메리카노 보통 컵 1잔을 포장해 주세요.', place: 'togo', lines: [{ itemId: 'americano', temp: 'hot', size: 'regular', quantity: 1 }] },
  { id: 'pair', level: '조금 해봤어요', text: '차가운 카페라테 큰 컵 2잔을 매장에서 드세요.', place: 'here', lines: [{ itemId: 'latte', temp: 'ice', size: 'large', quantity: 2 }] },
  { id: 'mixed', level: '자신 있어요', text: '따뜻한 유자차 보통 컵 1잔과 치즈케이크 1개를 매장에서 드세요.', place: 'here', lines: [{ itemId: 'yuja', temp: 'hot', size: 'regular', quantity: 1 }, { itemId: 'cheesecake', quantity: 1 }] },
]

export function menuItem(id: string): MenuItem {
  const item = MENU.find(m => m.id === id)
  if (!item) throw new Error(`알 수 없는 메뉴: ${id}`)
  return item
}
export const lineKey = (line: Line) => [line.itemId, line.temp ?? '', line.size ?? ''].join(':')
export const unitPrice = (line: Line) => menuItem(line.itemId).price + (line.size === 'large' ? LARGE_PRICE : 0)
export const cartTotal = (cart: Line[]) => cart.reduce((sum, line) => sum + unitPrice(line) * line.quantity, 0)
export const cartCount = (cart: Line[]) => cart.reduce((sum, line) => sum + line.quantity, 0)
export const optionText = (line: Line) => [line.temp && TEMP_LABEL[line.temp], line.size && SIZE_LABEL[line.size]].filter(Boolean).join(', ')
export const unitName = (line: Line) => menuItem(line.itemId).category === 'dessert' ? '개' : '잔'
export function lineText(line: Line) {
  const options = optionText(line)
  return `${menuItem(line.itemId).name}${options ? ` (${options})` : ''}`
}

export function addLine(cart: Line[], added: Line): Line[] {
  const key = lineKey(added)
  return cart.some(line => lineKey(line) === key)
    ? cart.map(line => lineKey(line) === key ? { ...line, quantity: Math.min(MAX_QUANTITY, line.quantity + added.quantity) } : line)
    : [...cart, added]
}
export function changeQuantity(cart: Line[], key: string, delta: number): Line[] {
  return cart.map(line => lineKey(line) === key ? { ...line, quantity: Math.min(MAX_QUANTITY, Math.max(1, line.quantity + delta)) } : line)
}

/** 받침에 맞는 조사를 고릅니다. */
export function josa(word: string, withFinal: string, withoutFinal: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00
  return code >= 0 && code < 11172 && code % 28 === 0 ? withoutFinal : withFinal
}
const press = (label: string) => `‘${label}’${josa(label, '을', '를')} 눌러 주세요.`

/** 미션과 다른 점. 빈 배열이면 미션대로 주문한 것입니다. */
export function differences(mission: Pick<Mission, 'place' | 'lines'>, place: Place | null, cart: Line[]): string[] {
  const result: string[] = []
  if (place !== mission.place) result.push(`‘${PLACE_LABEL[mission.place]}’를 골라야 해요.`)
  const actual = new Map(cart.map(line => [lineKey(line), line]))
  for (const line of mission.lines) {
    const quantity = actual.get(lineKey(line))?.quantity ?? 0
    if (!quantity) result.push(`${lineText(line)} ${line.quantity}${unitName(line)}${josa(unitName(line), '이', '가')} 빠졌어요.`)
    else if (quantity !== line.quantity) result.push(`${lineText(line)}: ${line.quantity}${unitName(line)}인데 ${quantity}${unitName(line)}${josa(unitName(line), '을', '를')} 담았어요.`)
    actual.delete(lineKey(line))
  }
  for (const line of actual.values()) result.push(`${lineText(line)}: 주문할 메뉴가 아니에요.`)
  return result
}

type HintContext = { mission: Mission | null; step: Step; cart: Line[]; category: CategoryId; draft: Line | null }
/** 지금 화면에서 다음에 누를 곳. 미션이 없으면 화면 설명만 합니다. */
export function nextHint({ mission, step, cart, category, draft }: HintContext): string {
  if (step === 'pay') return '결제할 방법을 하나 골라 주세요. 연습이라 돈은 나가지 않아요.'
  if (step === 'confirm') return '아래의 큰 버튼을 누르면 연습 결제가 끝나요.'
  if (!mission) {
    if (step === 'menu') return cart.length ? '더 고르거나, 아래의 ‘주문 확인’을 눌러 주세요.' : '먹고 싶은 메뉴를 하나 눌러 주세요.'
    if (step === 'cart') return cart.length ? '메뉴와 개수가 맞으면 ‘결제하기’를 눌러 주세요.' : press('메뉴 더 담기')
    return '원하는 것을 하나 눌러 주세요.'
  }
  if (step === 'place') return press(PLACE_LABEL[mission.place])
  if (step === 'temp' || step === 'size') {
    const wanted = mission.lines.filter(line => line.itemId === draft?.itemId)
    if (!wanted.length) return '주문할 메뉴가 아니에요. 아래의 ‘이전’을 눌러 주세요.'
    if (step === 'size' && wanted[0].temp !== draft?.temp) return '온도가 달라요. 아래의 ‘이전’을 눌러 다시 골라 주세요.'
    return press(step === 'temp' ? TEMP_LABEL[wanted[0].temp!] : SIZE_LABEL[wanted[0].size!])
  }
  const has = (line: Line) => cart.find(item => lineKey(item) === lineKey(line))
  const missing = mission.lines.find(line => !has(line))
  if (step === 'menu') {
    if (!missing) return '다 담았어요. 아래의 ‘주문 확인’을 눌러 주세요.'
    const item = menuItem(missing.itemId)
    return item.category === category ? press(item.name) : `위쪽의 ${press(CATEGORIES.find(c => c.id === item.category)!.name)}`
  }
  if (step === 'cart') {
    const extra = cart.find(line => !mission.lines.some(item => lineKey(item) === lineKey(line)))
    if (extra) return `${lineText(extra)}: 주문할 메뉴가 아니에요. 그 메뉴의 ‘빼기’를 눌러 주세요.`
    if (missing) return `${lineText(missing)}${josa(lineText(missing).replace(/[)]$/, ''), '이', '가')} 없어요. ${press('메뉴 더 담기')}`
    const wrong = mission.lines.find(line => has(line)!.quantity !== line.quantity)
    if (wrong) return `${menuItem(wrong.itemId).name}의 ‘${has(wrong)!.quantity < wrong.quantity ? '+' : '−'}’를 눌러 ${wrong.quantity}${unitName(wrong)}${josa(unitName(wrong), '으로', '로')} 맞춰 주세요.`
    return press('결제하기')
  }
  return ''
}
