import {
  dateParts, dateSelection, dateText, durationParts, durationSelection, durationText,
} from '../../core/training/time.mjs'

export function showFields(form) {
  const { kind, date, minutes } = form.elements
  form.querySelector('[data-time="kind"] span').textContent = kind.value
  form.querySelector('[data-time="date"] span').textContent = dateText(date.value)
  form.querySelector('[data-time="minutes"] span').textContent = durationText(+minutes.value) || '选填'
}

export function pickField(field, today) {
  const options = field.options
  const date = field.name === 'date'
  const start = field.value || today
  const earliest = start < '1900-01-01' ? start.slice(0, 4) + '-01-01' : '1900-01-01'
  const title = options ? '训练类型' : date ? '训练日期' : '训练时长'
  const units = options ? [title] : date ? ['年', '月', '日'] : ['小时', '分钟']
  function resolve(parts) {
    if (!options) return date ? dateSelection(parts, earliest, today) : durationSelection(parts)
    const value = Math.max(1, Math.min(parts[0], options.length))
    return { columns: [{ min: 1, max: options.length, value }], value: options[value - 1].value }
  }
  let draft = options ? [field.selectedIndex + 1] : date ? dateParts(start) : durationParts(+field.value)
  let selection
  const sheet = document.createElement('dialog')
  sheet.className = 'wheel-sheet'
  sheet.setAttribute('aria-label', title)
  sheet.innerHTML = `<div>
    <div class="bar"><button type="button">取消</button><strong>${title}</strong><button type="button">完成</button></div>
    <div class="wheels">${units.map(unit =>
      `<div role="spinbutton" tabindex="0" aria-label="${unit}"></div>`).join('')}</div>
    ${!options && (date || field.value) ? `<button type="button">${date ? '今天' : '清除时长'}</button>` : ''}
  </div>`
  const [cancel, done, shortcut] = sheet.querySelectorAll('button')
  const wheels = sheet.querySelectorAll('[role="spinbutton"]')
  const step = 44
  sheet.style.setProperty('--step', `${step}px`)
  field.form.after(sheet)
  sheet.showModal()

  // Keep the intended day/minute while a shorter month or 24 h temporarily limits its range.
  function render(moving) {
    const previous = selection
    selection = resolve(draft)
    done.disabled = !selection.value
    wheels.forEach((wheel, i) => {
      const { min, max, value } = selection.columns[i]
      const old = previous?.columns[i]
      if (!old || old.min !== min || old.max !== max) {
        wheel.setAttribute('aria-valuemin', min)
        wheel.setAttribute('aria-valuemax', max)
        wheel.innerHTML = Array.from({ length: max - min + 1 }, (_, j) => {
          const n = min + j
          if (options) return `<span data-value="${n}" aria-hidden="true">${options[j].text}</span>`
          return `<span data-value="${n}" data-unit="${units[i]}" aria-hidden="true">${units[i] === '分钟' ? String(n).padStart(2, '0') : n}</span>`
        }).join('')
      } else if (old.value === value) return
      wheel.setAttribute('aria-valuenow', value)
      wheel.setAttribute('aria-valuetext', options ? options[value - min].text : `${value} ${units[i]}`)
      wheel.querySelector('.current')?.classList.remove('current')
      wheel.children[value - min].classList.add('current')
      if (i !== moving) wheel.scrollTop = (value - min) * step
    })
  }

  wheels.forEach((wheel, i) => {
    function choose(n, scrolling = false) {
      const { min, max, value } = selection.columns[i]
      const next = Math.max(min, Math.min(n, max))
      if (next === value) return
      draft[i] = next
      render(scrolling ? i : undefined)
    }
    wheel.onscroll = () => choose(selection.columns[i].min + Math.round(wheel.scrollTop / step), true)
    wheel.onclick = e => {
      if (e.target.dataset.value) choose(+e.target.dataset.value)
    }
    wheel.onkeydown = e => {
      const { min, max, value } = selection.columns[i]
      const next = { ArrowUp: value + 1, ArrowDown: value - 1, Home: min, End: max }[e.key]
      if (next === undefined) return
      e.preventDefault()
      choose(next)
    }
  })
  function commit(value) {
    if (date) field.max = today // A draft may have stayed open past midnight.
    field.value = value
    field.dataset.manual = 'yes'
    showFields(field.form)
    sheet.close()
  }
  cancel.onclick = () => sheet.close()
  done.onclick = () => {
    // The final scroll event can arrive a frame after the tap.
    const parts = Array.from(wheels, (wheel, i) => selection.columns[i].min + Math.round(wheel.scrollTop / step))
    const { value } = resolve(parts)
    if (value) commit(value)
  }
  if (date) shortcut.onclick = () => { draft = dateParts(today); render() }
  else if (shortcut) shortcut.onclick = () => commit('')
  sheet.onclick = e => {
    if (e.target === sheet) sheet.close()
  }
  sheet.onclose = () => sheet.remove()
  render()
}
