'use strict'

const $ = selector => document.querySelector(selector)
const $$ = selector => document.querySelectorAll(selector)
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`
const crystal = '<img src="assets/crystal.svg" alt="" width="21" height="23">'
const num = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f')
const date = t => new Date(t).toLocaleDateString('ru-RU', {day:'numeric', month:'long', year:'numeric'})
const russianCatalog = 'https://silverpalace.life/ru/database/achievements/'
const percentage = (n, total) => (total ? +(n * 100 / total).toFixed(1) : 0).toLocaleString('ru-RU') + '%'
const title = a => data.settings.english ? a.english : a.title
const stat = (n, max) => `<b>${num(n)}</b><span>/</span>${num(max)}`
const art = a => `<span aria-hidden="true" class="art"><span style="--x:${a.art % 4 * 100/3}%;--y:${Math.floor(a.art / 4) * 100/3}%"></span></span>`
const heading = text => `<h2 class="heading">${text}<span class="rule"></span></h2>`
const modal = $('#modal')
const defaults = () => ({category: 0, rewards: [], status: 'any', sort: 'default', query: ''})
const statusOptions = {any: 'Все статусы', todo: 'Не выполнены', started: 'В процессе', done: 'Выполнены', secret: 'Скрытые', notes: 'С заметками'}
const sortOptions = {default: 'По умолчанию', abc: 'По алфавиту', reward: 'По награде', recent: 'По дате выполнения'}
const collapsed = new Set()
const revealed = new Set()
let data = initialData()
let filters = defaults()
let page
let noticeTimer
let candidate
let undo
let storageError = false

try {
  const local = localStorage.getItem(storageKey)
  if (local) data = parseData(local)
} catch {
  storageError = true
  $('#storage-warning').hidden = false
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(data))
    storageError = false
  } catch {
    storageError = true
  }
  $('#storage-warning').hidden = !storageError
}

function notify(text, undoAction) {
  const toast = $('#toast')
  clearTimeout(noticeTimer)
  toast.textContent = text
  undo = undoAction
  if (undo) toast.insertAdjacentHTML('beforeend', '<button class="link" data-action="undo">Отменить</button>')
  toast.hidden = false
  noticeTimer = setTimeout(clearNotice, 3700)
}

function clearNotice() {
  $('#toast').hidden = true
  undo = null
}

function currentPool() {
  return page === 'favorites' ? achievements.filter(a => data.favorites.includes(a.id)) : achievements
}

function updateHeader() {
  const {count,total,earned,available} = calculate(achievements, data.completed)
  $('#achieved').innerHTML = stat(count, total)
  $('#earned').innerHTML = stat(earned, available)
  $('.meter').setAttribute('aria-valuenow', count)
  $('.meter').setAttribute('aria-valuemax', total)
  $('#fill').style.width = `${100*count/total}%`
  $('#percent').textContent = percentage(count,total)
}

function filterPanel(pool) {
  const categoryRows = categories.map(([name, glyph], id) => {
    const {count, total} = calculate(id ? pool.filter(a => a.category === id) : pool, data.completed)
    return `<button class="category" aria-pressed="${filters.category === id}" data-category="${id}">
      ${icon(glyph)}<span>${name}</span><small>${count}<i>/</i>${total}</small>
    </button>`
  }).join('')
  const tierRows = Object.entries(tiers).map(([v, name]) => {
    const selected = filters.rewards.includes(+v)
    const n = pool.filter(a => (!filters.category || a.category === filters.category) && a.reward === +v).length
    return `<button class="tier" aria-pressed="${selected}" data-tier="${v}">
      <span class="box">${selected ? icon('check') : ''}</span><i class="medal rank-${v}"></i>${name}<small>${n}</small>
    </button>`
  }).join('')
  return `${heading('Категории')}<div class="categories">${categoryRows}</div>
    ${heading('Редкость')}<div class="tiers">${tierRows}</div>`
}

function dropdown(kind, glyph, options, label) {
  const current = filters[kind]
  const dropdown = $('#' + kind)
  const isDefault = current === defaults()[kind]
  dropdown.innerHTML = `<button class="control ${isDefault ? '' : 'selected'}" aria-expanded="false"
    aria-label="${label} — ${options[current]}" data-menu="${kind}" title="${options[current]}">
    ${icon(glyph)}<span>${options[current]}</span>${icon('chevron')}</button>
    <div class="menu" hidden>${Object.entries(options).map(([value, name]) =>
      `<button data-option="${value}" aria-pressed="${value === current}">${name}${current === value ? icon('check') : ''}</button>`
    ).join('')}</div>`
}

function renderToolbar() {
  dropdown('status', 'filter', statusOptions, 'Статус')
  dropdown('sort', 'sort', sortOptions, 'Сортировка')
  $$('[data-view]').forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.view === data.settings.view))
  $('.mobile-filter').classList.toggle('selected', !!(filters.category || filters.rewards.length))
  $('#query').value = filters.query
}

function toggleButtons(a) {
  const done = !!data.completed[a.id]
  const favorite = data.favorites.includes(a.id)
  const markTitle = done ? 'Снять отметку' : 'Отметить выполненным'
  const favTitle = favorite ? 'Убрать из избранного' : 'В избранное'
  return `<button class="plain bookmark" data-favorite="${a.id}" aria-pressed="${favorite}"
      title="${favTitle}" aria-label="${favTitle} — ${a.title}">${icon('bookmark')}</button>
    <button class="plain complete" data-complete="${a.id}" aria-pressed="${done}"
      title="${markTitle}" aria-label="${markTitle} — ${a.title}"><span>${icon('check')}</span></button>`
}

function concealed(a) {
  return a.hidden && data.settings.spoilers && !data.completed[a.id] && !revealed.has(a.id)
}

function card(a) {
  const done = !!data.completed[a.id]
  const secret = concealed(a)
  const partial = !done && !secret && data.progress[a.id]
  const hasNote = data.notes[a.id]?.trim()
  return `<article class="card ${done ? 'done' : ''}">
    <button class="info" data-${secret ? 'reveal' : 'details'}="${a.id}">
      ${art(a)}
      <span class="text">
        <span class="name">${title(a)}${hasNote ? icon('note') : ''}</span>
        <span class="condition">${secret ? icon('eye-off') + 'Показать скрытое условие' : a.condition}</span>
        ${partial ? `<span class="partial"><span class="track"><span style="width:${100 * partial / a.target}%"></span></span>${num(partial)} / ${num(a.target)}</span>` : ''}
      </span>
    </button>
    <div class="actions">
      <span class="reward" title="${tiers[a.reward]} · Кристаллы реактора">${crystal}${a.reward}</span>
      ${toggleButtons(a)}
    </div>
  </article>`
}

function renderItems(pool = currentPool()) {
  const items = getResults(pool, filters, data)
  const isFiltered = filters.category || filters.rewards.length || filters.status !== 'any' || filters.query
  $('#clear').hidden = !filters.query
  $('kbd').hidden = !!filters.query
  const filterName = filters.category ? categories[filters.category][0] : 'Найдено'
  $('#context').innerHTML = isFiltered
    ? `<div class="match"><span>${filterName} · ${items.length}</span><button class="link" data-action="resetFilters">${icon('clear')} Сбросить фильтры</button></div>` : ''
  const target = $('#items')
  target.className = data.settings.view
  if (!items.length) {
    target.innerHTML = !pool.length
      ? `<div class="empty">${icon('bookmark')}<h2>В избранном пока пусто</h2>
        <p>Нажмите на закладку рядом с достижением, чтобы добавить его сюда.</p>
        <a class="button" href="#achievements">К достижениям</a></div>`
      : `<div class="empty">${icon('search')}<h2>Ничего не найдено</h2>
        <p>Попробуйте другое название или измените фильтры.</p>
        <button class="button" data-action="resetFilters">Сбросить фильтры</button></div>`
    return
  }
  if (filters.sort !== 'default') {
    target.innerHTML = `<div class="cards ungrouped">${items.map(card).join('')}</div>`
    return
  }
  const groups = new Map()
  for (const a of items) {
    if (!groups.has(a.group)) groups.set(a.group, [])
    groups.get(a.group).push(a)
  }
  target.innerHTML = [...groups].map(([key, rows]) => {
    const {count, total} = calculate(rows, data.completed)
    const closed = collapsed.has(key)
    return `<section class="section">
      <h2><button class="section-heading" data-section="${key}" aria-expanded="${!closed}">
        <span>${catalog[key].section}</span><span class="rule"></span>
        <small>${count} / ${total}</small>${icon('chevron')}
      </button></h2>
      <div class="cards" ${closed ? 'hidden' : ''}>${rows.map(card).join('')}</div>
    </section>`
  }).join('')
}

function renderStats() {
  function row(name, items, attr) {
    const {count,total} = calculate(items, data.completed)
    return `<button class="stat-row" ${attr}>
      <span>${name}</span><small>${count} / ${total}</small>
      <span class="track"><span style="width:${100*count/total}%"></span></span>
    </button>`
  }
  const recent = getResults(achievements, {...defaults(), status: 'done', sort: 'recent'}, data).slice(0, 5)
  $('#stats').innerHTML = `<div class="stats-grid">
    <div>${heading('По категориям')}${categories.slice(1).map(([name, glyph], i) =>
      row(icon(glyph) + name, achievements.filter(a => a.category === i+1), `data-goto-category="${i+1}"`)
    ).join('')}</div>
    <div>${heading('По редкости')}${Object.entries(tiers).map(([reward, name]) =>
      row(`<i class="medal rank-${reward}"></i>${name}`, achievements.filter(a => a.reward === +reward), `data-goto-tier="${reward}"`)
    ).join('')}</div></div>
    ${heading('Последние достижения')}
    <div class="cards">${recent.length ? recent.map(card).join('') :
      '<p class="muted">Здесь появятся последние пять выполненных достижений.</p>'}</div>`
}

function render() {
  const active = document.activeElement
  const restore = ['complete','favorite','category','tier','section','reveal'].find(attr => active?.dataset[attr])
  updateHeader()
  if (page === 'stats') renderStats()
  else {
    const pool = currentPool()
    $('#filters').innerHTML = filterPanel(pool)
    renderToolbar()
    renderItems(pool)
  }
  if (restore && !modal.open) {
    const attr = restore === 'reveal' ? 'details' : restore
    $(`${page === 'stats' ? '#stats' : '#workspace'} [data-${attr}="${active.dataset[restore]}"]`)?.focus({preventScroll:true})
  }
}

function navigate(init = defaults()) {
  page = ['favorites', 'stats'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'achievements'
  modal.close()
  filters = init
  collapsed.clear()
  $('h1').textContent = {achievements:'Трекер достижений', favorites:'Избранное', stats:'Статистика'}[page]
  $$('nav a').forEach(a => a.hash === '#' + page ? a.setAttribute('aria-current','page') : a.removeAttribute('aria-current'))
  $('#workspace').hidden = page === 'stats'
  $('#stats').hidden = page !== 'stats'
  render()
  window.scrollTo(0,0)
}

function openModal(name, content, type = '') {
  clearNotice()
  modal.className = type
  modal.innerHTML = `<div class="dialog-header">
    <h2 id="modal-title">${name}</h2><button class="plain" data-action="close" aria-label="Закрыть">${icon('close')}</button>
  </div>${content}`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}

function detailActions(a) {
  const done = data.completed[a.id]
  const status = done ? 'Выполнено ' + date(done) : data.progress[a.id] ? 'В процессе' : 'Не выполнено'
  return `<span>${status}</span>${toggleButtons(a)}`
}

function progressValue(a) {
  return data.completed[a.id] ? a.target : data.progress[a.id] || 0
}

function counter(a) {
  if (!a.target) return ''
  return `<div class="counter">
    <label for="amount">Прогресс</label>
    <div class="stepper">
      <button class="plain" data-step="-1" aria-label="Уменьшить на 1">−</button>
      <input id="amount" inputmode="numeric" data-id="${a.id}" value="${progressValue(a)}" autocomplete="off">
      <span>/ ${num(a.target)}</span>
      <button class="plain" data-step="1" aria-label="Увеличить на 1">+</button>
    </div>
  </div>`
}

function changeProgress(step) {
  const input = $('#amount')
  const a = byId.get(+input.dataset.id)
  const entered = input.value.replace(/\s/g, '')
  if (!/^\d*$/.test(entered)) {
    input.value = progressValue(a)
    return
  }
  const value = Math.max(0, Math.min(Number(entered) + step, a.target))
  if (step || entered) input.value = value
  recordProgress(data, a, value)
  save()
  $('.detail-actions').innerHTML = detailActions(a)
  updateHeader()
}

function showDetails(a) {
  openModal(title(a), `<div class="detail">${art(a)}
    <div><p>${data.settings.english ? a.title : a.english}</p>
    <span>${categories[a.category][0]} · ${a.section}</span></div></div>
    <div class="detail-reward"><i class="medal rank-${a.reward}"></i>${tiers[a.reward]}${a.hidden ? ' · Скрытое' : ''}<span class="reward">${crystal}${a.reward}</span></div>
    <p class="task">${a.condition}<br>
      <a class="link" href="${russianCatalog}#achievement-${a.id}" target="_blank" rel="noopener noreferrer">Полное описание в базе ↗</a>
    </p>
    ${counter(a)}
    <label class="note">Заметка<textarea id="note" data-id="${a.id}" rows="3" maxlength="1000" placeholder="Например, где продолжить поиски"></textarea></label>
    <div class="detail-actions">${detailActions(a)}</div>`)
  $('#note').value = data.notes[a.id] || ''
}

function showSettings() {
  const toggle = (setting, text) => `<label class="switch">${text}
    <input type="checkbox" data-setting="${setting}" ${data.settings[setting] ? 'checked' : ''}>
  </label>`
  openModal('Настройки', `
    ${toggle('english','Названия на английском')}
    ${toggle('spoilers','Скрывать секретные условия')}
    <div class="settings-data"><h3>Сохранение прогресса</h3>
      <p class="muted">${storageError ? 'Хранилище недоступно. Скачайте файл перед закрытием.' :
        'Прогресс сохраняется в этом браузере. Для переноса на другое устройство используйте файл JSON.'}</p>
      <div class="button-row">
        <button class="button" data-action="export">${icon('download')} Экспорт</button>
        <button class="button" data-action="import">${icon('upload')} Импорт</button>
      </div>
    </div>
    <div class="button-row">
      <button class="link" data-action="info">О трекере</button>
      <button class="link danger" data-action="reset">Сбросить прогресс</button>
    </div>`)
}

function showInfo() {
  openModal('О трекере', `<div class="about">
    <p>Неофициальный трекер для Silver Palace. Отмечайте достижения вручную кружком справа. Закладка добавляет в избранное. Нажмите на название, чтобы записать заметку.</p>
    <p>В каталоге 265 достижений версии 1.0. Награды за отмеченные достижения суммируются автоматически. Связи с игровым аккаунтом нет.</p>
    <p>Русские названия взяты из <a class="link" href="${russianCatalog}" target="_blank" rel="noopener noreferrer">каталога Silver Palace Fan Site</a>. По данным сайта, они извлечены из клиента 1.0.0.20. Условия сокращены для трекера. Награды и скрытые достижения сверены с <a class="link" href="https://silverpalacewikivietnam.com/en/achievements" target="_blank" rel="noopener noreferrer">Silver Palace Wiki Vietnam</a>.</p>
    <p>Поиск также находит достижения по прежним русским и английским названиям.</p>
    <button class="button" data-action="settings">${icon('settings')} Настройки</button></div>`)
}

function exportData() {
  const blob = new Blob([JSON.stringify(data,null,2)], {type:'application/json'})
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `silver-palace-${new Date().toISOString().slice(0,10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

function confirmData(reset) {
  const counts = d => `${Object.keys(d.completed).length} выполнено, в процессе ${Object.keys(d.progress).filter(id => !d.completed[id]).length}, в избранном ${d.favorites.length}, заметок ${Object.keys(d.notes).length}`
  openModal(reset ? 'Сбросить прогресс?' : 'Заменить прогресс?', `
    <p>Сейчас у вас ${counts(data)}.</p>
    <p>${reset ? 'Все отметки, счётчики и заметки будут удалены.' : 'В файле ' + counts(candidate) + '. Данные из файла заменят текущие.'}</p>
    <p><button class="link" data-action="export">Скачать текущий прогресс</button></p>
    <div class="button-row">
      <button class="button" data-action="settings">Отмена</button>
      <button class="button ${reset ? 'danger' : 'primary'}" data-action="${reset ? 'clearAll' : 'replace'}">${reset ? 'Сбросить' : 'Заменить'}</button>
    </div>`)
}

$('#upload').addEventListener('change', async e => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    if (file.size > 2000000) throw new Error()
    candidate = parseData(await file.text())
    confirmData(false)
  } catch {
    openModal('Ошибка импорта', '<p>Выберите файл JSON, экспортированный из этого трекера. Текущий прогресс сохранён.</p><button class="button" data-action="import">Выбрать другой файл</button>')
  }
})

