/**
 * Find ingredient names inside instruction text.
 *
 * Recipe ingredient lines look like "1/2 cup finely chopped onions" while the
 * method says "add the onions". This module reduces the ingredient line to a
 * set of likely names ("onions", "onion") and marks those names in each step.
 */

const QUANTITY_WORDS = new Set([
  'a',
  'an',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'half',
  'halves',
  'quarter',
  'pinch',
  'dash',
  'handful',
  'splash',
  'clove',
  'cloves',
  'can',
  'cans',
  'jar',
  'jars',
  'package',
  'packages',
  'packet',
  'packets',
  'bottle',
  'bottles',
  'loaf',
  'loaves',
  'slice',
  'slices',
  'piece',
  'pieces',
  'stick',
  'sticks',
  'sprig',
  'sprigs',
  'bunch',
  'bunches',
  'head',
  'heads',
  'wedge',
  'wedges',
  'about',
  'approximately',
  'around',
  'roughly',
  'plus',
  'more',
  'extra',
  'to',
  'or',
  'and',
  'of',
])

const UNIT_WORDS = new Set([
  'cup',
  'cups',
  'tablespoon',
  'tablespoons',
  'tbsp',
  'teaspoon',
  'teaspoons',
  'tsp',
  'ounce',
  'ounces',
  'oz',
  'pound',
  'pounds',
  'lb',
  'lbs',
  'gram',
  'grams',
  'g',
  'kilogram',
  'kilograms',
  'kg',
  'milliliter',
  'milliliters',
  'ml',
  'liter',
  'liters',
  'l',
  'pint',
  'pints',
  'quart',
  'quarts',
  'gallon',
  'gallons',
  'inch',
  'inches',
  'cm',
  'mm',
])

const LEADING_DESCRIPTORS = new Set([
  'all',
  'all-purpose',
  'allpurpose',
  'purpose',
  'self-rising',
  'selfrising',
  'instant',
  'active',
  'dry',
  'wet',
  'fresh',
  'freshly',
  'very',
  'frozen',
  'thawed',
  'dried',
  'dehydrated',
  'canned',
  'jarred',
  'bottled',
  'cooked',
  'uncooked',
  'raw',
  'prepared',
  'store-bought',
  'storebought',
  'homemade',
  'brewed',
  'quick-cooking',
  'quick',
  'nonstick',
  'unsweetened',
  'pure',
  'other',
  'mixed',
  'good-quality',
  'chopped',
  'diced',
  'minced',
  'sliced',
  'grated',
  'shredded',
  'ground',
  'crushed',
  'cracked',
  'torn',
  'broken',
  'crumbled',
  'halved',
  'quartered',
  'trimmed',
  'peeled',
  'unpeeled',
  'pitted',
  'seeded',
  'cored',
  'stemmed',
  'rinsed',
  'drained',
  'patted',
  'beaten',
  'whisked',
  'melted',
  'softened',
  'cubed',
  'sifted',
  'toasted',
  'packed',
  'level',
  'heaping',
  'rounded',
  'large',
  'small',
  'medium',
  'jumbo',
  'baby',
  'mini',
  'whole',
  'boneless',
  'skinless',
  'bone-in',
  'skin-on',
  'thick-cut',
  'thin-cut',
  'thick',
  'thin',
  'thickly',
  'thinly',
  'finely',
  'coarsely',
  'roughly',
  'lightly',
  'ripe',
  'firm',
  'soft',
  'room-temperature',
  'room',
  'temperature',
  'cold',
  'warm',
  'hot',
  'mild',
  'sharp',
  'aged',
  'unsalted',
  'salted',
  'kosher',
  'sea',
  'flaky',
  'coarse',
  'fine',
  'granulated',
  'confectioners',
  'confectioner',
  'powdered',
  'light',
  'dark',
  'heavy',
  'whipping',
  'double',
  'plain',
  'greek',
  'full-fat',
  'low-fat',
  'nonfat',
  'reduced-fat',
  'fat-free',
  'fat',
  'sweet',
  'yellow',
  'red',
  'white',
  'green',
  'black',
  'brown',
  'purple',
  'golden',
  'cooking',
  'vegetable',
  'olive',
  'sesame',
  'canola',
  'neutral',
  'extra',
  'virgin',
  'extra-virgin',
  'sour',
  'waxy',
  'russet',
  'yukon',
  'gold',
  'fingerling',
  'squeezed',
  'zested',
  'juiced',
])

