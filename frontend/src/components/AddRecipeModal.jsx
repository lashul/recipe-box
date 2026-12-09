import { useEffect, useId, useRef, useState } from 'react'
import {
  AlertIcon,
  LinkIcon,
  PlusIcon,
  UploadIcon,
  XIcon,
} from './Icons'

const CATEGORIES = [
  ['appetizer', 'Appetizer'],
  ['main', 'Main course'],
  ['side', 'Side dish'],
  ['dessert', 'Dessert'],
  ['drink', 'Drink'],
]

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

async function readError(response) {
  try {
    const data = await response.json()
    return data.detail || data.message || `Request failed (${response.status}).`
  } catch {
    return `Request failed (${response.status}).`
  }
}

export default function AddRecipeModal({ onClose, onAdded }) {
  const [mode, setMode] = useState('url')
  const [url, setUrl] = useState('')
  const [fileName, setFileName] = useState('')
  const [draft, setDraft] = useState(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('main')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  const modalRef = useRef(null)
  const closeRef = useRef(null)
  const fileRef = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !modalRef.current) return
      const focusable = [
        ...modalRef.current.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.offsetParent !== null)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    const previous = document.activeElement
    document.addEventListener('keydown', onKeyDown)
    document.body.classList.add('add-open')
    closeRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.classList.remove('add-open')
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [onClose])

  const applyDraft = (next) => {
    setDraft(next)
    setTitle(next.title || '')
    setCategory(next.category || 'main')
    setError('')
  }

  const switchMode = (next) => {
    setMode(next)
    setDraft(null)
    setError('')
    setFileName('')
    if (fileRef.current) fileRef.current.value = ''
  }

  const findFromUrl = async (event) => {
    event?.preventDefault()
    const link = url.trim()
    if (!link) {
      setError('Paste a recipe link first.')
      return
    }
    setBusy(true)
    setError('')
    setDraft(null)
    try {
      const response = await fetch('/api/parse-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: link }),
      })
      if (!response.ok) throw new Error(await readError(response))
      const data = await response.json()
      applyDraft(data.draft)
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'The recipe service is not running. Start it with npm run dev.'
          : err.message,
      )
    } finally {
      setBusy(false)
    }
  }

  const parseFile = async (file) => {
    if (!file) return
    if (!/\.(html?|pdf)$/i.test(file.name)) {
      setError('Choose an HTML or PDF file.')
      return
    }
    setFileName(file.name)
    setBusy(true)
    setError('')
    setDraft(null)
    try {
      const response = await fetch('/api/parse-file', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-Filename': encodeURIComponent(file.name),
        },
        body: file,
      })
      if (!response.ok) throw new Error(await readError(response))
      const data = await response.json()
      applyDraft(data.draft)
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'The recipe service is not running. Start it with npm run dev.'
          : err.message,
      )
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    if (!draft) return
    if (!title.trim()) {
      setError('Give the recipe a title.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const response = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, title: title.trim(), category }),
      })
      if (!response.ok) throw new Error(await readError(response))
      const data = await response.json()
      onAdded(data.recipe)
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'Could not reach the recipe service. Is npm run dev still running?'
          : err.message,
      )
      setSaving(false)
    }
  }

  const onDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    parseFile(event.dataTransfer.files?.[0])
  }

  return (
    <div className="add-layer" role="presentation">
      <div className="add-backdrop" onClick={onClose} />
      <div
        ref={modalRef}
        className="add-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="add-head">
          <div>
            <p className="section-kicker">Grow the box</p>
            <h2 id={titleId}>Add a recipe</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="add-close"
            onClick={onClose}
            aria-label="Close add recipe"
          >
            <XIcon size={18} />
          </button>
        </div>

        <div className="add-body">
          <div className="add-tabs" role="tablist" aria-label="Recipe source">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'url'}
              className={`add-tab${mode === 'url' ? ' is-active' : ''}`}
              onClick={() => switchMode('url')}
            >
              <LinkIcon size={16} />
              From a link
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'file'}
              className={`add-tab${mode === 'file' ? ' is-active' : ''}`}
              onClick={() => switchMode('file')}
            >
              <UploadIcon size={16} />
              Upload a file
            </button>
          </div>

          {mode === 'url' ? (
            <form className="add-panel" onSubmit={findFromUrl}>
              <label className="add-label" htmlFor="recipe-url">
                Recipe link
              </label>
              <div className="url-row">
                <input
                  id="recipe-url"
                  type="url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://cooking.nytimes.com/recipes/…"
                  autoComplete="off"
                  spellCheck="false"
                  disabled={busy}
                />
                <button
                  type="submit"
                  className="button button--dark"
                  disabled={busy}
                >
                  {busy ? 'Reading…' : 'Find recipe'}
                </button>
              </div>
              <p className="add-hint">
                Works with NYT Cooking and most recipe sites. Some sites block
                automated reads — save their page as HTML and upload it instead.
              </p>
            </form>
          ) : (
            <div className="add-panel">
              <input
                ref={fileRef}
                type="file"
                accept=".html,.htm,.pdf,text/html,application/pdf"
                className="visually-hidden"
                tabIndex={-1}
                aria-label="Recipe file"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  parseFile(file)
                }}
              />
              <button
                type="button"
                className={`dropzone${dragging ? ' is-dragging' : ''}`}
                onClick={() => fileRef.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                disabled={busy}
              >
                <span className="dropzone-icon">
                  <UploadIcon size={22} />
                </span>
                <span className="dropzone-title">
                  {fileName || 'Drop a recipe file here'}
                </span>
                <span className="dropzone-note">
                  {busy ? 'Reading the file…' : 'HTML or PDF · click to browse'}
                </span>
              </button>
              <p className="add-hint">
                Saved web pages and NYT Cooking print-outs work best. PDFs are
                matched back to their original page when possible.
              </p>
            </div>
          )}

          {error ? (
            <p className="add-error" role="alert">
              <AlertIcon size={16} />
              {error}
            </p>
          ) : null}

          {busy ? (
            <div className="add-loading" aria-live="polite">
              <span className="spinner" aria-hidden="true" />
              Reading the recipe…
            </div>
          ) : null}

          {draft ? (
            <div className="draft">
              <div className="draft-preview">
                {draft.image ? (
                  <img src={draft.image} alt="" />
                ) : (
                  <span className="draft-noimage" aria-hidden="true">
                    <BookishMark />
                  </span>
                )}
                <div className="draft-copy">
                  <p className="draft-source">
                    {hostname(draft.sourceUrl) || 'Your file'}
                    {draft.origin === 'pdf-layout' ? ' · from a PDF' : ''}
                  </p>
                  <h3>{title}</h3>
                  <p className="draft-facts">
                    {draft.totalTime ? <span>{draft.totalTime}</span> : null}
                    {draft.yield ? <span>{draft.yield}</span> : null}
                    <span>{draft.ingredients.length} ingredients</span>
                    <span>
                      {draft.instructions.length}{' '}
                      {draft.instructions.length === 1 ? 'step' : 'steps'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="draft-fields">
                <div className="draft-field">
                  <label className="add-label" htmlFor="draft-title">
                    Title
                  </label>
                  <input
                    id="draft-title"
                    type="text"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </div>
                <div className="draft-field">
                  <label className="add-label" htmlFor="draft-category">
                    Course
                  </label>
                  <span className="select-wrap draft-select">
                    <select
                      id="draft-category"
                      value={category}
                      onChange={(event) => setCategory(event.target.value)}
                    >
                      {CATEGORIES.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown />
                  </span>
                </div>
              </div>

              {draft.warnings?.length ? (
                <ul className="draft-warnings">
                  {draft.warnings.map((warning) => (
                    <li key={warning}>
                      <AlertIcon size={14} /> {warning}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="add-foot">
          <button type="button" className="text-button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={save}
            disabled={!draft || saving || busy}
          >
            <PlusIcon size={17} />
            {saving ? 'Adding…' : 'Add to the box'}
          </button>
        </div>
      </div>
    </div>
  )
}

function BookishMark() {
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
      <path
        d="M5 4.5h9.5A2.5 2.5 0 0 1 17 7v12.5H7.5A2.5 2.5 0 0 1 5 17V4.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M8 8.5h6M8 11.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function ChevronDown() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}
