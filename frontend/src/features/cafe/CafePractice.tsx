import { useEffect, useRef, useState } from 'react'
import { won } from '../../lib/api'
import { CATEGORIES, LARGE_PRICE, MAX_QUANTITY, MENU, PLACE_LABEL, cartTotal, lineText, menuItem, unitName, unitPrice } from '../kiosk/order'
import type { CategoryId, Place, Size, Temp } from '../kiosk/order'
import { PAYMENT_LABEL, POINTS, ROUND, TERMS, createEntry, createOrder, gradeOrder, needsTemp, shuffle } from './cafe'
import type { CafeOrder, Entry, Payment } from './cafe'
import './CafePractice.css'

type Practice = 'terms' | 'pos'
type Mistake = { question: string; details: string[] }

export function CafePractice({ onExit }: { onExit: () => void }) {
  const [practice, setPractice] = useState<Practice | null>(null)
  const [round, setRound] = useState(0)
  const [busy, setBusy] = useState(false)
  function leave(action: () => void) {
    if (busy && !window.confirm('지금 하던 연습은 저장되지 않아요. 그만할까요?')) return
    setBusy(false); action()
  }
  function open(next: Practice) { setPractice(next); setRound(r => r + 1); setBusy(true); window.scrollTo(0, 0) }
  return <>
    <header className="topbar"><span className="brand"><span className="brand-mark" aria-hidden="true">B</span><span>빵마스터<small>CAFE PRACTICE</small></span></span><nav aria-label="카페 연습">
      {practice && <button onClick={() => leave(() => setPractice(null))}>연습 고르기</button>}<button onClick={() => leave(onExit)}>업종 선택</button></nav></header>
    <main className="cafe">
      {!practice ? <><h1>카페 첫 근무, 미리 해보기</h1><p className="cafe-lead">가상 카페 ‘모락카페’의 직원이 되어 연습해요. 두 연습 모두 5문제예요.</p>
        <div className="cafe-practices">
          <button onClick={() => open('terms')}><strong>주문 말 퀴즈</strong><span>‘아아’, ‘아바라’, ‘샷 추가’처럼 손님이 자주 쓰는 말의 뜻을 익혀요.</span></button>
          <button onClick={() => open('pos')}><strong>POS 주문받기</strong><span>손님 말을 읽고 메뉴와 옵션을 입력한 뒤 결제까지 해요.</span></button>
        </div></>
      : practice === 'terms' ? <TermQuiz key={round} onFinish={() => setBusy(false)} onRetry={() => open('terms')} onHome={() => setPractice(null)}/>
      : <PosRound key={round} onFinish={() => setBusy(false)} onRetry={() => open('pos')} onHome={() => setPractice(null)}/>}
    </main>
  </>
}

type RoundProps = { onFinish: () => void; onRetry: () => void; onHome: () => void }

function Progress({ index, correct }: { index: number; correct: number }) {
  return <p className="cafe-progress"><b>{index + 1} / {ROUND}</b><span>{correct * POINTS}점</span></p>
}

function Summary({ correct, mistakes, onRetry, onHome }: { correct: number; mistakes: Mistake[] } & Omit<RoundProps, 'onFinish'>) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }) }, [])
  return <section className="cafe-summary"><h1 ref={heading} tabIndex={-1}>{correct * POINTS}점</h1><p className="cafe-lead">{ROUND}문제 중 {correct}문제를 맞혔어요.</p>
    {mistakes.length > 0 && <><h2>다시 볼 문제</h2><ul>{mistakes.map((m, i) => <li key={i}><b>“{m.question}”</b>{m.details.map(text => <span key={text}>{text}</span>)}</li>)}</ul></>}
    <div className="cafe-actions"><button className="cafe-main" onClick={onRetry}>한 번 더 하기</button><button onClick={onHome}>다른 연습 고르기</button></div></section>
}

