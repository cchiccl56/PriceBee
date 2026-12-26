import {esc as e} from './core.js'
import {s,$,category} from './ui.js'

// Swiping a detail image never changes the product selection.
export function registerGestures(){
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
