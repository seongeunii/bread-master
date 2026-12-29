import './ModeSelect.css'

export type Industry = 'bakery' | 'cafe'

export function IndustrySelect({ onSelect, onBack }: { onSelect: (industry: Industry) => void; onBack: () => void }) {
  return <main className="mode-select">
    <button className="mode-back" onClick={onBack}>← 모드 선택</button>
    <h1>어떤 가게에서 일해 볼까요?</h1>
    <div className="mode-cards">
      <button onClick={() => onSelect('bakery')}>
        <svg viewBox="0 0 160 110" aria-hidden="true"><path d="M28 62c0-28 22-44 52-44s52 16 52 44c0 18-10 28-22 28H50C38 90 28 80 28 62Z" fill="#c98544"/><path d="M58 32c-6 8-8 16-8 26M82 26c-6 9-8 18-8 30M106 32c-6 8-8 16-8 26" fill="none" stroke="#fff0d2" strokeWidth="8" strokeLinecap="round"/><path d="M36 82c10 6 78 6 88 0-4 6-9 8-14 8H50c-5 0-10-2-14-8Z" fill="#9c5f2b"/></svg>
        <strong>베이커리</strong><span>빵 이름과 위치 익히기, POS 주문, 배달 포장, 재고 등록</span>
      </button>
      <button onClick={() => onSelect('cafe')}>
        <svg viewBox="0 0 160 110" aria-hidden="true"><path d="M58 22q-7-8 0-18M78 22q-7-8 0-18M98 22q-7-8 0-18" fill="none" stroke="#b9aca0" strokeWidth="5" strokeLinecap="round"/><path d="M114 42h8a14 14 0 0 1 0 28h-12" fill="none" stroke="#2f6b45" strokeWidth="8"/><path d="M38 32H116C116 70 106 90 77 90S38 70 38 32Z" fill="#2f6b45"/><ellipse cx="77" cy="33" rx="39" ry="8" fill="#5b3421"/><rect x="34" y="96" width="86" height="8" rx="4" fill="#173c26"/></svg>
        <strong>카페</strong><span>손님이 쓰는 주문 말 익히기, 음료 옵션과 POS 주문받기</span>
      </button>
    </div>
  </main>
}