function updateItem(id, kind) {
  const item = byId.get(id)
  const previous = data.completed[id]
  const favorite = data.favorites.includes(id)
  function setFavorite(add) {
    data.favorites = data.favorites.filter(v => v !== id)
    if (add) data.favorites.push(id)
  }
  if (kind === 'complete') {
    if (previous) delete data.completed[id]
    else data.completed[id] = Date.now()
  } else setFavorite(!favorite)
  save()
  render()
  if (modal.open) {
    if (concealed(item)) modal.close()
    else showDetails(item)
    return
  }
  const msg = kind === 'complete'
    ? previous ? 'Отметка снята' : `Выполнено · +${item.reward} кристаллов`
    : favorite ? 'Убрано из избранного' : 'Добавлено в избранное'
  notify(msg, () => {
    if (kind === 'complete') {
      if (previous) data.completed[id] = previous
      else delete data.completed[id]
    } else setFavorite(favorite)
    save()
    render()
  })
}

function closeMenus() {
  $$('.menu:not([hidden])').forEach(menu => {
    menu.hidden = true
    menu.previousElementSibling.setAttribute('aria-expanded','false')
  })
}

function goToResults() {
  const workspace = $('#workspace')
  if (workspace.getBoundingClientRect().top < 0) workspace.scrollIntoView()
}

