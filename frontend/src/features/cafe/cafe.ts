// 알바생 모드 카페 연습의 출제·채점 규칙. 메뉴는 손님 모드의 가상 카페와 같습니다.
import { MENU, addLine, differences, josa, menuItem } from '../kiosk/order.ts'
import type { Line, MenuItem, Place, Temp } from '../kiosk/order.ts'

export type Payment = 'card' | 'cash'
export type CafeOrder = { speech: string; place: Place; payment: Payment; lines: Line[] }
export type Term = { say: string; answer: string; wrong: [string, string]; note: string }
export const PAYMENT_LABEL: Record<Payment, string> = { card: '카드', cash: '현금' }
export const ROUND = 5
export const POINTS = 20

export const TERMS: Term[] = [
  { say: '아아 한 잔 주세요.', answer: '차가운 아메리카노', wrong: ['따뜻한 아메리카노', '차가운 카페라테'], note: '‘아아’는 아이스 아메리카노를 줄인 말이에요.' },
  { say: '따아로 주세요.', answer: '따뜻한 아메리카노', wrong: ['차가운 아메리카노', '따뜻한 카페라테'], note: '‘따아’는 따뜻한 아메리카노예요. ‘뜨아’라고도 해요.' },
  { say: '아바라 하나요.', answer: '차가운 바닐라라테', wrong: ['차가운 아메리카노', '따뜻한 바닐라라테'], note: '‘아바라’는 아이스 바닐라라테를 줄인 말이에요.' },
  { say: '샷 추가해 주세요.', answer: '에스프레소를 더 넣기', wrong: ['시럽을 더 넣기', '컵을 큰 것으로 바꾸기'], note: '샷은 에스프레소 한 번 분량이에요. 보통 추가 금액이 있어요.' },
  { say: '사이즈업 할게요.', answer: '컵을 큰 것으로 바꾸기', wrong: ['같은 음료를 한 잔 더 주기', '얼음을 더 넣기'], note: '수량이 아니라 컵 크기를 바꾸는 말이에요.' },
  { say: '테이크아웃이요.', answer: '포장하기', wrong: ['매장에서 먹기', '배달하기'], note: '들고 나간다는 뜻이라 포장으로 입력해요.' },
  { say: '디카페인으로 되나요?', answer: '카페인을 줄인 원두로 바꾸기', wrong: ['설탕을 넣지 않기', '우유를 넣지 않기'], note: '카페인을 줄인 원두예요. 카페인이 조금은 남아 있을 수 있어요.' },
  { say: '연하게 해 주세요.', answer: '커피 맛을 약하게 하기', wrong: ['음료를 덜 뜨겁게 하기', '시럽을 많이 넣기'], note: '샷을 줄이거나 물을 늘려요. 방법은 매장 기준을 따라요.' },
  { say: '시럽 빼고 주세요.', answer: '단맛 시럽을 넣지 않기', wrong: ['시럽을 따로 담아 주기', '우유를 넣지 않기'], note: '알레르기나 건강 때문일 수 있으니 빠뜨리지 않고 입력해요.' },
  { say: '텀블러에 담아 주세요.', answer: '손님이 가져온 컵에 담기', wrong: ['매장 유리컵에 담기', '가장 큰 종이컵에 담기'], note: '개인 컵 할인이 있는 매장도 있으니 계산 전에 확인해요.' },
]

const SHORT: Record<string, Partial<Record<Temp, string[]>>> = {
  americano: { ice: ['아아', '아이스 아메리카노'], hot: ['따아', '따뜻한 아메리카노'] },
  vanilla: { ice: ['아바라', '아이스 바닐라라테'] },
}
export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}
const pick = <T,>(items: readonly T[], random: () => number) => items[Math.floor(random() * items.length)]

function sayName(item: MenuItem, temp: Temp | undefined, random: () => number) {
  if (!temp || item.temps.length === 1) return item.name
  return pick(SHORT[item.id]?.[temp] ?? [`${temp === 'ice' ? '아이스' : '따뜻한'} ${item.name}`], random)
}

/** 주문 순서가 뒤로 갈수록 메뉴 종류가 늘어납니다. */
export function createOrder(index: number, random = Math.random): CafeOrder {
  const kinds = index === 0 ? 1 : index < 3 ? 2 : 3
  const place = pick(['here', 'togo'] as const, random), payment = pick(['card', 'cash'] as const, random)
  const said: string[] = []
  const lines = shuffle(MENU, random).slice(0, kinds).map((item): Line => {
    const quantity = random() < 0.7 ? 1 : 2
    if (!item.temps.length) {
      said.push(`${item.name} ${quantity === 1 ? '한 개' : '두 개'}`)
      return { itemId: item.id, quantity }
    }
    const temp = pick(item.temps, random), size = random() < 0.7 ? 'regular' : 'large'
    said.push(`${sayName(item, temp, random)} ${size === 'large' ? '큰 컵으로 ' : ''}${quantity === 1 ? '한 잔' : '두 잔'}`)
    return { itemId: item.id, temp, size, quantity }
  })
  const items = said.map((text, i) => i < said.length - 1 ? `${text}${josa(text, '이랑', '랑')}` : text).join(' ')
  return { place, payment, lines, speech: `${items} 주세요. ${place === 'togo' ? '포장이요.' : '먹고 갈게요.'} ${payment === 'card' ? '카드로 할게요.' : '현금으로 낼게요.'}` }
}

export type Entry = Line & { key: number }
/** POS에서 메뉴를 누르면 새 줄이 생깁니다. 온도가 하나뿐이면 자동으로 정하고, 둘이면 직접 고르게 둡니다. */
export function createEntry(key: number, item: MenuItem): Entry {
  return { key, itemId: item.id, quantity: 1, ...(item.temps.length ? { size: 'regular' as const, temp: item.temps.length === 1 ? item.temps[0] : undefined } : {}) }
}
export const needsTemp = (entry: Line) => menuItem(entry.itemId).temps.length > 0 && !entry.temp

export function gradeOrder(order: CafeOrder, place: Place | null, payment: Payment, entries: Line[]): string[] {
  // 같은 메뉴를 두 줄로 나눠 입력해도 수량을 합쳐 비교합니다.
  const cart = entries.reduce<Line[]>((all, { itemId, temp, size, quantity }) => addLine(all, { itemId, temp, size, quantity }), [])
  const result = differences(order, place, cart)
  if (payment !== order.payment) result.push(`손님은 ${PAYMENT_LABEL[order.payment]}${josa(PAYMENT_LABEL[order.payment], '으로', '로')} 결제한다고 했어요.`)
  return result
}
