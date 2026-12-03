import { errorText, media, setActivity, setTokenGetter, setUnauthorized } from './api'
import { clearToken, getRole, getToken, login, taxPercent, timeZone, type Role } from './auth'
import { createItem, loadItems, removeItem, shrinkPhoto, updatePrice, type Item } from './items'
import { money, parseRupees, quote } from './money'
import {
  createOrder,
  loadOrders,
  payOrder,
  removeOrder,
  type Order,
  type OrderFilter,
} from './orders'
import { barChart, loadDay, loadMonth, type DayReport, type MonthReport } from './reports'

type Screen = 'login' | 'new' | 'orders' | 'menu' | 'bills' | 'sales'

const app = document.querySelector<HTMLElement>('#app')!
const loading = document.querySelector<HTMLElement>('#loading')!
const loadingBar = document.querySelector<HTMLElement>('#loading-bar')!
const flash = document.querySelector<HTMLElement>('#flash')!
const modal = document.querySelector<HTMLElement>('#modal')!
const modalText = document.querySelector<HTMLElement>('#modal-text')!
const modalYes = document.querySelector<HTMLButtonElement>('#modal-yes')!
const modalNo = document.querySelector<HTMLButtonElement>('#modal-no')!

const state = {
  screen: 'login' as Screen,
  role: 'admin' as Role,
  pin: '',
  busy: false,
  shake: false,
  error: '',
  name: '',
  note: '',
  extra: '',
  cart: new Map<string, number>(),
  items: [] as Item[],
  orders: [] as Order[],
  filter: 'open' as OrderFilter,
  openCount: 0,
  itemName: '',
  itemPrice: '',
  photoFile: null as File | null,
  photoUrl: '',
  invoice: null as Order | null,
  salesMode: 'day' as 'day' | 'month',
  salesDate: '',
  salesMonth: '',
  dayReport: null as DayReport | null,
  monthReport: null as MonthReport | null,
}

let lastHtml = ''
let pollTimer = 0
let onYes = (): void => {}

const iconNew = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 5h2v14h-2zM5 11h14v2H5z"/></svg>'
const iconList = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 7h16v2H4zm0 4h16v2H4zm0 4h16v2H4z"/></svg>'
const iconMenu = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z"/></svg>'
const iconBill = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 3h10v18l-2.2-1.4L12.6 21 10.4 19.6 8.2 21 6 19.6 3.8 21V7a4 4 0 0 1 3.2-4zm1.5 5h7v1.6h-7zm0 3.4h7v1.6h-7zm0 3.4h4.5V17H8.5z"/></svg>'
const iconSales = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 19h16v2H4zm1-3h3V9H5zm5 3h3V5h-3zm5 0h3v-7h-3z"/></svg>'
const iconBack = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'

setTokenGetter(getToken)

const HOLD = 420
let workShownAt = 0
let hideWork = 0
let showSoft = 0

setActivity((mode) => {
  window.clearTimeout(hideWork)
  window.clearTimeout(showSoft)
  if (mode === 'work') {
    if (loading.hidden) workShownAt = Date.now()
    loading.hidden = false
    loadingBar.hidden = true
    return
  }
  if (mode === 'soft') {
    if (loading.hidden) {
      showSoft = window.setTimeout(() => {
        loadingBar.hidden = false
      }, 180)
      return
    }
    const wait = Math.max(0, HOLD - (Date.now() - workShownAt))
    hideWork = window.setTimeout(() => {
      loading.hidden = true
      loadingBar.hidden = false
    }, wait)
    return
  }
  const wait = loading.hidden ? 0 : Math.max(0, HOLD - (Date.now() - workShownAt))
  hideWork = window.setTimeout(() => {
    loading.hidden = true
    loadingBar.hidden = true
  }, wait)
})
setUnauthorized(() => {
  clearToken()
  state.screen = 'login'
  state.pin = ''
  state.invoice = null
  state.error = 'Sign in again'
  paint()
})

function isAdmin(): boolean {
  return state.role === 'admin'
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (char) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] ?? char
  ))
}

function qtyOf(id: string): number {
  return state.cart.get(id) ?? 0
}

function cartCount(): number {
  let total = 0
  for (const qty of state.cart.values()) total += qty
  return total
}

