import {uid,esc as e,norm,money,path,ensure} from './core.js'
import {combineModels} from './variants.js'
import {s,$,modal,show,icon,btn as b,toast,photo,picks,byId,opt} from './ui.js'

const lastKey=()=>s.guest?'PriceBee-visitor-project':'PriceBee-owner-project'
const defaults={mode:'grid',theme:'light',density:'normal',sort:'manual'}
const temporary=new Map()
export const projectById=id=>s.projects.find(p=>p.id===id)
export function groupsFor(id){
  if(!temporary.has(id))temporary.set(id,[{},{}])
  return temporary.get(id)
}

export function initializeProjects(library,current=s.doc?.id){
  const {projects,...main}=library
  s.projects=[{...main,id:'main'},...projects]
  for(const p of s.projects){
    p.prefs={...defaults,...p.prefs}
    const ids=new Set(p.products.map(x=>x.id))
    for(const group of groupsFor(p.id))for(const key in group)if(!ids.has(key))delete group[key]
  }
  if(!current)try{current=localStorage.getItem(lastKey())}catch{}
  activate(projectById(current)||s.projects[0],false)
}
// Keep v1 top-level products readable, alongside independent sibling projects.
// Even while editing a second project, PUT, draft recovery and ZIP use the full library.
export function library(){
  const [{id,...main},...projects]=s.projects
  return {...main,projects}
}
export function replaceCurrent(doc){
  s.projects[s.projects.indexOf(s.doc)]=doc
  s.doc=doc
}
function activate(book,reset=true){
  const changed=s.doc?.id!==book.id
  s.doc=book
  s.groups=groupsFor(book.id)
  s.group=book.prefs.activeGroup==='B'?1:0
  if(book.prefs.mode==='compare'&&!Object.keys(s.groups[s.group]).length)book.prefs.mode='grid'
  if(reset||changed){
    s.cat='all';s.query='';s.hide=false
    document.body.classList.remove('open')
    s.resetView?.()
  }
  try{localStorage.setItem(lastKey(),book.id)}catch{}
}
export function projectSwitch(){
  return `<button type="button" class="projectTrigger" data-act="projects" aria-haspopup="dialog" title="切換專案 · ${e(s.doc.name)}"><span>${e(s.doc.name)}</span>${icon('down')}</button>`
}
function menu(){
  const rows=s.projects.map(p=>{
    const current=p===s.doc
    return `<div class="projectRow">
      <button data-act="project" data-id="${p.id}" aria-current="${current}">
        <span class="projectGlyph">${icon('stack')}</span>
        <span>${e(p.name)}<small>${p.products.length} 件商品 · ${p.products.filter(i=>i.favorite).length} 件最愛</small></span>
        ${current?icon('check'):''}
      </button>${s.guest?'':b('renameProject','','edit','ghost',p.id,'重新命名「'+p.name+'」')}
    </div>`
  }).join('')
  show('採購專案',rows,s.guest?'':b('newProject','新增專案','plus','ghost'))
  modal.classList.add('projectMenu')
  const rect=$('.projectTrigger').getBoundingClientRect()
  modal.style.setProperty('--anchor',Math.max(12,rect.left-8)+'px')
}
function editProject(id){
  const p=projectById(id)
  show(p?'編輯專案':'新增專案',`<form id="projectForm">
    <label>專案名稱<input name="name" id="projectName" required maxlength="80" value="${e(p?.name)}" placeholder="例如 書房改造" autocomplete="off"></label>
    ${p?'':'<p>商品、分類、最愛與比較清單會分開管理。</p>'}
    ${s.remote&&s.locked?'<small>持有網址的訪客可瀏覽專案名稱與商品，看不到你的最愛和個人備註。</small>':''}
  </form>`,(p&&p.id!=='main'&&!p.products.length&&!p.categories.length?b('deleteProject','刪除空專案','','danger',p.id):'')+
  b('projects','取消','','ghost')+b('saveProject',p?'儲存':'建立專案','','primary',id))
  $('#projectForm').onsubmit=ev=>{ev.preventDefault();$('[data-act=saveProject]').click()}
  $('#projectName').focus()
  $('#projectName').select()
}
function saveProject(id){
  const input=$('#projectName'),name=input.value.trim()
  if(!name||s.projects.some(p=>p.id!==id&&norm(p.name)===norm(name))){
    input.focus()
    return toast(name?'已有相同名稱的專案':'請輸入專案名稱')
  }
  if(id)projectById(id).name=name
  else{
    const book={id:uid(),name,products:[],categories:[],fields:[],prefs:{...s.doc.prefs,mode:'grid',activeGroup:'A'}}
    s.projects.push(book)
    activate(book)
    window.scrollTo(0,0)
  }
  modal.close();s.commit()
}
function mergePreview(){
  const rows=picks()
  if(rows.length<2)return toast('請勾選至少兩件同款商品')
  if(new Set(rows.map(p=>norm(p.brand)).filter(Boolean)).size>1)return toast('品牌不同，請只選同品牌商品')
  const draft=combineModels(rows)
  show('合併為同款規格',`<p>將 ${rows.length} 件合成一張商品卡，保留每款的照片、型號、價格及網址。使用第一件的分類，任一件已收藏就會保留愛心。</p>
    <label>商品名稱<input id="familyTitle" value="${e(draft.name)}"></label>
    <div class="mergeRows">${draft.variants.map(v=>`<label class="mergeRow">${photo(v.images[0])}<span><input aria-label="規格名稱" value="${e(v.name)}"><small>${e([v.model,...v.offers.map(o=>money(o.price,o.currency))].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</div>`,
    b('close','取消','','ghost')+b('mergeConfirmed','合併 '+draft.variants.length+' 種規格','','primary'))
}
function mergeConfirmed(){
  const rows=picks(), title=$('#familyTitle').value.trim()
  const labels=[...modal.querySelectorAll('.mergeRow input')].map(i=>i.value.trim())
  if(!title||labels.some(l=>!l)||new Set(labels.map(norm)).size!==labels.length)
    return toast('請填寫商品名稱，並為每種規格取不同名稱')
  const combined=combineModels(rows,title)
  combined.brand=rows.find(p=>p.brand)?.brand||null
  combined.variants.forEach((v,i)=>v.name=labels[i])
  s.beforeDelete()
  s.doc.products=s.doc.products.filter(p=>p===rows[0]||!rows.includes(p)).map(p=>p===rows[0]?combined:p)
  for(const group of s.groups)for(const p of rows.slice(1)){
    if(Object.hasOwn(group,p.id))group[combined.id]=true
    delete group[p.id]
  }
  if(s.doc.prefs.mode==='compare')s.doc.prefs.mode='grid'
  s.query='';s.cat=combined.cat==='root'?'all':combined.cat
  modal.close();s.commit('已合併為 '+labels.length+' 種規格')
}
function moveToProject(id){
  const rows=id?[byId(id)]:picks()
  show('移動到其他專案',`<p>將「${e(id?rows[0].name:rows.length+' 件商品')}」和最愛標記一起移動，保留原分類路徑。</p>
    <label>目的專案<select id="targetProject">${s.projects.filter(p=>p!==s.doc).map(p=>opt(p.id,p.name)).join('')}</select></label>`,
    b('close','取消','','ghost')+b('transfer','移動商品','','primary',id))
}
function transfer(id){
  const target=projectById($('#targetProject').value)
  const rows=id?[byId(id)]:picks()
  if(!target||target===s.doc||!rows.length)return
  s.beforeDelete()
  for(const p of rows){
    const cat=ensure(target,path(s.doc,p.cat))
    for(const g of s.groups)delete g[p.id]
    target.products.push({...p,cat,id:target.products.some(x=>x.id===p.id)?uid():p.id})
  }
  s.doc.products=s.doc.products.filter(p=>!rows.includes(p))
  modal.close();s.commit('已移到「'+target.name+'」')
}
export function projectAction(act,id){
  switch(act){
    case 'projects':return menu()
    case 'project':{
      const book=projectById(id)
      modal.close()
      if(!book||book===s.doc)return
      activate(book)
      window.scrollTo(0,0);s.render()
      return
    }
    case 'renameProject':case 'newProject':return editProject(id)
    case 'saveProject':return saveProject(id)
    case 'deleteProject':{
      const book=projectById(id)
      if(!book||id==='main'||book.products.length||book.categories.length||!confirm('刪除空專案「'+book.name+'」？'))return
      s.projects=s.projects.filter(p=>p!==book)
      temporary.delete(id)
      if(s.doc===book)activate(s.projects[0])
      modal.close();s.commit();return
    }
    case 'mergeModels':return mergePreview()
    case 'mergeConfirmed':return mergeConfirmed()
    case 'moveToProject':return moveToProject(id)
    case 'transfer':return transfer(id)
  }
}
