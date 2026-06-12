const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']
const DAYS_SHORT = ['Su','Mo','Tu','We','Th','Fr','Sa']

const CHEVRON_LEFT = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" viewBox="0 0 24 24" stroke-width="2.2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5"/></svg>`
const CHEVRON_RIGHT = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" fill="none" viewBox="0 0 24 24" stroke-width="2.2" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5"/></svg>`

function pad2(n) { return String(n).padStart(2, '0') }
export function toISO(d) { return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}` }
export function fromISO(s) { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d) }
export function displayDate(d) { return `${MONTHS[d.getMonth()].slice(0,3)} ${d.getDate()}, ${d.getFullYear()}` }

const _allPickers = new Set()

export class DatePicker {
  constructor({ trigger, label, onSelect, initialISO }) {
    this.trigger = trigger
    this.label = label
    this.onSelect = onSelect
    this.value = initialISO ? fromISO(initialISO) : new Date()
    this.viewYear = this.value.getFullYear()
    this.viewMonth = this.value.getMonth()
    this._open = false
    this._popover = this._build()
    this._attach()
    this._updateLabel()
    _allPickers.add(this)
  }

  _build() {
    const el = document.createElement('div')
    el.className = 'dp-popover hero-card'
    el.innerHTML = `
      <div class="dp-nav">
        <button class="dp-prev dp-nav-btn hero-btn" type="button" aria-label="Previous month">${CHEVRON_LEFT}</button>
        <span class="dp-month-label"></span>
        <button class="dp-next dp-nav-btn hero-btn" type="button" aria-label="Next month">${CHEVRON_RIGHT}</button>
      </div>
      <div class="dp-weekdays">${DAYS_SHORT.map(d => `<span class="dp-wday">${d}</span>`).join('')}</div>
      <div class="dp-days"></div>
    `
    document.body.appendChild(el)

    el.querySelector('.dp-prev').addEventListener('click', e => {
      e.stopPropagation()
      if (--this.viewMonth < 0) { this.viewMonth = 11; this.viewYear-- }
      this._renderGrid()
    })
    el.querySelector('.dp-next').addEventListener('click', e => {
      e.stopPropagation()
      if (++this.viewMonth > 11) { this.viewMonth = 0; this.viewYear++ }
      this._renderGrid()
    })
    el.querySelector('.dp-days').addEventListener('click', e => {
      const btn = e.target.closest('.dp-day[data-date]')
      if (!btn) return
      this.value = fromISO(btn.dataset.date)
      this.viewYear = this.value.getFullYear()
      this.viewMonth = this.value.getMonth()
      this._updateLabel()
      this._renderGrid()
      this.onSelect(btn.dataset.date)
      this.close()
    })
    // Prevent clicks inside popover from bubbling to document (would close it)
    el.addEventListener('click', e => e.stopPropagation())
    return el
  }

  _attach() {
    this.trigger.addEventListener('click', e => {
      e.stopPropagation()
      this._open ? this.close() : this.open()
    })
    // Close when clicking outside (ignore clicks on the trigger itself)
    document.addEventListener('click', e => {
      if (this.trigger.contains(e.target)) return
      if (this._open) this.close()
    })
  }

  _renderGrid() {
    const todayISO = toISO(new Date())
    const selISO = toISO(this.value)

    this._popover.querySelector('.dp-month-label').textContent =
      `${MONTHS[this.viewMonth]} ${this.viewYear}`

    const first = new Date(this.viewYear, this.viewMonth, 1)
    const daysInMonth = new Date(this.viewYear, this.viewMonth + 1, 0).getDate()
    const startOffset = first.getDay()

    let html = ''
    for (let i = 0; i < startOffset; i++) html += '<span class="dp-day-empty"></span>'
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${this.viewYear}-${pad2(this.viewMonth+1)}-${pad2(d)}`
      let cls = 'dp-day'
      if (iso === selISO) cls += ' dp-selected'
      else if (iso === todayISO) cls += ' dp-today'
      html += `<button class="${cls}" data-date="${iso}" type="button">${d}</button>`
    }
    this._popover.querySelector('.dp-days').innerHTML = html
  }

  _updateLabel() {
    this.label.textContent = displayDate(this.value)
  }

  _position() {
    const rect = this.trigger.getBoundingClientRect()
    const pw = 252, ph = 290
    let top = rect.bottom + 6
    if (top + ph > window.innerHeight) top = rect.top - ph - 6
    let left = rect.left
    if (left + pw > window.innerWidth) left = window.innerWidth - pw - 8
    this._popover.style.top = `${Math.max(4, top)}px`
    this._popover.style.left = `${Math.max(8, left)}px`
  }

  open() {
    _allPickers.forEach(p => { if (p !== this && p._open) p.close() })
    this._open = true
    this._position()
    this._renderGrid()
    this._popover.classList.add('dp-open')
  }

  close() {
    this._open = false
    this._popover.classList.remove('dp-open')
  }

  setValue(iso) {
    this.value = fromISO(iso)
    this.viewYear = this.value.getFullYear()
    this.viewMonth = this.value.getMonth()
    this._updateLabel()
    if (this._open) this._renderGrid()
  }

  getISO() { return toISO(this.value) }
}
