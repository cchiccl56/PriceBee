import {descendants,move,norm,path} from './core.js'
import {s,$,btn as b,category,catLabel,byId,modal,show,toast} from './ui.js'
import {reveal,toggleBranch,toggleFavorite} from './view.js'

function relocate(item,to){
  if(item.cat===to)return
  s.beforeDelete()
  item.cat=to
  if(!item.manual.includes('cat'))item.manual.push('cat')
  reveal(to)
  s.commit('已移至「'+catLabel(to)+'」')
}

// The document stores sibling order in a flat array. Descendants keep their
// original parent IDs, so a move never rewrites products or their field data.
function moveFolder(id,to,position='inside'){
  const folder=category(id), parent=position==='inside'?to:category(to).parent
  const tree=s.doc.categories, subtree=new Set(descendants(s.doc,id))
  if(subtree.has(to))return toast('無法移入自己或子分類')
  if(tree.some(c=>c.id!==id&&c.parent===parent&&norm(c.name)===norm(folder.name)))
    return toast('這裡已有同名分類，請先重新命名')
  if(parent===folder.parent&&position==='inside')return
  const depthChange=path(s.doc,parent).length+1-path(s.doc,id).length
  if(depthChange>0&&[...subtree].some(key=>path(s.doc,key).length+depthChange>64))
    return toast('移動後會超過 64 層分類')
  const reordered=tree.filter(c=>c!==folder)
  const index=position==='inside'?reordered.length:reordered.indexOf(category(to))+(position==='after'?1:0)
  reordered.splice(index,0,folder)
  if(folder.parent===parent&&tree.every((c,i)=>c===reordered[i]))return
  s.beforeDelete()
  const sorting=folder.parent===parent
  folder.parent=parent
  s.doc.categories=reordered
  reveal(parent)
  s.commit(sorting?'已調整順序':'已移至'+(parent==='root'?'最上層':'「'+catLabel(parent)+'」'))
}

let picker
export function movePicker(action,id){
  const folder=action==='moveFolder', item=folder?category(id):byId(id)
  const current=folder?item.parent:item.cat
  const omit=new Set(folder?descendants(s.doc,id):[])
  const destinations=['root',...s.doc.categories.map(c=>c.id)].filter(key=>!omit.has(key))
  picker={id,folder}
  show('移動「'+item.name+'」',`<input type="search" id="findFolder" placeholder="搜尋分類" aria-label="搜尋分類">
    <div class="destinations">${destinations.map(key=>{
      const name=folder&&key==='root'?'最上層':catLabel(key)
      return b('destination',name,key===current?'check':'folder','ghost',key)
    }).join('')}</div><p id="noFolder" hidden>找不到符合的分類</p>`)
  const options=$('.destinations').children
  for(const el of options)el.disabled=el.dataset.id===current
  $('#findFolder').oninput=ev=>{
    const q=norm(ev.target.value)
    for(const el of options)el.hidden=!norm(el.textContent).includes(q)
    $('#noFolder').hidden=[...options].some(el=>!el.hidden)
  }
}
export function chooseDestination(to){
  const {folder,id}=picker
  modal.close()
  if(folder)moveFolder(id,to)
  else relocate(byId(id),to)
}

function targetAt(drag,x,y){
  const hit=document.elementFromPoint(x,y)
  if(!hit)return
  const row=hit.closest('[data-folder]')
  if(row){
    const id=row.dataset.folder
    if(drag.blocked?.has(id))return
    const rect=row.getBoundingClientRect(), ratio=(y-rect.top)/rect.height
    const pos=!drag.folder?'inside':ratio<.27?'before':ratio>.73?'after':'inside'
    return {row,id,pos}
  }
  if(drag.folder){
    const top=hit.closest('[data-top]')
    if(top)return {row:top,id:'root',pos:'inside'}
  }else{
    const nav=hit.closest('[data-act=cat]')
    if(nav&&['root','@favorites'].includes(nav.dataset.id))return {row:nav,id:nav.dataset.id,pos:'inside'}
    const card=hit.closest('article[data-p]')
    if(card&&card.dataset.p!==drag.id&&s.doc.prefs.sort==='manual')
      return {row:card,id:card.dataset.p,pos:'swap'}
  }
}
function drop(drag,target){
  const {id,pos}=target
  if(drag.folder)return moveFolder(drag.id,id,pos)
  const item=byId(drag.id)
  if(pos==='swap'){
    const rows=s.doc.products
    s.beforeDelete()
    move(rows,rows.indexOf(item),rows.indexOf(byId(id)))
    s.commit('已調整順序')
  }else if(id==='@favorites'){
    if(!item.favorite)toggleFavorite(item)
  }else relocate(item,id)
}

