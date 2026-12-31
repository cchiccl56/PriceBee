import {esc as e,clone,newProduct,emptyVariant,emptyOffer,addOffer,move,ensure,norm,path,descendants} from './core.js'
import {reveal} from './view.js'
import {s,$,icon,btn as b,catLabel,byId,category,cats,show,toast,api,photo,upload,zoom,modal,opt,picks} from './ui.js'

let draft,orig,fields,fieldCat,uploads=0
const clean=x=>x.trim()||null
const lines=x=>x.split('\n').map(x=>x.trim()).filter(Boolean)
const bind=(key,label,val,type='text',hint='')=>`<label>${label}<input data-bind="${key}" type="${type}" ${type==='number'?'step="any"':''} placeholder="${e(hint)}" value="${e(val)}"></label>`
const textArea=(key,label,val)=>`<label>${label}<textarea data-bind="${key}" rows="3">${e(val)}</textarea></label>`
const link=url=>/^https?:\/\//i.test(url)?`<a href="${e(url)}" target="_blank" rel="noopener noreferrer">開啟來源 ↗</a>`:''
const parts=()=>draft?[draft,...draft.variants]:[]
function prepare(v,cat){
  v.rows=Object.entries(v.specs).map(([name,x])=>({name,value:x?.value??x,unit:x?.unit||'',numeric:typeof x==='number'||!!x?.unit}))
  for(const f of cat?.fields||[]) if(!Object.hasOwn(v.specs,f.name))v.rows.push({name:f.name,value:null,unit:''})
}
export function edit(id){
  orig=byId(id)
  draft=orig?clone(orig):newProduct(category()?.id||'root')
  if(!orig&&s.cat==='@favorites')draft.favorite=true
  if(!orig) draft.offers.push(emptyOffer())
  parts().forEach((v,i)=>prepare(v,i?null:category(draft.cat)||s.doc))
  drawEditor()
  s.editing=true
  s.formChanged=false
}
function section(v,i){
  const k=`${i}.`
  return `<div class="row" id="variant-${i}"><h3>${i?'款式 '+i:'共用資料'}</h3>${i?b('delVar','移除款式','trash','danger',i):''}</div>
  ${i?`<div class="duo">${bind(k+'name','款式名稱 *',v.name)}${bind(k+'model','款式型號',v.model)}</div>${bind(k+'source_url','款式商品網址',v.source_url)}`:''}
  <h4>照片 · 第一張為封面</h4>
  <div class="photos">${v.images.map((img,j)=>`<div class="thumb"><button class="pic" data-act="viewPic" data-id="${i}:${j}">${photo(img)}</button>
   ${bind(k+'images.'+j+'.alt','說明',img.alt)}${link(img.url)}
   <div class="actions">${b('cover','封面','','',i+':'+j)}${b('leftPic','←','','',i+':'+j,'往前移')}${b('delPic','','close','ghost',i+':'+j,'刪除照片')}</div></div>`).join('')}</div>
  <label>上傳照片<input type="file" multiple accept="image/jpeg,image/png,image/webp" data-files="${i}"></label>
  <div class="line"><input id="url${i}" placeholder="貼上圖片網址（HTTP 或 HTTPS）">${b('urlPic','加入圖片','','',i)}</div>
  <div class="row" id="spec-${i}"><h4>尺寸與規格</h4>${b('addSpec','新增欄位','plus','',i)}</div>
  ${v.rows.map((r,j)=>{
    const base=k+'rows.'+j+'.'
    return `<div class="specRow">${bind(base+'name','欄位',r.name,'text','材質、顏色…')}${bind(base+'value','內容',r.value)}${bind(base+'unit','數值單位',r.unit,'text','cm')}
    ${b('delSpec','','close','ghost',i+':'+j,'刪除規格')}</div>`
  }).join('')}
  <div class="row" id="offer-${i}"><h4>通路報價</h4>${b('addOffer','新增通路','plus','',i)}</div>
  ${v.offers.map((o,j)=>{
    const base=k+'offers.'+j+'.'
    return `<div class="block"><div class="row"><b>通路 ${j+1}</b>${b('delOffer','移除通路','','danger',i+':'+j)}</div><div class="duo">
    ${bind(base+'merchant','販售通路',o.merchant)}${bind(base+'currency','幣別',o.currency)}
    ${[['price','價格'],['shipping','運費'],['installation','安裝費']].map(([f,n])=>bind(base+f,n,o[f],'number','未知')).join('')}
    ${bind(base+'price_note','價格條件',o.price_note)}</div>${bind(base+'url','販售網址',o.url)}${link(o.url)}</div>`
  }).join('')}`
}
function drawEditor(){
  const scroll=$('#editor')?modal.querySelector('section').scrollTop:0
  const a=draft.analysis
  show(orig?'編輯商品':'新增商品',`<div id="editor" class="form">
  <div class="jump">${[['basics','基本資料'],['variant-0','照片'],['spec-0','規格'],['offer-0','報價'],['variants','款式'],['analysis','分析']].map(([key,n])=>b('jump',n,'','ghost',key)).join('')}</div>
  <h3 id="basics">基本資料</h3><small class="contextLabel">${icon('stack')}${e(s.doc.name)}</small>
  ${bind('0.name','商品名稱 *',draft.name)}
  <div class="duo">${bind('0.brand','品牌',draft.brand)}${bind('0.model','型號',draft.model)}</div>
  <label>商品分類<select data-bind="0.cat">${cats(draft.cat)}</select></label>
  ${bind('0.source_url','原始商品網址',draft.source_url)}${link(draft.source_url)}
  ${textArea('0.note','個人備註',draft.note)}
  ${section(draft,0)}
  <h3 id="variants">款式與報價</h3>
  ${draft.variants.map((v,i)=>section(v,i+1)).join('<hr>')}
  <p>不同款式請分別加入對應報價。未知費用留空，確認免費才填 0。</p>
  ${b('addVar','新增尺寸、顏色或其他款式','plus')}
  <hr><h3 id="analysis">GPT 分析</h3><p>清單欄位每行填寫一項。</p>
  ${[['pros','優點'],['cons','缺點'],['consumer_reviews','消費者評價'],['warnings','注意事項'],['source_urls','參考網址']].map(([key,n])=>textArea('0.analysis.'+key,n,Array.isArray(a[key])?a[key].join('\n'):a[key])).join('')}
  </div>`,(orig?b('delete','刪除','trash','danger',orig.id)+b('single','匯出','','',orig.id):'')+
   b('close','取消')+b('saveEdit','儲存商品','check','primary'))
  modal.querySelector('section').scrollTop=scroll
}
function collect(){
  const out=clone(draft)
  for(const v of [out,...out.variants]){
    v.specs=Object.create(null)
    for(const r of v.rows){
      const key=r.name?.trim()
      if(!key && !r.value && !r.unit)continue
      if(!key||Object.hasOwn(v.specs,key)||['__proto__','constructor','prototype'].includes(key)) throw Error('規格名稱空白、無效或重複')
      if(r.unit && (r.value==null||!Number.isFinite(Number(r.value))))throw Error(key+' 的單位須搭配數字，範圍請直接填在內容欄並清空單位')
      v.specs[key]=r.unit?{value:Number(r.value),unit:r.unit}:r.numeric&&r.value!=null&&Number.isFinite(Number(r.value))?Number(r.value):r.value
    }
    delete v.rows
    if(!v.name?.trim())throw Error('請填寫商品與款式名稱')
    v.name=v.name.trim()
    v.offers.forEach(o=>{if(o.currency)o.currency=o.currency.toUpperCase()})
  }
  return out
}
async function saveEditor(){
  if(uploads)throw Error('請稍候，照片仍在儲存中')
  const p=collect()
  const originalDraft=draft
  const test=clone(p)
  for(const v of [test,...test.variants])v.images=v.images.filter(i=>i.url)
  const {rows}=await api('preview',{schema_version:1,products:[test]})
  if(!modal.open||!$('#editor')||originalDraft!==draft)return
  if(rows[0].error)throw Error(rows[0].error)
  for(const k in p){
    if(!['manual','id'].includes(k)&&JSON.stringify(p[k])!==JSON.stringify(orig?.[k])&&!p.manual.includes(k))p.manual.push(k)
  }
  if(orig)Object.assign(orig,p)
  else{
    s.doc.products.unshift(p)
    s.query=''
    if(s.doc.prefs.mode==='compare')s.doc.prefs.mode='grid'
    if(s.cat!=='all'&&s.cat!=='@favorites'&&!descendants(s.doc,s.cat).includes(p.cat))s.cat=p.cat
  }
  s.editing=false;modal.close();s.commit()
}
export async function editorInput(el){
  if(el.dataset.bind){
    s.formChanged=true
    const keys=el.dataset.bind.split('.'), last=keys.pop()
    const obj=keys.reduce((a,k)=>a[k],parts())
    obj[last]=el.type==='number'?(el.value===''?null:Number(el.value)):
      ['pros','cons','warnings','source_urls'].includes(last)?lines(el.value):last==='note'?el.value||null:clean(el.value)
  }
  if(el.dataset.field!=null)fields[+el.dataset.field].name=el.value
  if(el.dataset.visible!=null)fields[+el.dataset.visible].show=el.checked
}
export async function addPhotos(el){
  s.formChanged=true
  const v=parts()[+el.dataset.files]
  uploads++
  try{
    for(const file of el.files){
      if(file.size>10485760){toast('照片大於 10 MB');continue}
      try{v.images.push({file:await upload(file),url:null,alt:null})}catch(err){toast(err.message)}
    }
  }finally{uploads--;if(parts().includes(v)&&modal.open&&$('#editor'))drawEditor()}
}
export function batch(){
  show('批次操作',`<p>${e(s.doc.name)} · 已勾選 ${picks().length} 件商品</p>
    <div class="folderActions">${picks().length>1?b('mergeModels','合併為同款規格','stack','ghost'):''}
      ${s.projects.length>1?b('moveToProject','移動到其他專案','relocate','ghost'):''}</div>`,
    b('deleteBatch','批次刪除','','danger')+b('deselect','取消勾選')+b('moveBatch','移動分類','','primary'))
}
function deleteItems(rows){
  if(!confirm('刪除 '+rows.length+' 件商品？刪除後有 10 秒可復原。'))return
  s.beforeDelete()
  s.doc.products=s.doc.products.filter(p=>!rows.includes(p))
  modal.close();s.commit(true)
}
export function manage(){
  const tree=(id,d=0)=>s.doc.categories.filter(c=>c.parent===id).map(c=>`<div class="row catRow" data-folder="${c.id}" style="--depth:${Math.min(5,d)}">
    <div class="handle" title="拖曳排序或移入資料夾">${icon('grip')}${icon('folder')}<b>${e(c.name)}</b></div>
    <div class="actions">${b('moveFolder','','relocate','ghost',c.id,'移動分類')}${b('folderMenu','','more','ghost',c.id,'「'+c.name+'」的更多操作')}</div></div>`+tree(c.id,d+1)).join('')
  show('管理分類',s.doc.categories.length?`<p class="guide">拖曳名稱到兩列之間可排序，放到資料夾中央可移入。</p>
    <div data-top class="topDrop">${icon('folder')}最上層</div>`+tree('root'):'<p>還沒有分類。</p>',b('newcat','新增分類','plus','primary'))
}
function editFields(id){
  fieldCat=id
  const rows=s.doc.products.filter(p=>p.cat===id)
  fields=(category(id)||s.doc).fields.map(f=>({...f,old:f.name}))
  for(const p of rows)for(const v of [p,...p.variants])for(const name in v.specs)
    if(!fields.some(f=>f.name===name))fields.push({name,old:name,show:true})
  drawFields()
}
function drawFields(){
  show('顯示欄位 · '+catLabel(fieldCat),`<p>勾選要顯示在卡片上的欄位。重新命名或刪除會套用至本分類商品與款式。</p>
    ${fields.map((f,i)=>`<div class="line"><input type="checkbox" aria-label="顯示" data-visible="${i}" ${f.show?'checked':''}>
      <input aria-label="欄位名稱" data-field="${i}" value="${e(f.name)}">
      ${b('fieldUp','↑','','',i)}${b('fieldDown','↓','','',i)}${b('fieldDel','','trash','danger',i,'刪除欄位')}</div>`).join('')}`,
    b('fieldAdd','新增欄位','plus')+b('saveFields','儲存設定','','primary'))
}

