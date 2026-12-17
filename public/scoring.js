export function validateMethod(criteria, scale) {
  if (![5, 10].includes(scale) || !Array.isArray(criteria) || criteria.length < 1 || criteria.length > 10) {
    throw new Error('Elige una escala y define entre uno y diez criterios.');
  }
  const names = new Set();
  for (const criterion of criteria) {
    const name = criterion.name.trim().toLocaleLowerCase('es');
    if (!name || name.length > 80 || names.has(name) || !Number.isInteger(criterion.weight) || criterion.weight < 1 || criterion.weight > 1000) {
      throw new Error('Usa nombres de criterio distintos y pesos enteros de 1 a 1000.');
    }
    names.add(name);
  }
}

export function numerator(criteria, ratings, scale) {
  validateMethod(criteria, scale);
  if (!Array.isArray(ratings) || ratings.length !== criteria.length ||
    ratings.some(rating => !Number.isInteger(rating) || rating < 1 || rating > scale)) {
    throw new Error('Puntúa todos los criterios dentro de la escala.');
  }
  return criteria.reduce((sum, criterion, index) => sum + criterion.weight * ratings[index], 0);
}

export function score(criteria, ratings, scale) {
  return numerator(criteria, ratings, scale) / criteria.reduce((sum, criterion) => sum + criterion.weight, 0);
}

export function ordered(criteria, entries, scale) {
  const values = entries.map((entry, index) => ({ entry, index, weighted: numerator(criteria, entry.ratings, scale) }));
  values.sort((a, b) => b.weighted - a.weighted ||
    String(a.entry.firstPublished ?? '').localeCompare(String(b.entry.firstPublished ?? '')) || a.index - b.index);
  let position = 0;
  let previous;
  return values.map(({ entry, weighted }, index) => {
    if (weighted !== previous) position = index + 1;
    previous = weighted;
    return { ...entry, position, score: weighted / criteria.reduce((sum, criterion) => sum + criterion.weight, 0) };
  });
}
