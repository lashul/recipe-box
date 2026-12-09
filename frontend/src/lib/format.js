export const CATEGORY_META = {
  all: { label: 'All recipes', short: 'All' },
  appetizer: { label: 'Appetizers', short: 'Appetizer' },
  main: { label: 'Mains', short: 'Main course' },
  side: { label: 'Sides', short: 'Side dish' },
  dessert: { label: 'Desserts', short: 'Dessert' },
  drink: { label: 'Drinks', short: 'Drink' },
}

export const CATEGORY_ORDER = ['appetizer', 'main', 'side', 'dessert', 'drink']

export const FILTER_TAGS = [
  'Top rated',
  'Quick',
  'Vegetarian',
  'Vegan',
  'Gluten-free',
  'Dairy-free',
  'Holiday',
  'Breakfast',
]

export function recipeImage(recipe) {
  if (!recipe || !recipe.image) return ''
  return `${import.meta.env.BASE_URL}${recipe.image}`
}

export function fold(value) {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function searchableText(recipe) {
  return fold(
    [
      recipe.title,
      recipe.description,
      (recipe.authors || []).join(' '),
      (recipe.ingredients || []).join(' '),
      (recipe.keywords || []).join(' '),
      (recipe.tags || []).join(' '),
      recipe.cuisine,
      CATEGORY_META[recipe.category]?.short || '',
    ].join(' '),
  )
}

export function formatCount(value) {
  const number = Number(value) || 0
  if (number >= 10000) return `${Math.round(number / 1000)}k`
  if (number >= 1000) return `${(number / 1000).toFixed(1).replace('.0', '')}k`
  return String(number)
}

export function ratingLabel(recipe) {
  if (!recipe.rating) return ''
  return Number(recipe.rating).toFixed(1)
}

export function timeLabel(recipe) {
  return recipe.totalTime || ''
}

export function plural(count, singular, pluralValue) {
  return count === 1 ? singular : pluralValue
}

export function initials(title) {
  return (title || '?')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('')
}