const NON_INGREDIENT_WORDS = new Set([
  'baking',
  'cooking',
  'serving',
  'preparation',
  'mixture',
  'combine',
  'stir',
  'whisk',
  'bake',
  'cook',
  'pan',
  'sheet',
  'oven',
  'heat',
  'mixing',
  'storage',
  'assembly',
  'combination',
])

const CONNECTORS = new Set([
  'of',
  'about',
  'approximately',
  'around',
  'roughly',
  'plus',
  'more',
  'extra',
  'to',
  'or',
  'and',
])

const CLAUSE_STARTS = new Set([
  'cut',
  'sliced',
  'chopped',
  'diced',
  'minced',
  'grated',
  'shredded',
  'halved',
  'quartered',
  'trimmed',
  'peeled',
  'unpeeled',
  'seeded',
  'cored',
  'stemmed',
  'rinsed',
  'drained',
  'divided',
  'optional',
  'patted',
  'beaten',
  'whisked',
  'melted',
  'softened',
  'thawed',
  'toasted',
  'packed',
  'such',
  'plus',
  'more',
  'about',
  'preferably',
  'for',
  'to',
  'as',
  'if',
  'at',
  'room',
  'temperature',
])

const HEAD_FORMS = new Set([
  'cheese',
  'extract',
  'leaves',
  'leaf',
  'fillets',
  'fillet',
  'juice',
  'zest',
  'cookies',
  'cookie',
  'crumbs',
  'crumb',
  'seeds',
  'seed',
  'flakes',
  'flake',
])

const PLURAL_FIRST_FORMS = new Set([
  'fillets',
  'fillet',
  'leaves',
  'leaf',
  'cookies',
  'cookie',
  'crumbs',
  'crumb',
  'seeds',
  'seed',
  'flakes',
  'flake',
])

