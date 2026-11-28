import { useEffect, useState } from 'react'
import { api } from '../api'
import { useApp } from '../app/context'

interface SlaState {
  hours: number
  default: number
  open: number
  urgency: Record<string, number> // срок по срочности: «Обычная», «Срочная», «Очень срочная»
  urgency_default: Record<string, number>
}

const PRESETS = [8, 24, 48, 72]
const URGENT = ['Срочная', 'Очень срочная'] // «Обычная» — общий срок ответа

/** «Администрирование → Срок ответа»: сколько часов даётся на ответ по обращению (столбец «Срок» в списках). */
export function SlaSettings() {
  const { refreshMeta } = useApp()
  const [state, setState] = useState<SlaState | null>(null)
  const [hours, setHours] = useState('')
  const [urgent, setUrgent] = useState<Record<string, string>>({})
  const [recalc, setRecalc] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = async () => {
    const data = await api.get<SlaState>('admin/sla')
    setState(data)
    setHours(String(data.hours))
    setUrgent(Object.fromEntries(URGENT.map((name) => [name, String(data.urgency[name])])))
  }

  useEffect(() => {
    load()
  }, [])

  const save = async () => {
    setError('')
    setMessage('')
    try {
      const data = await api.put<{ hours: number; recalculated: number; urgency: Record<string, number> }>('admin/sla', {
        hours: Number(hours),
        urgency: Object.fromEntries(URGENT.map((name) => [name, Number(urgent[name])])),
        recalc_open: recalc,
      })
      setMessage(
        `Срок ответа — ${data.hours} ч; срочная — ${data.urgency['Срочная']} ч, очень срочная — ${data.urgency['Очень срочная']} ч.` +
          (data.recalculated ? ` Пересчитан срок у открытых обращений: ${data.recalculated}.` : ' Действует для новых обращений.'),
      )
      setRecalc(false)
      await refreshMeta() // подсказки на других экранах («ответ придёт в течение … ч»), список срочности
      load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  if (!state) return <p className="hint">Загружаю…</p>
  const days = Number(hours) >= 24 && Number(hours) % 24 === 0 ? ` (${Number(hours) / 24} сут.)` : ''
  const changed =
    Number(hours) !== state.hours || URGENT.some((name) => Number(urgent[name]) !== state.urgency[name]) || recalc
  return (
    <section className="card">
      <h3>Срок ответа на обращение</h3>
      <p className="lead">
        Сколько часов даётся специалисту на ответ. Срок обращения = время поступления + этот срок — он показан в столбце
        «Срок» в «Журнале вопросов», «Ответ готов», «Передано специалисту». Когда срок прошёл, строка становится красной, а
        обращение попадает в фильтр «Просроченные». Сотруднику пишется «ответ придёт в течение … ч».
      </p>
      <div className="row">
        <label className="inline">
          Обычная срочность, часов:
          <input type="number" min={1} max={720} value={hours} onChange={(e) => setHours(e.target.value)} style={{ width: '6rem' }} />
        </label>
        <span className="hint">{days}</span>
        {PRESETS.map((p) => (
          <button key={p} className="chip" onClick={() => setHours(String(p))}>
            {p} ч
          </button>
        ))}
      </div>
      <h4>Срочность ответа</h4>
      <p className="hint">
        Сотрудник выбирает срочность, задавая вопрос («Задать вопрос» → «Срочность ответа»), и может изменить её у
        переданного вопроса; специалист — в обращении. Срок считается от поступления вопроса; если срочность подняли, когда
        он уже прошёл, — от момента изменения. Срочные обращения отмечены в списках и собраны в фильтре «Срочные».
      </p>
      <div className="row">
        {URGENT.map((name) => (
          <label key={name} className="inline">
            {name}, часов:
            <input
              type="number"
              min={1}
              max={720}
              value={urgent[name] ?? ''}
              onChange={(e) => setUrgent({ ...urgent, [name]: e.target.value })}
              style={{ width: '5rem' }}
            />
            <span className="hint">(рекомендуется {state.urgency_default[name]})</span>
          </label>
        ))}
      </div>
      <label className="check" style={{ display: 'block', margin: '.6rem 0' }}>
        <input type="checkbox" checked={recalc} onChange={(e) => setRecalc(e.target.checked)} /> Пересчитать срок у открытых
        обращений ({state.open}) — от времени их поступления, с учётом их срочности. Без отметки новые сроки действуют только
        для новых обращений.
      </label>
      <div className="row">
        <button className="primary" onClick={save} disabled={!hours || !changed}>
          Сохранить
        </button>
        {Number(hours) !== state.default && (
          <button onClick={() => setHours(String(state.default))}>Вернуть рекомендуемый ({state.default} ч)</button>
        )}
        {message && <span className="ok-text">{message}</span>}
        {error && <span className="error-text">{error}</span>}
      </div>
      <p className="hint">
        Сейчас действует: обычная — {state.hours} ч, срочная — {state.urgency['Срочная']} ч, очень срочная —{' '}
        {state.urgency['Очень срочная']} ч. Изменение записывается в «Журнал».
      </p>
    </section>
  )
}