function extraCents(): number | null {
  return parseRupees(state.extra)
}

function picked(): { name: string; price: number; qty: number }[] {
  const rows: { name: string; price: number; qty: number }[] = []
  for (const [id, qty] of state.cart) {
    const item = state.items.find((row) => row.id === id)
    if (item) rows.push({ name: item.name, price: item.price ?? 0, qty })
  }
  return rows
}

function canSave(): boolean {
  const extra = extraCents()
  const hasExtra = extra !== null && extra > 0
  return state.name.trim().length > 0
    && extra !== null
    && (state.note.trim().length > 0 || cartCount() > 0 || hasExtra)
    && !state.busy
}

function canSaveItem(): boolean {
  const price = parseRupees(state.itemPrice)
  return state.itemName.trim().length > 0 && price !== null && price > 0 && state.photoFile !== null && !state.busy
}

function summary(): string {
  return picked().map((item) => `${item.qty} ${item.name}`).join(' · ')
}

function ago(iso: string): string {
  const seconds = Math.max(0, Date.now() - new Date(iso).getTime()) / 1000
  if (seconds < 45) return 'Just now'
  if (seconds < 3600) {
    const minutes = Math.round(seconds / 60)
    return minutes === 1 ? '1 min' : `${minutes} min`
  }
  if (seconds < 86400) {
    const hours = Math.round(seconds / 3600)
    return hours === 1 ? '1 hr' : `${hours} hr`
  }
  const days = Math.round(seconds / 86400)
  return days === 1 ? '1 day' : `${days} days`
}

function todayParts(): { date: string; month: string } {
  const bag: Record<string, string> = {}
  for (const part of new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())) {
    bag[part.type] = part.value
  }
  const date = `${bag.year}-${bag.month}-${bag.day}`
  return { date, month: date.slice(0, 7) }
}

function stamp(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone(),
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso))
}

function paint(): void {
  const html = state.screen === 'login' ? loginHtml() : appHtml()
  if (html === lastHtml) return
  const active = document.activeElement
  let caret: { id: string; start: number; end: number } | null = null
  if ((active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) && active.id) {
    caret = { id: active.id, start: active.selectionStart ?? 0, end: active.selectionEnd ?? 0 }
  }
  const y = window.scrollY
  lastHtml = html
  app.innerHTML = html
  window.scrollTo(0, y)
  if (!caret) return
  const field = document.getElementById(caret.id)
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    field.focus()
    field.setSelectionRange(caret.start, caret.end)
  }
}

function loginHtml(): string {
  const dots = [0, 1, 2, 3].map((index) => (
    `<span class="dot${index < state.pin.length ? ' fill' : ''}"></span>`
  )).join('')
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back']
  const pad = keys.map((key) => {
    const label = key === 'clear' ? 'Clear' : key === 'back' ? iconBack : key
    const word = key === 'clear' ? ' word' : ''
    const name = key === 'back' ? ' aria-label="Delete"' : ''
    return `<button type="button" class="${word.trim()}" data-action="pin" data-key="${key}"${name} ${state.busy ? 'disabled' : ''}>${label}</button>`
  }).join('')
  return `
    <section class="login">
      <h1>Orders</h1>
      <p class="lead">Enter PIN</p>
      ${errorHtml()}
      <div class="dots${state.shake ? ' shake' : ''}" aria-hidden="true">${dots}</div>
      <div class="pad">${pad}</div>
    </section>`
}

function appHtml(): string {
  const tabs = isAdmin()
    ? `${tab('new', 'New', iconNew)}${tab('orders', 'Orders', iconList, true)}${tab('menu', 'Menu', iconMenu)}${tab('bills', 'Bills', iconBill)}${tab('sales', 'Sales', iconSales)}`
    : `${tab('new', 'New', iconNew)}${tab('orders', 'Orders', iconList, true)}`
  const body = state.screen === 'new'
    ? newHtml()
    : state.screen === 'orders'
      ? ordersHtml()
      : state.screen === 'menu'
        ? menuHtml()
        : state.screen === 'bills'
          ? billsHtml()
          : salesHtml()
  return `
    <div class="shell">
      <header class="top">
        <h1 class="brand">Orders</h1>
        <span class="role">${isAdmin() ? 'Admin' : 'Staff'}</span>
        <button type="button" class="signout" data-action="ask-signout">Sign out</button>
      </header>
      <nav class="tabs${isAdmin() ? ' many' : ''}" aria-label="Sections">${tabs}</nav>
      <main class="screen${state.screen === 'new' ? ' screen-new' : ''}">
        ${errorHtml()}
        ${body}
      </main>
      ${state.screen === 'new' ? saveBar() : ''}
    </div>
    ${state.invoice ? invoiceHtml(state.invoice) : ''}`
}

