// Everything here follows native input and scrolling. No synthetic scroll or
// transition timers for navigation; the new controls work on the first frame.
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const ease='cubic-bezier(.19,.8,.16,1)'
const $=selector=>document.querySelector(selector)
const view=el=>el&&el.bottom>0&&el.top<innerHeight
const motion=(el,frames,duration,delay=0)=>el?.animate(frames,{duration,easing:ease,delay,fill:'backwards'})
let frame
function scrub(){
  frame=0
  const stage=$('.studio')
  if(!stage||reduced.matches)return
  const box=stage.getBoundingClientRect()
  if(!box.height||box.bottom<0)return
  const t=Math.min(1,Math.max(0,(65-box.top)/box.height))
  const model=stage.querySelector('.turntable'),word=stage.querySelector('.naming')
  model.style.translate='0 '+(t*box.height*.14)+'px'
  model.style.scale=String(1-t*.14)
  word.style.translate='0 '+(t*box.height*.29)+'px'
  word.style.opacity=String(Math.max(0,1-t*2.4))
}
function cue(){
  if(!frame)frame=requestAnimationFrame(scrub)
}
function selection(image,from){
  if(!image?.naturalWidth||!view(from))return
  const target=$('#bar:not([hidden]) .picked')?.getBoundingClientRect()
  if(!target)return
  const copy=document.createElement('canvas')
  const source=image.closest('.cut')?.querySelector('canvas')||image
  copy.width=240;copy.height=240
  const ctx=copy.getContext('2d')
  if(!ctx)return
  const w=image.naturalWidth,h=image.naturalHeight,scale=202/Math.max(w,h)
  ctx.fillStyle='#fff';ctx.fillRect(0,0,240,240)
  ctx.drawImage(source,(240-w*scale)/2,(240-h*scale)/2,w*scale,h*scale)
  const x=from.x+from.width/2,y=from.y+from.height/2
  const dx=target.x+28-x,dy=target.y+target.height/2-y
  Object.assign(copy.style,{position:'fixed',left:x-36+'px',top:y-36+'px',width:'72px',height:'72px',
    pointerEvents:'none',borderRadius:'50%',boxShadow:'0 10px 40px #10204630',zIndex:'50'})
  document.body.append(copy)
  const a=copy.animate([{transform:'scale(1.2)',opacity:0},{opacity:1,offset:.12},
    {transform:`translate(${dx*.34}px,${Math.min(dy*.4,-43)}px) scale(1)`,offset:.39},
    {transform:`translate(${dx}px,${dy}px) scale(.43)`,opacity:0}],
    {duration:560,easing:'cubic-bezier(.3,.03,.17,1)'})
  a.finished.then(()=>copy.remove(),()=>copy.remove())
  motion($('#bar .picked'),[{scale:1},{scale:1.06},{scale:1}],310,320)
}
function snapshot(){
  const map=new Map()
  for(const el of document.querySelectorAll('#rows article[data-p],.contactSheet button[data-id],table .pic')){
    const rect=el.getBoundingClientRect()
    if(view(rect))map.set(el.dataset.p||el.dataset.id,rect)
  }
  return map
}
function rearrange(before){
  let count=0
  for(const el of document.querySelectorAll('article[data-p],.contactSheet button[data-id],table .pic')){
    const rect=el.getBoundingClientRect()
    if(!view(rect))continue
    const old=before.get(el.dataset.p||el.dataset.id)
    if(old){
      const x=old.x+old.width/2-rect.x-rect.width/2
      const y=old.y+old.height/2-rect.y-rect.height/2
      if(Math.abs(x)+Math.abs(y)>4)
        motion(el,[{translate:x+'px '+y+'px',scale:Math.max(.72,Math.min(1.15,old.width/rect.width)),opacity:.6},{translate:'none',scale:1,opacity:1}],500)
    }else{
      motion(el,[{opacity:0,translate:'0 25px',scale:.965},{opacity:1,translate:'none',scale:1}],460,Math.min(count++,8)*32)
    }
  }
  motion($('.titles h2'),[{opacity:0,translate:'0 .24em'},{opacity:1,translate:'none'}],350)
}
export function installMotion(){
  if(!Element.prototype.animate)return
  window.addEventListener('scroll',cue,{passive:true})
  document.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||reduced.matches)return
    const sky=e.target.closest('.studio')?.querySelector('.atmosphere')
    if(!sky)return
    sky.style.setProperty('--px',((e.clientX/innerWidth)-.5)*112+'px')
    sky.style.setProperty('--py',((e.clientY/innerHeight)-.5)*76+'px')
  },{passive:true})
  const actions=new Set(['home','shelf','favourites','cat','compareNow','mode','group','returnToItems','removePick','pair'])
  document.addEventListener('click',e=>{
    if(reduced.matches||e.target.closest('dialog'))return
    const trigger=e.target.closest('[data-act]')
    const act=trigger?.dataset.act
    if(actions.has(act)){
      const before=snapshot(),rows=$('#rows')
      requestAnimationFrame(()=>{if(rows!==$('#rows'))rearrange(before);cue()})
    }
    if(act==='pickStage'||e.target.matches('article [data-pick]')){
      const stage=act==='pickStage'
      const source=stage?$('.showObject.spotlight img'):e.target.closest('article').querySelector('.pic img')
      if(!source||(!stage&&(!e.isTrusted||!e.target.checked))||(stage&&trigger.getAttribute('aria-pressed')==='true'))return
      const from=source.getBoundingClientRect()
      requestAnimationFrame(()=>selection(source,from))
    }
  },true)
  reduced.addEventListener?.('change',()=>{
    for(const part of document.querySelectorAll('.turntable,.naming'))part.removeAttribute('style')
    cue()
  })
}
