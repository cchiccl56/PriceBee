import {photoFrame,printPhoto,delta} from './motion.js'

const motion=matchMedia('(prefers-reduced-motion: reduce)')
const easing='cubic-bezier(.22,.78,.14,1)'
const openingCurve='cubic-bezier(.31,.035,.105,1)'
const hero=()=>document.querySelector('#modal[open].detailDialog .heroPic img')
const enlarged=()=>document.querySelector('#zoom[open] > img')
const listing=id=>document.querySelector('#rows .pic[data-id="'+CSS.escape(id)+'"] img')
const bounds=el=>el?.getBoundingClientRect()
function cardBounds(img){
  const r=bounds(img?.closest('.visual,.pic'))
  return r&&r.bottom>20&&r.top<innerHeight&&r.right>0&&r.left<innerWidth?r:null
}

// Animate a paper surface behind the full-size text. The dialog itself is
// still native, so focus, Escape, the editor, and nested zoom stay synchronous.
export function installLightbox(){
  if(!Element.prototype.animate)return
  let version=0
  const active=new Set()
  function stop(){
    version++
    for(const a of active)a.cancel()
    active.clear()
    for(const layer of document.querySelectorAll('.glassFlight,.dismissVeil,.flightPhoto'))layer.remove()
    document.querySelector('dialog.spreading')?.classList.remove('spreading')
  }
  function play(node,frames,duration,delay=0,ease=easing,cleanup){
    if(!node)return
    const a=node.animate(frames,{duration,delay,easing:ease,fill:'backwards'})
    active.add(a)
    const done=()=>{active.delete(a);cleanup?.()}
    a.finished.then(done,done)
  }
  function panel(host,small,big,back,duration,fragments=[]){
    if(!small||!big?.width)return
    const surface=document.createElement('div')
    surface.className='glassFlight'
    surface.setAttribute('aria-hidden','true')
    Object.assign(surface.style,{left:big.x+'px',top:big.y+'px',width:big.width+'px',height:big.height+'px'})
    host.append(surface)
    if(back){
      surface.style.overflow='hidden'
      for(const [copy,box] of fragments){
        Object.assign(copy.style,{position:'absolute',margin:0,padding:0,
          width:box.width+'px',left:box.left-big.left+'px',top:box.top-big.top+'px'})
        surface.append(copy)
        play(copy,[{opacity:1},{opacity:0}],175)
      }
    }
    const x=small.x-big.x+(small.width-big.width)/2
    const y=small.y-big.y+(small.height-big.height)/2
    const kx=small.width/big.width,ky=small.height/big.height
    const frames=[
      {transform:'translate('+x+'px,'+y+'px) scale('+kx+','+ky+')',borderRadius:20/kx+'px / '+20/ky+'px',opacity:back?0:1},
      {transform:'none',borderRadius:'30px',opacity:1}
    ]
    if(back){
      frames.reverse()
      frames.splice(1,0,{opacity:1,offset:.66})
    }
    if(!back){
      host.classList.add('spreading')
      // The moving boundary also clips the header and footer, including
      // on narrow screens where the source card sits outside the sheet.
      const inset=[small.top-big.top,big.right-small.right,big.bottom-small.bottom,small.left-big.left]
      play(host,[{clipPath:'inset('+inset.join('px ')+'px round 20px)'},{clipPath:'inset(0px 0px 0px 0px round 30px)'}],duration,0,openingCurve)
    }
    play(surface,frames,duration,0,openingCurve,()=>{
      if(!back&&surface.isConnected)host.classList.remove('spreading')
      surface.remove()
    })
  }
  function fly(img,from,target,back,duration){
    const to=photoFrame(target,img)
    if(!to||!from||img.src!==target.src)return false
    const layer=printPhoto(img,to,target.closest('dialog[open]')||document.body)
    if(!layer)return false
    layer.classList.add('flightPhoto')
    play(layer,[{transform:delta(from,to),opacity:1},{opacity:1,offset:.994},{transform:'none',opacity:0}],duration,0,openingCurve,()=>layer.remove())
    play(target,[{opacity:0},{opacity:0,offset:.994},{opacity:1}],duration,0,openingCurve)
    return true
  }
  function reveal(dialog,photoFlies,full){
    const rise=(el,delay,distance=22)=>play(el,[{opacity:0,translate:'0 '+distance+'px'},{opacity:1,translate:'none'}],400,delay)
    rise(dialog.querySelector('header'),300,4)
    rise(dialog.querySelector('footer'),315,6)
    if(full)return
    const pane=dialog.querySelector('.heroPic')
    play(pane,[{opacity:0},{opacity:1}],300,photoFlies?205:130)
    rise(dialog.querySelector('.film'),260)
    rise(dialog.querySelector('.detailText>small'),165)
    rise(dialog.querySelector('.detailText>.row'),200)
    rise(dialog.querySelector('.detailPrice'),240)
    rise(dialog.querySelector('.detailText>.choice,.quotePanel'),245)
    rise(dialog.querySelector('.detailData'),285)
  }
  function veil(){
    const screen=document.createElement('div')
    screen.className='dismissVeil'
    document.body.append(screen)
    play(screen,[{opacity:1},{opacity:0}],355,0,'ease-out',()=>screen.remove())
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
    const old = action === 'details' ? listing(id) : opening ? hero() : zoom ? enlarged() : hero()
    const from=photoFrame(old)
    const sourceBox=opening?cardBounds(old):bounds(dialog)
    // Fade the outgoing text on the same moving surface without duplicating
    // controls, private image requests or tabbable elements.
    const fragments=[]
    if(closing&&!zoom){
      for(const node of dialog.querySelectorAll('.detailText>small,.detailText h2,.detailPrice .price,.detailData dl')){
        const r=bounds(node),style=getComputedStyle(node)
        if(r.top<sourceBox.top||r.top>sourceBox.bottom)continue
        const copy=document.createElement('div')
        copy.inert=true
        copy.setAttribute('aria-hidden','true')
        copy.style.font=style.font
        copy.style.letterSpacing=style.letterSpacing
        copy.style.color=style.color
        copy.style.lineHeight=style.lineHeight
        if(node.tagName==='DL'){
          copy.className='detailText'
          copy.append(node.cloneNode(true))
          copy.firstChild.style.margin='0'
        }else copy.textContent=node.textContent
        fragments.push([copy,r])
      }
    }
    const item = dialog.querySelector('.details')?.dataset.item
    const direction = action === 'prev' || id === '-1' ||
      (action === 'detailPhoto' && +id < +(dialog.querySelector('.film .on')?.dataset.id || 0)) ? -1 : 1
    function run() {
      if (ticket !== version || motion.matches || closing === dialog.open) return
      if (closing) {
        const target=zoom?hero():listing(item)
        const host=target?.closest('dialog[open]')||document.body
        const rect=cardBounds(target)
        if(!zoom)veil()
        if(rect)panel(host,rect,sourceBox,true,420,fragments)
        fly(old,from,target,true,445)
        return
      }
      const picture = zoom ? enlarged() : hero()
      if (!zoom && !dialog.classList.contains('detailDialog')) return
      if(opening){
        if(sourceBox)panel(dialog,sourceBox,bounds(dialog),false,555)
        const shared=fly(old,from,picture,false,600)
        reveal(dialog,shared,zoom)
        if(!shared)play(picture,[{opacity:0,scale:.8},{opacity:1,scale:1}],465,110)
        return
      }
      if(old&&from&&picture!==old){
        const prev=printPhoto(old,from,dialog)
        if(prev){
          prev.classList.add('flightPhoto')
          play(prev,[{opacity:1},{opacity:0,translate:-direction*Math.min(210,from.width*.48)+'px 0',scale:.8}],215,0,'ease-out',()=>prev.remove())
        }
      }
      if (picture && picture !== old) {
        play(picture, [
          { opacity: 0, transform: 'translateX(' + Math.min(260,innerWidth*.26) * direction + 'px) scale(.82)' },
          { opacity: 1, transform: 'none' }
        ], 490,135)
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
  document.addEventListener('pointerdown',stop,true)
  document.addEventListener('change',stop,true)
  window.addEventListener('resize', stop)
  document.addEventListener('wheel', stop, { passive: true })
  document.addEventListener('touchmove', stop, { passive: true })
  motion.addEventListener?.('change', stop)
}