function tab(screen: Screen, label: string, icon: string, badge = false): string {
  const on = state.screen === screen ? ' on' : ''
  const count = badge
    ? `<span id="open-count" class="count"${state.openCount <= 0 ? ' hidden' : ''}>${state.openCount}</span>`
    : ''
  return `<button type="button" class="tab${on}" data-action="go" data-screen="${screen}">${icon}<span>${label}</span>${count}</button>`
}

function errorHtml(): string {
  if (!state.error) return ''
  const retry = state.error === 'Server is off'
    ? '<button type="button" class="ghost" data-action="retry">Try again</button>'
    : ''
  return `<p class="banner" role="alert">${esc(state.error)}</p>${retry}`
}

function newHtml(): string {
  const tiles = state.items.map((item) => {
    const qty = qtyOf(item.id)
    const price = item.price ? `<span class="tile-price">${esc(money(item.price))}</span>` : '<span class="tile-price">No price</span>'
    return `
      <div class="tile${qty ? ' on' : ''}">
        <button type="button" class="tile-hit" data-action="add" data-id="${esc(item.id)}">
          <img src="${esc(media(item.imagePath))}" alt="" draggable="false">
          ${qty ? `<span class="badge">${qty}</span>` : ''}
          <span class="tile-name">${esc(item.name)}</span>
          ${price}
        </button>
        ${qty ? `<button type="button" class="minus" data-action="sub" data-id="${esc(item.id)}" aria-label="Less ${esc(item.name)}">−</button>` : ''}
      </div>`
  }).join('')
  const empty = state.items.length === 0
    ? `<p class="hint">${isAdmin() ? 'Add pictures in Menu. Or type a note.' : 'Ask admin to add pictures. Or type a note.'}</p>`
    : ''
  return `
    <label class="field" for="name">Name</label>
    <input id="name" type="text" autocomplete="off" autocapitalize="words" enterkeyhint="next" maxlength="60" value="${esc(state.name)}">
    ${empty}
    <div class="grid">${tiles}</div>
    <div class="split">
      <div>
        <label class="field" for="extra">Extra, Rs</label>
        <input id="extra" type="text" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(state.extra)}">
      </div>
      <div>
        <label class="field" for="note">Type a note</label>
        <textarea id="note" enterkeyhint="done" maxlength="400">${esc(state.note)}</textarea>
      </div>
    </div>`
}

function saveBar(): string {
  const line = summary()
  const extra = extraCents() ?? 0
  const bill = quote(picked(), extra, taxPercent())
  const total = cartCount() || extra ? `<span class="due">${esc(money(bill.total))}</span>` : ''
  return `
    <div class="savebar">
      ${line ? `<p class="summary">${esc(line)} ${total}</p>` : total ? `<p class="summary">${total}</p>` : ''}
      <button type="button" id="save" class="primary" data-action="save" ${canSave() ? '' : 'disabled'}>Save order</button>
    </div>`
}

function ordersHtml(): string {
  const filters = (['open', 'paid', 'all'] as const).map((filter) => {
    const label = filter === 'open' ? 'Open' : filter === 'paid' ? 'Paid' : 'All'
    return `<button type="button" class="${state.filter === filter ? 'on' : ''}" data-action="filter" data-filter="${filter}">${label}</button>`
  }).join('')
  const cards = state.orders.length
    ? state.orders.map((order) => orderCard(order)).join('')
    : `<div class="empty"><div class="empty-mark">${iconList}</div><p>${state.filter === 'open' ? 'No open orders' : 'Nothing here'}</p></div>`
  return `<div class="filters">${filters}</div><div class="stack">${cards}</div>`
}

