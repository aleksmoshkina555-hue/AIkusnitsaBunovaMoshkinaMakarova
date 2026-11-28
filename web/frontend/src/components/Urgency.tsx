import { useState } from 'react'
import { api } from '../api'
import { useApp } from '../app/context'
import type { RequestItem } from '../types'

export const URGENCY_NORMAL = 'Обычная'
const FALLBACK = [
  { name: 'Обычная', hours: 24 },
  { name: 'Срочная', hours: 8 },
  { name: 'Очень срочная', hours: 2 },
]

/** Уровни срочности и срок ответа по каждому (из «Администрирование → Срок ответа»). */
export function useUrgencies() {
  const { meta } = useApp()
  return meta?.urgencies?.length ? meta.urgencies : FALLBACK
}

const CLASS: Record<string, string> = { Срочная: 'urgency high', 'Очень срочная': 'urgency top' }

/** Метка срочности в списках: обычная не показывается, срочные — цветом. */
export function UrgencyBadge({ urgency }: { urgency?: string }) {
  if (!urgency || urgency === URGENCY_NORMAL) return null
  return <span className={CLASS[urgency] || 'urgency'}>{urgency === 'Очень срочная' ? '‼ Очень срочно' : '! Срочно'}</span>
}

/** Выбор срочности: «Обычная (24 ч)», «Срочная (8 ч)», «Очень срочная (2 ч)». */
export function UrgencySelect({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const levels = useUrgencies()
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="urgency-select">
      {levels.map((u) => (
        <option key={u.name} value={u.name}>
          {u.name} — ответ в течение {u.hours} ч
        </option>
      ))}
    </select>
  )
}

/** Срочность у уже переданного вопроса: изменить можно, пока ответ не отправлен; срок пересчитывается. */
export function UrgencyEditor({ item, onChanged }: { item: RequestItem; onChanged: (updated: RequestItem) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const change = async (urgency: string) => {
    setError('')
    setBusy(true)
    try {
      onChanged(await api.patch<RequestItem>(`requests/${encodeURIComponent(item.id)}`, { urgency }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="row urgency-editor">
      <b>Срочность ответа:</b>
      <UrgencySelect value={item.urgency || URGENCY_NORMAL} onChange={change} disabled={busy || item.closed} />
      <span className={item.overdue ? 'error-text' : 'hint'}>срок: {item.due}</span>
      {error && <span className="error-text">{error}</span>}
    </span>
  )
}