// Mouse and touch share the same drop zones. Only dedicated grips intercept
// touch scrolling, and a tap still opens the normal action.
export function installDrag(manage){
  let drag,target,expandTimer,frame,ignoreClick=false
  document.addEventListener('dragstart',ev=>{
    if(ev.target.closest('.pic,.branch,.handle'))ev.preventDefault()
  })
  document.addEventListener('pointerdown',ev=>{
    ignoreClick=false
    if(!ev.isPrimary||ev.button!==0||drag)return
    const el=ev.target, folder=el.closest('[data-folder]'), product=el.closest('article[data-p]')
    if(folder){
      if(!el.closest('.nav,.handle'))return
      if(ev.pointerType==='touch'&&!el.closest('.folderGrip,.handle'))return
    }else if(!product||el.closest('input,select,textarea,button:not(.pic,.name,[data-act=moveItem])')||
             (ev.pointerType==='touch'&&!el.closest('[data-act=moveItem]')))return
    const id=folder?folder.dataset.folder:product.dataset.p
    drag={id,folder,x:ev.clientX,y:ev.clientY,pointer:ev.pointerId}
  })
  function highlight(){
    const next=targetAt(drag,drag.x,drag.y)
    if(next?.row===target?.row&&next?.pos===target?.pos)return
    clearTimeout(expandTimer)
    if(target)delete target.row.dataset.drop
    target=next
    if(!target)return
    target.row.dataset.drop=target.pos
    if(target.pos==='inside'&&target.row.querySelector('[aria-expanded=false]')){
      expandTimer=setTimeout(()=>{toggleBranch(target.id);highlight()},650)
    }
  }
  function scroll(){
    const {x,y}=drag
    const zone=document.elementFromPoint(x,y)?.closest('aside nav,dialog section,main')
    if(zone){
      const page=zone.matches('main'), rect=zone.getBoundingClientRect()
      const dy=y<(page?0:rect.top)+34?-9:y>(page?innerHeight:rect.bottom)-34?9:0
      if(dy){(page?window:zone).scrollBy(0,dy);highlight()}
    }
    frame=requestAnimationFrame(scroll)
  }
  document.addEventListener('pointermove',ev=>{
    if(!drag||drag.pointer!==ev.pointerId)return
    if(!s.dragging){
      if(Math.hypot(ev.clientX-drag.x,ev.clientY-drag.y)<6)return
      s.dragging=true
      document.body.classList.add('dragging')
      if(drag.folder)drag.blocked=new Set(descendants(s.doc,drag.id))
      const ghost=drag.ghost=document.createElement('div')
      ghost.className='dragLabel'
      ghost.textContent=(drag.folder?category(drag.id):byId(drag.id)).name
      const host=modal.open?modal:document.body
      host.append(ghost)
      host.setPointerCapture(ev.pointerId)
      frame=requestAnimationFrame(scroll)
    }
    drag.x=ev.clientX;drag.y=ev.clientY
    drag.ghost.style.left=Math.min(innerWidth-drag.ghost.offsetWidth-6,drag.x+12)+'px'
    drag.ghost.style.top=Math.max(4,drag.y-50)+'px'
    highlight()
  })
  function finish(ev){
    if(!drag||ev.pointerId!=null&&ev.pointerId!==drag.pointer)return
    const source=drag
    drag=null
    if(!s.dragging)return
    ignoreClick=true
    cancelAnimationFrame(frame)
    clearTimeout(expandTimer)
    source.ghost.remove()
    document.body.classList.remove('dragging')
    s.dragging=false
    if(target)delete target.row.dataset.drop
    target=null
    if(ev.type!=='pointerup')return
    const dest=targetAt(source,ev.clientX,ev.clientY)
    if(!dest)return
    const section=modal.open&&$('dialog section'), offset=section?.scrollTop
    drop(source,dest)
    if(section){
      const message=$('#toast')
      manage()
      $('dialog section').scrollTop=offset
      if(!message.hidden)modal.append(message)
    }
  }
  document.addEventListener('pointerup',finish)
  document.addEventListener('pointercancel',finish)
  window.addEventListener('blur',finish)
  document.addEventListener('keydown',ev=>{
    if(s.dragging&&ev.key==='Escape'){ev.preventDefault();finish(ev)}
  })
  document.addEventListener('click',ev=>{
    if(ignoreClick&&ev.detail){ignoreClick=false;ev.preventDefault();ev.stopImmediatePropagation()}
  },true)
}