function billsHtml(): string {
  const cards = state.orders.length
    ? state.orders.map((order) => orderCard(order)).join('')
    : `<div class="empty"><p>No bills yet. Take cash or card on an open order.</p></div>`
  return `<div class="stack">${cards}</div>`
}

function orderCard(order: Order): string {
  const thumbs = order.items.map((item) => `
    <div class="thumb">
      <img src="${esc(media(item.imagePath))}" alt="" draggable="false">
      <span class="qty">${item.qty}</span>
      <small>${esc(item.name)}</small>
    </div>`).join('')
  const note = order.description ? `<p class="note-line">${esc(order.description)}</p>` : ''
  const paid = order.payment === 'cash' || order.payment === 'card'
  const pay = !paid
    ? `<button type="button" class="primary" data-action="pay" data-id="${esc(order.id)}" data-pay="cash">Cash</button>
       <button type="button" class="ghost" data-action="pay" data-id="${esc(order.id)}" data-pay="card">Card</button>`
    : `<button type="button" class="ghost" data-action="open-bill" data-id="${esc(order.id)}">${order.invoiceNumber ? `Bill ${order.invoiceNumber}` : 'Bill'}</button>`
  const remove = isAdmin()
    ? `<button type="button" class="danger" data-action="ask-remove-order" data-id="${esc(order.id)}">Void</button>`
    : ''
  const tag = paid ? `<span class="tag">${order.payment}</span>` : ''
  return `
    <article class="order${paid ? ' done' : ''}">
      <div class="order-top">
        <h2 class="num">#${order.orderNumber}</h2>
        ${tag}
        <span class="ago">${ago(order.createdAt)}</span>
      </div>
      <p class="who">${esc(order.customerName)} <span class="due">${esc(money(order.total ?? 0))}</span></p>
      ${thumbs ? `<div class="thumbs">${thumbs}</div>` : ''}
      ${note}
      <div class="pair">${pay}${remove}</div>
    </article>`
}

function invoiceHtml(order: Order): string {
  const lines = order.items.map((item) => `
    <tr>
      <td>${item.qty} ${esc(item.name)}</td>
      <td>${esc(money(item.price * item.qty))}</td>
    </tr>`).join('')
  const extra = order.extra
    ? `<tr><td>Extra</td><td>${esc(money(order.extra))}</td></tr>`
    : ''
  const tax = order.tax
    ? `<tr><td>Tax</td><td>${esc(money(order.tax))}</td></tr>`
    : ''
  const when = stamp(order.paidAt || order.createdAt)
  const note = order.description ? `<p class="note-line">${esc(order.description)}</p>` : ''
  return `
    <section class="invoice-wrap">
      <article class="invoice" id="invoice">
        <p class="inv-kicker">Bill ${order.invoiceNumber ?? ''}</p>
        <h2>${esc(order.customerName)}</h2>
        <p class="inv-meta">Order #${order.orderNumber} · ${esc(when)} · ${esc(order.payment)}</p>
        <table>
          <tbody>${lines}${extra}${tax}</tbody>
        </table>
        ${note}
        <p class="inv-total"><span>Total</span><strong>${esc(money(order.total ?? 0))}</strong></p>
        <div class="pair no-print">
          <button type="button" class="primary" data-action="print">Print</button>
          <button type="button" class="ghost" data-action="close-bill">Close</button>
        </div>
      </article>
    </section>`
}

function menuHtml(): string {
  const preview = state.photoUrl
    ? `<img src="${esc(state.photoUrl)}" alt="">`
    : '<span>Add a photo</span>'
  const rows = state.items.map((item) => `
    <article class="menu-row">
      <img src="${esc(media(item.imagePath))}" alt="" draggable="false">
      <strong>${esc(item.name)}</strong>
      <input class="price-edit" data-price-id="${esc(item.id)}" inputmode="decimal" aria-label="Price for ${esc(item.name)}" value="${item.price ? esc(String(item.price / 100)) : ''}" placeholder="Price">
      <button type="button" class="danger" data-action="ask-remove-item" data-id="${esc(item.id)}">Remove</button>
    </article>`).join('')
  const empty = state.items.length === 0 ? '<p class="hint">Your pictures show up here.</p>' : ''
  return `
    <label class="photo-pick">
      ${preview}
      <input id="photo" type="file" accept="image/*">
    </label>
    <div class="split menu-form">
      <div>
        <label class="field" for="item-name">Item name</label>
        <input id="item-name" type="text" autocomplete="off" autocapitalize="words" maxlength="40" value="${esc(state.itemName)}">
      </div>
      <div>
        <label class="field" for="item-price">Price, Rs</label>
        <input id="item-price" type="text" inputmode="decimal" autocomplete="off" placeholder="120" value="${esc(state.itemPrice)}">
      </div>
    </div>
    <button type="button" id="item-save" class="primary" data-action="save-item" ${canSaveItem() ? '' : 'disabled'}>Save item</button>
    ${empty}
    <div class="stack">${rows}</div>`
}

