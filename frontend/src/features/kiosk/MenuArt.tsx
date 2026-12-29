import type { MenuItem, Temp } from './order'

/** 직접 그린 메뉴 그림. 실제 상품 사진을 사용하지 않습니다. */
export function MenuArt({ item, temp }: { item: MenuItem; temp?: Temp }) {
  if (item.category === 'dessert') return <svg viewBox="0 0 120 100" aria-hidden="true">
    <ellipse cx="60" cy="82" rx="48" ry="9" fill="#dfe4e8"/>
    <path d="M22 50 92 36 98 48 98 74 22 78Z" fill={item.color}/><path d="M22 50 92 36 98 48Z" fill="#fff6e2"/>
    <path d="M22 63 98 60" stroke="#fff6e2" strokeWidth="5"/><circle cx="76" cy="36" r="7" fill="#d9434e"/>
  </svg>
  if ((temp ?? item.temps[0]) === 'ice') return <svg viewBox="0 0 120 100" aria-hidden="true">
    <path d="M66 4 60 40" stroke="#2f7d6b" strokeWidth="5" strokeLinecap="round"/>
    <path d="M36 20H84L78 92H42Z" fill="#e6f1f6"/><path d="M38 34H82L77.500 89H42.500Z" fill={item.color}/>
    <g fill="#ffffff" opacity=".6"><rect x="44" y="38" width="14" height="14" rx="3"/><rect x="62" y="42" width="14" height="14" rx="3"/><rect x="50" y="57" width="14" height="14" rx="3"/></g>
    <path d="M36 20H84L78 92H42Z" fill="none" stroke="#8fb0bf" strokeWidth="3"/>
  </svg>
  return <svg viewBox="0 0 120 100" aria-hidden="true">
    <path d="M46 24q-6-8 0-16M60 24q-6-8 0-16M74 24q-6-8 0-16" fill="none" stroke="#b9aca0" strokeWidth="3.500" strokeLinecap="round"/>
    <ellipse cx="57" cy="88" rx="44" ry="7" fill="#dfe4e8"/><path d="M86 46h7a11 11 0 0 1 0 24h-9" fill="none" stroke="#c9b9a6" strokeWidth="6"/>
    <path d="M26 38H88C88 66 80 86 57 86S26 66 26 38Z" fill="#fff" stroke="#c9b9a6" strokeWidth="3"/><ellipse cx="57" cy="39" rx="29" ry="7" fill={item.color}/>
  </svg>
}
