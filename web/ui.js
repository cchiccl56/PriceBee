import {esc as e,path} from './core.js'
const icons={
 minus:'M4 12h16',
 link:'M10 14a5 5 0 0 0 7.1 0l3-3A5 5 0 0 0 13 4l-1.8 1.8M14 10a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 20l1.8-1.8',
 folderPlus:'M3 6a2 2 0 0 1 2-2h5l2 3h8a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v7m-3.5-3.5h7',
 panel:'M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM9 4v16',
 sort:'M3 6h11M3 12h8M3 18h5m10-13v14m-4-4 4 4 4-4',
 down:'m6 9 6 6 6-6',
 note:'M5 3h14a1 1 0 0 1 1 1v10l-6 7H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM14 21v-7h6M8 8h8M8 12h3',
 sum:'M18 6V4H5l8 8-8 8h13v-2',
 help:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3m0 3h.01',
 density:'M4 5h16M4 10h16M4 15h16M4 20h16',
 stack:'m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
 logout:'M10 4H5v16h5m5-13 5 5-5 5m5-5H9',
 back:'M20 12H4m7-7-7 7 7 7', nextFolder:'m9 6 6 6-6 6',
 user:'M15.8 8a3.8 3.8 0 1 1-7.6 0 3.8 3.8 0 1 1 7.6 0M4 21c0-8 16-8 16 0',
 star:'M12 21S2 14.9 2 8.7C2 3.2 9 1.9 12 7c3-5.1 10-3.8 10 1.7C22 14.9 12 21 12 21Z',
 grip:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
 relocate:'M3 18V5h7l2 3h9v4M3 18h6m3-1h9m-4-4 4 4-4 4',
 menu:'M3 5h18M3 12h18M3 19h18', plus:'M12 5v14M5 12h14', close:'M6 6l12 12M18 6 6 18',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 list:'M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2',
 compare:'M3 5h7v14H3zM14 5h7v14h-7z', folder:'M3 6a2 2 0 0 1 2-2h5l2 3h8a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
 upload:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5', download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
 box:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 4.5l9 5',
 inbox:'M3 13l3-9h12l3 9v6H3zM3 13h5l2 3h4l2-3h5',
 moon:'M21 13a9 9 0 1 1-10-10 8 8 0 0 0 10 10Z',
 sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
 edit:'M4 16L16 4l4 4L8 20H4zM14 6l4 4', image:'M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4M16 8h.1',
 settings:'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9M6 4h4v4H6zM14 10h4v4h-4zM8 16h4v4H8z',
 copy:'M9 9h11v12H9zM15 6V3H4v12h2', more:'M5 12h.3m6.6 0h.3m6.5 0h.3',
 storage:'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
 check:'M4 12l5 5 11-11', search:'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
 trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
}
export const icon=k=>`<svg class="ic icon-${k}" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>`
export const btn=(act,label,ic='',cls='',id='',title=label)=>`<button type="button" data-act="${act}" data-id="${e(id)}" class="${cls}" title="${e(title)}" aria-label="${e(title)}">${ic?icon(ic):''}${label?`<span>${e(label)}</span>`:''}</button>`
export const opt=(val,name,sel)=>`<option value="${e(val)}" ${val===sel?'selected':''}>${e(name)}</option>`
export const $=q=>document.querySelector(q)
export const modal=$('#modal')
export const s={doc:null,rev:0,cat:'all',group:0,groups:[{},{}],query:'',hide:false,status:'',dirty:false}
export const category=(id=s.cat)=>s.doc.categories.find(c=>c.id===id)
export const catLabel=id=>id==='@favorites'?'我的最愛':id==='all'?'全部商品':id==='root'?'未分類':path(s.doc,id).join(' › ')
export const cats=(sel,omit=[])=>opt('root','未分類',sel)+s.doc.categories.filter(c=>!omit.includes(c.id)).map(c=>opt(c.id,catLabel(c.id),sel)).join('')
export const byId=id=>s.doc.products.find(p=>p.id===id)
export const picks=(group=s.group)=>s.doc.products.filter(p=>Object.hasOwn(s.groups[group],p.id))
export function show(title,body,footer='',wide=false){
  if(modal.contains($('#toast')))document.body.append($('#toast'))
  modal.className=wide?'wide':''
  modal.innerHTML=`<header><h2>${e(title)}</h2>${btn('close','','close','ghost','','關閉')}</header><section>${body}</section>${footer?'<footer>'+footer+'</footer>':''}`
  if(!modal.open) modal.showModal()
  modal.querySelector('section').scrollTop=0
}
let timer
export function toast(msg,undo=false){
  clearTimeout(timer)
  const t=$('#toast')
  modal.open?modal.append(t):document.body.append(t)
  t.innerHTML=e(msg)+(undo?btn('undo','復原','','primary'):'')
  t.hidden=false
  timer=setTimeout(()=>{t.hidden=true},undo?10000:4300)
}
export async function api(path,body,method=body?'POST':'GET'){
  const form=body instanceof FormData
  let r
  try{
    r=await fetch('/api/'+path,{method,headers:body&&!form?{'Content-Type':'application/json'}:{},
      body:form?body:JSON.stringify(body),signal:AbortSignal.timeout(path==='restore'?180000:30000)})
  }catch{throw Error('連線中斷，請檢查網路或確認 PriceBee 已啟動')}
  const result=await r.json().catch(()=>({error:'伺服器回應有誤'}))
  if(!r.ok||result.error) throw Object.assign(Error(result.error),{code:r.status})
  return result
}
export async function upload(input){
  const form=new FormData()
  form.append('file',input)
  return (await api('photo',form)).file
}
export function saveFile(data,name){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  a.download=name+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export function photo(img){
  return img?.file?`<img src="/api/photo/${e(img.file)}" alt="${e(img.alt||'商品照片')}" loading="lazy">`:
    `<div class="placeholder">${icon('image')}${img?'圖片未儲存':'尚無照片'}</div>`
}
let gallery,index
export function zoom(imgs,i=0){
  if(!imgs.length)return toast(s.guest?'此商品尚無照片':'可在編輯商品時加入照片')
  gallery=imgs;index=(i+imgs.length)%imgs.length
  const d=$('#zoom')
  d.innerHTML=`<header>${e(gallery[index].alt)}　${index+1} / ${imgs.length}${btn('unzoom','','close','ghost','','關閉照片')}</header>${photo(gallery[index])}${imgs.length>1?`<footer>${btn('prev','上一張')}${btn('next','下一張')}</footer>`:''}`
  if(!d.open)d.showModal()
}
export function turn(step){zoom(gallery,index+step)}

