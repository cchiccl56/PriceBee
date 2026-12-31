export const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const uid = () => crypto.randomUUID()
export const clone = x => structuredClone(x)
export const norm = x => (x || '').trim().replace(/\s+/g,' ').toLowerCase()
export const fmt = x => x == null || x === '' ? '未知' : typeof x === 'object' ? x.value+' '+x.unit : String(x)
export const money = (n,c) => n == null ? '未知' : (c || '幣別未知')+' '+n.toLocaleString('zh-TW',{maximumFractionDigits:12})
export const emptyOffer = () => ({merchant:null,currency:'TWD',price:null,shipping:null,installation:null,url:null,price_note:null})
export const emptyVariant = () => ({name:'',model:null,specs:{},images:[],offers:[]})
export const newProduct = cat => ({...emptyVariant(),cat,id:uid(),manual:[],brand:null,source_url:null,variants:[],note:null,
  analysis:{pros:[],cons:[],warnings:[],consumer_reviews:null,source_urls:[]}})
export const images = p => [p,...p.variants].flatMap(v=>v.images)
export const options = p => [p,...p.variants].flatMap((v,i)=>{
  if(!i && p.variants.length && !v.offers.length) return []
  return (v.offers.length?v.offers:[null]).map((o,j)=>({v,o,i,j,
    label:(i?v.name:'商品本身')+' · '+(o?.merchant||'通路未知')+' · '+money(o?.price,o?.currency)}))
})
// Keep positional keys in the dropdown only. An offer carries its own
// preference even if other offers are deleted or moved.
export const choiceKey=a=>a?a.i+':'+a.j:''
const groupName=g=>g===1?'B':'A'
export function selected(p,group,list=options(p)){
  if(list.length===1)return list[0]
  return list.find(a=>(a.o||a.v).preferredFor?.includes(groupName(group)))
}
export function rememberChoice(p,group,key){
  const name=groupName(group)
  for(const a of options(p)){
    const entry=a.o||a.v
    let flags=(entry.preferredFor||'').replace(name,'')
    if(choiceKey(a)===key)flags=flags?'AB':name
    if(flags)entry.preferredFor=flags
    else delete entry.preferredFor
  }
}
export function addOffer(v){
  const offer=emptyOffer()
  if(!v.offers.length&&v.preferredFor){
    offer.preferredFor=v.preferredFor
    delete v.preferredFor
  }
  v.offers.push(offer)
  return offer
}
export function totals(rows){
  const sums=new Map()
  let incomplete=false
  for(const a of rows){
    const o=a?.o
    if(!o?.currency){ incomplete=true;continue }
    const c=o.currency
    let sum=sums.get(c)||0
    for(const key of ['price','shipping','installation']){
      if(o[key]==null) incomplete=true
      else sum+=o[key]
    }
    if([o.price,o.shipping,o.installation].some(n=>n!=null)) sums.set(c,sum)
  }
  return {incomplete,amounts:[...sums].map(([c,n])=>money(n,c)).join(' ＋ ')||'尚無已知金額'}
}
export function path(doc,id){
  const names=[]
  while(id && id!=='root' && id!=='all'){
    const c=doc.categories.find(x=>x.id===id)
    if(!c) break
    names.unshift(c.name); id=c.parent
  }
  return names
}
export function ensure(doc,names){
  let parent='root'
  for(const raw of names){
    const name=raw.trim()
    if(!name) continue
    let cat=doc.categories.find(c=>c.parent===parent && norm(c.name)===norm(name))
    if(!cat){
      cat={name,id:uid(),parent,fields:[]}
      doc.categories.push(cat)
    }
    parent=cat.id
  }
  return parent
}
export function descendants(doc,id){
  const ids=[id]
  if(id!=='root') for(const k of ids) ids.push(...doc.categories.filter(c=>c.parent===k).map(c=>c.id))
  return ids
}
function sources(p){
  return [p.source_url,...p.offers.map(o=>o.url)].filter(Boolean)
}
export function duplicate(a,b){
  const left=[a,...a.variants],right=[b,...b.variants]
  const models=new Set(left.map(x=>norm(x.model)).filter(Boolean))
  if(a.brand&&norm(a.brand)===norm(b.brand)&&right.some(x=>models.has(norm(x.model))))return true
  const links=new Set(left.flatMap(sources))
  return right.some(v=>sources(v).some(url=>links.has(url)))
}
// Re-importing a single SKU must never overwrite the shared name or redirect
// its sibling finishes to that SKU's photo, price or sales page.
export function matchingVariant(current,incoming){
  if(incoming.variants.length)return
  const hits=current.variants.filter(v=>{
    if(incoming.model&&v.model)return norm(v.model)===norm(incoming.model)
    return sources(v).some(url=>sources(incoming).includes(url))
  })
  return hits.length===1?hits[0]:undefined
}
const filled = x => x!=null && x!=='' && (!Array.isArray(x)||x.length)
export function merge(old,p,overwrite){
  if(overwrite) return {...p,id:old.id,manual:[],...(old.favorite?{favorite:true}:{})}
  const mixed=clone(old)
  const sku=old.variants?.length&&p.variants&&matchingVariant(mixed,p)
  if(sku){
    if(!old.manual.includes('variants')){
      const {specs,offers,images,source_url}=p
      const updated=merge({...sku,manual:[]},{specs,offers,images,source_url},false)
      delete updated.manual
      if(updated.preferredFor&&updated.offers.length){
        if(updated.offers.length===1)updated.offers[0].preferredFor=updated.preferredFor
        delete updated.preferredFor
      }
      Object.assign(sku,updated)
    }
    return mixed
  }
  for(const [k,v] of Object.entries(p)){
    if(['id','manual'].includes(k)||old.manual.includes(k)||!filled(v)) continue
    if(k==='specs'||k==='analysis') mixed[k]={...old[k],...Object.fromEntries(Object.entries(v).filter(([,x])=>filled(x)))}
    else if(k==='note' && old.note) continue
    else if(k==='cat' && v==='root') continue
    else if(k==='images') mixed.images=combinePhotos(old.images,v)
    else if(k==='variants'||k==='offers'){
      for(const fresh of v){
        const match=mixed[k].find(x=>k==='variants' ? norm(x.name)===norm(fresh.name) && x.model===fresh.model && JSON.stringify(x.specs)===JSON.stringify(fresh.specs) :
          x.merchant===fresh.merchant && x.url===fresh.url && x.currency===fresh.currency && x.price_note===fresh.price_note && (x.merchant||x.url))
        if(!match) mixed[k].push(fresh)
        else if(k==='variants'){
          match.images=combinePhotos(match.images,fresh.images)
          match.offers=merge({...match,manual:[]},{offers:fresh.offers},false).offers
          if(match.preferredFor&&match.offers.length){
            if(match.offers.length===1)match.offers[0].preferredFor=match.preferredFor
            delete match.preferredFor
          }
        }else Object.assign(match,Object.fromEntries(Object.entries(fresh).filter(([,x])=>filled(x))))
      }
    }else mixed[k]=v
  }
  return mixed
}
function combinePhotos(old,next){
  const out=clone(old)
  for(const img of next){
    const existing=out.find(i=>img.url && i.url===img.url)
    if(!existing) out.push(img)
    else if(img.file) Object.assign(existing,img)
  }
  return out
}
export function exchange(doc,rows,notes){
  const products=clone(rows).map(p=>{
    p.category_path=path(doc,p.cat)
    for(const k of ['manual','id','cat','favorite']) delete p[k]
    if(!notes) p.note=null
    const publicUrl=url=>{
      if(!url)return null
      const params=new URL(url).searchParams
      return [...params.keys()].some(k=>/^(?:token|access_token|signature|sig|x-amz-signature|x-goog-signature|auth|key|expires|api_key|auth_token|x-amz-security-token)$/i.test(k))?null:url
    }
    p.source_url=publicUrl(p.source_url)
    p.analysis.source_urls=p.analysis.source_urls.filter(publicUrl)
    for(const v of [p,...p.variants]){
      if(v!==p&&v.source_url)v.source_url=publicUrl(v.source_url)
      delete v.preferredFor
      for(const o of v.offers){
        delete o.preferredFor
        o.url=publicUrl(o.url)
      }
      const before=v.images.length
      v.images=v.images.filter(i=>publicUrl(i.url))
        .map(({url,alt})=>({url,alt}))
      if(before>v.images.length){
        const warning=(v===p?'商品':v.name)+'含私人照片，請以完整備份還原。'
        if(!p.analysis.warnings.includes(warning)) p.analysis.warnings.push(warning)
      }
    }
    return p
  })
  return {schema_version:1,products}
}
export function parse(text){
  const s=text.trim(), match=s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  try{return JSON.parse(match?match[1]:s)}
  catch{throw Error('無法解析 JSON，請確認已複製完整內容且沒有多餘文字。')}
}
export function move(arr,i,j){
  if(i>=0 && j>=0 && j<arr.length && i!==j) arr.splice(j,0,arr.splice(i,1)[0])
}
