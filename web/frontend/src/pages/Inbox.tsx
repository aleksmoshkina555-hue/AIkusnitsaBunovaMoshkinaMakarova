import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useApp } from '../app/context'
import { Icon } from '../components/Icon'
import { UrgencyBadge } from '../components/Urgency'
import type { RequestItem } from '../types'

const SCOPE_TITLES: Record<string, string> = {
  inbox: 'Журнал вопросов', // все вопросы сотрудников и письма со статусами (раньше — «Входящие»)
  ready: 'Ответ готов',
  escalated: 'Передано специалисту',
  sent: 'Отправленные',
}
const QUICK = ['Все', 'Мои', 'Новые', 'В работе', 'Срочные', 'Просроченные', '30 дней'] // «Мои» — переданные мне
export const STATUS_DOT: Record<string, string> = {
  Новое: '#2563eb',
  'В работе': '#f59e0b',
  'Ответ готов': '#16a34a',
  Отправлено: '#9ca3af',
  'Передано специалисту': '#ea580c',
  Отклонено: '#dc2626',
}

/** Что значит маркер слева (статус обращения) — для расшифровки над списком и подсказки при наведении. */
const STATUS_HELP: Record<string, string> = {
  Новое: 'пришло, ещё не обработано',
  'В работе': 'специалист готовит ответ',
  'Ответ готов': 'система подготовила ответ — проверить и отправить',
  'Передано специалисту': 'система не ответила сама — нужен ответ специалиста',
  Отправлено: 'ответ отправлен, обращение закрыто',
  Отклонено: 'запрос отклонён фильтром безопасности',
}

/** Расшифровка цветов списка: маркер слева — статус; цвет и начертание текста — срок и прочтение. */
function Legend({ sla }: { sla: number }) {
  return (
    <div className="legend">
      <span className="legend-group">
        <b>Маркер — статус:</b>
        {Object.entries(STATUS_DOT).map(([status, color]) => (
          <span key={status} className="legend-item" title={STATUS_HELP[status]}>
            <span className="dot" style={{ background: color }} /> {status}
          </span>
        ))}
      </span>
      <span className="legend-group">
        <b>Текст:</b>
        <span className="legend-item" title="Обращение ещё не открывали">
          <b>жирный</b> — не прочитано
        </span>
        <span className="legend-item legend-overdue" title={`Срок ответа прошёл: на ответ даётся ${sla} ч с момента поступления (столбец «Срок»)`}>
          красный — срок ответа прошёл
        </span>
        <span className="legend-item legend-escalated" title="Срок ещё не прошёл">
          оранжевый — у специалиста
        </span>
        <span className="legend-item legend-closed" title="Ответ отправлен или запрос отклонён">
          серый зачёркнутый — закрыто
        </span>
        <span className="legend-item">чёрный — в срок</span>
      </span>
      <span className="legend-group">
        <b>Срочность:</b>
        <span className="legend-item" title="Срок ответа короче обычного — см. «Администрирование → Срок ответа»">
          <UrgencyBadge urgency="Срочная" /> <UrgencyBadge urgency="Очень срочная" /> — срок короче; изменить — в обращении
        </span>
      </span>
    </div>
  )
}

interface BatchStatus {
  running: boolean
  done: number
  total: number
  error: string | null
  only: string
}

