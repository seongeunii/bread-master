import { useEffect, useRef, useState } from 'react'
import { won } from '../../lib/api'
import { CATEGORIES, LARGE_PRICE, MAX_QUANTITY, MENU, MISSIONS, PLACE_LABEL, SIZE_LABEL, TEMP_LABEL, addLine, cartCount, cartTotal, changeQuantity, differences, lineKey, lineText, menuItem, nextHint, optionText, unitName, unitPrice } from './order'
import type { CategoryId, Line, MenuItem, Mission, Place, Step } from './order'
import { MenuArt } from './MenuArt'
import './Kiosk.css'

type HistoryState = { kioskStep?: Step; kioskDepth?: number } | null
const depthNow = () => (window.history.state as HistoryState)?.kioskDepth ?? 0

const TITLES: Record<Step, string> = {
  intro: '어떤 주문을 연습할까요?', place: '어디에서 드시나요?', menu: '메뉴를 골라 주세요', temp: '따뜻하게 드릴까요, 차갑게 드릴까요?',
  size: '컵 크기를 골라 주세요', cart: '주문을 확인해 주세요', pay: '어떻게 결제할까요?', confirm: '결제해 주세요', done: '주문이 끝났어요',
}

export function Kiosk({ onExit }: { onExit: () => void }) {
  const [step, setStep] = useState<Step>('intro')
  const [mission, setMission] = useState<Mission | null>(null)
  const [place, setPlace] = useState<Place | null>(null)
  const [category, setCategory] = useState<CategoryId>('coffee')
  const [draft, setDraft] = useState<Line | null>(null)
  const [cart, setCart] = useState<Line[]>([])
  const [method, setMethod] = useState<'card' | 'phone'>('card')
  const [hint, setHint] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)
  const finished = useRef(false)

  // 휴대폰의 뒤로 가기도 '이전' 버튼과 똑같이 한 단계만 돌아가도록 단계를 방문 기록에 남깁니다.
  useEffect(() => {
    function onPop() {
      if (!window.location.hash.startsWith('#customer')) return
      const depth = depthNow()
      setHint(false); setLeaving(false)
      if (depth === 0) {
        finished.current = false
        setCart([]); setPlace(null); setDraft(null); setCategory('coffee'); setStep('intro')
      } else if (finished.current) window.history.go(-depth)
      else setStep((window.history.state as HistoryState)?.kioskStep ?? 'intro')
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  useEffect(() => {
    if (!moved.current) { moved.current = true; return }
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [step, leaving])

  function go(next: Step) {
    window.history.pushState({ kioskStep: next, kioskDepth: depthNow() + 1 }, '')
    setHint(false); setStep(next)
  }
  const back = () => window.history.back()
  function restart() {
    const depth = depthNow()
    if (depth) window.history.go(-depth)
  }
  function start(next: Mission | null) { setMission(next); go('place') }
  function choose(item: MenuItem) {
    if (!item.temps.length) { setCart(c => addLine(c, { itemId: item.id, quantity: 1 })); setHint(false); return }
    if (item.temps.length === 1) { setDraft({ itemId: item.id, temp: item.temps[0], quantity: 1 }); go('size'); return }
    setDraft({ itemId: item.id, quantity: 1 }); go('temp')
  }

  // 담은 뒤 '이전'을 눌러 같은 메뉴를 또 담지 않도록, 옵션 단계 수만큼 되돌려 메뉴 화면으로 갑니다.
  function addDrink(line: Line) {
    setCart(c => addLine(c, line))
    window.history.go(-menuItem(line.itemId).temps.length)
  }

  // 새로고침이나 앞으로 가기로 고른 내용 없이 들어온 화면은 메뉴·주문 확인으로 보냅니다.
  const shown: Step = (step === 'temp' || step === 'size') && !draft ? 'menu'
    : ['pay', 'confirm', 'done'].includes(step) && !cart.length ? 'cart' : step
  const wrong = shown === 'done' && mission ? differences(mission, place, cart) : []
  const title = leaving ? '연습을 그만할까요?' : shown === 'done' && mission ? (wrong.length ? '주문이 조금 달라요' : '잘하셨어요!') : TITLES[shown]
  const inOrder = shown !== 'intro' && shown !== 'done'

  return <main className="kiosk">
    <header className="kiosk-top"><div><strong>모락카페</strong><span>연습용 가상 카페</span></div>
      {!leaving && <button onClick={() => shown === 'intro' ? onExit() : shown === 'done' ? restart() : setLeaving(true)}>{shown === 'intro' ? '모드 다시 고르기' : '처음으로'}</button>}
    </header>
    {inOrder && !leaving && <section className="kiosk-mission" aria-label="연습할 주문">
      <p>{mission ? <><b>이렇게 주문해 보세요</b>{mission.text}</> : <><b>자유 연습</b>먹고 싶은 것을 마음껏 골라 보세요.</>}</p>
      <button aria-expanded={hint} onClick={() => setHint(h => !h)}>{hint ? '도움말 닫기' : '어디를 누르나요?'}</button>
      <div role="status">{hint && <p className="kiosk-hint">{nextHint({ mission, step: shown, cart, category, draft })}</p>}</div>
    </section>}
    <h1 ref={heading} tabIndex={-1}>{title}</h1>

    {leaving ? <><p className="kiosk-lead">지금까지 고른 메뉴가 사라져요.</p><div className="kiosk-two"><button className="kiosk-choice" onClick={() => setLeaving(false)}>계속 주문하기</button><button className="kiosk-choice" onClick={restart}>그만하기</button></div></>
    : shown === 'intro' ? <><p className="kiosk-lead">시간제한이 없어요. 틀려도 괜찮으니 천천히 눌러 보세요.</p><div className="kiosk-missions">
        {MISSIONS.map(m => <button key={m.id} onClick={() => start(m)}><b>{m.level}</b>{m.text}</button>)}
        <button onClick={() => start(null)}><b>자유 연습</b>먹고 싶은 것을 마음껏 골라 보세요.</button>
      </div></>
    : shown === 'place' ? <div className="kiosk-two">{(['here', 'togo'] as const).map(p => <button key={p} className="kiosk-choice" onClick={() => { setPlace(p); go('menu') }}>{PLACE_LABEL[p]}</button>)}</div>
    : shown === 'menu' ? <>
        <div className="kiosk-tabs" role="group" aria-label="메뉴 종류">{CATEGORIES.map(c => <button key={c.id} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.name}</button>)}</div>
        <div className="kiosk-menu">{MENU.filter(m => m.category === category).map(m => {
          const count = cartCount(cart.filter(line => line.itemId === m.id))
          return <button key={m.id} onClick={() => choose(m)}><MenuArt item={m}/><b>{m.name}</b><span>{won(m.price)}</span>{count > 0 && <em>{count}개 담음</em>}</button>
        })}</div>
      </>
    : shown === 'temp' && draft ? <div className="kiosk-two">{menuItem(draft.itemId).temps.map(t => <button key={t} className={`kiosk-choice ${t}`} onClick={() => { setDraft({ ...draft, temp: t }); go('size') }}><MenuArt item={menuItem(draft.itemId)} temp={t}/>{TEMP_LABEL[t]}</button>)}</div>
    : shown === 'size' && draft ? <div className="kiosk-two">{(['regular', 'large'] as const).map(size => <button key={size} className={`kiosk-choice size-${size}`} onClick={() => addDrink({ ...draft, size })}><MenuArt item={menuItem(draft.itemId)} temp={draft.temp}/>{SIZE_LABEL[size]}<small>{size === 'large' ? `${won(LARGE_PRICE)} 추가` : '추가 금액 없음'}</small></button>)}</div>
    : shown === 'cart' ? <>
        {place && <p className="kiosk-lead">{PLACE_LABEL[place]}</p>}
        {!cart.length && <p className="kiosk-lead">아직 담은 메뉴가 없어요.</p>}
        <ul className="kiosk-cart">{cart.map(line => {
          const key = lineKey(line), name = lineText(line)
          return <li key={key}><div><b>{menuItem(line.itemId).name}</b><span>{optionText(line)}</span><strong>{won(unitPrice(line) * line.quantity)}</strong></div>
            <div className="kiosk-quantity"><button aria-label={`${name} 하나 줄이기`} disabled={line.quantity === 1} onClick={() => setCart(c => changeQuantity(c, key, -1))}>−</button><output>{line.quantity}{unitName(line)}</output><button aria-label={`${name} 하나 늘리기`} disabled={line.quantity === MAX_QUANTITY} onClick={() => setCart(c => changeQuantity(c, key, 1))}>+</button><button className="kiosk-remove" aria-label={`${name} 빼기`} onClick={() => setCart(c => c.filter(item => lineKey(item) !== key))}>빼기</button></div></li>
        })}</ul>
        <button className="kiosk-secondary" onClick={() => go('menu')}>메뉴 더 담기</button>
      </>
    : shown === 'pay' ? <><p className="kiosk-lead">연습이라 실제로 결제되지 않아요.</p><div className="kiosk-two"><button className="kiosk-choice" onClick={() => { setMethod('card'); go('confirm') }}>카드</button><button className="kiosk-choice" onClick={() => { setMethod('phone'); go('confirm') }}>휴대폰</button></div></>
    : shown === 'confirm' ? <div className="kiosk-pay"><p>결제할 금액</p><strong>{won(cartTotal(cart))}</strong><p>{method === 'card' ? '매장에서는 카드를 기계 아래쪽 투입구에 끝까지 넣어요. 여기서는 아래 버튼을 눌러 주세요.' : '매장에서는 휴대폰 결제 화면을 켜고 기계에 가까이 대요. 여기서는 아래 버튼을 눌러 주세요.'}</p><button className="kiosk-primary" onClick={() => { finished.current = true; go('done') }}>{method === 'card' ? '카드 넣기' : '휴대폰 대기'}</button><small>실제 카드 정보는 입력하지 않아요.</small></div>
    : <div className="kiosk-result">
        <p className="kiosk-lead">{!mission ? '결제까지 모두 마쳤어요. 매장에서는 주문 번호가 불리면 받으러 가면 돼요.' : wrong.length ? '결제까지는 잘 마쳤어요. 아래만 바꿔서 다시 해볼까요?' : '안내대로 정확히 주문했어요. 매장에서는 주문 번호가 불리면 받으러 가면 돼요.'}</p>
        {wrong.length > 0 && <ul className="kiosk-wrong">{wrong.map(text => <li key={text}>{text}</li>)}</ul>}
        <section className="kiosk-receipt" aria-label="내가 주문한 내용"><h2>내가 주문한 내용</h2><p>{place && PLACE_LABEL[place]}</p>{cart.map(line => <p key={lineKey(line)}>{lineText(line)} {line.quantity}{unitName(line)}</p>)}<strong>{won(cartTotal(cart))}</strong></section>
        <button className="kiosk-primary" onClick={restart}>{wrong.length ? '다시 연습하기' : '다른 주문 연습하기'}</button>
      </div>}

    {inOrder && !leaving && <footer className="kiosk-bottom"><button className="kiosk-secondary" onClick={back}>이전</button>
      {shown === 'menu' && <button className="kiosk-primary" disabled={!cart.length} onClick={() => go('cart')}>{cart.length ? <>주문 확인 <span>{cartCount(cart)}개 · {won(cartTotal(cart))}</span></> : '메뉴를 골라 주세요'}</button>}
      {shown === 'cart' && <button className="kiosk-primary" disabled={!cart.length} onClick={() => go('pay')}>결제하기 <span>{won(cartTotal(cart))}</span></button>}
    </footer>}
  </main>
}