function salesHtml(): string {
  const modes = `
    <div class="filters">
      <button type="button" class="${state.salesMode === 'day' ? 'on' : ''}" data-action="sales-mode" data-mode="day">Today</button>
      <button type="button" class="${state.salesMode === 'month' ? 'on' : ''}" data-action="sales-mode" data-mode="month">Month</button>
    </div>`
  if (state.salesMode === 'day') {
    const report = state.dayReport
    return `${modes}
      <label class="field" for="sales-date">Day</label>
      <input id="sales-date" type="date" value="${esc(state.salesDate)}">
      ${report ? dayBody(report) : '<p class="hint">Loading sales…</p>'}`
  }
  const report = state.monthReport
  return `${modes}
    <label class="field" for="sales-month">Month</label>
    <input id="sales-month" type="month" value="${esc(state.salesMonth)}">
    ${report ? monthBody(report) : '<p class="hint">Loading sales…</p>'}`
}

function dayBody(report: DayReport): string {
  const chart = barChart(
    report.hours.map((row) => ({ label: String(row.hour), value: row.total })),
    `Sales on ${report.date} by hour`,
  )
  return `${statGrid(report.orders, report.total, report.cash, report.card)}
    ${chart}
    ${itemTable(report.items)}`
}

function monthBody(report: MonthReport): string {
  const chart = barChart(
    report.days.map((row) => ({ label: String(row.day), value: row.total })),
    `Sales in ${report.month} by day`,
  )
  const best = report.bestDay ? `<p class="hint">Best day is ${report.bestDay}. Average day is ${esc(money(report.average))}.</p>` : '<p class="hint">No paid bills in this month.</p>'
  return `${statGrid(report.orders, report.total, report.cash, report.card)}
    ${best}
    ${chart}
    ${itemTable(report.items)}`
}

function statGrid(orders: number, total: number, cash: number, card: number): string {
  return `
    <div class="stats">
      <div><span>Bills</span><strong>${orders}</strong></div>
      <div><span>Total</span><strong>${esc(money(total))}</strong></div>
      <div><span>Cash</span><strong>${esc(money(cash))}</strong></div>
      <div><span>Card</span><strong>${esc(money(card))}</strong></div>
    </div>`
}

function itemTable(items: { name: string; qty: number; total: number }[]): string {
  if (!items.length) return ''
  const rows = items.map((item) => `<tr><td>${esc(item.name)}</td><td>${item.qty}</td><td>${esc(money(item.total))}</td></tr>`).join('')
  return `<table class="rank"><thead><tr><th>Item</th><th>Qty</th><th>Sales</th></tr></thead><tbody>${rows}</tbody></table>`
}

function ask(message: string, yesLabel: string, noLabel: string, danger: boolean, action: () => void): void {
  modalText.textContent = message
  modalYes.textContent = yesLabel
  modalNo.textContent = noLabel
  modalYes.className = danger ? 'danger' : 'solid'
  onYes = action
  modal.hidden = false
  modalNo.focus()
}

function closeModal(): void {
  modal.hidden = true
}

async function bootData(): Promise<void> {
  const [items, list] = await Promise.all([loadItems(), loadOrders(state.filter)])
  state.items = items
  state.orders = list.orders
  state.openCount = list.openCount
}

async function refreshOrders(): Promise<void> {
  if (!getToken() || (state.screen !== 'orders' && state.screen !== 'bills') || state.busy || state.invoice) return
  try {
    const list = await loadOrders(state.screen === 'bills' ? 'paid' : state.filter, true)
    state.orders = list.orders
    state.openCount = list.openCount
    state.error = ''
    paint()
  } catch (err) {
    if (getToken()) state.error = errorText(err)
    paint()
  }
}

