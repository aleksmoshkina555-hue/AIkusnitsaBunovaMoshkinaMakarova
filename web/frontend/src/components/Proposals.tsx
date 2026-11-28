import { useCallback, useEffect, useState } from 'react'
import { api, ApiError, download } from '../api'
import { Modal } from './Modal'

export interface Proposal {
  id: number
  created: string
  author: string
  file: string
  comment: string
  status: string
  decided_by: string
  decided_at: string | null
  decision_comment: string
  doc_id: string
}

interface Preview extends Proposal {
  type: string
  title: string
  date: string
  chunks: { point: string | null; text: string }[]
}

const STATUS_CLASS: Record<string, string> = { 'На проверке': 'warn-text', Принят: 'ok-text', Отклонён: 'error-text' }
const ACCEPT = '.docx,.pdf,.eml,.msg,.txt,.md'

/** Пользователь: «Предложить документ» — файл и пояснение; документ попадает в базу только после проверки. */
export function ProposeDialog({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const send = async () => {
    if (!file) return setError('Выберите файл')
    if (!comment.trim()) return setError('Напишите, что это за документ и к чему он относится')
    const form = new FormData()
    form.append('file', file)
    form.append('comment', comment)
    setBusy(true)
    try {
      await api.post('documents/proposals', form)
      onSent()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Предложить документ в базу знаний" onClose={onClose}>
      <p className="hint">
        Документ не попадёт в базу сразу: администратор проверит его (действующая ли это редакция, для кого он) и
        добавит или отклонит. Статус — в «Мои предложения».
      </p>
      <div className="form-grid">
        <label>
          Файл (.docx, .pdf, письмо .eml/.msg, текст .txt/.md — например, выгрузка сообщения из чата)
          <input type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <label>
          Что это за документ и к чему относится
          <textarea
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Например: новая редакция регламента ДБРЦТ от 20.11.2026, заменяет прежнюю; касается сроков заявки на расчёт"
          />
        </label>
      </div>
      {error && <p className="error-text">{error}</p>}
      <div className="dialog-buttons">
        <button onClick={onClose}>Отмена</button>
        <button className="primary" disabled={busy} onClick={send}>
          {busy ? 'Отправляю…' : 'Отправить на проверку'}
        </button>
      </div>
    </Modal>
  )
}

/** Список предложений: администратору — все с «Посмотреть», «Принять», «Отклонить»; пользователю — свои со статусом. */
export function ProposalsPanel({
  isAdmin,
  reloadKey,
  onAccepted,
}: {
  isAdmin: boolean
  reloadKey: number
  onAccepted: (document: Record<string, unknown> | null, proposal: Proposal) => void
}) {
  const [items, setItems] = useState<Proposal[]>([])
  const [showDone, setShowDone] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const data = await api.get<{ items: Proposal[] }>('documents/proposals')
    setItems(data.items)
  }, [])

  useEffect(() => {
    load()
  }, [load, reloadKey])

  const accept = async (p: Proposal, overwrite = false) => {
    try {
      const data = await api.post<{ proposal: Proposal; document: Record<string, unknown> | null }>(
        `documents/proposals/${p.id}/accept`,
        overwrite ? { overwrite: true } : {},
      )
      setPreview(null)
      setMessage(`«${p.file}» добавлен в базу знаний — проверьте карточку`)
      load()
      onAccepted(data.document, data.proposal)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && window.confirm(`В базе уже есть файл «${p.file}». Заменить его этим?`))
        accept(p, true)
      else if (!(e instanceof ApiError && e.status === 409)) setMessage((e as Error).message)
    }
  }

  const reject = async (p: Proposal) => {
    const comment = window.prompt(`Отклонить «${p.file}»? Причина для автора (необязательно):`)
    if (comment === null) return
    try {
      await api.post(`documents/proposals/${p.id}/reject`, { comment })
      setPreview(null)
      setMessage(`Предложение «${p.file}» отклонено`)
      load()
    } catch (e) {
      setMessage((e as Error).message)
    }
  }

  const waiting = items.filter((p) => p.status === 'На проверке')
  const done = items.filter((p) => p.status !== 'На проверке')
  if (!items.length && !isAdmin) return null // пользователю — блок «Мои предложения», только когда они есть
  const shown = isAdmin ? [...waiting, ...(showDone ? done : [])] : items

  return (
    <section className="card proposals">
      <div className="row spread">
        <h3>
          {isAdmin ? `Предложенные документы — на проверке: ${waiting.length}` : 'Мои предложения'}
        </h3>
        {isAdmin && !!done.length && (
          <button className="link" onClick={() => setShowDone(!showDone)}>
            {showDone ? 'Скрыть решённые' : `Показать решённые (${done.length})`}
          </button>
        )}
      </div>
      {message && <p className="ok-text">{message}</p>}
      {isAdmin && !waiting.length && !showDone && (
        <p className="hint">
          Новых предложений нет. Пользователи предлагают документы кнопкой «＋ Предложить документ» на этой странице — здесь
          их можно посмотреть, принять в базу или отклонить.
        </p>
      )}
      {!!shown.length && (
        <table className="list">
          <thead>
            <tr>
              <th>Предложено</th>
              {isAdmin && <th>Кто</th>}
              <th>Файл</th>
              <th>Пояснение</th>
              <th>Статус</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <td className="nowrap">{p.created}</td>
                {isAdmin && <td>{p.author}</td>}
                <td>{p.file}</td>
                <td>{p.comment}</td>
                <td>
                  <span className={STATUS_CLASS[p.status]}>{p.status}</span>
                  {p.decided_by && (
                    <div className="hint">
                      {p.decided_by}, {p.decided_at}
                      {p.decision_comment ? ` — ${p.decision_comment}` : ''}
                    </div>
                  )}
                </td>
                <td className="row-actions">
                  {isAdmin && p.status === 'На проверке' && (
                    <>
                      <button
                        className="small"
                        onClick={() =>
                          api
                            .get<Preview>(`documents/proposals/${p.id}/preview`)
                            .then(setPreview)
                            .catch((e) => setMessage((e as Error).message))
                        }
                      >
                        Посмотреть
                      </button>
                      <button className="small" onClick={() => accept(p)}>
                        Принять в базу
                      </button>
                      <button className="small danger" onClick={() => reject(p)}>
                        Отклонить
                      </button>
                    </>
                  )}
                  {isAdmin && (
                    <button className="small" onClick={() => download(`documents/proposals/${p.id}/file`)}>
                      Скачать
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {preview && (
        <Modal title={`Предложено: ${preview.file}`} onClose={() => setPreview(null)} wide>
          <p className="muted">
            Предложил(а) {preview.author}, {preview.created}. Система определила:{' '}
            {preview.title.toLowerCase().startsWith(preview.type.toLowerCase())
              ? preview.title
              : `${preview.type} «${preview.title}»`}
            {preview.date ? ` от ${preview.date}` : ''}.
          </p>
          <p>
            <b>Пояснение:</b> {preview.comment}
          </p>
          <div className="doc-text">
            {preview.chunks.map((c, n) => (
              <p key={n}>
                {c.point && <b>п. {c.point}. </b>}
                {c.text}
              </p>
            ))}
          </div>
          <div className="dialog-buttons">
            <button className="danger left" onClick={() => reject(preview)}>
              Отклонить
            </button>
            <button onClick={() => setPreview(null)}>Закрыть</button>
            <button className="primary" onClick={() => accept(preview)}>
              Принять в базу
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
