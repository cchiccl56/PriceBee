import {initializeProjects,library,groupsFor,projectAction} from './projects.js'
import {upgradeLibrary} from './variants.js'
import {installLightbox} from './lightbox.js'
import {installMotion,navigate} from './motion.js'
import {registerGestures} from './album.js'
import {esc as e,selected,choiceKey,rememberChoice,addOffer} from './core.js'
import {s,$,btn as b,byId,api,modal,toast,show,zoom,turn,saveFile,category} from './ui.js'
import {render,syncFolderButton,drawRows,drawBar,photosOf,summary,toggleBranch,refreshChoice,toggleFavorite,refreshPrice,libraryOptions,productDetail,productLinks,paintFavoritePicks,showDifferences,visible} from './view.js'
import {editorAction,editorInput,addPhotos,manage} from './editor.js'
import {exchangeAction,readJson,fileChanged,preload} from './exchange.js'

import {movePicker,browseFolder,confirmMove,installDrag} from './organize.js'

let generation=0,saving=false,timer,undo,failed='',conflict=false,offline=false,initialized=false
const draftKey='PriceBee-draft-v1'
const report=err=>toast(err.message||'操作失敗，請重試')
function stash(){
  try{sessionStorage.setItem(draftKey,JSON.stringify({rev:s.rev,doc:library()}))}
  catch{failed='草稿過大，請勿關閉分頁'}
}
function updateStatus(){
  const el=$('#status')
  if(!el)return
  el.className=failed||conflict||offline?'warn':''
  el.textContent=conflict?'版本衝突 · 處理':failed?'儲存失敗 · 重試':offline?'已離線 · 重試':s.dirty?'儲存中…':s.remote?'已同步':'本機已儲存'
  el.title=failed||el.textContent
}
async function flush(){
  if(saving||conflict||!s.dirty)return
  saving=true;failed='';updateStatus()
  const gen=generation
  try{
    const result=await api('state',{rev:s.rev,doc:library()},'PUT')
    s.rev=result.rev;offline=false
    if(gen===generation){
      s.dirty=false;sessionStorage.removeItem(draftKey)
    }else stash()
  }catch(err){
    failed=err.message;conflict=err.code===409
    toast(failed+'，草稿保留在此分頁')
  }finally{
    saving=false;updateStatus()
    if(!failed&&s.dirty)flush()
  }
}
// Guests retain only their own comparison choices in this tab, never a copy of the catalog.
const visitorKey=id=>'PriceBee-viewer-v1'+(id==='main'?'':':'+id)
function saveViewer(){
  const starred=[],choices=[]
  for(const p of s.doc.products){
    if(p.favorite)starred.push(p.id)
    for(const g of [0,1]){
      const a=selected(p,g)
      if(a&&(a.o||a.v).preferredFor)choices.push([p.id,g,choiceKey(a)])
    }
  }
  try{sessionStorage.setItem(visitorKey(s.doc.id),JSON.stringify({rev:s.rev,starred,choices,groups:s.groups,group:s.group,prefs:s.doc.prefs}))}catch{}
}
function restoreViewer(doc,rev){
  const id=doc.id||'main',groups=groupsFor(id)
  let saved
  try{saved=JSON.parse(sessionStorage.getItem(visitorKey(id)))}catch{}
  if(!saved)return
  const all=new Map(doc.products.map(p=>[p.id,p]))
  for(const id of saved.starred||[])if(all.has(id))all.get(id).favorite=true
  for(const g of [0,1])for(const id of Object.keys(saved.groups?.[g]||{}))if(all.has(id))groups[g][id]=true
  if(saved.rev===rev)for(const [id,g,key] of saved.choices||[])if(all.has(id))rememberChoice(all.get(id),g,key)
  for(const [key,values] of Object.entries({mode:['grid','list','compare'],theme:['dark','light'],sort:['manual','brand','name'],density:['small','normal','large']}))
    if(values.includes(saved.prefs?.[key]))doc.prefs[key]=saved.prefs[key]
  doc.prefs.activeGroup=saved.group===1?'B':'A'
}
function changed(){
  if(s.guest)return saveViewer()
  generation++;s.dirty=true;stash();updateStatus()
  clearTimeout(timer);timer=setTimeout(flush,300)
}
function commit(deleting=false){
  if(!deleting)undo=null
  changed();render()
  if(deleting){undo.gen=generation;toast((deleting===true?'已刪除':deleting)+'，10 秒內可復原',true)}
}
function beforeDelete(){
  undo={doc:structuredClone(library()),project:s.doc.id,groups:structuredClone(s.groups),cat:s.cat,until:Date.now()+10000}
}
Object.assign(s,{render,changed,commit,beforeDelete,updateStatus})
function apply(data){
  undo=null
  const {doc,...metadata}=data
  Object.assign(s,metadata)
  initializeProjects(upgradeLibrary(doc))
  if(!['all','root','@favorites'].includes(s.cat)&&!category())s.cat='all'
  render()
}
function login(msg=''){
  $('#app').innerHTML=`<div class="login"><div class="brand"><img src="/assets/bee.svg?v=11" alt="">PriceBee</div>
    <h2>登入私人資料庫</h2><form id="login"><input type="password" autocomplete="current-password" required placeholder="私人密碼"><p class="warn">${e(msg)}</p><button class="primary">登入</button></form></div>`
  $('#login').onsubmit=async event=>{
    event.preventDefault()
    try{await api('login',{password:$('#login input').value});boot()}
    catch(err){login(err.message)}
  }
}
async function boot(){
  try{
    const data=await api('state')
    let draft
    if(data.guest){
      upgradeLibrary(data.doc)
      for(const book of [data.doc,...data.doc.projects])restoreViewer(book,data.rev)
      let theme
      try{theme=sessionStorage.getItem('PriceBee-visitor-theme')}catch{}
      if(['dark','light'].includes(theme))for(const book of [data.doc,...data.doc.projects])book.prefs.theme=theme
    }
    else try{draft=JSON.parse(sessionStorage.getItem(draftKey))}catch{}
    if(draft){
      s.dirty=true;conflict=draft.rev!==data.rev
      data.doc=draft.doc;data.rev=draft.rev
    }
    apply(data);initialized=true
    if(draft&&!conflict)changed()
    if(conflict)statusDialog()
    if(!s.guest)preload().catch(()=>{})
  }catch(err){
    if(err.code===401)return login()
    $('#app').innerHTML=`<div class="login">${e(err.message)}${b('reload','重新連線')}</div>`
  }
}
async function poll(){
  if(!initialized||document.hidden||saving)return
  try{
    const version=s.rev
    const info=await api('version')
    if(saving||version!==s.rev)return
    offline=false
    if(!!info.guest!==!!s.guest){if(!s.dirty)location.reload();return}
    if(s.guest){
      if(info.rev!==s.rev&&s.notified!==info.rev){
        s.notified=info.rev
        toast('商品資料已更新，重新整理即可查看')
      }
      return
    }
    if(info.rev!==s.rev){
      if(s.dirty){conflict=true}
      else if(!modal.open&&!$('#zoom').open&&!document.activeElement.matches('input,textarea,select')){
        const fresh=await api('state')
        if(!s.dragging&&!s.dirty&&!modal.open&&!saving&&s.rev===version&&fresh.rev>version){
          apply(fresh);toast('已同步其他裝置的修改')
        }
      }
    }else if(s.dirty&&!failed)flush()
  }catch(err){
    offline=true
    if(err.code===401&&!s.dirty&&!modal.open)location.reload()
  }
  updateStatus()
}
function statusDialog(){
  if(conflict||failed){
    show(conflict?'其他裝置已修改資料':'儲存未完成',`<p>${e(failed)}。本分頁保留尚未送出的內容。先下載本頁 JSON 保存備註和價格，再選擇要保留的版本。JSON 不含私人照片檔案。</p><a href="/api/backup" download>下載伺服器目前的完整備份</a>`,
    b('draft','下載本頁 JSON')+b('discard','載入伺服器版本')+(conflict?b('force','以本頁取代','','danger'):b('retry','重試','','primary')))
  }else if(offline)poll()
  else toast(s.remote?'使用私人伺服器，每 8 秒檢查更新':'資料保存在這台電腦，尚未連接雲端')
}
let lastView={mode:'grid',scroll:0}
s.resetView=()=>{
  lastView={mode:'grid',scroll:0}
  undo=null
  if($('#toast [data-act=undo]'))$('#toast').hidden=true
}
function actCategory(id){
  s.cat=id;s.query='';document.body.classList.remove('open')
  if(s.doc.prefs.mode==='compare'){s.doc.prefs.mode=lastView.mode;commit()}else render()
  window.scrollTo(0,0)
}
function enterMode(id){
  if(id===s.doc.prefs.mode)return
  if(id==='compare')lastView={mode:s.doc.prefs.mode,scroll:window.scrollY}
  s.doc.prefs.mode=id;commit()
  window.scrollTo(0,0)
}
async function act(act,id){
  if(s.guest&&!['chooseQuote','project','projects','pickFavorites','links','pair','home','compareNow','favourites','shelf','top','dismiss','browseItem','favorite','details','detailPhoto','branch','menu','cat','theme','clearSearch','returnToItems','mode','group','summary','removePick','zoom','prev','next','unzoom','close','reload','libraryOptions','clearPicks'].includes(act))return
  switch(act){
    case 'project':case 'projects':case 'newProject':case 'renameProject':case 'saveProject':case 'deleteProject':
    case 'mergeModels':case 'mergeConfirmed':case 'moveToProject':case 'transfer':
      return projectAction(act,id)
    case 'pickFavorites':{
      if(s.cat!=='@favorites')return
      const items=visible(), group=s.groups[s.group]
      const clear=items.every(p=>Object.hasOwn(group,p.id))
      for(const p of items){
        if(clear)delete group[p.id]
        else group[p.id]=true
      }
      if(s.guest)saveViewer()
      return paintFavoritePicks()
    }
    case 'chooseQuote':{
      const select=$('#modal .quotePanel [data-select]')
      if(!select||select.value===id)return
      select.value=id
      select.dispatchEvent(new Event('change',{bubbles:true}))
      return
    }
    case 'links':return productLinks(byId(id))
    case 'pair':{
      const group=s.groups[s.group]
      if(Object.hasOwn(group,id))delete group[id]
      else group[id]=true
      if(s.guest)saveViewer()
      render()
      if($('#rows table'))window.scrollTo(0,0)
      return
    }
    case 'top':return window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    case 'home':{
      s.cat='all';s.query='';document.body.classList.remove('open')
      if(s.doc.prefs.mode!=='grid'){s.doc.prefs.mode='grid';commit()}else render()
      window.scrollTo(0,0);return
    }
    case 'dismiss':document.body.classList.remove('open');syncFolderButton();$('.openMenu')?.focus({preventScroll:true});return
    case 'favourites':return actCategory('@favorites')
    case 'shelf':return actCategory(id)
    case 'compareNow':return enterMode('compare')
    case 'browseItem':{
      const items=s.doc.prefs.mode==='compare'?s.doc.products.filter(p=>Object.hasOwn(s.groups[s.group],p.id)):visible()
      if(!items.length)return
      const at=items.findIndex(p=>p.id===$('.details').dataset.item)
      return productDetail(items[(at+items.length+Number(id))%items.length])
    }
    case 'details':return productDetail(byId(id))
    case 'detailPhoto':{
      const index=Number(id)
      const entry=$('.detailGallery')
      const thumb=entry.querySelector(`[data-id="${index}"]`)
      entry.querySelector('.heroPic').innerHTML=thumb.innerHTML
      entry.querySelector('.heroPic').dataset.index=id
      for(const el of entry.querySelectorAll('.film button'))el.classList.toggle('on',el===thumb)
      return
    }
    case 'clearPicks':s.groups[s.group]={};if(s.guest)saveViewer();return render()
    case 'libraryOptions':return libraryOptions()
    case 'favorite':return toggleFavorite(byId(id))
    case 'moveItem':case 'moveBatch':case 'moveFolder':return movePicker(act,id)
    case 'browseFolder':case 'upFolder':return browseFolder(id)
    case 'confirmMove':return confirmMove()
    case 'branch':return toggleBranch(id)
    case 'menu':
      if(s.guest||matchMedia('(max-width: 800px)').matches){
        document.body.classList.toggle('open')
        syncFolderButton()
        if(document.body.classList.contains('open'))$('aside [data-act=dismiss]')?.focus({preventScroll:true})
      }else{
        s.doc.prefs.collapsed=!s.doc.prefs.collapsed
        commit()
      }
      return
    case 'cat':return actCategory(id)
    case 'theme':{
      const theme=s.doc.prefs.theme==='dark'?'light':'dark'
      for(const book of s.projects)book.prefs.theme=theme
      if(s.guest)try{sessionStorage.setItem('PriceBee-visitor-theme',theme)}catch{}
      return commit()
    }
    case 'clearSearch':s.query='';return render()
    case 'returnToItems':
      s.doc.prefs.mode=lastView.mode;commit();window.scrollTo(0,lastView.scroll);return
    case 'mode':return enterMode(id)
    case 'group':s.group=+id;s.doc.prefs.activeGroup=s.group?'B':'A';if(s.guest)saveViewer();return render()
    case 'summary':return summary()
    case 'removePick':{
      const [g,key]=id.includes('|')?id.split('|'):[s.group,id]
      delete s.groups[g][key];if(s.guest)saveViewer();render();if(modal.open)summary();return
    }
    case 'undo':
      if(undo&&undo.until>Date.now()&&undo.gen===generation){
        const item=undo
        initializeProjects(item.doc,item.project)
        s.groups[0]=item.groups[0];s.groups[1]=item.groups[1]
        s.cat=item.cat;commit()
        if(modal.open)manage()
        toast('已復原')
      }else toast('內容已變更或超過復原時間')
      return
    case 'zoom':{
      const index=Number($('#modal[open] .heroPic')?.dataset.index||0)
      return zoom(photosOf(byId(id)),index)
    }
    case 'prev':return turn(-1)
    case 'next':return turn(1)
    case 'unzoom':return $('#zoom').close()
    case 'close':if(!s.editing||!s.formChanged||confirm('放棄尚未儲存的編輯？'))modal.close();return
    case 'logout':if(s.dirty)throw Error('請先儲存草稿');await api('logout',{});location.reload();return
    case 'status':return statusDialog()
    case 'retry':modal.close();return flush()
    case 'draft':return saveFile({pricebee:1,doc:library()},'PriceBee-全部專案草稿')
    case 'discard':
      if(confirm('確定捨棄本頁未儲存的變更？')){sessionStorage.removeItem(draftKey);s.dirty=false;location.reload()}return
    case 'force':{
      const {rev}=await api('version')
      if(!confirm('這會完整取代目前伺服器資料，包括其他裝置的新備註和價格。確定已備份且仍要取代？'))return
      s.rev=rev;conflict=false;modal.close();return flush()
    }
    case 'reload':return location.reload()
  }
  if(['help','copy','import','preview','applyImport','single','export','download','backup','restore'].includes(act))
    return exchangeAction(act,id)
  return editorAction(act,id)
}
// Some touch browsers suppress the next synthesized click after a drag.
// Only activate a tap ending inside Undo and consume its synthetic click.
$('#toast').addEventListener('touchend',ev=>{
  const undo=ev.target.closest('[data-act=undo]')
  if(!undo||ev.touches.length)return
  const {clientX,clientY}=ev.changedTouches[0]
  if(undo.contains(document.elementFromPoint(clientX,clientY))){
    ev.preventDefault()
    undo.click()
  }
},{passive:false})
document.addEventListener('click',ev=>{
  const el=ev.target.closest('[data-act]')
  if(!el||el.disabled)return
  if(el.dataset.act==='copySource'){
    const url=el.closest('.directStore').querySelector('a').href
    try{
      navigator.clipboard.writeText(url).then(()=>toast('已複製商品網址'),()=>window.prompt('複製商品網址',url))
    }catch{window.prompt('複製商品網址',url)}
    return
  }
  navigate(el.dataset.act,()=>act(el.dataset.act,el.dataset.id||'')).catch(report)
})
modal.addEventListener('click',ev=>{
  if(ev.target!==modal||!modal.classList.contains('projectMenu'))return
  const r=modal.getBoundingClientRect()
  if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)modal.close()
})
modal.addEventListener('cancel',ev=>{
  if(s.editing&&s.formChanged&&!confirm('放棄尚未儲存的編輯？'))ev.preventDefault()
})
modal.addEventListener('close',()=>{
  s.editing=false;s.formChanged=false
  if(modal.contains($('#toast')))document.body.append($('#toast'))
})
document.addEventListener('input',ev=>{
  const el=ev.target
  if(el.id==='search'){s.query=el.value;drawRows();window.scrollTo(0,0);return}
  if(modal.contains(el)){editorInput(el).catch(report);return}
  const key=el.dataset.quick
  if(!key||s.guest)return
  const p=byId(el.closest('article').dataset.p)
  let field=key
  if(key==='note')p.note=el.value||null
  else{
    if(!el.validity.valid){el.reportValidity();return}
    const a=selected(p,s.group)
    if(!a)return
    if(!a.o)a.o=addOffer(a.v)
    a.o.price=el.value===''?null:Number(el.value)
    refreshPrice(el,a.o)
    field=a.i?'variants':'offers'
  }
  if(!p.manual.includes(field))p.manual.push(field)
  changed();drawBar()
})
document.addEventListener('change',ev=>{
  const el=ev.target
  if(s.guest&&(el.type==='file'||el.dataset.quick))return
  if(el.dataset.files!=null)return addPhotos(el).catch(report)
  if(el.type==='file')return fileChanged(el).catch(report)
  if(el.dataset.pick){
    const g=s.groups[s.group]
    if(el.checked)g[el.dataset.pick]=true
    else delete g[el.dataset.pick]
    if(s.guest)saveViewer()
    refreshChoice(byId(el.dataset.pick),s.group)
  }
  if(el.dataset.select){
    const group=Number(el.dataset.group)
    const p=byId(el.dataset.select)
    rememberChoice(p,group,el.value)
    // A quote preference is independent of explicit membership in a comparison.
    s.doc.prefs.activeGroup=s.group?'B':'A'
    changed()
    refreshChoice(p,group,true)
  }
  const preference=el.dataset.config||el.id
  if(['density','sort'].includes(preference)){s.doc.prefs[preference]=el.value;commit()}
  if(el.id==='hide'){s.hide=el.checked;showDifferences()}
  if(el.dataset.quick==='price'){
    if(!el.validity.valid)toast('價格須為非負數，已還原上次有效值')
    const p=byId(el.closest('article').dataset.p)
    const select=el.closest('article').querySelector('[data-select]')
    if(!el.validity.valid)drawRows()
    else if(select)select.selectedOptions[0].textContent=selected(p,s.group).label
  }
})
registerGestures()
installLightbox()
installMotion()
installDrag(manage)
document.addEventListener('keydown',ev=>{
  if((ev.key==='ArrowLeft'||ev.key==='ArrowRight')&&!ev.target.matches('select,input,textarea')){
    const dir=ev.key==='ArrowLeft'?-1:1
    if($('#zoom').open)turn(dir)
    else if(modal.open&&$('.detailDialog'))act('browseItem',String(dir)).catch(report)
  }
  if(ev.key==='Escape'&&!modal.open&&!$('#zoom').open&&document.body.classList.contains('open'))act('dismiss')
})
document.addEventListener('dragover',ev=>{if(ev.target.closest('#drop'))ev.preventDefault()})
document.addEventListener('drop',ev=>{
  if(!ev.target.closest('#drop'))return
  ev.preventDefault()
  if(ev.dataTransfer.files.length)readJson(ev.dataTransfer.files[0]).catch(report)
})
window.addEventListener('beforeunload',ev=>{
  if(s.dirty||(s.editing&&s.formChanged&&modal.open)){ev.preventDefault();ev.returnValue=''}
})
window.addEventListener('offline',()=>{offline=true;updateStatus()})
window.addEventListener('online',poll)
document.addEventListener('visibilitychange',poll)
setInterval(poll,8000)
if('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
boot()
const narrow=matchMedia('(max-width: 800px)')
narrow.addEventListener('change',()=>{
  document.body.classList.remove('open')
  document.body.classList.toggle('drawer',!!s.guest||narrow.matches)
  syncFolderButton()
})
