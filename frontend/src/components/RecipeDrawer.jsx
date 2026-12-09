import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRightIcon,
  CheckIcon,
  ClockIcon,
  ColumnsIcon,
  HeartIcon,
  PrinterIcon,
  StarIcon,
  TrashIcon,
  UsersIcon,
  XIcon,
} from './Icons'
import {
  CATEGORY_META,
  formatCount,
  initials,
  ratingLabel,
  recipeImage,
} from '../lib/format'
import {
  createIngredientMatcher,
  markIngredientsInStep,
} from '../lib/ingredients'

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

const SPLIT_KEY = 'recipe-box:split-view:v1'

function loadSplit() {
  try {
    return localStorage.getItem(SPLIT_KEY) === '1'
  } catch {
    return false
  }
}

export default function RecipeDrawer({
  recipe,
  isFavorite,
  onClose,
  onToggleFavorite,
  onRemove,
}) {
  const [checked, setChecked] = useState(() => new Set())
  const [activeIngredient, setActiveIngredient] = useState(null)
  const [split, setSplit] = useState(loadSplit)
  const closeRef = useRef(null)
  const drawerRef = useRef(null)
  const scrollRef = useRef(null)

  const ingredientMatcher = useMemo(
    () => createIngredientMatcher(recipe?.ingredients || []),
    [recipe?.id],
  )

  useEffect(() => {
    setChecked(new Set())
    setActiveIngredient(null)
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [recipe?.id])

  useEffect(() => {
    if (activeIngredient == null) return
    const target = drawerRef.current?.querySelector(
      `[data-ingredient-index="${activeIngredient}"]`,
    )
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [activeIngredient])

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !drawerRef.current) return

      const focusable = [
        ...drawerRef.current.querySelectorAll(
          'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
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
    document.body.classList.add('drawer-open')
    closeRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.classList.remove('drawer-open')
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [onClose])

  if (!recipe) return null

  const category = CATEGORY_META[recipe.category] || CATEGORY_META.main
  const image = recipeImage(recipe)
  const source = hostname(recipe.sourceUrl)
  const total = recipe.ingredients.length
  const done = checked.size
  const progress = total ? Math.round((done / total) * 100) : 0

  const toggleIngredient = (index) => {
    setChecked((current) => {
      const next = new Set(current)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const toggleSplit = () => {
    setSplit((current) => {
      const next = !current
      try {
        localStorage.setItem(SPLIT_KEY, next ? '1' : '0')
      } catch {
        // Browsing without storage still works; the view just won't stick.
      }
      return next
    })
  }

  const highlightIngredient = (index) => {
    setActiveIngredient(index)
  }

  const meta = [
    recipe.totalTime && {
      label: 'Total time',
      value: recipe.totalTime,
      icon: <ClockIcon size={17} />,
    },
    recipe.yield && {
      label: 'Yield',
      value: recipe.yield,
      icon: <UsersIcon size={17} />,
    },
    recipe.rating && {
      label: 'Rating',
      value: `${ratingLabel(recipe)} · ${formatCount(recipe.ratingCount)} reviews`,
      icon: <StarIcon size={15} />,
    },
  ].filter(Boolean)

  const tags = (recipe.tags || []).filter(
    (tag) => tag !== '15 minutes or less',
  )

  return (
    <div className="drawer-layer">
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />

      <aside
        ref={drawerRef}
        className={`recipe-drawer${split ? ' is-split' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-drawer-title"
      >
        <button
          ref={closeRef}
          type="button"
          className="drawer-close"
          onClick={onClose}
          aria-label="Close recipe"
        >
          <XIcon size={20} />
        </button>

        <div className="drawer-scroll" ref={scrollRef}>
          <div className="drawer-hero">
            {image ? (
              <img src={image} alt={recipe.title} />
            ) : (
              <div className="drawer-placeholder" aria-hidden="true">
                {initials(recipe.title)}
              </div>
            )}
            <span className="drawer-category">{category.short}</span>
          </div>

          <div className="drawer-content">
            <p className="drawer-eyebrow">
              {recipe.userAdded ? 'Added to the box' : 'Saved recipe'}
              {source ? ` · ${source}` : ''}
            </p>
            <h2 id="recipe-drawer-title">{recipe.title}</h2>

            {recipe.authors?.length ? (
              <p className="drawer-byline">
                By {recipe.authors.join(', ')}
                {recipe.cuisine ? ` · ${recipe.cuisine}` : ''}
              </p>
            ) : recipe.cuisine ? (
              <p className="drawer-byline">{recipe.cuisine}</p>
            ) : null}

            {recipe.description ? (
              <p className="drawer-desc">{recipe.description}</p>
            ) : null}

            {meta.length ? (
              <dl className="drawer-meta">
                {meta.map((item) => (
                  <div key={item.label} className="drawer-meta-item">
                    <dt>
                      {item.icon}
                      {item.label}
                    </dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}

            {tags.length ? (
              <ul className="drawer-tags" aria-label="Tags">
                {tags.map((tag) => (
                  <li key={tag}>{tag}</li>
                ))}
              </ul>
            ) : null}

            <div className="drawer-actions">
              <button
                type="button"
                className={`button button--primary${
                  isFavorite ? ' is-saved' : ''
                }`}
                onClick={() => onToggleFavorite(recipe.id)}
                aria-pressed={isFavorite}
              >
                <HeartIcon size={17} filled={isFavorite} />
                {isFavorite ? 'Saved' : 'Save recipe'}
              </button>

              <button
                type="button"
                className="button button--ghost"
                onClick={() => window.print()}
              >
                <PrinterIcon size={17} />
                Print
              </button>

              <button
                type="button"
                className={`button button--ghost drawer-split${
                  split ? ' is-on' : ''
                }`}
                onClick={toggleSplit}
                aria-pressed={split}
                title="Show ingredients and method side by side"
              >
                <ColumnsIcon size={17} />
                Split view
              </button>

              {recipe.sourceUrl ? (
                <a
                  className="button button--ghost"
                  href={recipe.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Original
                  <ArrowUpRightIcon size={15} />
                </a>
              ) : null}

              {onRemove ? (
                <button
                  type="button"
                  className="button drawer-remove"
                  onClick={() => onRemove(recipe)}
                >
                  <TrashIcon size={16} />
                  Remove
                </button>
              ) : null}
            </div>

            <div className={`drawer-sections${split ? ' is-split' : ''}`}>
              <section className="drawer-section drawer-ingredients">
                <div className="section-head">
                  <h3>Ingredients</h3>
                  <span className="check-count">
                    {done} of {total} checked
                  </span>
                </div>
                <div
                  className="check-progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuenow={done}
                  aria-label="Ingredients checked"
                >
                  <span style={{ width: `${progress}%` }} />
                </div>

                <ul className="ingredient-list">
                  {recipe.ingredients.map((ingredient, index) => {
                    const isChecked = checked.has(index)
                    const isHighlighted = activeIngredient === index
                    return (
                      <li key={`${ingredient}-${index}`}>
                        <button
                          type="button"
                          className={`ingredient${
                            isChecked ? ' is-checked' : ''
                          }${isHighlighted ? ' is-highlighted' : ''}`}
                          role="checkbox"
                          aria-checked={isChecked}
                          data-ingredient-index={index}
                          onClick={() => toggleIngredient(index)}
                        >
                          <span className="ingredient-box" aria-hidden="true">
                            {isChecked ? <CheckIcon size={13} /> : null}
                          </span>
                          <span>{ingredient}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>

              <section className="drawer-section drawer-method">
                <div className="section-head">
                  <h3>Method</h3>
                  <span className="check-count">
                    {recipe.instructions.length}{' '}
                    {recipe.instructions.length === 1 ? 'step' : 'steps'}
                  </span>
                </div>
                {ingredientMatcher ? (
                  <p className="method-hint">
                    Tap a bold ingredient to find it in the list.
                  </p>
                ) : null}
                <ol className="step-list">
                  {recipe.instructions.map((step, index) => (
                    <li key={index}>
                      <span className="step-number" aria-hidden="true">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <p>
                        {markIngredientsInStep(step, ingredientMatcher).map(
                          (segment, segmentIndex) =>
                            segment.ingredientIndex == null ? (
                              <span key={segmentIndex}>{segment.text}</span>
                            ) : (
                              <button
                                key={segmentIndex}
                                type="button"
                                className={`step-ingredient${
                                  activeIngredient === segment.ingredientIndex
                                    ? ' is-active'
                                    : ''
                                }`}
                                onClick={() =>
                                  highlightIngredient(segment.ingredientIndex)
                                }
                                title="Find this ingredient in the list"
                              >
                                {segment.text}
                              </button>
                            ),
                        )}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <p className="drawer-footnote">
              From {source || 'the personal collection'}
              {recipe.sourceFiles?.length
                ? ` · saved as ${recipe.sourceFiles[0]}`
                : ''}
              .
            </p>
          </div>
        </div>
      </aside>
    </div>
  )
}