function resetFilters() {
  filters = defaults()
  collapsed.clear()
  render()
  goToResults()
}

function mobileFilters() {
  openModal('Фильтры', filterPanel(currentPool()) + `
    <div class="button-row"><button class="link" data-action="resetFilters">Сбросить фильтры</button>
    <button class="button primary" data-action="close">Показать (${getResults(currentPool(),filters,data).length})</button></div>`, 'mobile-filters')
}

function replaceProgress(clear) {
  data = {...(clear ? initialData() : candidate), settings: data.settings}
  candidate = null
  save()
  modal.close()
  revealed.clear()
  resetFilters()
  notify(clear ? 'Прогресс сброшен' : 'Прогресс загружен')
}

const actions = {
  undo() { undo?.(); clearNotice() },
  settings: showSettings,
  info: showInfo,
  export: exportData,
  import: () => $('#upload').click(),
  reset: () => confirmData(true),
  clearAll: () => replaceProgress(true),
  replace: () => replaceProgress(false),
  filters: mobileFilters,
  resetFilters() {
    resetFilters()
    if (modal.open) mobileFilters()
  },
  close: () => modal.close()
}

document.addEventListener('click', event => {
  const btn = event.target.closest('button')
  if (!event.target.closest('.dropdown')) closeMenus()
  if (event.target.closest('nav a,.brand')?.hash === '#' + page) navigate()
  if (event.target === modal) {
    const r = modal.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) modal.close()
  }
  if (!btn) return
  const d = btn.dataset
  if (d.step) return changeProgress(+d.step)
  if (d.action) return actions[d.action]()
  if (d.complete || d.favorite) return updateItem(+(d.complete || d.favorite), d.complete ? 'complete' : 'favorite')
  if (d.details) return showDetails(byId.get(+d.details))
  if (d.reveal) {
    revealed.add(+d.reveal)
    return render()
  }
  if (d.gotoCategory || d.gotoTier) {
    const init = defaults()
    if (d.gotoCategory) init.category = +d.gotoCategory
    else init.rewards = [+d.gotoTier]
    history.pushState(null,'','#achievements')
    return navigate(init)
  }
  if (d.menu) {
    const menu = btn.nextElementSibling
    const wasOpen = !menu.hidden
    closeMenus()
    if (!wasOpen) {
      btn.setAttribute('aria-expanded','true')
      menu.hidden = false
    }
    return
  }
  if (d.option) {
    const key = btn.parentNode.parentNode.id
    filters[key] = d.option
    collapsed.clear()
    render()
    goToResults()
    $('#' + key + ' .control').focus({preventScroll:true})
    return
  }
  if (d.view) {
    data.settings.view = d.view
    save()
    return render()
  }
  if (d.section) {
    const key = +d.section
    if (collapsed.has(key)) collapsed.delete(key)
    else collapsed.add(key)
    btn.setAttribute('aria-expanded',!collapsed.has(key))
    btn.closest('.section').querySelector('.cards').hidden = collapsed.has(key)
    return
  }
  if (d.category || d.tier) {
    if (d.category) filters.category = +d.category
    if (d.tier) {
      const n = +d.tier
      filters.rewards = filters.rewards.includes(n)
        ? filters.rewards.filter(v => v !== n) : [...filters.rewards,n]
    }
    collapsed.clear()
    render()
    if (modal.open) mobileFilters()
    goToResults()
  }
})