async function refreshBadge(): Promise<void> {
  if (!getToken() || state.screen === 'orders' || state.screen === 'login') return
  try {
    const list = await loadOrders('open', true)
    state.openCount = list.openCount
    const badge = document.querySelector<HTMLElement>('#open-count')
    if (!badge) return
    badge.hidden = state.openCount <= 0
    badge.textContent = String(state.openCount)
  } catch {
    // The next tap will show the error.
  }
}

function startPoll(): void {
  window.clearInterval(pollTimer)
  pollTimer = window.setInterval(() => {
    void refreshOrders()
    void refreshBadge()
  }, 4000)
}

async function loadSales(): Promise<void> {
  if (state.salesMode === 'day') {
    state.dayReport = await loadDay(state.salesDate)
  } else {
    state.monthReport = await loadMonth(state.salesMonth)
  }
}

async function go(screen: Screen): Promise<void> {
  if (!isAdmin() && (screen === 'menu' || screen === 'bills' || screen === 'sales')) return
  if (screen === 'orders' || screen === 'bills') state.orders = []
  if (screen === 'sales') {
    state.dayReport = null
    state.monthReport = null
  }
  state.screen = screen
  state.error = ''
  state.invoice = null
  paint()
  try {
    if (screen === 'orders') {
      const list = await loadOrders(state.filter)
      state.orders = list.orders
      state.openCount = list.openCount
    } else if (screen === 'bills') {
      const list = await loadOrders('paid')
      state.orders = list.orders
      state.openCount = list.openCount
    } else if (screen === 'new' || screen === 'menu') {
      state.items = await loadItems()
    } else if (screen === 'sales') {
      await loadSales()
    }
    state.error = ''
  } catch (err) {
    if (getToken()) state.error = errorText(err)
  }
  paint()
  if (screen === 'new') document.querySelector<HTMLInputElement>('#name')?.focus()
}

function pressDigit(key: string): void {
  if (state.busy || state.screen !== 'login' || state.pin.length >= 4) return
  state.pin += key
  paint()
  if (state.pin.length === 4) void submitPin()
}

async function submitPin(): Promise<void> {
  if (state.busy) return
  state.busy = true
  paint()
  try {
    state.role = await login(state.pin)
    const today = todayParts()
    state.salesDate = today.date
    state.salesMonth = today.month
    state.pin = ''
    state.error = ''
    state.shake = false
    state.filter = 'open'
    await bootData()
    state.screen = 'new'
    paint()
    document.querySelector<HTMLInputElement>('#name')?.focus()
  } catch (err) {
    state.pin = ''
    state.shake = true
    state.error = errorText(err)
    paint()
    window.setTimeout(() => {
      state.shake = false
      paint()
    }, 400)
  } finally {
    state.busy = false
    paint()
  }
}

async function saveOrder(): Promise<void> {
  if (!canSave()) return
  state.busy = true
  paint()
  try {
    const order = await createOrder({
      customerName: state.name.trim(),
      description: state.note.trim(),
      extra: state.extra.trim(),
      items: [...state.cart].map(([itemId, qty]) => ({ itemId, qty })),
    })
    if (state.filter === 'all' || (state.filter === 'open' && order.status === 'open')) state.orders.unshift(order)
    if (order.status === 'open') state.openCount += 1
    state.name = ''
    state.note = ''
    state.extra = ''
    state.cart.clear()
    state.error = ''
    state.busy = false
    paint()
    showSaved()
    document.querySelector<HTMLInputElement>('#name')?.focus()
  } catch (err) {
    state.busy = false
    state.error = errorText(err)
    paint()
  }
}

function showSaved(): void {
  flash.hidden = false
  window.setTimeout(() => {
    flash.hidden = true
  }, 700)
  navigator.vibrate?.(20)
}

async function saveItem(): Promise<void> {
  if (!state.photoFile || !canSaveItem()) return
  state.busy = true
  paint()
  try {
    const photo = await shrinkPhoto(state.photoFile)
    const item = await createItem(state.itemName.trim(), state.itemPrice.trim(), photo)
    state.items.push(item)
    if (state.photoUrl) URL.revokeObjectURL(state.photoUrl)
    state.photoFile = null
    state.photoUrl = ''
    state.itemName = ''
    state.itemPrice = ''
    state.error = ''
    state.busy = false
    paint()
    showSaved()
  } catch (err) {
    state.busy = false
    state.error = errorText(err)
    paint()
  }
}

