import {esc as e} from './core.js'
import {s,$,icon,category,photo} from './ui.js'

// The stage is another view of the current catalogue. The underlying cards
// continue to own their selection, quote and saved state.
let firstVisit=true,stock=[],read,at=0,activeId,offset=0
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
const mod=n=>(n+stock.length)%stock.length
const current=()=>stock[at]
const number=n=>String(n).padStart(2,'0')
const model=p=>p.name.match(/^[A-Za-zÀ-ž0-9][A-Za-zÀ-ž0-9&+.-]{2,}/)?.[0]||p.brand||category(p.cat)?.name||p.name.split(' ')[0]
const subtitle=p=>{
  const n=model(p)
  return p.name.startsWith(n)&&p.name!==n?p.name.slice(n.length).trim():p.name
}
function face(p,index){
  const info=read(p)
  return `<button type="button" class="showObject" data-k="${index}" data-id="${p.id}" title="${e(p.name)}" aria-label="${e(p.name)}">
      <i class="ground"></i><span class="cut">${photo(info.img)}</span>
    </button>`
}
function headline(p){
  const word=model(p),width=[...word].reduce((n,c)=>n+(c.charCodeAt(0)>256?1:.67),0)
  return `<h1 style="--measure:${Math.min(15,87/width).toFixed(2)}" aria-label="${e(p.name)}">${e(word)}</h1>`
}
function facts(p){
  const {price}=read(p),chosen=Object.hasOwn(s.groups[s.group],p.id)
  return `<div class="focusPrice"><button data-act="details" data-id="${p.id}">${e(subtitle(p))}</button>${price}</div>
    <button class="chooseStage" data-act="pickStage" data-id="${p.id}" aria-pressed="${chosen}">${icon(chosen?'check':'compare')}<span>${chosen?'已加入':'加入'} ${s.group?'B':'A'} 組比較</span></button>`
}
export function studio(rows,getData){
  if(s.cat!=='all'||s.doc.prefs.mode!=='grid')return ''
  read=getData
  stock=rows.filter(p=>read(p).img?.file)
  if(stock.length<3)return ''
  const found=stock.findIndex(p=>p.id===activeId)
  at=found<0?Math.min(stock.length-1,1):found
  activeId=current().id
  return `<section class="studio" aria-label="瀏覽商品" aria-roledescription="旋轉展示" tabindex="0">
    <div class="atmosphere"></div>
    <div class="naming">${headline(current())}</div>
    <div class="turntable"></div>
    <div class="focusText" aria-live="polite">${facts(current())}</div>
    <div class="stepper">
      <button data-act="step" data-id="-1" title="上一件商品" aria-label="上一件商品">${icon('nextFolder')}</button>
      <span class="steps"><b>${number(at+1)}</b><i></i>${number(stock.length)}</span>
      <button data-act="step" data-id="1" title="下一件商品" aria-label="下一件商品">${icon('nextFolder')}</button>
    </div>
    <button data-act="discover" class="goGrid">${icon('grid')}<span>全部 ${s.doc.products.length} 件</span></button>
  </section>`
}
export function jumpToCollection(){
  $('.catalog')?.scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'})
}