function TermQuiz({ onFinish, onRetry, onHome }: RoundProps) {
  const [questions] = useState(() => shuffle(TERMS).slice(0, ROUND).map(term => ({ ...term, options: shuffle([term.answer, ...term.wrong]) })))
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const [correct, setCorrect] = useState(0)
  const [mistakes, setMistakes] = useState<Mistake[]>([])
  const question = questions[index]
  if (!question) return <Summary correct={correct} mistakes={mistakes} onRetry={onRetry} onHome={onHome}/>
  function answer(option: string) {
    setChosen(option)
    if (option === question.answer) setCorrect(c => c + 1)
    else setMistakes(m => [...m, { question: question.say, details: [`정답: ${question.answer}`, question.note] }])
  }
  function next() { if (index + 1 === ROUND) onFinish(); setChosen(null); setIndex(i => i + 1) }
  return <section><Progress index={index} correct={correct}/><h1>무슨 뜻일까요?</h1><blockquote className="cafe-speech">{question.say}</blockquote>
    <div className="cafe-options">{question.options.map(option => <button key={option} disabled={chosen !== null} className={chosen === null ? '' : option === question.answer ? 'right' : option === chosen ? 'wrong' : ''} onClick={() => answer(option)}>{option}{chosen !== null && option === question.answer && <em>정답</em>}{chosen === option && option !== question.answer && <em>내 답</em>}</button>)}</div>
    <div role="status">{chosen !== null && <div className={`cafe-feedback ${chosen === question.answer ? 'right' : 'wrong'}`}><b>{chosen === question.answer ? '맞았어요!' : '아쉬워요.'}</b><p>{question.note}</p></div>}</div>
    {chosen !== null && <button className="cafe-main" onClick={next}>{index + 1 === ROUND ? '결과 보기' : '다음 문제'}</button>}
  </section>
}

