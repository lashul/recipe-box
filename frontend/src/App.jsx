import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AddRecipeModal from './components/AddRecipeModal'
import ImportRecipesModal from './components/ImportRecipesModal'
import RecipeCard from './components/RecipeCard'
import RecipeDrawer from './components/RecipeDrawer'
import {
  BookIcon,
  ChevronIcon,
  DownloadIcon,
  HeartIcon,
  PlusIcon,
  SearchIcon,
  ShuffleIcon,
  SlidersIcon,
  SparkleIcon,
  UploadIcon,
  XIcon,
} from './components/Icons'
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  FILTER_TAGS,
  fold,
  plural,
  searchableText,
} from './lib/format'

const FAVORITES_KEY = 'recipe-box:favorites:v1'

const SORTS = [
  { id: 'featured', label: 'Featured' },
  { id: 'rating', label: 'Top rated' },
  { id: 'reviewed', label: 'Most reviewed' },
  { id: 'quickest', label: 'Quickest first' },
  { id: 'az', label: 'A–Z' },
]

function loadFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]')
    return new Set(Array.isArray(stored) ? stored : [])
  } catch {
    return new Set()
  }
}

function SkeletonCard() {
  return (
    <div className="recipe-card skeleton-card" aria-hidden="true">
      <div className="skeleton-media" />
      <div className="skeleton-body">
        <span className="skeleton-line skeleton-line--short" />
        <span className="skeleton-line" />
        <span className="skeleton-line skeleton-line--mid" />
      </div>
    </div>
  )
}

