import {esc as e,selected,rememberChoice,addOffer,move,exchange} from './core.js'
import {s,$,btn as b,byId,api,modal,toast,show,zoom,turn,saveFile,category} from './ui.js'
import {render,drawRows,drawBar,photosOf,summary,toggleBranch,refreshChoice} from './view.js'
import {editorAction,editorInput,addPhotos} from './editor.js'
import {exchangeAction,readJson,fileChanged,preload} from './exchange.js'

let generation=0,saving=false,timer,undo,failed='',conflict=false,offline=false,initialized=false
const draftKey='PriceBee-draft-v1'
const report=err=>toast(err.message||'操作失敗，請重試')
function stash(){
  try{sessionStorage.setItem(draftKey,JSON.stringify({rev:s.rev,doc:s.doc}))}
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
    const result=await api('state',{rev:s.rev,doc:s.doc},'PUT')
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
function changed(){
  generation++;s.dirty=true;stash();updateStatus()
  clearTimeout(timer);timer=setTimeout(flush,300)
}
function commit(deleting=false){
  if(!deleting)undo=null
  changed();render()
  if(deleting){undo.gen=generation;toast('已刪除，10 秒內可復原',true)}
}
function beforeDelete(){
  undo={doc:structuredClone(s.doc),cat:s.cat,until:Date.now()+10000}
}
Object.assign(s,{render,commit,beforeDelete,updateStatus})
function apply(data){
  Object.assign(s,data)
  s.doc.prefs={mode:'grid',theme:'light',density:'normal',sort:'manual',...s.doc.prefs}
  if(s.cat!=='all'&&s.cat!=='root'&&!category())s.cat='all'
  render()
}
function login(msg=''){
  $('#app').innerHTML=`<div class="login"><div class="brand"><img src="/assets/bee.svg" alt="">PriceBee</div>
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
    try{draft=JSON.parse(sessionStorage.getItem(draftKey))}catch{}
    if(draft){
      s.dirty=true;conflict=draft.rev!==data.rev
      data.doc=draft.doc;data.rev=draft.rev
    }
    s.group=data.doc.prefs.activeGroup==='B'?1:0
    apply(data);initialized=true
    if(draft&&!conflict)changed()
    if(conflict)statusDialog()
    preload().catch(()=>{})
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
    if(info.rev!==s.rev){
      if(s.dirty){conflict=true}
      else if(!modal.open&&!$('#zoom').open&&!document.activeElement.matches('input,textarea,select')){
        const fresh=await api('state')
        if(!s.dirty&&!modal.open&&!saving&&s.rev===version&&fresh.rev>version){
          const ids=new Set(fresh.doc.products.map(p=>p.id))
          for(const group of s.groups)for(const id of Object.keys(group))if(!ids.has(id))delete group[id]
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
async function act(act,id){
  switch(act){
    case 'branch':return toggleBranch(id)
    case 'menu':if(matchMedia('(max-width: 800px)').matches)document.body.classList.toggle('open')
      else{s.doc.prefs.collapsed=!s.doc.prefs.collapsed;commit()}return
    case 'cat':s.cat=id;s.query='';document.body.classList.remove('open')
      if(s.doc.prefs.mode==='compare'){s.doc.prefs.mode='grid';commit()}else render()
      return
    case 'theme':s.doc.prefs.theme=s.doc.prefs.theme==='dark'?'light':'dark';return commit()
    case 'clearSearch':s.query='';return render()
    case 'mode':s.doc.prefs.mode=id;return commit()
    case 'group':s.group=+id;return render()
    case 'summary':return summary()
    case 'removePick':{
      const [g,key]=id.includes('|')?id.split('|'):[s.group,id]
      delete s.groups[g][key];render();if(modal.open)summary();return
    }
    case 'undo':
      if(undo&&undo.until>Date.now()&&undo.gen===generation){
        s.doc=undo.doc;s.cat=undo.cat;commit();toast('已復原')
      }else toast('內容已變更或超過復原時間')
      return
    case 'zoom':return zoom(photosOf(byId(id)))
    case 'prev':return turn(-1)
    case 'next':return turn(1)
    case 'unzoom':return $('#zoom').close()
    case 'close':if(!s.editing||!s.formChanged||confirm('放棄尚未儲存的編輯？'))modal.close();return
    case 'logout':if(s.dirty)throw Error('請先儲存草稿');await api('logout',{});location.reload();return
    case 'status':return statusDialog()
    case 'retry':modal.close();return flush()
    case 'draft':return saveFile(exchange(s.doc,s.doc.products,true),'PriceBee-草稿')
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
document.addEventListener('click',ev=>{
  const el=ev.target.closest('[data-act]')
  if(!el||el.disabled)return
  act(el.dataset.act,el.dataset.id||'').catch(report)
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
  if(el.id==='search'){s.query=el.value;drawRows();return}
  if(modal.contains(el)){editorInput(el).catch(report);return}
  const key=el.dataset.quick
  if(!key)return
  const p=byId(el.closest('article').dataset.p)
  let field=key
  if(key==='note')p.note=el.value||null
  else{
    if(!el.validity.valid){el.reportValidity();return}
    const a=selected(p,s.group)
    if(!a)return
    if(!a.o)a.o=addOffer(a.v)
    a.o.price=el.value===''?null:Number(el.value)
    field=a.i?'variants':'offers'
  }
  if(!p.manual.includes(field))p.manual.push(field)
  changed();drawBar()
})
document.addEventListener('change',ev=>{
  const el=ev.target
  if(el.dataset.files!=null)return addPhotos(el).catch(report)
  if(el.type==='file')return fileChanged(el).catch(report)
  if(el.dataset.pick){
    const g=s.groups[s.group]
    if(el.checked)g[el.dataset.pick]=true
    else delete g[el.dataset.pick]
    refreshChoice(byId(el.dataset.pick),s.group)
  }
  if(el.dataset.select){
    const group=Number(el.dataset.group)
    const p=byId(el.dataset.select)
    rememberChoice(p,group,el.value)
    s.groups[group][p.id]=true
    s.doc.prefs.activeGroup=s.group?'B':'A'
    changed()
    refreshChoice(p,group)
  }
  if(['density','sort'].includes(el.id)){s.doc.prefs[el.id]=el.value;commit()}
  if(el.id==='hide'){s.hide=el.checked;drawRows()}
  if(el.dataset.quick==='price'){
    if(!el.validity.valid)toast('價格須為非負數，已還原上次有效值')
    const p=byId(el.closest('article').dataset.p)
    const select=el.closest('article').querySelector('[data-select]')
    if(!el.validity.valid)drawRows()
    else if(select)select.selectedOptions[0].textContent=selected(p,s.group).label
  }
})
let drag
document.addEventListener('dragstart',ev=>{
  const a=ev.target.closest('article')
  if(!a||s.doc.prefs.sort!=='manual'||ev.target.matches('input,textarea'))return
  drag=a.dataset.p;ev.dataTransfer.setData('text/plain',drag)
})
document.addEventListener('dragend',()=>{drag=null})
document.addEventListener('dragover',ev=>{if(ev.target.closest('#drop,article'))ev.preventDefault()})
document.addEventListener('drop',ev=>{
  if(ev.target.closest('#drop')){
    ev.preventDefault();if(ev.dataTransfer.files.length)readJson(ev.dataTransfer.files[0]).catch(report)
  }else if(drag&&ev.target.closest('article')){
    ev.preventDefault()
    const rows=s.doc.products
    move(rows,rows.indexOf(byId(drag)),rows.indexOf(byId(ev.target.closest('article').dataset.p)));commit()
  }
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
