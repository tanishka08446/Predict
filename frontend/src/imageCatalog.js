import catalog from './data/imageCatalog.json'

export function resolveImage(name = '', category = '') {
  const lower = name.toLowerCase()
  const keyword = Object.entries(catalog.keywords).find(([key]) => lower.includes(key))
  const match = keyword || Object.entries(catalog.categories).find(([pattern]) => new RegExp(pattern, 'i').test(category + ' ' + name))
  const photo = match?.[1] || catalog.default
  return `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=900&q=85`
}