// Only the live display uses this edge matte. Preserve internal whites and
// leave lifestyle photos as supplied, including their original aspect ratio.
function develop(img){
  if(!img.isConnected||!img.naturalWidth)return
  const c=document.createElement('canvas'),ratio=Math.min(1,1100/Math.max(img.naturalWidth,img.naturalHeight))
  const w=c.width=Math.max(1,Math.round(img.naturalWidth*ratio)),h=c.height=Math.max(1,Math.round(img.naturalHeight*ratio))
  if(Math.max(w,h)<180)img.closest('button').classList.add('thumbnail')
  const ctx=c.getContext('2d',{willReadFrequently:true})
  if(!ctx)return
  ctx.drawImage(img,0,0,w,h)
  const bitmap=ctx.getImageData(0,0,w,h),d=bitmap.data
  const light=i=>Math.min(d[i*4],d[i*4+1],d[i*4+2])
  const corners=[0,w-1,(h-1)*w,w*h-1]
  if(!corners.every(i=>light(i)>245||d[i*4+3]===0)){
    img.closest('button').classList.add('framed')
    return
  }
  const stack=new Int32Array(w*h),seen=new Uint8Array(w*h)
  let tail=0
  function mark(i){
    if(seen[i])return
    seen[i]=1
    const value=light(i)
    if(value>244||d[4*i+3]===0)stack[tail++]=i
    // Soften the single bright fringe adjacent to the exterior background.
    else if(value>218)d[4*i+3]=Math.min(d[4*i+3],(245-value)*10)
  }
  for(let x=0;x<w;x++){mark(x);mark(w*(h-1)+x)}
  for(let y=0;y<h;y++){mark(y*w);mark(y*w+w-1)}
  for(let k=0;k<tail;k++){
    const i=stack[k],x=i%w
    d[i*4+3]*=Math.max(0,(251-light(i))/7)
    if(x)mark(i-1)
    if(x<w-1)mark(i+1)
    if(i>=w)mark(i-w)
    if(i+w<w*h)mark(i+w)
  }
  if(tail>w*h*.97)return
  // Remove tiny isolated JPEG flecks and anti-alias the new edge. Reuse
  // the visitation mask; never blur the actual detail in the product.
  for(let j=0;j<w*h;j++)seen[j]=d[4*j+3]
  for(let y=1;y<h-1;y++)for(let i=y*w+1;i<(y+1)*w-1;i++){
    const alpha=seen[i]
    if(alpha===seen[i+1]&&alpha===seen[i-1]&&alpha===seen[i-w]&&alpha===seen[i+w])continue
    const around=(seen[i-1]+seen[i+1]+seen[i-w]+seen[i+w])*2+
      seen[i-w-1]+seen[i-w+1]+seen[i+w-1]+seen[i+w+1]
    d[4*i+3]=Math.min(alpha,(around+alpha*4-670)/13)
  }
  let top=0
  while(top<w*h&&d[top*4+3]<120)top++
  let bottom=w*h-1
  while(bottom>0&&d[bottom*4+3]<120)bottom--
  if(bottom>top&&(bottom-top)/(w*h)<.68)img.closest('button').classList.add('wideObject')
  ctx.putImageData(bitmap,0,0)
  img.after(c)
  img.style.opacity=0
}
const configuration=()=>matchMedia('(max-width:680px)').matches?44:36
function position(el,n){
  el.style.setProperty('--slide',n*configuration()+'vw')
  el.style.setProperty('--size',1-Math.min(1,Math.abs(n))*.44)
  el.style.setProperty('--depth',Math.min(1,Math.abs(n)))
  el.style.zIndex=String(10-Math.round(Math.abs(n)*4))
}
function compose(step=0){
  const track=$('.turntable')
  if(!track)return
  const kept=new Set()
  for(let slot=-1;slot<=1;slot++){
    const i=mod(at+slot)
    let el=track.querySelector(`[data-k="${i}"]`)
    if(!el){
      track.insertAdjacentHTML('beforeend',face(stock[i],i))
      el=track.lastElementChild
      const img=el.querySelector('img')
      img.loading='eager'
      img.draggable=false
      img.fetchPriority=slot?'low':'high'
      img.decode().then(()=>develop(img)).catch(()=>{}).finally(()=>el.classList.add('revealed'))
      position(el,slot+step)
      if(step){el.style.opacity='0';el.getBoundingClientRect();el.style.opacity=''}
    }
    kept.add(el)
    el.dataset.act=slot?'step':'details'
    el.dataset.id=slot?String(slot):stock[i].id
    el.classList.toggle('spotlight',!slot)
    el.classList.remove('retire')
    el.inert=false
    position(el,slot)
  }
  for(const el of track.children)if(!kept.has(el)&&!el.classList.contains('retire')){
    el.classList.add('retire');el.inert=true
    position(el,-step*2)
    setTimeout(()=>{if(el.classList.contains('retire'))el.remove()},720)
  }
}
export function mountStudio(){
  if(!$('.studio'))return
  if(firstVisit){$('.studio').classList.add('intro');firstVisit=false}
  compose()
}
export function stepStudio(step){
  if(!$('.studio'))return
  at=mod(at+step);activeId=current().id
  const label=$('.naming'),text=$('.focusText')
  label.innerHTML=headline(current())
  text.innerHTML=facts(current())
  $('.steps b').textContent=number(at+1)
  compose(step)
  if(reduced())return
  const ease='cubic-bezier(.16,.8,.22,1)'
  label.firstElementChild.animate([{transform:`translateX(${step*12}%) scale(.94)`,opacity:0,filter:'blur(14px)'},{transform:'none',opacity:1,filter:'none'}],{duration:640,easing:ease})
  text.animate([{transform:'translateY(12px)',opacity:0},{transform:'none',opacity:1}],{duration:500,easing:ease})
}
export function refreshStudio(p){
  if(!$('.studio')||!read)return
  const item=stock.findIndex(x=>x.id===p.id)
  if(item<0)return
  if(item===at){
    const focus=$('.chooseStage')===document.activeElement
    $('.focusText').innerHTML=facts(p)
    if(focus)$('.chooseStage').focus({preventScroll:true})
  }
  const tile=$(`.showObject[data-k="${item}"]`)
  if(tile&&!tile.querySelector('img')?.src.endsWith(read(p).img?.file)){
    tile.remove()
    compose()
  }
}
export function registerGestures(){
  let drag=null,blockUntil=0
  document.addEventListener('pointerdown',ev=>{
    if(!ev.isPrimary||ev.button!==0||!ev.target.closest('.turntable'))return
    blockUntil=0
    drag={x:ev.clientX,y:ev.clientY,id:ev.pointerId,track:ev.target.closest('.turntable')}
    offset=0
  })
  document.addEventListener('pointermove',ev=>{
    if(!drag||ev.pointerId!==drag.id)return
    const dx=ev.clientX-drag.x
    if(!drag.on){
      if(Math.abs(dx)<6)return
      if(Math.abs(dx)<Math.abs(ev.clientY-drag.y)){drag=null;return}
      drag.on=true
      drag.track.classList.add('pulling')
      drag.track.setPointerCapture(ev.pointerId)
    }
    offset=Math.max(-1,Math.min(1,dx/(innerWidth*configuration()/100)))
    if(!reduced())for(const el of drag.track.querySelectorAll('.showObject:not(.retire)'))
      position(el,(el.dataset.act==='step'?+el.dataset.id:0)+offset)
  })
  function release(ev){
    if(!drag||ev.pointerId!==drag.id)return
    if(drag.on){
      blockUntil=performance.now()+340
      drag.track.classList.remove('pulling')
      if(ev.type==='pointerup'&&Math.abs(ev.clientX-drag.x)>Math.min(innerWidth*.08,63))stepStudio(offset>0?-1:1)
      else compose()
    }
    drag=null
  }
  document.addEventListener('pointerup',release)
  document.addEventListener('pointercancel',release)
  document.addEventListener('click',e=>{
    if(performance.now()<blockUntil&&e.target.closest('.turntable')){e.preventDefault();e.stopImmediatePropagation()}
  },true)
  document.addEventListener('keydown',e=>{
    if(e.target.closest('.studio')&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();stepStudio(e.key==='ArrowLeft'?-1:1)}
  })
  window.addEventListener('resize',()=>{if($('.studio')&&!drag)compose()})
  let start
  document.addEventListener('touchstart',ev=>{
    const target=ev.target.closest('.detailGallery .heroPic,#zoom img')
    const p=ev.touches[0]
    start=target&&ev.touches.length===1?{target,x:p.clientX,y:p.clientY}:null
  },{passive:true})
  document.addEventListener('touchend',ev=>{
    if(!start)return
    const {target,x,y}=start,p=ev.changedTouches[0]
    start=null
    const dx=x-p.clientX
    if(ev.touches.length||!target.isConnected||Math.abs(dx)<48||Math.abs(dx)<1.5*Math.abs(y-p.clientY))return
    if(target.closest('#zoom'))return $('#zoom [data-act='+(dx>0?'next':'prev')+']')?.click()
    const tabs='.film button'
    const nodes=Array.from(document.querySelectorAll(tabs))
    if(nodes.length>1){
      const n=nodes.findIndex(t=>t.matches('.on,[aria-pressed=true]'))
      nodes[(n+nodes.length+Math.sign(dx))%nodes.length].click()
    }
  },{passive:true})
  document.addEventListener('touchcancel',()=>{start=null},{passive:true})
}

// Keep the quick links in the same order as the folders. Skip a sole wrapper
// such as "家具" to expose its immediate subcategories without extra clicks.
export function shelfLinks(){
  const children=id=>s.doc.categories.filter(c=>c.parent===id)
  let cats=children(s.cat==='all'?'root':s.cat)
  if(s.cat==='all'&&cats.length===1&&children(cats[0].id).length)cats=children(cats[0].id)
  if(!cats.length&&category())cats=children(category().parent)
  return cats.map(c=>`<button data-act="shelf" data-id="${c.id}" class="${s.cat===c.id?'here':''}">${e(c.name)}</button>`).join('')
}
