import './ModeSelect.css'

export type AppMode = 'worker' | 'customer'

export function ModeSelect({ onSelect }: { onSelect: (mode: AppMode) => void }) {
  return <main className="mode-select">
    <p className="mode-brand"><span className="brand-mark" aria-hidden="true">B</span>빵마스터</p>
    <h1>어떤 연습을 할까요?</h1>
    <div className="mode-cards">
      <button onClick={() => onSelect('worker')}>
        <svg viewBox="0 0 160 110" aria-hidden="true"><rect x="28" y="10" width="104" height="68" rx="8" fill="#5f3822"/><rect x="36" y="18" width="88" height="52" rx="3" fill="#fff6e2"/><g fill="#d9a15f"><rect x="42" y="24" width="22" height="18" rx="3"/><rect x="69" y="24" width="22" height="18" rx="3"/><rect x="42" y="47" width="22" height="18" rx="3"/><rect x="69" y="47" width="22" height="18" rx="3"/></g><rect x="97" y="24" width="21" height="41" rx="3" fill="#2f6b45"/><path d="M68 78h24l6 18H62Z" fill="#8a6a52"/><rect x="46" y="96" width="68" height="8" rx="4" fill="#5f3822"/></svg>
        <strong>알바생 모드</strong><span>빵집 직원이 되어 메뉴를 익히고 주문과 계산을 연습해요.</span>
      </button>
      <button onClick={() => onSelect('customer')}>
        <svg viewBox="0 0 160 110" aria-hidden="true"><rect x="50" y="4" width="60" height="88" rx="8" fill="#2f6b45"/><rect x="57" y="12" width="46" height="54" rx="3" fill="#fff6e2"/><path d="M66 28h24c0 14-3 22-12 22s-12-8-12-22Z" fill="#c4472f"/><path d="M90 32h4a5 5 0 0 1 0 10h-5" fill="none" stroke="#c4472f" strokeWidth="3"/><rect x="64" y="55" width="32" height="6" rx="3" fill="#d9a15f"/><rect x="68" y="75" width="24" height="5" rx="2" fill="#173c26"/><rect x="40" y="94" width="80" height="10" rx="5" fill="#173c26"/></svg>
        <strong>손님 모드</strong><span>카페 키오스크에서 메뉴를 고르고 주문하는 연습을 해요.</span>
      </button>
    </div>
    <p className="mode-note">로그인 없이 바로 시작할 수 있어요. 실제 주문이나 결제는 되지 않아요.</p>
  </main>
}
