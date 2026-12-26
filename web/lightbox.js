// Animate the visible photograph, without scaling text, controls or the dialog.
// All selection, focus, dismissal and history still belong to the normal UI.
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const easing = 'cubic-bezier(.2,.78,.16,1)'
const hero = () => document.querySelector('#modal[open].detailDialog .heroPic img')
const enlarged = () => document.querySelector('#zoom[open] > img')
const listing = id => document.querySelector('#rows .pic[data-id="' + CSS.escape(id) + '"] img')

// object-fit:contain leaves a different amount of space around every aspect ratio.
// Exclude this space and any inset padding from the shared element's dimensions.
function frame(img, source = img) {
  if (!img || !source?.naturalWidth || !source.naturalHeight) return
  const element = img.offsetWidth ? img : img.closest('.showObject')?.querySelector('canvas')
  if (!element) return
  const rect = element.getBoundingClientRect()
  const css = getComputedStyle(element)
  const width = rect.width - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
  const height = rect.height - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom)
  const ratio = Math.min(width / source.naturalWidth, height / source.naturalHeight)
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  if (!(ratio > 0) || x < 0 || y < 0 || x > innerWidth || y > innerHeight) return
  const clip = img.closest('.scroll, dialog section')
  if (clip) {
    const bounds = clip.getBoundingClientRect()
    if (y < bounds.top || y > bounds.bottom || x < bounds.left || x > bounds.right) return
  }
  return { x, y, width: source.naturalWidth * ratio, height: source.naturalHeight * ratio }
}

export function installLightbox() {
  if (!Element.prototype.animate) return
  let version = 0
  let stageOrigin
  const active = new Set()
  const stop = () => {
    version++
    for (const animation of active) animation.cancel()
    active.clear()
  }
  function play(node, frames, duration, delay = 0) {
    const animation = node.animate(frames, { duration, delay, easing, fill: 'backwards' })
    active.add(animation)
    animation.onfinish = () => active.delete(animation)
    return animation
  }
  function fly(img, from, target, reverse) {
    const to = frame(target, img)
    if (!from || !to || img.src !== target.src) return false
    // Use the already decoded, same-origin pixels. A second <img> could trigger
    // another private-photo request and would also alter the gallery's DOM.
    const layer = document.createElement('canvas')
    const ctx = layer.getContext('2d')
    if (!ctx) return false
    const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight))
    layer.width = Math.max(1, Math.round(img.naturalWidth * scale))
    layer.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const cutout = (img.closest('.showObject') || target.closest('.showObject'))?.querySelector('canvas')
    const useCutout = cutout?.offsetWidth > 0 && getComputedStyle(cutout).opacity !== '0'
    try { ctx.drawImage(useCutout ? cutout : img, 0, 0, layer.width, layer.height) } catch { return false }
    layer.setAttribute('aria-hidden', 'true')
    Object.assign(layer.style, {
      position: 'fixed', zIndex: '100', pointerEvents: 'none', border: 'none',
      left: to.x - to.width / 2 + 'px', top: to.y - to.height / 2 + 'px',
      width: to.width + 'px', height: to.height + 'px', margin: '0', padding: '0'
    })
    // A modal sits on the browser's top layer, above every page z-index.
    const host = target.closest('dialog[open]') || document.body
    host.append(layer)
    const duration = reverse ? 350 : 490
    const dx = from.x - to.x, dy = from.y - to.y
    const transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + from.width / to.width + ')'
    const travel = play(layer, [
      { transform, opacity: 1 },
      { opacity: 1, offset: .66 },
      { transform: 'none', opacity: 0 }
    ], duration)
    play(target.closest('.showObject') || target, [{ opacity: 0 }, { opacity: 0, offset: .65 }, { opacity: 1 }], duration)
    travel.finished.then(() => layer.remove(), () => layer.remove())
    return true
  }
  function capture(action, id, trigger) {
    if (motion.matches) return
    const closing = action === 'close' || action === 'unzoom'
    const opening = action === 'details' || action === 'zoom'
    const zoom = ['zoom', 'unzoom', 'next', 'prev'].includes(action)
    const dialog = document.querySelector(zoom ? '#zoom' : '#modal')
    if (!opening && !dialog.open) return
    if (!zoom && !opening && !dialog.classList.contains('detailDialog')) return
    if (action === 'zoom' && !trigger?.closest('.detailDialog')) return
    stop()
    const ticket = version
    if (action === 'details') stageOrigin = trigger.closest('.showObject')?.querySelector('img')
    const old = action === 'details' ? (stageOrigin || listing(id)) : opening ? hero() : zoom ? enlarged() : hero()
    const from = frame(old)
    const item = dialog.querySelector('.details')?.dataset.item
    const direction = action === 'prev' || id === '-1' ||
      (action === 'detailPhoto' && +id < +(dialog.querySelector('.film .on')?.dataset.id || 0)) ? -1 : 1
    function run() {
      if (ticket !== version || motion.matches || closing === dialog.open) return
      if (closing) {
        const stage = stageOrigin?.isConnected && stageOrigin.closest('.showObject')?.dataset.id === item
        if (item || zoom) fly(old, from, zoom ? hero() : stage ? stageOrigin : listing(item), true)
        if (!zoom) stageOrigin = undefined
        return
      }
      const picture = zoom ? enlarged() : hero()
      if (!zoom && !dialog.classList.contains('detailDialog')) return
      if (opening && picture && !picture.complete && !picture.offsetHeight) {
        picture.addEventListener('load', run, { once: true })
        return
      }
      if (opening) {
        if (fly(old, from, picture, false)) {
          const copy = dialog.querySelector('.detailText')
          if (copy) play(copy, [{ opacity: 0, translate: '0 13px' }, { opacity: 1, translate: 'none' }], 390, 65)
          return
        }
      }
      if (picture && picture !== old) {
        play(picture, [
          { opacity: 0, transform: 'translateX(' + 36 * direction + 'px) scale(.967)' },
          { opacity: 1, transform: 'none' }
        ], 375)
      }
      if (action === 'browseItem') {
        const copy = dialog.querySelector('.detailText')
        if (copy) play(copy, [{ opacity: 0, translate: 16 * direction + 'px 0' }, { opacity: 1, translate: 'none' }], 330, 45)
      }
    }
    // A real user event may drain its microtasks between capture and bubble.
    // Wait for the DOM update in that case, still before the next paint.
    queueMicrotask(() => {
      if (ticket !== version) return
      if (closing ? !dialog.open : opening ? dialog.open : old !== (zoom ? enlarged() : hero())) run()
      else requestAnimationFrame(run)
    })
  }
  const actions = new Set(['details','zoom','unzoom','close','detailPhoto','browseItem','prev','next'])
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-act]')
    if (trigger && !trigger.disabled && actions.has(trigger.dataset.act))
      capture(trigger.dataset.act, trigger.dataset.id, trigger)
  }, true)
  document.addEventListener('keydown', event => {
    if (event.target.matches('input,textarea,select') || !['ArrowLeft','ArrowRight'].includes(event.key)) return
    const left = event.key === 'ArrowLeft'
    capture(document.querySelector('#zoom').open ? (left ? 'prev' : 'next') : 'browseItem', left ? '-1' : '1')
  }, true)
  document.addEventListener('cancel', event => {
    if (event.target.id === 'zoom') capture('unzoom')
    if (event.target.id === 'modal') capture('close')
  }, true)
  window.addEventListener('resize', stop)
  document.addEventListener('wheel', stop, { passive: true })
  document.addEventListener('touchmove', stop, { passive: true })
  motion.addEventListener?.('change', stop)
}
