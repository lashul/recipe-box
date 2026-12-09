import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AlertIcon, UploadIcon, XIcon } from './Icons'
import { fold } from '../lib/format'

function normalizeTitle(value) {
  return fold(value || '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function normalizeSource(value) {
  return (value || '').replace(/\/+$/, '').toLowerCase()
}

function isRecipeRecord(value) {
  return (
    value &&
    typeof value === 'object' &&
    typeof value.title === 'string' &&
    Array.isArray(value.ingredients)
  )
}

async function readError(response) {
  try {
    const data = await response.json()
    return data.detail || data.message || `Request failed (${response.status}).`
  } catch {
    return `Request failed (${response.status}).`
  }
}

export default function ImportRecipesModal({
  existingRecipes,
  onClose,
  onImported,
}) {
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)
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

  const newRecipes = useMemo(() => {
    if (!parsed) return []
    const ids = new Set()
    const titles = new Set()
    const sources = new Set()

    for (const recipe of existingRecipes) {
      if (recipe.id) ids.add(String(recipe.id))
      const title = normalizeTitle(recipe.title)
      if (title) titles.add(title)
      const source = normalizeSource(recipe.sourceUrl)
      if (source) sources.add(source)
    }

    const fresh = []
    for (const recipe of parsed.recipes) {
      const id = String(recipe.id || '')
      const title = normalizeTitle(recipe.title)
      const source = normalizeSource(recipe.sourceUrl)
      if (
        (id && ids.has(id)) ||
        (title && titles.has(title)) ||
        (source && sources.has(source))
      ) {
        continue
      }
      fresh.push(recipe)
      if (id) ids.add(id)
      if (title) titles.add(title)
      if (source) sources.add(source)
    }
    return fresh
  }, [parsed, existingRecipes])

  const existingCount = parsed ? parsed.recipes.length - newRecipes.length : 0

  const readFile = async (file) => {
    if (!file) return
    if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
      setError('Choose the JSON file created by Export.')
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('That file is too large to import here.')
      return
    }

    setFileName(file.name)
    setParsed(null)
    setError('')
    setBusy(true)
    try {
      const text = await file.text()
      let data
      try {
        data = JSON.parse(text)
      } catch {
        throw new Error('That file is not valid JSON.')
      }
      const list = Array.isArray(data) ? data : data?.recipes
      if (!Array.isArray(list)) {
        throw new Error('That file does not look like a Recipe Box export.')
      }
      const recipes = list.filter(isRecipeRecord)
      const favorites = Array.isArray(data?.favorites)
        ? data.favorites.filter((id) => typeof id === 'string')
        : []
      if (!recipes.length && !favorites.length) {
        throw new Error('No recipes were found in that file.')
      }
      setParsed({
        recipes,
        favorites,
        total: list.length,
        invalid: list.length - recipes.length,
      })
    } catch (err) {
      setError(err.message || 'Could not read that file.')
    } finally {
      setBusy(false)
    }
  }

  const runImport = async () => {
    if (!parsed) return
    setImporting(true)
    setError('')
    try {
      const response = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipes: parsed.recipes }),
      })
      if (!response.ok) throw new Error(await readError(response))
      const data = await response.json()
      onImported({
        added: Array.isArray(data.added) ? data.added : [],
        skippedCount:
          data.skippedCount ??
          (Array.isArray(data.skipped) ? data.skipped.length : 0),
        errors: Array.isArray(data.errors) ? data.errors : [],
        favorites: parsed.favorites,
      })
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'Could not reach the recipe service. Is npm run dev still running?'
          : err.message,
      )
      setImporting(false)
    }
  }

  const onDrop = (event) => {
    event.preventDefault()
    setDragging(false)
    readFile(event.dataTransfer.files?.[0])
  }

  const nothingToDo =
    parsed && newRecipes.length === 0 && parsed.favorites.length === 0

  const importLabel = importing
    ? 'Importing…'
    : nothingToDo
      ? 'Nothing new to import'
      : newRecipes.length
        ? `Import ${newRecipes.length} ${
            newRecipes.length === 1 ? 'recipe' : 'recipes'
          }`
        : 'Merge favorites'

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
            <p className="section-kicker">Restore a backup</p>
            <h2 id={titleId}>Import recipes</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="add-close"
            onClick={onClose}
            aria-label="Close import recipes"
          >
            <XIcon size={18} />
          </button>
        </div>

        <div className="add-body">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            tabIndex={-1}
            aria-label="Recipe Box export file"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              readFile(file)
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
            disabled={busy || importing}
          >
            <span className="dropzone-icon">
              <UploadIcon size={22} />
            </span>
            <span className="dropzone-title">
              {fileName || 'Drop a Recipe Box JSON file here'}
            </span>
            <span className="dropzone-note">
              {busy ? 'Reading the file…' : 'JSON export · click to browse'}
            </span>
          </button>

          <p className="add-hint">
            Choose the file created by Export. Recipes already in the box are
            skipped, and favorites in the file are merged with yours.
          </p>

          {error ? (
            <p className="add-error" role="alert">
              <AlertIcon size={16} />
              {error}
            </p>
          ) : null}

          {parsed ? (
            <div className="import-summary">
              <p className="import-file">
                <strong>{fileName}</strong> · {parsed.recipes.length}{' '}
                {parsed.recipes.length === 1 ? 'recipe' : 'recipes'}
              </p>

              <div className="import-stats">
                <span className="import-stat import-stat--new">
                  <strong>{newRecipes.length}</strong> new
                </span>
                <span className="import-stat">
                  <strong>{existingCount}</strong> already in the box
                </span>
                {parsed.favorites.length ? (
                  <span className="import-stat">
                    <strong>{parsed.favorites.length}</strong>{' '}
                    {parsed.favorites.length === 1 ? 'favorite' : 'favorites'}
                  </span>
                ) : null}
                {parsed.invalid ? (
                  <span className="import-stat">
                    <strong>{parsed.invalid}</strong> invalid
                  </span>
                ) : null}
              </div>

              {newRecipes.length ? (
                <ul className="import-list">
                  {newRecipes.slice(0, 6).map((recipe, index) => (
                    <li key={`${recipe.id || recipe.title}-${index}`}>
                      {recipe.title}
                    </li>
                  ))}
                  {newRecipes.length > 6 ? (
                    <li>…and {newRecipes.length - 6} more</li>
                  ) : null}
                </ul>
              ) : parsed.favorites.length ? (
                <p className="import-empty">
                  No new recipes. Favorites from this file will be merged with
                  yours.
                </p>
              ) : (
                <p className="import-empty">
                  Everything in this file is already in the box.
                </p>
              )}
            </div>
          ) : null}
        </div>

        <div className="add-foot">
          <button
            type="button"
            className="text-button"
            onClick={onClose}
            disabled={importing}
          >
            Cancel
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={runImport}
            disabled={!parsed || busy || importing || nothingToDo}
          >
            <UploadIcon size={17} />
            {importLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