export default function App() {
  const [recipes, setRecipes] = useState([])
  const [status, setStatus] = useState('loading')
  const [generatedAt, setGeneratedAt] = useState('')

  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [activeTags, setActiveTags] = useState(() => new Set())
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [sort, setSort] = useState('featured')
  const [favorites, setFavorites] = useState(loadFavorites)
  const [selectedId, setSelectedId] = useState(null)
  const [addOpen, setAddOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [notice, setNotice] = useState(null)

  const searchRef = useRef(null)
  const browseRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    const baseUrl = `${import.meta.env.BASE_URL}recipes.json`
    const userUrl = `${import.meta.env.BASE_URL}user-recipes.json`
    Promise.all([
      fetch(baseUrl).then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      }),
      fetch(userUrl)
        .then((response) => (response.ok ? response.json() : { recipes: [] }))
        .catch(() => ({ recipes: [] })),
    ])
      .then(([data, extra]) => {
        if (cancelled) return
        const added = (Array.isArray(extra.recipes) ? extra.recipes : []).map(
          (recipe) => ({ ...recipe, userAdded: true }),
        )
        const addedIds = new Set(added.map((recipe) => recipe.id))
        const base = Array.isArray(data.recipes) ? data.recipes : []
        setRecipes([...added, ...base.filter((recipe) => !addedIds.has(recipe.id))])
        setGeneratedAt(data.generatedAt || '')
        setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!notice) return undefined
    const timer = window.setTimeout(() => setNotice(null), 6000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]))
    } catch {
      // Private browsing or a full quota: saving is a nice-to-have.
    }
  }, [favorites])

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
        return
      }
      const active = document.activeElement
      if (active && /^(input|textarea|select)$/i.test(active.tagName)) return
      event.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const counts = useMemo(() => {
    const next = { all: recipes.length }
    for (const id of CATEGORY_ORDER) next[id] = 0
    for (const recipe of recipes) {
      next[recipe.category] = (next[recipe.category] || 0) + 1
    }
    return next
  }, [recipes])

  const searchIndex = useMemo(
    () => new Map(recipes.map((recipe) => [recipe.id, searchableText(recipe)])),
    [recipes],
  )

  const queryTokens = useMemo(
    () => fold(query).trim().split(/\s+/).filter(Boolean),
    [query],
  )

  const filtered = useMemo(() => {
    const list = recipes.filter((recipe) => {
      if (category !== 'all' && recipe.category !== category) return false
      if (favoritesOnly && !favorites.has(recipe.id)) return false
      if (activeTags.size) {
        const recipeTags = recipe.tags || []
        for (const tag of activeTags) {
          if (!recipeTags.includes(tag)) return false
        }
      }
      if (queryTokens.length) {
        const haystack = searchIndex.get(recipe.id) || ''
        for (const token of queryTokens) {
          if (!haystack.includes(token)) return false
        }
      }
      return true
    })

    if (sort === 'rating') {
      list.sort(
        (a, b) =>
          (b.rating || 0) - (a.rating || 0) ||
          (b.ratingCount || 0) - (a.ratingCount || 0),
      )
    } else if (sort === 'reviewed') {
      list.sort((a, b) => (b.ratingCount || 0) - (a.ratingCount || 0))
    } else if (sort === 'quickest') {
      list.sort(
        (a, b) => (a.totalMinutes || 9999) - (b.totalMinutes || 9999),
      )
    } else if (sort === 'az') {
      list.sort((a, b) => a.title.localeCompare(b.title))
    }

    return list
  }, [
    recipes,
    category,
    favoritesOnly,
    favorites,
    activeTags,
    queryTokens,
    searchIndex,
    sort,
  ])

  const heroPicks = useMemo(() => {
    const picks = []
    for (const id of ['main', 'dessert', 'drink']) {
      const best = recipes
        .filter((recipe) => recipe.category === id && recipe.image)
        .sort((a, b) => (b.rating || 0) - (a.rating || 0))[0]
      if (best) picks.push(best)
    }
    return picks
  }, [recipes])

  const selectedRecipe =
    recipes.find((recipe) => recipe.id === selectedId) || null

  const hasFilters =
    Boolean(query.trim()) ||
    category !== 'all' ||
    activeTags.size > 0 ||
    favoritesOnly

  const toggleFavorite = useCallback((id) => {
    setFavorites((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const openRecipe = useCallback((recipe) => setSelectedId(recipe.id), [])
  const closeRecipe = useCallback(() => setSelectedId(null), [])

  const toggleTag = (tag) => {
    setActiveTags((current) => {
      const next = new Set(current)
      if (next.has(tag)) next.delete(tag)
      else next.add(tag)
      return next
    })
  }

  const clearFilters = () => {
    setQuery('')
    setCategory('all')
    setActiveTags(new Set())
    setFavoritesOnly(false)
  }

  const showSaved = () => {
    setFavoritesOnly((current) => !current)
    window.setTimeout(() => {
      browseRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 40)
  }

  const openRandom = () => {
    const pool = filtered.length ? filtered : recipes
    if (!pool.length) return
    const pick = pool[Math.floor(Math.random() * pool.length)]
    setSelectedId(pick.id)
  }

  const openAdd = () => {
    setSelectedId(null)
    setImportOpen(false)
    setAddOpen(true)
  }

  const openImport = () => {
    setSelectedId(null)
    setAddOpen(false)
    setImportOpen(true)
  }

  const exportRecipes = () => {
    if (!recipes.length) return
    const exportedAt = new Date()
    const payload = {
      app: 'The Recipe Box',
      version: 1,
      exportedAt: exportedAt.toISOString(),
      count: recipes.length,
      favorites: [...favorites],
      recipes,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const date = exportedAt.toISOString().slice(0, 10)
    const filename = `recipe-box-${date}.json`
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice({
      kind: 'exported',
      text: `Exported all ${recipes.length} recipes to ${filename}.`,
    })
  }

  const closeAdd = useCallback(() => setAddOpen(false), [])
  const closeImport = useCallback(() => setImportOpen(false), [])

  const handleAdded = useCallback((recipe) => {
    setRecipes((current) => [
      recipe,
      ...current.filter((item) => item.id !== recipe.id),
    ])
    setAddOpen(false)
    setQuery('')
    setCategory('all')
    setActiveTags(new Set())
    setFavoritesOnly(false)
    setSelectedId(recipe.id)
    setNotice({ kind: 'added', text: `Added “${recipe.title}” to the box.` })
    window.setTimeout(() => {
      browseRef.current?.scrollIntoView({ block: 'start' })
    }, 60)
  }, [])

  const handleImported = useCallback(
    ({ added, skippedCount, errors, favorites: importedFavorites }) => {
      setImportOpen(false)
      const fresh = (added || []).map((recipe) => ({
        ...recipe,
        userAdded: true,
      }))

      if (fresh.length) {
        const freshIds = new Set(fresh.map((recipe) => recipe.id))
        setRecipes((current) => [
          ...fresh,
          ...current.filter((recipe) => !freshIds.has(recipe.id)),
        ])
        setQuery('')
        setCategory('all')
        setActiveTags(new Set())
        setFavoritesOnly(false)
        window.setTimeout(() => {
          browseRef.current?.scrollIntoView({ block: 'start' })
        }, 60)
      }

      const known = new Set(recipes.map((recipe) => recipe.id))
      fresh.forEach((recipe) => known.add(recipe.id))
      let restoredFavorites = 0
      if (importedFavorites?.length) {
        const next = new Set(favorites)
        for (const id of importedFavorites) {
          const key = String(id)
          if (known.has(key) && !next.has(key)) {
            next.add(key)
            restoredFavorites += 1
          }
        }
        if (restoredFavorites) setFavorites(next)
      }

      const parts = []
      if (fresh.length) {
        parts.push(
          `Imported ${fresh.length} ${plural(
            fresh.length,
            'recipe',
            'recipes',
          )}`,
        )
      } else {
        parts.push('No new recipes to import')
      }
      if (skippedCount) parts.push(`${skippedCount} already in the box`)
      if (errors?.length) parts.push(`${errors.length} could not be imported`)
      if (restoredFavorites) {
        parts.push(
          `restored ${restoredFavorites} ${plural(
            restoredFavorites,
            'favorite',
            'favorites',
          )}`,
        )
      }
      setNotice({
        kind: errors?.length && !fresh.length ? 'error' : 'added',
        text: `${parts.join(' · ')}.`,
      })
    },
    [recipes, favorites],
  )

  const handleRemove = useCallback(async (recipe) => {
    if (
      !window.confirm(
        `Remove “${recipe.title}” from the box? This only affects the copy you added.`,
      )
    ) {
      return
    }
    try {
      const response = await fetch(
        `/api/recipes/${encodeURIComponent(recipe.id)}`,
        { method: 'DELETE' },
      )
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setRecipes((current) => current.filter((item) => item.id !== recipe.id))
      setSelectedId(null)
      setNotice({ kind: 'removed', text: `Removed “${recipe.title}”.` })
    } catch {
      setNotice({
        kind: 'error',
        text: 'Could not remove that recipe. Is the recipe service running?',
      })
    }
  }, [])

  const resultLabel = `${filtered.length} ${plural(
    filtered.length,
    'recipe',
    'recipes',
  )}`

  return (
    <div className="app">
      <header className="site-header">
        <div className="header-inner">
          <a
            className="brand"
            href="./"
            onClick={(event) => {
              event.preventDefault()
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
          >
            <span className="brand-mark">
              <BookIcon size={20} />
            </span>
            <span className="brand-text">
              <span className="brand-name">The Recipe Box</span>
              <span className="brand-sub">A personal collection</span>
            </span>
          </a>

          <div className="header-actions">
            <span className="header-count">
              {counts.all} {plural(counts.all, 'recipe', 'recipes')}
            </span>

            <button
              type="button"
              className="button button--ghost header-add"
              onClick={openAdd}
              aria-label="Add recipe"
              title="Add a recipe"
            >
              <PlusIcon size={17} />
              <span>Add recipe</span>
            </button>

            <button
              type="button"
              className="button button--ghost header-export"
              onClick={exportRecipes}
              disabled={!recipes.length}
              aria-label="Export all recipes to a file"
              title="Export all recipes to a file"
            >
              <DownloadIcon size={17} />
              <span>Export</span>
            </button>

            <button
              type="button"
              className="button button--ghost header-import"
              onClick={openImport}
              aria-label="Import recipes from a file"
              title="Import recipes from a file"
            >
              <UploadIcon size={17} />
              <span>Import</span>
            </button>

            <button
              type="button"
              className={`saved-toggle${favoritesOnly ? ' is-on' : ''}`}
              onClick={showSaved}
              aria-pressed={favoritesOnly}
            >
              <HeartIcon size={17} filled={favoritesOnly} />
              <span>Saved</span>
              <span className="saved-count">{favorites.size}</span>
            </button>

            <button
              type="button"
              className="button button--dark header-shuffle"
              onClick={openRandom}
              disabled={!recipes.length}
              aria-label="Surprise me with a random recipe"
            >
              <ShuffleIcon size={17} />
              <span>Surprise me</span>
            </button>
          </div>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <SparkleIcon size={15} />
              {counts.all} recipes, one happy kitchen
            </p>

            <h1>
              Find something
              <br />
              <em>worth cooking.</em>
            </h1>

            <p className="hero-lede">
              A home for every recipe worth keeping — weeknight dinners,
              holiday desserts and the drinks in between. Search by dish,
              ingredient or mood, then start cooking.
            </p>

            <div className="search">
              <SearchIcon size={21} />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    browseRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    })
                  }
                }}
                placeholder="Search recipes, ingredients…"
                aria-label="Search recipes"
                autoComplete="off"
                spellCheck="false"
              />
              {query ? (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => {
                    setQuery('')
                    searchRef.current?.focus()
                  }}
                  aria-label="Clear search"
                >
                  <XIcon size={16} />
                </button>
              ) : (
                <kbd className="search-kbd" aria-hidden="true">
                  /
                </kbd>
              )}
            </div>

            <p className="search-hint">
              {status === 'ready' && query.trim() ? (
                <>
                  <strong>{filtered.length}</strong>{' '}
                  {plural(filtered.length, 'recipe', 'recipes')} match
                  {filtered.length ? ' — ' : '. '}
                  {filtered.length ? (
                    <button
                      type="button"
                      className="hint-link"
                      onClick={() =>
                        browseRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        })
                      }
                    >
                      Jump to results
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="hint-link"
                      onClick={() => setQuery('')}
                    >
                      Clear search
                    </button>
                  )}
                </>
              ) : (
                <>Try “chicken”, “chocolate”, “lemon” or “vegetarian”.</>
              )}
            </p>
          </div>

          {heroPicks.length ? (
            <div className="hero-collage" aria-label="A few favorites">
              {heroPicks[1] ? (
                <button
                  type="button"
                  className="polaroid polaroid--back"
                  onClick={() => openRecipe(heroPicks[1])}
                  aria-label={`View ${heroPicks[1].title}`}
                >
                  <span className="polaroid-image">
                    <img
                      src={`${import.meta.env.BASE_URL}${heroPicks[1].image}`}
                      alt={heroPicks[1].title}
                    />
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                className="polaroid polaroid--front"
                onClick={() => openRecipe(heroPicks[0])}
              >
                <span className="polaroid-image">
                  <img
                    src={`${import.meta.env.BASE_URL}${heroPicks[0].image}`}
                    alt={heroPicks[0].title}
                  />
                </span>
                <span className="polaroid-caption">
                  <span>
                    {(CATEGORY_META[heroPicks[0].category] || {}).short ||
                      'Recipe'}{' '}
                    · From the box
                  </span>
                  <strong>{heroPicks[0].title}</strong>
                </span>
              </button>
            </div>
          ) : null}
        </section>

        <section className="browse" id="browse" ref={browseRef}>
          <div className="browse-head">
            <div>
              <p className="section-kicker">Browse the box</p>
              <h2>Pick a course</h2>
            </div>
            <p className="browse-sub">
              {counts.appetizer} appetizers · {counts.main} mains ·{' '}
              {counts.side} sides · {counts.dessert} desserts ·{' '}
              {counts.drink} drinks
            </p>
          </div>

          <nav className="tabs" aria-label="Recipe categories">
            <button
              type="button"
              className={`tab${category === 'all' ? ' is-active' : ''}`}
              onClick={() => setCategory('all')}
              aria-pressed={category === 'all'}
            >
              All recipes
              <span className="tab-count">{counts.all}</span>
            </button>
            {CATEGORY_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                className={`tab${category === id ? ' is-active' : ''}`}
                onClick={() => setCategory(id)}
                aria-pressed={category === id}
              >
                {CATEGORY_META[id].label}
                <span className="tab-count">{counts[id] || 0}</span>
              </button>
            ))}
          </nav>

          <div className="toolbar">
            <div className="toolbar-filters">
              <span className="filter-label">
                <SlidersIcon size={15} />
                Filter
              </span>
              <div className="tag-filters">
                {FILTER_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`chip${activeTags.has(tag) ? ' is-on' : ''}`}
                    onClick={() => toggleTag(tag)}
                    aria-pressed={activeTags.has(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="results-meta">
            <p aria-live="polite">
              {status === 'loading'
                ? 'Opening the recipe box…'
                : status === 'error'
                  ? 'Could not load the collection.'
                  : `${resultLabel}${query.trim() ? ` for “${query.trim()}”` : ''}${
                      favoritesOnly ? ' in saved' : ''
                    }`}
            </p>

            <div className="results-tools">
              {hasFilters ? (
                <button
                  type="button"
                  className="text-button"
                  onClick={clearFilters}
                >
                  Clear filters
                </button>
              ) : null}

              <label className="sort">
                <span>Sort</span>
                <span className="select-wrap">
                  <select
                    value={sort}
                    onChange={(event) => setSort(event.target.value)}
                  >
                    {SORTS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronIcon size={15} />
                </span>
              </label>
            </div>
          </div>

          {status === 'loading' ? (
            <div className="recipe-grid" aria-hidden="true">
              {Array.from({ length: 8 }, (_, index) => (
                <SkeletonCard key={index} />
              ))}
            </div>
          ) : status === 'error' ? (
            <div className="empty">
              <div className="empty-mark">
                <BookIcon size={26} />
              </div>
              <h3>The box would not open.</h3>
              <p>
                Refresh the page to try again. If you opened the file directly,
                serve it with <code>npm run dev</code> instead.
              </p>
            </div>
          ) : filtered.length ? (
            <div className="recipe-grid">
              {filtered.map((recipe, index) => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  index={index}
                  isFavorite={favorites.has(recipe.id)}
                  onOpen={() => openRecipe(recipe)}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          ) : (
            <div className="empty">
              <div className="empty-mark">
                {favoritesOnly && favorites.size === 0 ? (
                  <HeartIcon size={26} />
                ) : (
                  <SearchIcon size={26} />
                )}
              </div>
              <h3>
                {favoritesOnly && favorites.size === 0
                  ? 'Nothing saved yet.'
                  : 'No recipes match that.'}
              </h3>
              <p>
                {favoritesOnly && favorites.size === 0
                  ? 'Tap the heart on any recipe to keep it close at hand.'
                  : 'Try a different word, or loosen the filters.'}
              </p>
              <button
                type="button"
                className="button button--primary"
                onClick={clearFilters}
              >
                Show all recipes
              </button>
            </div>
          )}
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <BookIcon size={18} />
            The Recipe Box
          </div>
          <p>
            {counts.all} recipes gathered from NYT Cooking and a few favorite
            food blogs
            {generatedAt
              ? ` · updated ${new Date(generatedAt).toLocaleDateString(
                  undefined,
                  { month: 'long', year: 'numeric' },
                )}`
              : ''}
            .
          </p>
          <p className="footer-note">
            Photos and recipe text belong to their original publications. A
            personal archive, made for the kitchen.
          </p>
        </div>
      </footer>

      {selectedRecipe ? (
        <RecipeDrawer
          recipe={selectedRecipe}
          isFavorite={favorites.has(selectedRecipe.id)}
          onClose={closeRecipe}
          onToggleFavorite={toggleFavorite}
          onRemove={selectedRecipe.userAdded ? handleRemove : undefined}
        />
      ) : null}

      {addOpen ? (
        <AddRecipeModal onClose={closeAdd} onAdded={handleAdded} />
      ) : null}

      {importOpen ? (
        <ImportRecipesModal
          existingRecipes={recipes}
          onClose={closeImport}
          onImported={handleImported}
        />
      ) : null}

      {notice ? (
        <div className={`toast toast--${notice.kind}`} role="status">
          <span>{notice.text}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
          >
            <XIcon size={15} />
          </button>
        </div>
      ) : null}
    </div>
  )
}