async function pay(id: string, payment: 'cash' | 'card'): Promise<void> {
  try {
    const order = await payOrder(id, payment)
    state.orders = state.orders.map((row) => (row.id === id ? order : row))
    if (state.filter === 'open') state.orders = state.orders.filter((row) => row.payment === 'unpaid')
    state.openCount = Math.max(0, state.openCount - 1)
    state.invoice = order
    state.error = ''
    paint()
  } catch (err) {
    state.error = errorText(err)
    paint()
  }
}

function syncButtons(): void {
  const save = document.querySelector<HTMLButtonElement>('#save')
  if (save) save.disabled = !canSave()
  const itemSave = document.querySelector<HTMLButtonElement>('#item-save')
  if (itemSave) itemSave.disabled = !canSaveItem()
}

function bindViewport(): void {
  const viewport = window.visualViewport
  if (!viewport) return
  const apply = () => {
    const overlap = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
    document.documentElement.style.setProperty('--kb', `${overlap}px`)
  }
  viewport.addEventListener('resize', apply)
  viewport.addEventListener('scroll', apply)
  apply()
}

document.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]')
  if (!target) return
  if (!modal.hidden && !target.closest('#modal')) return
  const action = target.dataset.action

  if (action === 'pin') {
    const key = target.dataset.key ?? ''
    if (key === 'clear') {
      state.pin = ''
      paint()
    } else if (key === 'back') {
      state.pin = state.pin.slice(0, -1)
      paint()
    } else {
      pressDigit(key)
    }
    return
  }
  if (action === 'go') {
    const screen = target.dataset.screen as Screen
    if (!screen || screen === state.screen) return
    if (screen === 'orders') state.filter = 'open'
    void go(screen)
    return
  }
  if (action === 'add') {
    const id = target.dataset.id
    if (!id) return
    state.cart.set(id, qtyOf(id) + 1)
    navigator.vibrate?.(10)
    paint()
    return
  }
  if (action === 'sub') {
    const id = target.dataset.id
    if (!id) return
    const next = qtyOf(id) - 1
    if (next <= 0) state.cart.delete(id)
    else state.cart.set(id, next)
    paint()
    return
  }
  if (action === 'save') {
    void saveOrder()
    return
  }
  if (action === 'save-item') {
    void saveItem()
    return
  }
  if (action === 'filter') {
    const filter = target.dataset.filter as OrderFilter
    if (!filter || filter === state.filter) return
    state.filter = filter
    void go('orders')
    return
  }
  if (action === 'pay') {
    const id = target.dataset.id
    const payment = target.dataset.pay === 'card' ? 'card' : 'cash'
    if (!id) return
    void pay(id, payment)
    return
  }
  if (action === 'open-bill') {
    const id = target.dataset.id
    state.invoice = state.orders.find((order) => order.id === id) ?? null
    paint()
    return
  }
  if (action === 'close-bill') {
    state.invoice = null
    paint()
    return
  }
  if (action === 'print') {
    window.print()
    return
  }
  if (action === 'sales-mode') {
    const mode = target.dataset.mode === 'month' ? 'month' : 'day'
    if (mode === state.salesMode) return
    state.salesMode = mode
    void go('sales')
    return
  }
  if (action === 'ask-remove-order') {
    if (!isAdmin()) return
    const id = target.dataset.id
    if (!id) return
    ask('Void this order? It leaves the sales.', 'Yes, void', 'Keep it', true, () => {
      void removeOrder(id).then(() => {
        const gone = state.orders.find((row) => row.id === id)
        state.orders = state.orders.filter((row) => row.id !== id)
        if (gone?.payment === 'unpaid' || gone?.status === 'open') state.openCount = Math.max(0, state.openCount - 1)
        if (state.invoice?.id === id) state.invoice = null
        paint()
      }).catch((err) => {
        state.error = errorText(err)
        paint()
      })
    })
    return
  }
  if (action === 'ask-remove-item') {
    const id = target.dataset.id
    if (!id) return
    ask('Remove this item?', 'Yes, remove', 'Keep it', true, () => {
      void removeItem(id).then(() => {
        state.items = state.items.filter((item) => item.id !== id)
        state.cart.delete(id)
        paint()
      }).catch((err) => {
        state.error = errorText(err)
        paint()
      })
    })
    return
  }
  if (action === 'ask-signout') {
    ask('Sign out?', 'Sign out', 'Stay', false, () => {
      clearToken()
      state.screen = 'login'
      state.pin = ''
      state.invoice = null
      state.error = ''
      paint()
    })
    return
  }
  if (action === 'retry') {
    void bootData().then(() => {
      state.error = ''
      paint()
    }).catch((err) => {
      state.error = errorText(err)
      paint()
    })
  }
})