function bareToken(token) {
  return token
    .toLowerCase()
    .replace(/[()[\]{}.,;:!?"']/g, '')
    .replace(/\/.*$/, '')
}

function isMeasureToken(token) {
  const bare = token
    .toLowerCase()
    .replace(/[()[\]{}.,;:!?"']/g, '')
    .replace(/\/.*$/, '')
  if (!bare) return true
  if (/^\d+$/.test(bare)) return true
  if (/^\d+(?:[.,/]\d+)?$/.test(bare)) return true
  if (/^\d*[\u00bc-\u00be\u2150-\u215e]+$/.test(bare)) return true
  if (/^\d+\s*[-\u2013]\s*\d+$/.test(bare)) return true
  if (/^\d+(?:[.,/]\d+)?[-\u2013]?(?:inch|inches|cm|mm)$/.test(bare)) return true
  if (QUANTITY_WORDS.has(bare)) return true
  if (UNIT_WORDS.has(bare)) return true
  return UNIT_WORDS.has(bare.split('/')[0])
}

function isDescriptor(token) {
  const bare = token
    .toLowerCase()
    .replace(/[()[\]{}.,;:!?"']/g, '')
    .replace(/\/.*$/, '')
  return LEADING_DESCRIPTORS.has(bare)
}

function stripLeadingMeasures(text) {
  const tokens = text.split(/\s+/).filter(Boolean)
  while (
    tokens.length > 1 &&
    (isMeasureToken(tokens[0]) || CONNECTORS.has(bareToken(tokens[0])))
  ) {
    tokens.shift()
  }
  return tokens.join(' ')
}

function hasIngredientContent(segment) {
  const name = stripLeadingMeasures(segment)
  if (!name) return false
  const words = name.split(/\s+/).filter(Boolean)
  return words.some(
    (word) =>
      !isMeasureToken(word) &&
      !isDescriptor(word) &&
      !CONNECTORS.has(bareToken(word)),
  )
}

function pickSegments(text) {
  const segments = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  const kept = []
  for (const segment of segments) {
    const firstWord = bareToken(segment.split(/\s+/)[0] || '')
    if (CLAUSE_STARTS.has(firstWord) && !hasIngredientContent(segment)) continue
    if (CLAUSE_STARTS.has(firstWord)) continue
    if (!hasIngredientContent(segment)) continue
    kept.push(segment.replace(/^(?:and|or|&)\s+/i, ''))
  }
  return kept.length ? kept.join(' and ') : text
}

function stripTrailingNotes(text) {
  return text
    .replace(/\s*[,\s]\s*(?:more\s+)?to\s+taste\s*$/i, '')
    .replace(
      /\s*[,\s]\s*(?:as\s+needed|for\s+serving|for\s+garnish|optional|divided)\s*$/i,
      '',
    )
    .replace(
      /\s+for\s+(?:the\s+)?(?:pan|skillet|pot|baking|frying|greasing|dusting|garnish|serving|topping|drizzling|dipping|coating|griddle|dish)\b.*$/i,
      '',
    )
    .replace(/\s+(?:plus|and|or)\s+more.*$/i, '')
    .trim()
}

function cleanIngredient(raw) {
  let text = (raw || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  text = stripTrailingNotes(text)
  text = pickSegments(text)
  text = stripTrailingNotes(text)
  return text.replace(/\s+/g, ' ').trim()
}

const F_TO_VES = new Set([
  'calf',
  'elf',
  'half',
  'hoof',
  'knife',
  'leaf',
  'life',
  'loaf',
  'scarf',
  'self',
  'sheaf',
  'shelf',
  'thief',
  'wharf',
  'wife',
  'wolf',
])

function singularForms(word) {
  const forms = new Set([word])
  const lower = word.toLowerCase()
  if (!lower) return forms

  if (lower.endsWith('ies') && lower.length > 4) {
    forms.add(word.slice(0, -3) + 'y')
  } else if (lower.endsWith('oes') && lower.length > 4) {
    forms.add(word.slice(0, -2))
  } else if (lower.endsWith('ves') && lower.length > 4) {
    const stem = word.slice(0, -3)
    let foundF = false
    for (const ending of ['f', 'fe']) {
      if (F_TO_VES.has((stem + ending).toLowerCase())) {
        forms.add(stem + ending)
        foundF = true
      }
    }
    if (!foundF) forms.add(word.slice(0, -1))
  } else if (/(?:ses|xes|zes|ches|shes)$/.test(lower)) {
    forms.add(word.slice(0, -2))
  } else if (
    lower.endsWith('s') &&
    !lower.endsWith('ss') &&
    !lower.endsWith('us') &&
    !lower.endsWith('is')
  ) {
    forms.add(word.slice(0, -1))
  }
  return forms
}

function pluralize(word) {
  const lower = word.toLowerCase()
  if (lower.endsWith('y') && !/[aeiou]y$/.test(lower)) {
    return word.slice(0, -1) + 'ies'
  }
  if (/(?:s|x|z|ch|sh)$/.test(lower)) {
    return word + 'es'
  }
  return word + 's'
}

function withPluralForms(word) {
  const lower = word.toLowerCase()
  const looksPlural =
    lower.endsWith('s') &&
    !lower.endsWith('ss') &&
    !lower.endsWith('us') &&
    !lower.endsWith('is')

  if (looksPlural) return singularForms(word)

  const forms = new Set([word])
  forms.add(pluralize(word))
  return forms
}

function addWordForms(phrase, output) {
  const words = phrase.split(/\s+/).filter(Boolean)
  if (!words.length) return
  const heads = withPluralForms(words[words.length - 1])
  for (const head of heads) {
    output.add([...words.slice(0, -1), head].join(' '))
  }
}

function addHeadAlias(phrase, output) {
  const words = phrase.split(/\s+/).filter(Boolean)
  if (words.length < 2) return
  const head = words[words.length - 1].toLowerCase()
  if (!HEAD_FORMS.has(head)) return
  const first = words[0]
  if (first.length < 3 || isDescriptor(first)) return
  if (PLURAL_FIRST_FORMS.has(head)) {
    for (const form of withPluralForms(first)) output.add(form)
  } else {
    output.add(first)
  }
}

function addLooseHeadAliases(phrase, output) {
  const words = phrase.split(/\s+/).filter(Boolean)
  if (words.length < 2) return
  for (const word of [words[0], words[words.length - 1]]) {
    const clean = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    if (clean.length < 3) continue
    if (isDescriptor(clean) || isMeasureToken(clean)) continue
    if (CONNECTORS.has(clean.toLowerCase())) continue
    if (NON_INGREDIENT_WORDS.has(clean.toLowerCase())) continue
    for (const form of withPluralForms(clean)) output.add(form)
  }
}

function aliasesFor(ingredient) {
  const output = new Set()
  const cleaned = cleanIngredient(ingredient)
  if (!cleaned) return output

  if (/^half[\s-]+and[\s-]+half$/i.test(cleaned)) {
    output.add('half and half')
    output.add('half-and-half')
    return output
  }

  const base = stripLeadingMeasures(cleaned)
  if (!base) return output

  const alternatives = base
    .split(/\s+(?:and|or|&)\s+/i)
    .map((part) => part.trim())
    .filter(Boolean)

  for (const alternative of alternatives) {
    let name = stripLeadingMeasures(
      alternative.replace(/^(?:and|or|&)\s+/i, ''),
    )
    if (!name) continue

    const variants = new Set([name])
    while (true) {
      const tokens = name.split(/\s+/).filter(Boolean)
      if (tokens.length < 2 || !isDescriptor(tokens[0])) break
      name = tokens.slice(1).join(' ')
      variants.add(name)
    }

    for (const variant of variants) {
      const words = variant.split(/\s+/).filter(Boolean)
      if (!words.some((word) => !isDescriptor(word) && !isMeasureToken(word))) {
        continue
      }
      if (words.every((word) => NON_INGREDIENT_WORDS.has(bareToken(word)))) {
        continue
      }
      addWordForms(variant, output)
      addHeadAlias(variant, output)
      addLooseHeadAliases(variant, output)
    }
  }

  return output
}

function normalizeMatchText(value) {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2010-\u2015]/g, '-')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

// Same character folding as normalizeMatchText, but without collapsing
// whitespace so match offsets still line up with the original text.
function normalizeForIndex(value) {
  return value
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2010-\u2015]/g, '-')
    .toLowerCase()
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function createIngredientMatcher(ingredients = []) {
  const aliasToIndex = new Map()
  ingredients.forEach((ingredient, index) => {
    for (const alias of aliasesFor(ingredient)) {
      const key = normalizeMatchText(alias)
      if (key.length < 3) continue
      if (!aliasToIndex.has(key)) aliasToIndex.set(key, index)
    }
  })

  const phrases = [...aliasToIndex.keys()].sort(
    (left, right) => right.length - left.length,
  )
  if (!phrases.length) return null

  return {
    aliasToIndex,
    pattern: new RegExp(
      `(?<![\\p{L}\\p{N}])(?:${phrases.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`,
      'giu',
    ),
  }
}

export function markIngredientsInStep(text, matcher) {
  if (!matcher || !text) return [{ text: text || '' }]
  const haystack = normalizeForIndex(text)
  const segments = []
  let cursor = 0
  for (const match of haystack.matchAll(matcher.pattern)) {
    const start = match.index ?? 0
    const end = start + match[0].length
    const ingredientIndex = matcher.aliasToIndex.get(
      normalizeMatchText(match[0]),
    )
    if (ingredientIndex === undefined) continue
    if (start > cursor) segments.push({ text: text.slice(cursor, start) })
    segments.push({
      text: text.slice(start, end),
      ingredientIndex,
    })
    cursor = end
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) })
  return segments.length ? segments : [{ text }]
}
