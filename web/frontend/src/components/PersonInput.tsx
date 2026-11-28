import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'

export interface Person {
  fio: string
  position: string
  department: string
  email: string
  phone: string
}

let cache: Promise<Person[]> | null = null

/** Справочник «Сотрудники» одним списком (загружается один раз на страницу). */
export function loadPeople(): Promise<Person[]> {
  cache ??= api
    .get<{ departments: { name: string; employees: Omit<Person, 'department'>[] }[] }>('employees')
    .then((d) => d.departments.flatMap((dep) => dep.employees.map((e) => ({ ...e, department: dep.name }))))
    .catch(() => {
      cache = null
      return []
    })
  return cache
}

/** «ФИО <e-mail>» — так сотрудник записывается в поле (по e-mail уходит ответ). */
export const contactOf = (p: Person) => (p.email ? `${p.fio} <${p.email}>` : p.fio)

/** Сотрудник, о котором говорит строка «ФИО <e-mail>» (по e-mail или ФИО). */
export function findPerson(people: Person[], text: string): Person | undefined {
  const email = /<([^>]+)>/.exec(text)?.[1]?.toLowerCase() || (text.includes('@') ? text.trim().toLowerCase() : '')
  const fio = text.split('<')[0].trim().toLowerCase()
  return people.find((p) => (email && p.email.toLowerCase() === email) || (fio && p.fio.toLowerCase() === fio))
}

/** Совпадение по первым буквам любого слова ФИО (фамилии, имени, отчества) или e-mail. */
function matches(p: Person, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/ё/g, 'е')
  if (!q) return false
  const words = `${p.fio} ${p.email}`.toLowerCase().replace(/ё/g, 'е').split(/[\s<>@.]+/)
  const parts = q.split(/\s+/)
  return parts.every((part) => words.some((w) => w.startsWith(part)))
}

/**
 * Поле «сотрудник» с подсказками: при вводе первых букв — список «Фамилия Имя Отчество — должность, подразделение»;
 * выбор (щелчок или Enter) вставляет «ФИО <e-mail>», под полем — должность и подразделение.
 * Можно ввести и человека не из справочника — тогда просто текст.
 */
export function PersonInput({
  value,
  onChange,
  onSelect,
  placeholder,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  onSelect?: (person: Person) => void
  placeholder?: string
  disabled?: boolean
}) {
  const [people, setPeople] = useState<Person[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    loadPeople().then(setPeople)
  }, [])

  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const chosen = useMemo(() => findPerson(people, value), [people, value])
  const options = useMemo(
    () => (chosen && contactOf(chosen) === value ? [] : people.filter((p) => matches(p, value.split('<')[0])).slice(0, 8)),
    [people, value, chosen],
  )

  const pick = (p: Person) => {
    onChange(contactOf(p))
    onSelect?.(p)
    setOpen(false)
  }

  return (
    <div className="person-input" ref={box}>
      <input
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!open || !options.length) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((active + 1) % options.length)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((active - 1 + options.length) % options.length)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            pick(options[active])
          } else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && options.length > 0 && (
        <ul className="person-options" role="listbox">
          {options.map((p, n) => (
            <li
              key={`${p.fio}-${p.email}`}
              role="option"
              aria-selected={n === active}
              className={n === active ? 'active' : ''}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(p)
              }}
              onMouseEnter={() => setActive(n)}
            >
              <b>{p.fio}</b>
              <span className="hint">
                {' '}
                — {[p.position, p.department].filter(Boolean).join(', ')}
                {p.email ? ` · ${p.email}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {chosen && (
        <div className="person-info">
          {[chosen.position, chosen.department].filter(Boolean).join(' · ')}
          {chosen.phone ? ` · ${chosen.phone}` : ''}
        </div>
      )}
    </div>
  )
}