function PosRound({ onFinish, onRetry, onHome }: RoundProps) {
  const [orders] = useState<CafeOrder[]>(() => Array.from({ length: ROUND }, (_, i) => createOrder(i)))
  const [index, setIndex] = useState(0)
  const [entries, setEntries] = useState<Entry[]>([])
  const [place, setPlace] = useState<Place | null>(null)
  const [category, setCategory] = useState<CategoryId>('coffee')
  const [result, setResult] = useState<string[] | null>(null)
  const [correct, setCorrect] = useState(0)
  const [mistakes, setMistakes] = useState<Mistake[]>([])
  const nextKey = useRef(0)
  const feedback = useRef<HTMLDivElement>(null)
  useEffect(() => { if (result) { feedback.current?.focus({ preventScroll: true }); feedback.current?.scrollIntoView({ block: 'nearest' }) } }, [result])
  const order = orders[index]
  if (!order) return <Summary correct={correct} mistakes={mistakes} onRetry={onRetry} onHome={onHome}/>
  const locked = result !== null
  const blocked = !entries.length ? '메뉴를 눌러 주문을 입력하세요.' : entries.some(needsTemp) ? 'HOT / ICE를 고르지 않은 메뉴가 있어요.' : !place ? '매장인지 포장인지 고르세요.' : ''
  const edit = (key: number, change: Partial<Entry>) => setEntries(all => all.map(entry => entry.key === key ? { ...entry, ...change } : entry))
  function pay(payment: Payment) {
    const wrong = gradeOrder(order, place, payment, entries)
    setResult(wrong)
    if (wrong.length) setMistakes(m => [...m, { question: order.speech, details: wrong }])
    else setCorrect(c => c + 1)
  }
  function next() {
    if (index + 1 === ROUND) onFinish()
    setIndex(i => i + 1); setEntries([]); setPlace(null); setCategory('coffee'); setResult(null); window.scrollTo(0, 0)
  }
  return <section><Progress index={index} correct={correct}/><h1>주문을 입력하세요</h1><blockquote className="cafe-speech">{order.speech}</blockquote>
    <div className="cafe-pos">
      <section className="cafe-products" aria-label="POS 메뉴"><div className="cafe-tabs" role="group" aria-label="메뉴 분류">{CATEGORIES.map(c => <button key={c.id} aria-pressed={category === c.id} disabled={locked} onClick={() => setCategory(c.id)}>{c.name}</button>)}</div>
        <div className="cafe-grid">{MENU.filter(m => m.category === category).map(m => <button key={m.id} disabled={locked} style={{ borderTopColor: m.color }} onClick={() => { const key = nextKey.current++; setEntries(all => [...all, createEntry(key, m)]) }}><b>{m.name}</b><span>{won(m.price)}</span></button>)}</div></section>
      <section className="cafe-ledger" aria-label="입력한 주문"><h2>입력한 주문</h2>
        {!entries.length && <p>아직 입력한 메뉴가 없어요.</p>}
        <ul>{entries.map(entry => {
          const item = menuItem(entry.itemId)
          return <li key={entry.key} aria-label={lineText(entry)}><div className="cafe-line"><b>{item.name}</b><strong>{won(unitPrice(entry) * entry.quantity)}</strong></div>
            {item.temps.length > 0 && <div className="cafe-line"><span className="cafe-toggle" role="group" aria-label={`${item.name} 온도`}>{item.temps.map((t: Temp) => <button key={t} className={t} aria-pressed={entry.temp === t} disabled={locked} onClick={() => edit(entry.key, { temp: t })}>{t.toUpperCase()}</button>)}</span>
              <span className="cafe-toggle" role="group" aria-label={`${item.name} 크기`}>{(['regular', 'large'] as Size[]).map(size => <button key={size} aria-pressed={entry.size === size} disabled={locked} onClick={() => edit(entry.key, { size })}>{size === 'regular' ? '보통' : `큰 컵 +${LARGE_PRICE}`}</button>)}</span></div>}
            <div className="cafe-line"><span className="cafe-count"><button aria-label={`${item.name} 하나 줄이기`} disabled={locked || entry.quantity === 1} onClick={() => edit(entry.key, { quantity: entry.quantity - 1 })}>−</button><output>{entry.quantity}{unitName(entry)}</output><button aria-label={`${item.name} 하나 늘리기`} disabled={locked || entry.quantity === MAX_QUANTITY} onClick={() => edit(entry.key, { quantity: entry.quantity + 1 })}>+</button></span><button aria-label={`${item.name} 삭제`} disabled={locked} onClick={() => setEntries(all => all.filter(e => e.key !== entry.key))}>삭제</button></div></li>
        })}</ul>
        <div className="cafe-place" role="group" aria-label="매장 또는 포장">{(['here', 'togo'] as const).map(p => <button key={p} aria-pressed={place === p} disabled={locked} onClick={() => setPlace(p)}>{PLACE_LABEL[p]}</button>)}</div>
        <p className="cafe-total"><span>합계</span><strong>{won(cartTotal(entries))}</strong></p>
        {!locked && <><div className="cafe-payments">{(['card', 'cash'] as const).map(p => <button key={p} className="cafe-main" disabled={!!blocked} onClick={() => pay(p)}>{PAYMENT_LABEL[p]} 결제</button>)}</div><p className="cafe-blocked" role="status">{blocked}</p></>}
        {result && <div ref={feedback} tabIndex={-1} role="status" className={`cafe-feedback ${result.length ? 'wrong' : 'right'}`}><b>{result.length ? '다시 확인해요' : '정확해요!'}</b>{result.length ? <ul>{result.map(text => <li key={text}>{text}</li>)}</ul> : <p>메뉴와 옵션, 결제까지 모두 맞았어요.</p>}<button className="cafe-main" onClick={next}>{index + 1 === ROUND ? '결과 보기' : '다음 손님'}</button></div>}
      </section>
    </div>
    <p className="cafe-note">연습용 화면이에요. 실제 매장의 포스기는 버튼 위치와 순서가 다를 수 있어요.</p>
  </section>
}