document.addEventListener('input', e => {
  const el = e.target
  if (el.id === 'amount') changeProgress(0)
  if (el.id === 'query') {
    filters.query = el.value
    collapsed.clear()
    renderItems()
    goToResults()
  }
  if (el.id === 'note') {
    if (el.value.trim()) data.notes[el.dataset.id] = el.value
    else delete data.notes[el.dataset.id]
    save()
  }
  if (el.dataset.setting) {
    data.settings[el.dataset.setting] = el.checked
    revealed.clear()
    save()
    render()
  }
})

modal.addEventListener('focusin', e => {
  if (e.target.id === 'amount') e.target.select()
})
modal.addEventListener('focusout', e => {
  if (e.target.id === 'amount' && !e.target.value) e.target.value = 0
})

$('#clear').onclick = () => {
  filters.query = $('#query').value = ''
  collapsed.clear()
  renderItems()
  goToResults()
  $('#query').focus()
}
document.addEventListener('keydown', e => {
  if (modal.open) return
  if (e.key === '/' && e.target.tagName !== 'INPUT' && page !== 'stats' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    $('#query').focus()
  }
  if (e.key === 'Escape') {
    $('.menu:not([hidden])')?.previousElementSibling.focus()
    closeMenus()
  }
})
document.addEventListener('focusin', e => {
  if (!e.target.closest('.dropdown')) closeMenus()
})
modal.addEventListener('close', () => {
  if ($('#note')) render()
  modal.replaceChildren()
})
window.addEventListener('hashchange', () => navigate())
window.addEventListener('storage', e => {
  if (e.key !== storageKey || storageError) return
  if (e.newValue) {
    data = parseData(e.newValue)
    clearNotice()
    if (modal.open) modal.close()
    render()
  }
})
navigate()
