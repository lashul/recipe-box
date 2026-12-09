import {
  ArrowUpRightIcon,
  ClockIcon,
  HeartIcon,
  StarIcon,
} from './Icons'
import {
  CATEGORY_META,
  formatCount,
  initials,
  ratingLabel,
  recipeImage,
} from '../lib/format'

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export default function RecipeCard({
  recipe,
  isFavorite,
  onOpen,
  onToggleFavorite,
  index = 0,
}) {
  const category = CATEGORY_META[recipe.category] || CATEGORY_META.main
  const image = recipeImage(recipe)
  const tags = (recipe.tags || [])
    .filter((tag) => tag !== '15 minutes or less')
    .slice(0, 2)

  return (
    <article
      className="recipe-card"
      style={{ '--delay': `${Math.min(index, 14) * 32}ms` }}
    >
      <div className="card-media-wrap">
        <button
          type="button"
          className="card-media"
          onClick={onOpen}
          aria-label={`View ${recipe.title}, ${category.short}`}
        >
          {image ? (
            <img src={image} alt={recipe.title} loading="lazy" />
          ) : (
            <span
              className="card-placeholder"
              aria-hidden="true"
              data-initials={initials(recipe.title)}
              data-note="No photo yet"
            />
          )}
        </button>
        <span className="card-category">{category.short}</span>

        <button
          type="button"
          className={`card-fav${isFavorite ? ' is-on' : ''}`}
          onClick={() => onToggleFavorite(recipe.id)}
          aria-label={
            isFavorite
              ? `Remove ${recipe.title} from saved recipes`
              : `Save ${recipe.title}`
          }
          aria-pressed={isFavorite}
        >
          <HeartIcon size={17} filled={isFavorite} />
        </button>
      </div>

      <div className="card-body">
        <h3 className="card-title">
          <button type="button" onClick={onOpen}>
            {recipe.title}
          </button>
        </h3>

        {recipe.description ? (
          <p className="card-desc">{recipe.description}</p>
        ) : (
          <p className="card-desc card-desc--muted">
            A keeper from {hostname(recipe.sourceUrl) || 'the collection'}.
          </p>
        )}

        <div className="card-meta">
          {recipe.totalTime ? (
            <span>
              <ClockIcon size={15} />
              {recipe.totalTime}
            </span>
          ) : null}
          {recipe.rating ? (
            <span className="card-rating">
              <StarIcon size={14} />
              {ratingLabel(recipe)}
              <em>({formatCount(recipe.ratingCount)})</em>
            </span>
          ) : null}
        </div>

        {tags.length ? (
          <ul className="card-tags" aria-label="Tags">
            {tags.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
        ) : null}
      </div>

      {recipe.sourceUrl ? (
        <a
          className="card-source"
          href={recipe.sourceUrl}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
        >
          <ArrowUpRightIcon size={14} />
          {hostname(recipe.sourceUrl)}
        </a>
      ) : null}
    </article>
  )
}
