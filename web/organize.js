import {descendants,move,norm,path,uid,esc as e} from './core.js'
import {s,$,btn as b,icon,picks,category,catLabel,byId,modal,show,toast} from './ui.js'
import {reveal,toggleBranch,toggleFavorite} from './view.js'

function relocate(items,to){
  const changed=items.filter(item=>item.cat!==to)
  if(!changed.length)return
  s.beforeDelete()
  for(const item of changed){
    item.cat=to
    if(!item.manual.includes('cat'))item.manual.push('cat')
  }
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

// Browsing never changes the document. Only the footer commits a move.
let picker
const rootLabel='最上層'
function folderName(key){
  return key==='root'?rootLabel:key==='@unfiled'?'未分類':category(key).name
}
export function movePicker(action,id){
  const folder=action==='moveFolder', batch=action==='moveBatch'
  const items=folder?[]:batch?picks():[byId(id)]
  const name=folder?category(id).name:batch?items.length+' 件商品':items[0].name
  const current=folder?category(id).parent:items.every(p=>p.cat===items[0].cat)?items[0].cat:null
  const omit=new Set(folder?descendants(s.doc,id):[])
  picker={id,folder,items,current:!folder&&current==='root'?'@unfiled':current,
    options:s.doc.categories.filter(c=>!omit.has(c.id))}
  show('移動「'+name+'」',`<div class="folderBrowser">
    ${!folder&&s.projects.length>1?`<div class="projectTarget">${icon('stack')}<span>${e(s.doc.name)}</span>${b('moveToProject','其他專案','relocate','ghost',batch?'':id)}</div>`:''}
    <div class="folderPath"></div>
    <div class="folderControls"><label class="folderSearch">${icon('search')}<input id="findFolder" type="search" placeholder="搜尋資料夾" aria-label="搜尋所有資料夾"></label>
      ${b('makeFolder','新增資料夾','folderPlus','ghost')}</div>
    <form id="folderForm" hidden>
      <div class="line">${icon('folder')}<input autocomplete="off" id="newFolderName" placeholder="資料夾名稱" aria-label="資料夾名稱" required>
      ${b('cancelFolder','','close','ghost','','取消新增')}<button class="primary">建立</button></div>
      <small class="warn" role="alert"></small>
    </form>
    <div class="destinations" aria-label="目的地"></div></div>`,
    `<div class="moveTarget" aria-live="polite"></div>`+b('close','取消')+b('confirmMove','移到這裡','','primary'))
  modal.classList.add('moveDialog')
  $('#findFolder').oninput=drawDestinations
  $('[data-act=makeFolder]').onclick=()=>editFolderName(true)
  $('[data-act=cancelFolder]').onclick=()=>editFolderName(false)
  $('#folderForm').onsubmit=createDestination
  $('#folderForm').onkeydown=ev=>{
    if(ev.key==='Escape'&&!ev.isComposing){ev.preventDefault();editFolderName(false)}
  }
  browseFolder('root')
}
function editFolderName(open){
  $('#folderForm').hidden=!open
  $('.folderControls').hidden=open
  $('#newFolderName').value=''
  $('#findFolder').value=''
  $('#folderForm small').textContent=''
  drawDestinations()
  if(open)$('#newFolderName').focus()
}
function createDestination(ev){
  ev.preventDefault()
  const name=$('#newFolderName').value.trim(), parent=picker.at
  const error=$('#folderForm small')
  if(!name)return error.textContent='請輸入資料夾名稱'
  if(parent==='@unfiled'||path(s.doc,parent).length>=64)return error.textContent='此處無法新增子資料夾'
  if(s.doc.categories.some(c=>c.parent===parent&&norm(c.name)===norm(name)))
    return error.textContent='這一層已有同名資料夾'
  const created={id:uid(),name,parent,fields:[]}
  s.doc.categories.push(created)
  picker.options.push(created)
  reveal(parent)
  s.commit()
  browseFolder(created.id)
  $('[data-act=confirmMove]').focus({preventScroll:true})
}
export function browseFolder(key){
  picker.at=key
  $('#folderForm').hidden=true
  $('.folderControls').hidden=false
  $('[data-act=makeFolder]').hidden=key==='@unfiled'
  $('#findFolder').value=''
  const trail=[key]
  while(trail[0]!=='root')trail.unshift(category(trail[0])?.parent||'root')
  $('.folderPath').innerHTML=b('upFolder','','back','ghost',trail.at(-2)||'root','上一層')+
    `<div class="crumbs">${trail.map(k=>k===key?`<strong aria-current="location">${e(folderName(k))}</strong>`:
      b('browseFolder',folderName(k),'','ghost',k)).join(icon('nextFolder'))}</div>`
  $('[data-act=upFolder]').disabled=key==='root'
  const crumbs=$('.crumbs')
  crumbs.scrollLeft=crumbs.scrollWidth
  drawDestinations()
}
function drawDestinations(){
  const {at,folder,current,options}=picker
  const q=norm($('#findFolder').value)
  const ids=options.filter(c=>q?norm(c.name).includes(q):c.parent===at).map(c=>c.id)
  if(!folder&&(q?'未分類'.includes(q):at==='root'))ids.unshift('@unfiled')
  const list=$('.destinations')
  list.innerHTML=ids.map(key=>{
    const parent=category(key)?.parent
    const hint=q&&parent?`<small>${e(parent==='root'?rootLabel:catLabel(parent))}</small>`:''
    return `<button class="ghost" data-act="browseFolder" data-id="${key}">
      ${icon(key==='@unfiled'?'inbox':'folder')}<span>${e(folderName(key))}${hint}</span>
      ${key===current?'<small class="here">目前位置</small>':''}${icon('nextFolder')}</button>`
  }).join('')||`<p>${q?'找不到符合的資料夾':at==='@unfiled'?'商品將不屬於任何分類。':'此層沒有其他資料夾'}</p>`
  list.scrollTop=0
  const needsFolder=!folder&&at==='root', creating=!$('#folderForm').hidden
  list.inert=creating
  modal.classList.toggle('creatingFolder',creating)
  $('.moveTarget').textContent=creating?'建立於「'+folderName(at)+'」':q?'請選擇搜尋結果':needsFolder?'請選擇目的地':at===current?'目前已在這裡':'移至「'+folderName(at)+'」'
  const ok=$('[data-act=confirmMove]')
  ok.disabled=creating||!!q||needsFolder||at===current
  ok.querySelector('span').textContent=folder&&at==='root'?'移到最上層':'移到這裡'
}
export function confirmMove(){
  const {folder,id,at,items}=picker
  if($('[data-act=confirmMove]').disabled)return
  modal.close()
  if(folder)moveFolder(id,at)
  else relocate(items,at==='@unfiled'?'root':at)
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
  }else relocate([item],id)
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
    if(s.guest||!ev.isPrimary||ev.button!==0||drag)return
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
