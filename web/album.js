import {esc as e,descendants} from './core.js'
import {s,$,icon,category} from './ui.js'

// Cover photographs illustrate rooms, not individual products. Resolve the links
// against the live folder tree; never assume a product, SKU or folder ID exists.
const scenes=[
  {image:'lounge',room:'客廳',title:'居家選物誌',caption:'The Home Edit',alt:'陽光下的胡桃木邊櫃、球燈與皮椅',
    links:[['居家用品',49,41,42,49],['收納櫃',65,62,46,64],['椅子',87,66,84,70]]},
  {image:'suite',room:'臥室',title:'臥室選物',caption:'A Quiet Night',alt:'床頭紙燈與晨光中的亞麻寢具',
    links:[['床頭櫃',50,70,29,72],['床架',73,39,65,48],['床墊',83,73,78,68]]},
  {image:'study',room:'書房',title:'書房選物',caption:'Room to Focus',alt:'斜陽照進書房，木桌上攤著一本書',
    links:[['電腦桌',59,51,30,57],['電腦椅',80,66,76,67]]}
]
let scene='lounge'
const motion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
export function jumpToCollection(){
  $('.catalog')?.scrollIntoView({behavior:motion(),block:'start'})
}
function coverSet(){
  const choices=new Map()
  for(const c of s.doc.categories){
    if(c.name==='家具'||scenes.some(x=>x.links.some(([name])=>name===c.name))){
      const ids=descendants(s.doc,c.id)
      const qty=s.doc.products.filter(p=>ids.includes(p.cat)).length
      if(qty)choices.set(c.name,{...c,qty})
    }
  }
  const result=scenes.map(x=>({...x,pins:x.links.flatMap(([name,x,y,mx,my])=>{
    const folder=choices.get(name)
    return folder?[{...folder,x,y,mx,my}]:[]
  })}))
  return result.filter(x=>x.pins.length||x.image==='lounge')
}
export function cover(){
  if(s.cat!=='all'||s.doc.prefs.mode!=='grid'||!s.doc.products.length)return ''
  const set=coverSet()
  const current=set.find(x=>x.image===scene)||set[0]
  scene=current.image
  const tabs=set.map(x=>`<button data-act="room" data-id="${x.image}" aria-pressed="${x===current}">${x.room}</button>`).join('')
  return `<section class="cover" aria-label="空間選物" aria-roledescription="輪播">
    <div class="stage">${spread(current)}</div>
    ${set.length>1?`<div class="chapters" role="group" aria-label="切換空間">${tabs}</div>`:''}
  </section>`
}
function spread({image,pins,title,caption,alt}){
  const key=image==='suite'?'床架':image==='study'?'電腦桌':''
  const to=pins.find(c=>c.name===key)|| (key&&pins[0])
  if(!pins.length){title='日常選物誌';caption='The Daily Edit'}
  return `<div class="spread ${image}">
    <div class="negative">
      <picture><source media="(max-width: 680px)" srcset="/assets/${image}-square.webp"><img fetchpriority="high" decoding="async" src="/assets/${image}.webp" alt="${alt}" draggable="false"></picture>
      ${pins.map(c=>`<button class="pin" style="--x:${c.x}%;--y:${c.y}%;--mx:${c.mx}%;--my:${c.my}%" data-act="shelf" data-id="${c.id}" aria-label="瀏覽${e(c.name)}，${c.qty} 件商品">
        <i>${icon('plus')}</i><span>${e(c.name)} <small>${c.qty} 件</small></span></button>`).join('')}
    </div>
    <div class="folio" aria-live="polite">
      <em lang="en">${caption}</em><h1>${title}</h1>
      <button class="explore" data-act="${to?'shelf':'discover'}" data-id="${to?.id||''}"><span>${to?'瀏覽'+e(to.name):'探索全部商品'}</span>${icon(to?'nextFolder':'down')}</button>
    </div>
  </div>`
}
let turn=0
export async function room(id){
  const stage=$('.stage'),item=coverSet().find(x=>x.image===id)
  if(!stage||!item)return
  const request=++turn
  if(scene===id)return
  const next=document.createElement('div')
  next.innerHTML=spread(item)
  try{await next.querySelector('img').decode()}catch{return}
  if(!stage.isConnected||turn!==request)return
  scene=id
  const old=stage.lastElementChild
  old.inert=true
  stage.append(next.firstElementChild)
  for(const tab of document.querySelectorAll('.chapters button'))tab.setAttribute('aria-pressed',tab.dataset.id===id)
  if(motion()==='smooth'){
    const animation=stage.lastElementChild.animate([{opacity:0},{opacity:1}],{duration:580,easing:'ease-in-out'})
    await animation.finished.catch(()=>{})
  }
  old.remove()
}
export function registerGestures(){
  let start
  document.addEventListener('touchstart',ev=>{
    const target=ev.target.closest('.cover,.detailGallery .heroPic,#zoom img')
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
    const tabs=target.closest('.cover')?'.chapters button':'.film button'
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