function saveFields(){
  const names=fields.map(f=>f.name.trim())
  if(names.some(n=>!n||['constructor','prototype','__proto__'].includes(n))||new Set(names.map(norm)).size!==names.length)throw Error('請檢查空白、無效或重複的欄位名稱')
  const cat=category(fieldCat)||s.doc
  cat.fields=fields.map((f,i)=>({name:names[i],show:f.show}))
  for(const p of s.doc.products.filter(p=>p.cat===fieldCat)){
    for(const v of [p,...p.variants]){
      const old=v.specs
      v.specs=Object.fromEntries(fields.flatMap((f,i)=>f.old&&Object.hasOwn(old,f.old)?[[names[i],old[f.old]]]:[]))
      if(JSON.stringify(old)!==JSON.stringify(v.specs))p.manual.push(v===p?'specs':'variants')
    }
  }
  modal.close();s.commit()
}
export async function editorAction(act,id){
  const [i,j]=id.split(':').map(Number), v=parts()[i]
  if($('#editor')&&['addOffer','delOffer','addSpec','delSpec','addVar','delVar','delPic','cover','leftPic','urlPic'].includes(act))s.formChanged=true
  switch(act){
    case 'add':case 'edit':return edit(id)
    case 'saveEdit':return saveEditor()
    case 'jump':return $('#'+id).scrollIntoView({block:'start'})
    case 'delete':return deleteItems([byId(id)])
    case 'batch':return batch()
    case 'deleteBatch':return deleteItems(picks())
    case 'deselect':s.groups[s.group]={};modal.close();return s.render()
    case 'addOffer':addOffer(v);break
    case 'delOffer':v.offers.splice(j,1);break
    case 'addSpec':v.rows.push({name:'',value:null,unit:''});break
    case 'delSpec':if(v.rows[j].value!=null&&!confirm('移除已填寫的規格？'))return
      v.rows.splice(j,1);break
    case 'addVar':
      if(draft.offers.length===1&&JSON.stringify(draft.offers[0])===JSON.stringify(emptyOffer()))draft.offers=[]
      draft.variants.push({...emptyVariant(),offers:[emptyOffer()],rows:[]});break
    case 'delVar':if(confirm('移除此款式及其報價？')) draft.variants.splice(i-1,1);break
    case 'viewPic':return zoom(v.images,j)
    case 'delPic':v.images.splice(j,1);break
    case 'cover':case 'leftPic':move(v.images,j,act==='cover'?0:j-1);break
    case 'urlPic':{
      const url=$('#url'+i).value.trim()
      if(!/^https?:\/\/[^\s]+$/i.test(url))throw Error('請輸入完整圖片網址')
      uploads++;let file=null
      try{file=(await api('photo',{url})).file} catch{} finally{uploads--}
      if(!modal.open||!$('#editor')||!parts().includes(v))return
      v.images.push({url,file,alt:null});drawEditor()
      if(!file)toast('圖片未儲存，已保留來源網址，請手動補圖')
      return
    }
    case 'manage':return manage()
    case 'folderMenu':
      show(category(id).name,`<div class="folderActions">
        ${b('moveFolder','移動資料夾','relocate','ghost',id)}
        ${b('newcat','新增子分類','plus','ghost',id)}
        ${b('rename','重新命名','edit','ghost',id)}
        ${b('fields','設定欄位','settings','ghost',id)}
        <hr>${b('deleteCat','刪除資料夾','trash','danger',id)}
      </div>`)
      return
    case 'newcat':return show('新增分類',`<label>上層分類<select id="parent">${opt('root','最上層',id||s.cat)}${s.doc.categories.map(c=>opt(c.id,catLabel(c.id),id||s.cat)).join('')}</select></label><label>分類名稱<input id="catName" placeholder="例如 家具"></label>`,b('createCat','建立分類','','primary'))
    case 'rename':return show('重新命名',`<label>分類名稱<input id="catName" value="${e(category(id).name)}"></label>`,b('createCat','儲存','','primary',id))
    case 'createCat':{
      const name=$('#catName').value.trim(), parent=id?category(id).parent:$('#parent').value
      if(!name||s.doc.categories.some(c=>c.parent===parent&&c.id!==id&&norm(c.name)===norm(name)))throw Error('請輸入不重複的分類名稱')
      if(id)category(id).name=name
      else{
        if(path(s.doc,parent).length>=64)throw Error('分類層級過多')
        s.cat=ensure(s.doc,[...path(s.doc,parent),name])
        reveal(parent)
      }
      modal.close();return s.commit()
    }
    case 'deleteCat':case 'confirmCat':{
      const ids=descendants(s.doc,id), items=s.doc.products.filter(p=>ids.includes(p.cat))
      if(act==='deleteCat')return show('刪除「'+catLabel(id)+'」',`<p>將刪除本分類與 ${ids.length-1} 個子分類，影響 ${items.length} 件商品。</p>
        <label>商品處理方式<select id="destination">${cats('root',ids)}${opt('@delete','連同商品全部刪除')}</select></label><p>預設保留商品並移到「未分類」，也可以選擇其他分類。</p>`,b('close','取消')+b('confirmCat','確認刪除','','danger',id))
      const to=$('#destination').value
      if(to==='@delete'&&!confirm('確定連同 '+items.length+' 件商品一起刪除？'))return
      s.beforeDelete()
      if(to==='@delete')s.doc.products=s.doc.products.filter(p=>!items.includes(p))
      else items.forEach(p=>{p.cat=to;p.manual.push('cat')})
      s.doc.categories=s.doc.categories.filter(c=>!ids.includes(c.id))
      if(ids.includes(s.cat))s.cat='all'
      modal.close();return s.commit(true)
    }
    case 'fields':return editFields(id||s.cat)
    case 'fieldAdd':fields.push({name:'',show:true});return drawFields()
    case 'fieldUp':case 'fieldDown':move(fields,i,i+(act==='fieldUp'?-1:1));return drawFields()
    case 'fieldDel':{
      const key=fields[i].old
      if(key&&s.doc.products.some(p=>p.cat===fieldCat&&[p,...p.variants].some(x=>Object.hasOwn(x.specs,key)&&x.specs[key]!=null))&&!confirm('此欄位已有資料，儲存後所有對應值將刪除。確定移除？'))return
      fields.splice(i,1);return drawFields()
    }
    case 'saveFields':return saveFields()
    default:return
  }
  drawEditor()
}
