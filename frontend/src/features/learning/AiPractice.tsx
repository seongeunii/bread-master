import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../../lib/api'
import type { Mode, Question, Result } from '../../lib/api'
import { BreadArt } from '../../components/BreadArt'
import { QuestionChoices } from './QuestionChoices'
import './Learning.css'
import './AiPractice.css'

type Status = { enabled: boolean; model: string | null; round_size: number; min_products: number; max_products: number }
type Card = { id: number; name: string; category_name: string; illustration: string; has_photo: boolean; note: string | null; note_source: string | null }
type Proposal = { id: string; status: 'proposal' | 'candidates' | 'no_match' | 'fallback'; message: string; candidates: Card[]; proposed_ids: number[]; trace: { tool: string; ok: boolean; detail: string }[]; model: string | null }
type Session = { id: string; total: number; answered: number; correct: number; products: Card[]; results: { position: number; mode: Mode; is_correct: boolean; product_name: string }[] }
type Issued = { position: number; total: number; question: Question }

const failure = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

// 화면의 상품 이름·분류·메모는 서버가 DB에서 읽어 준 값만 씁니다. 모델이 쓴 문장은 받지 않습니다.
export function AiPractice({ onRegularQuiz }: { onRegularQuiz: () => void }) {
  const [status, setStatus] = useState<Status>()
  const [message, setMessage] = useState('')
  const [proposal, setProposal] = useState<Proposal>()
  const [picked, setPicked] = useState<number[]>([])
  const [session, setSession] = useState<Session>()
  const [issued, setIssued] = useState<Issued>()
  const [result, setResult] = useState<Result>()
  const [selected, setSelected] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const startedAt = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    api<Status>('/ai/status', undefined, controller.signal).then(setStatus)
      .catch(e => { if (!controller.signal.aborted) setError(failure(e, 'AI 연결 상태를 확인하지 못했어요.')) })
    return () => controller.abort()
  }, [])

  async function run(work: () => Promise<void>, fallback: string) {
    if (busy) return
    setBusy(true); setError('')
    try { await work() } catch (e) { setError(failure(e, fallback)) } finally { setBusy(false) }
  }
  async function nextQuestion(sessionId: string) {
    const next = await api<Issued>(`/ai/practice-sessions/${sessionId}/questions`, {})
    setIssued(next); setResult(undefined); setSelected(null); startedAt.current = performance.now()
  }
  function ask(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      const next = await api<Proposal>('/ai/practice-requests', { message: message.trim() })
      setProposal(next); setPicked(next.proposed_ids)
    }, '요청을 보내지 못했어요.')
  }
  function start() {
    if (!proposal) return
    void run(async () => {
      const next = await api<Session>('/ai/practice-sessions', { request_id: proposal.id, product_ids: picked })
      setSession(next); setScore(0)
      await nextQuestion(next.id)
    }, '연습을 시작하지 못했어요.')
  }
  function submit(id: number) {
    if (!issued || result) return
    setSelected(id)
    void run(async () => {
      try {
        const answer = await api<Result>(`/questions/${issued.question.id}/answer`, { selected_id: id, elapsed_ms: Math.round(performance.now() - startedAt.current) })
        setResult(answer); setScore(points => points + answer.points)
      } catch (e) { setSelected(null); throw e }
    }, '답안 제출에 실패했어요. 다시 선택해 주세요.')
  }
  function advance() {
    if (!session || !issued) return
    void run(async () => {
      if (issued.position < issued.total) return nextQuestion(session.id)
      setSession(await api<Session>(`/ai/practice-sessions/${session.id}`))
      setIssued(undefined); setResult(undefined)
    }, '다음 단계로 넘어가지 못했어요.')
  }
  function restart(clear = false) { if (clear) setMessage(''); setProposal(undefined); setPicked([]); setSession(undefined); setIssued(undefined); setResult(undefined); setError('') }
  function toggle(id: number) { setPicked(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]) }

  const min = status?.min_products ?? 2, max = status?.max_products ?? 6
  const noteOf = (id: number) => session?.products.find(card => card.id === id)
  const answered = issued ? issued.position - (result ? 0 : 1) : session?.answered ?? 0

  return <section className="learning ai-practice" aria-label="AI 맞춤 연습">
    <div className="section-heading"><div><h2>헷갈리는 상품을 말로 알려 주세요</h2><p>AI는 요청을 읽고 상품을 찾는 일만 해요. 출제와 채점은 서버가 등록된 자료로 합니다.</p></div><span className="round-rule">5문제 · 정답당 20점 · 100점 만점</span></div>
    {error && <div role="alert" className="error">{error}</div>}

    {!session && !proposal && (!status ? !error && <p role="status">AI 연결 상태를 확인하고 있어요…</p> : !status.enabled ? <div className="stage-empty"><p>이 서버에는 AI 모델이 연결되어 있지 않아요. 일반 퀴즈로 연습할 수 있어요.</p><button className="primary" onClick={onRegularQuiz}>일반 퀴즈로 연습 →</button></div>
      : <form className="ai-ask" onSubmit={ask}>
        <label htmlFor="ai-message">어떤 상품이 헷갈리나요?</label>
        <textarea id="ai-message" rows={3} maxLength={200} required minLength={2} disabled={busy} value={message} onChange={event => setMessage(event.target.value)} placeholder="헷갈리는 상품 이름을 문장으로 적어 주세요. 예: ○○이랑 △△가 헷갈려요"/>
        <div className="ai-actions"><button className="primary" disabled={busy || message.trim().length < 2}>{busy ? '상품을 찾는 중…' : '상품 찾기 →'}</button><small>이 공간에 등록된 상품에서만 찾아요. 연결된 모델: {status.model}</small></div>
        {busy && <p role="status">AI가 요청을 읽고 상품을 찾고 있어요. 길면 1분쯤 걸려요.</p>}
      </form>)}

    {!session && proposal && <section className="ai-confirm" aria-label="연습할 상품 확인">
      <p className="ai-message">{proposal.message}</p>
      {proposal.candidates.length > 0 && <>
        <div className="ai-cards">{proposal.candidates.map(card => <label key={card.id} className={`ai-card ${picked.includes(card.id) ? 'selected' : ''}`}>
          <input type="checkbox" disabled={!card.has_photo || busy} checked={picked.includes(card.id)} onChange={() => toggle(card.id)}/>
          {card.illustration ? <BreadArt kind={card.illustration}/> : <span className="ai-no-photo">사진 없음</span>}
          <strong>{card.name}</strong><small>POS 분류 · {card.category_name}</small>
          {!card.has_photo && <small className="ai-blocked">사진이 없어 출제할 수 없어요</small>}
          {card.note ? <p className="ai-note">{card.note}<small>출처: {card.note_source}</small></p> : <p className="ai-note none">등록된 구별 메모 없음</p>}
        </label>)}</div>
        <p className="ai-count">선택 {picked.length}개 · {min}~{max}개를 고르면 {status?.round_size ?? 5}문제로 연습해요.</p>
      </>}
      <div className="ai-actions">
        {proposal.candidates.length > 0 && <button className="primary" disabled={busy || picked.length < min || picked.length > max} onClick={start}>{busy ? '준비 중…' : '이 상품으로 연습 시작 →'}</button>}
        <button className="secondary" disabled={busy} onClick={() => restart()}>다시 요청</button>
        <button className="secondary" disabled={busy} onClick={onRegularQuiz}>일반 퀴즈로 연습</button>
      </div>
      {proposal.trace.length > 0 && <details className="ai-trace"><summary>AI가 호출한 도구 {proposal.trace.length}건</summary>
        <ol>{proposal.trace.map((step, index) => <li key={index} className={step.ok ? '' : 'rejected'}><code>{step.tool}</code>{step.detail}</li>)}</ol>
        <small>모델 {proposal.model} · 도구는 서버가 실행했고, 모델이 쓴 문장은 화면에 표시하지 않아요.</small></details>}
    </section>}

    {session && issued && <div className="round-content">
      <div className="scoreboard"><span>AI 맞춤 연습</span><span>진행 <b>{answered} / {issued.total}</b></span><span className="score">점수 <b>{score}</b> / 100</span></div>
      <progress aria-label="연습 진행률" max={issued.total} value={answered}/>
      <QuestionChoices question={issued.question} selected={selected} disabled={busy || !!result} onSelect={submit}/>
      {busy && !result && <p role="status">답안을 확인하고 있어요…</p>}
      {result && <section className={`feedback ${result.is_correct ? 'correct' : 'mistake'}`} role="status"><div className="feedback-content"><span className="customer-face" aria-hidden="true">{result.is_correct ? '😊' : '😟'}</span><div><h2>{result.feedback}</h2><p>정답: {result.correct_product.name} · {result.correct_product.category_name}</p>
        {noteOf(result.correct_product.id)?.note && <p className="ai-note">{noteOf(result.correct_product.id)?.note}<small>출처: {noteOf(result.correct_product.id)?.note_source}</small></p>}
        <small>{result.is_correct ? '+20점' : '+0점'} · 선택까지 {(result.elapsed_ms / 1000).toFixed(1)}초</small></div></div><button className="primary" disabled={busy} onClick={advance}>{issued.position === issued.total ? '결과 보기 →' : '다음 문제 →'}</button></section>}
    </div>}

    {session && !issued && session.answered < session.total && <div className="stage-empty">{busy ? <p role="status">문제를 준비하고 있어요…</p> : <><p>문제를 불러오지 못했어요.</p><button className="primary" onClick={() => void run(() => nextQuestion(session.id), '문제를 불러오지 못했어요.')}>문제 다시 불러오기</button></>}</div>}

    {session && !issued && session.answered >= session.total && <section className="round-summary" aria-labelledby="ai-summary-title">
      <span className="summary-icon" aria-hidden="true">{session.correct === session.total ? '🏆' : session.correct * 5 >= session.total * 3 ? '👏' : '💪'}</span><p className="eyebrow">ROUND COMPLETE</p><h2 id="ai-summary-title">AI 맞춤 연습 완료!</h2>
      <div className="final-score">{session.correct * 20}<span> / 100점</span></div>
      <p>{session.total}문제 중 {session.correct}개 정답 · 서버에 기록된 결과예요.</p>
      <ol className="ai-results">{session.results.map(item => <li key={item.position} className={item.is_correct ? '' : 'rejected'}><span>{item.position}번 · {item.mode === 'name' ? '사진 보고 이름' : '이름 보고 사진'}</span><strong>{item.product_name}</strong><span>{item.is_correct ? '정답' : '오답'}</span></li>)}</ol>
      <p>이번 연습도 내 연습 기록과 오답 노트에 남아요.</p>
      <div className="summary-actions"><button className="primary" disabled={busy} onClick={start}>같은 상품으로 다시</button><button className="secondary" disabled={busy} onClick={() => restart(true)}>다른 상품 요청</button><button className="secondary" disabled={busy} onClick={onRegularQuiz}>일반 퀴즈로 연습</button></div>
    </section>}
  </section>
}