document.addEventListener('input', (event) => {
  const target = event.target
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return
  if (target.id === 'name') state.name = target.value
  if (target.id === 'note') state.note = target.value
  if (target.id === 'extra') state.extra = target.value
  if (target.id === 'item-name') state.itemName = target.value
  if (target.id === 'item-price') state.itemPrice = target.value
  syncButtons()
  const due = document.querySelector('.savebar .due')
  const extra = extraCents() ?? 0
  if (due && (cartCount() || extra)) due.textContent = money(quote(picked(), extra, taxPercent()).total)
})

document.addEventListener('change', (event) => {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  if (target.id === 'photo') {
    const file = target.files?.[0]
    if (!file) return
    if (state.photoUrl) URL.revokeObjectURL(state.photoUrl)
    state.photoFile = file
    state.photoUrl = URL.createObjectURL(file)
    paint()
    return
  }
  if (target.id === 'sales-date') {
    state.salesDate = target.value
    void loadSales().then(() => paint()).catch((err) => {
      state.error = errorText(err)
      paint()
    })
    return
  }
  if (target.id === 'sales-month') {
    state.salesMonth = target.value
    void loadSales().then(() => paint()).catch((err) => {
      state.error = errorText(err)
      paint()
    })
    return
  }
  const priceId = target.dataset.priceId
  if (!priceId) return
  const price = parseRupees(target.value)
  if (price === null || price <= 0) {
    state.error = 'Add a price'
    paint()
    return
  }
  void updatePrice(priceId, target.value.trim()).then((item) => {
    state.items = state.items.map((row) => (row.id === item.id ? item : row))
    state.error = ''
    showSaved()
  }).catch((err) => {
    state.error = errorText(err)
    paint()
  })
})

document.addEventListener('keydown', (event) => {
  if (!modal.hidden) {
    if (event.key === 'Escape') closeModal()
    return
  }
  if (state.invoice && event.key === 'Escape') {
    state.invoice = null
    paint()
    return
  }
  if (state.screen === 'login') {
    if (/^\d$/.test(event.key)) {
      event.preventDefault()
      pressDigit(event.key)
    } else if (event.key === 'Backspace') {
      event.preventDefault()
      state.pin = state.pin.slice(0, -1)
      paint()
    } else if (event.key === 'Escape') {
      state.pin = ''
      paint()
    }
    return
  }
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.id === 'name') {
    event.preventDefault()
    document.querySelector<HTMLTextAreaElement>('#note')?.focus()
    return
  }
  if (event.key === 'Enter' && event.target instanceof HTMLTextAreaElement && event.target.id === 'note' && !event.shiftKey) {
    event.preventDefault()
    void saveOrder()
  }
})

modalYes.addEventListener('click', () => {
  const run = onYes
  closeModal()
  run()
})
modalNo.addEventListener('click', closeModal)

async function start(): Promise<void> {
  bindViewport()
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  }
  const today = todayParts()
  state.salesDate = today.date
  state.salesMonth = today.month
  if (!getToken()) {
    state.screen = 'login'
    paint()
    startPoll()
    return
  }
  state.role = getRole()
  try {
    await bootData()
    state.screen = 'new'
  } catch (err) {
    if (getToken()) {
      state.screen = 'new'
      state.error = errorText(err)
    }
  }
  paint()
  startPoll()
  document.querySelector<HTMLInputElement>('#name')?.focus()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void refreshOrders()
      void refreshBadge()
    }
  })
}

void start()