export function InboxPage() {
  const { scope: scopeParam, process } = useParams()
  const scope = process ? `proc:${process}` : scopeParam || 'inbox'
  const [params] = useSearchParams()
  const q = params.get('q') || ''
  const navigate = useNavigate()
  const { sources, meta } = useApp()
  const [quick, setQuick] = useState('Все')
  const [items, setItems] = useState<RequestItem[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const upload = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    const query = new URLSearchParams({ scope, quick, q })
    const data = await api.get<{ items: RequestItem[] }>(`requests?${query}`)
    setItems(data.items)
  }, [scope, quick, q])

  useEffect(() => {
    load()
  }, [load])

  // Ход «Обработать новые»: опрос раз в 1,5 с, пока идёт обработка
  const poll = useCallback(async () => {
    const data = await api.get<BatchStatus>('requests/process')
    if (data.running) {
      setStatus(`Обработка ${data.done + 1} из ${data.total}…${data.only ? ` (только: ${data.only})` : ''}`)
      load()
      window.setTimeout(poll, 1500)
    } else {
      setStatus(data.error ? `Обработка остановлена: ${data.error}` : 'Новые обращения обработаны')
      load()
    }
  }, [load])

  const processNew = async () => {
    if (!items.some((i) => i.status === 'Новое') && quick === 'Все') {
      const all = await api.get<{ items: RequestItem[] }>('requests?scope=inbox&quick=Новые')
      if (!all.items.length) return setStatus('Новых обращений нет')
    }
    if (!sources.length) return setStatus('Отметьте хотя бы один источник в строке «Искать в»')
    try {
      await api.post('requests/process', { sources })
      poll()
    } catch (e) {
      setStatus((e as Error).message)
    }
  }

  const toggleRead = async () => {
    const item = items.find((i) => i.id === selected)
    if (!item) return
    await api.patch(`requests/${item.id}`, { read: !item.read })
    load()
  }

  // Удаление записи — любой пользователь, в «Журнале вопросов» и «Ответ готов»
  const canDelete = scope === 'inbox' || scope === 'ready'
  const remove = async () => {
    const item = items.find((i) => i.id === selected)
    if (!item) return setStatus('Выберите запись в списке')
    if (!window.confirm(`Удалить запись «${item.preview}» (${item.status})?\n\nОбращение и подготовленный ответ будут удалены, вернуть нельзя.`)) return
    try {
      await api.del(`requests/${encodeURIComponent(item.id)}`)
      setSelected(null)
      setStatus(`Запись «${item.preview}» удалена`)
      load()
    } catch (e) {
      setStatus((e as Error).message)
    }
  }

  const uploadFiles = async (files: FileList) => {
    const form = new FormData()
    Array.from(files).forEach((f) => form.append('files', f))
    const data = await api.post<{ added: number }>('requests/upload', form)
    setStatus(`Загружено писем: ${data.added}`)
    load()
  }

  const open = (id: string | null) => id && navigate(`/answer?request=${encodeURIComponent(id)}`)
  const title = process || SCOPE_TITLES[scope] || 'Журнал вопросов'

  return (
    <div className="page">
      <div className="row spread">
        <h1>{q ? `${title}: поиск «${q}»` : title}</h1>
        <div className="quick">
          {QUICK.map((name) => (
            <button key={name} className={name === quick ? 'active' : ''} onClick={() => setQuick(name)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="toolbar">
        <button
          title="Загрузить новые письма из почтовой папки «входящие» на сервере и обновить список"
          onClick={async () => {
            const data = await api.post<{ added: number }>('requests/refresh')
            setStatus(data.added ? `Новых писем: ${data.added}` : 'Новых писем нет')
            load()
          }}
        >
          <Icon name="refresh" size={18} /> Обновить
        </button>
        <button onClick={() => open(selected)} title="Открыть выбранное обращение (или двойной щелчок по строке)">
          <Icon name="open" size={18} /> Открыть карточку
        </button>
        <button onClick={toggleRead} title="Отметить выбранное обращение прочитанным или непрочитанным (жирный шрифт)">
          <Icon name="read" size={18} /> Прочитано
        </button>
        <button onClick={processNew} title="Система сама подготовит ответы на все новые обращения (синий маркер)">
          <Icon name="play" size={18} /> Обработать новые
        </button>
        <button
          onClick={() => upload.current?.click()}
          title="Письмо сотрудника, сохранённое из почты (Outlook: «Файл» → «Сохранить как» → .eml), станет обращением — система подготовит ответ"
        >
          <Icon name="download" size={18} /> Загрузить .eml
        </button>
        {canDelete && (
          <button className="danger" onClick={remove} disabled={!selected} title="Удалить выбранную запись">
            <Icon name="trash" size={18} /> Удалить
          </button>
        )}
        <input
          ref={upload}
          type="file"
          accept=".eml"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) uploadFiles(e.target.files)
            e.target.value = ''
          }}
        />
        <span className="toolbar-status">{status}</span>
      </div>
      <Legend sla={meta?.sla_hours ?? 24} />
      <div className="table-wrap">
        <table className="list">
          <thead>
            <tr>
              <th className="dot-col" />
              <th>Тема</th>
              <th>От</th>
              <th>Ответственный</th>
              <th>Срок</th>
              <th>Создано</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                className={[
                  item.id === selected ? 'selected' : '',
                  !item.read ? 'unread' : '',
                  item.closed ? 'closed' : item.overdue ? 'overdue' : item.status === 'Передано специалисту' ? 'escalated' : '',
                ].join(' ')}
                onClick={() => setSelected(item.id)}
                onDoubleClick={() => open(item.id)}
              >
                <td className="dot-col">
                  <span
                    className="dot"
                    style={{ background: STATUS_DOT[item.status] || '#2563eb' }}
                    title={`${item.status}: ${STATUS_HELP[item.status] ?? ''}${item.overdue ? ' · срок ответа прошёл' : ''}${!item.read ? ' · не прочитано' : ''}`}
                  />
                </td>
                <td>{item.preview}</td>
                <td>{item.sender.split('<')[0].trim().replace(/^"|"$/g, '') || item.sender}</td>
                <td>{(item.assignee || '').split(/[<(]/)[0].trim()}</td>
                <td className="nowrap">
                  {item.due} {!item.closed && <UrgencyBadge urgency={item.urgency} />}
                </td>
                <td className="nowrap">{item.created}</td>
                <td className="nowrap">{item.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!items.length && <p className="empty">Обращений нет.</p>}
      </div>
      <p className="hint">
        Двойной щелчок — открыть обращение. Письма сотрудников попадают сюда двумя путями: из почтовой папки «входящие»
        на сервере — кнопкой «Обновить»; письмо, сохранённое из почты в файл .eml, — кнопкой «Загрузить .eml».
        Наведите указатель на маркер, чтобы увидеть статус.
      </p>
    </div>
  )
}
