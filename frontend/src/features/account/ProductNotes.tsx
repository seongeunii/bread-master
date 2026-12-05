import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from '../../lib/api'
import type { Product } from '../../lib/api'

type Note = { product_id: number; note: string; source: string; updated_at: string }
const empty = { product_id: '', note: '', source: '' }

// 관리자가 확인한 내용만 출처와 함께 남깁니다. AI 맞춤 연습은 이 메모를 그대로 보여 줍니다.
export function ProductNotes({ products }: { products: Product[] }) {
  const [notes, setNotes] = useState<Note[]>()
  const [draft, setDraft] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    api<{ notes: Note[] }>('/store-admin/product-notes', undefined, controller.signal).then(result => setNotes(result.notes))
      .catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '메모를 불러오지 못했어요.') })
    return () => controller.abort()
  }, [])

  async function save(body: { product_id: number; note: string; source: string }, message: string) {
    if (busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      setNotes((await api<{ notes: Note[] }>('/store-admin/product-notes', body)).notes)
      setNotice(message); setDraft(empty)
    } catch (e) { setError(e instanceof Error ? e.message : '메모를 저장하지 못했어요.') }
    finally { setBusy(false) }
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    void save({ product_id: Number(draft.product_id), note: draft.note.trim(), source: draft.source.trim() }, '구별 메모를 저장했어요.')
  }
  const name = (id: number) => products.find(product => product.id === id)?.name ?? '삭제된 상품'

  return <details className="product-notes">
    <summary>상품 구별 메모 {notes?.length ?? 0}개 · AI 맞춤 연습에 표시</summary>
    <p className="quiz-intro">AI 맞춤 연습의 상품 확인 화면과 해설에 그대로 표시돼요. 확인한 내용만 출처와 함께 적어 주세요. 메모가 없는 상품은 ‘등록된 구별 메모 없음’으로 보여요.</p>
    {error && <p className="account-error" role="alert">{error}</p>}
    {notice && <p className="quiz-notice" role="status">{notice}</p>}
    <form className="quiz-editor" onSubmit={submit}>
      <label>상품<select required disabled={busy} value={draft.product_id} onChange={event => { const saved = notes?.find(note => note.product_id === Number(event.target.value)); setDraft({ product_id: event.target.value, note: saved?.note ?? '', source: saved?.source ?? '' }) }}><option value="">상품을 선택하세요</option>{products.map(product => <option key={product.id} value={product.id}>{product.name} · {product.category_name}</option>)}</select></label>
      <label>구별 메모<input required maxLength={200} disabled={busy} value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })} placeholder="다른 상품과 구별할 때 볼 점"/></label>
      <label>출처<input required maxLength={60} disabled={busy} value={draft.source} onChange={event => setDraft({ ...draft, source: event.target.value })} placeholder="누가 확인했거나 어디에 적힌 내용인지"/></label>
      <div className="account-actions"><button type="submit" className="primary" disabled={busy || !draft.product_id}>{busy ? '저장 중…' : '메모 저장'}</button></div>
    </form>
    {notes?.map(note => <article className="quiz-group" key={note.product_id}>
      <div className="quiz-group-heading"><h3>{name(note.product_id)}</h3></div>
      <p>{note.note}</p><p className="quiz-reason">출처: {note.source}</p>
      <div className="account-actions">
        <button type="button" className="account-secondary" disabled={busy} onClick={() => setDraft({ product_id: String(note.product_id), note: note.note, source: note.source })}>수정</button>
        <button type="button" className="quiz-delete" disabled={busy} onClick={() => { if (window.confirm('이 메모를 삭제할까요?')) void save({ product_id: note.product_id, note: '', source: '' }, '구별 메모를 삭제했어요.') }}>삭제</button>
      </div>
    </article>)}
    {notes?.length === 0 && <p className="quiz-empty">아직 등록한 메모가 없어요.</p>}
  </details>
}
