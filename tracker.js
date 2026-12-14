'use strict'

// Номер раздела берём из каталога, поскольку у части записей он не совпадает с префиксом ID.
const categories = [
  ['Все достижения', 'all'],
  ['Путь героя', 'book'],
  ['Мироустройство', 'compass'],
  ['Воспоминания и интерлюдии', 'feather'],
  ['Драматический конфликт', 'swords'],
  ['Истории персонажей', 'users']
]
const tiers = { 5: 'Бронза', 10: 'Серебро', 20: 'Золото' }
const achievements = catalog.flatMap(({category, section, items}, group) =>
  items.map(([id, reward, art, hidden, title, condition, english, target, aliases]) => ({
    id, reward, art, hidden, title, condition, english, target, aliases, category, section, group
  }))
)
const byId = new Map(achievements.map(a => [a.id, a]))
const storageKey = 'silver-palace.tracker.v1'
const initialData = () => ({
  format: storageKey,
  completed: {},
  progress: {},
  favorites: [],
  notes: {},
  settings: { view: 'list', english: false, spoilers: false }
})

function parseData(text) {
  const d = JSON.parse(text)
  const progress = d?.progress === undefined ? {} : d.progress
  const isMap = v => v && typeof v === 'object' && !Array.isArray(v)
  const validKey = id => byId.has(Number(id)) && String(Number(id)) === id
  if (d?.format !== storageKey || !isMap(d.completed) || !isMap(d.notes) || !isMap(progress) ||
      Object.entries(progress).some(([id, value]) => !validKey(id) ||
        !Number.isInteger(value) || value <= 0 || !(value < byId.get(+id).target)) ||
      !Array.isArray(d.favorites) || d.favorites.some(id => !byId.has(id)) ||
      Object.entries(d.completed).some(([id, t]) =>
        !validKey(id) || !Number.isSafeInteger(t) || t <= 0 || t > 8640000000000000) ||
      Object.entries(d.notes).some(([id, note]) =>
        !validKey(id) || typeof note !== 'string' || note.length > 1000)) {
    throw new Error('Некорректный файл прогресса Silver Palace')
  }
  return {
    format: storageKey,
    completed: d.completed,
    progress,
    favorites: [...new Set(d.favorites)],
    notes: d.notes,
    settings: {
      view: d.settings?.view === 'grid' ? 'grid' : 'list',
      english: d.settings?.english === true,
      spoilers: d.settings?.spoilers === true
    }
  }
}

function recordProgress(data, item, value) {
  if (!item.target || !Number.isInteger(value)) return
  if (value >= item.target) {
    data.completed[item.id] ||= Date.now()
    return
  }
  delete data.completed[item.id]
  if (value > 0) data.progress[item.id] = value
  else delete data.progress[item.id]
}

function calculate(items, completed) {
  const totals = { total: items.length, count: 0, earned: 0, available: 0 }
  for (const item of items) {
    totals.available += item.reward
    if (completed[item.id]) {
      totals.count++
      totals.earned += item.reward
    }
  }
  return totals
}

function normalize(str) {
  return str.toLowerCase().replaceAll('ё', 'е').replace(/(\d)\s+(?=\d)/g, '$1')
    .replace(/[^a-zа-я0-9é]+/gu, ' ').trim()
}

function getResults(pool, filters, data) {
  const {category, status, rewards = [], query = '', sort} = filters
  const words = normalize(query).split(' ')
  const items = pool.filter(a => {
    if (category && a.category !== category) return false
    if (rewards.length && !rewards.includes(a.reward)) return false
    if (status === 'done' && !data.completed[a.id]) return false
    if (status === 'todo' && data.completed[a.id]) return false
    if (status === 'started' && (!data.progress[a.id] || data.completed[a.id])) return false
    if (status === 'secret' && !a.hidden) return false
    if (status === 'notes' && !data.notes[a.id]?.trim()) return false
    if (!query) return true
    const haystack = normalize([a.title, a.english, a.aliases, a.condition, a.section,
      categories[a.category][0], data.notes[a.id], a.id].join(' '))
    return words.every(w => haystack.includes(w))
  })
  const comparator = {
    abc: (a, b) => data.settings.english
      ? a.english.localeCompare(b.english, 'en') : a.title.localeCompare(b.title, 'ru'),
    reward: (a, b) => b.reward - a.reward,
    recent: (a, b) => (data.completed[b.id] || 0) - (data.completed[a.id] || 0)
  }[sort]
  return comparator ? items.sort(comparator) : items
}
