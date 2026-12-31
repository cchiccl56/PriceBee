// Validate on both exchange and write. Never use imported fields for authorization.
const fail=(msg,status=400)=>{throw Object.assign(new Error(msg),{status})}
const ok=(condition,msg='資料格式有誤')=>{if(!condition)fail(msg)}
const record=x=>{ok(x&&typeof x==='object'&&!Array.isArray(x),'應為物件');return x}
const list=x=>{ok(x==null||Array.isArray(x),'請使用陣列格式');return x??[]}
const str=(x,required=false,label='欄位')=>{
  ok(x==null||typeof x==='string',label+'必須是文字')
  if(required){ok(x?.trim(),label+'不可空白');return x.trim()}
  return x??null
}
function urlOf(x,required=false){
  if(x==null&&!required)return null
  let u
  try{u=new URL(x)}catch{fail('請提供完整的 HTTP(S) 網址')}
  ok(typeof x==='string'&&x.length<=4096&&/^https?:\/\//i.test(x)&&!u.username&&!u.password&&!/[\s\\]/.test(x),'網址格式錯誤')
  return x
}
const fileId=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const id=x=>{ok(typeof x==='string'&&/^[a-z0-9-]{1,64}$/.test(x),'識別碼無效');return x}
const safeKey=k=>{k=str(k,true,'欄位名稱');ok(!['__proto__','constructor','prototype'].includes(k),'不支援的欄位名稱');return k}
const numeric=x=>Number.isFinite(x)&&Math.abs(x)<=Number.MAX_SAFE_INTEGER
function specsOf(x){
  const out=Object.create(null)
  for(const [name,val] of Object.entries(record(x??{}))){
    const k=safeKey(name)
    ok(!Object.hasOwn(out,k),'規格名稱重複')
    if(val===null||typeof val==='string'||numeric(val))out[k]=val
    else{
      ok(numeric(val?.value),k+' 需要數值和單位')
      out[k]={value:val.value,unit:str(val.unit,true,'單位')}
    }
  }
  return out
}
const currencies=new Set(Intl.supportedValuesOf('currency'))
function quoteOf(x){
  record(x)
  const currency=str(x.currency)
  ok(currency==null||currencies.has(currency),'請使用有效的三碼幣別，例如 TWD')
  const out={currency,merchant:str(x.merchant),url:urlOf(x.url),price_note:str(x.price_note)}
  for(const k of ['price','shipping','installation']){
    ok(x[k]==null||(numeric(x[k])&&x[k]>=0),'價格與費用必須是非負數字或 null')
    out[k]=x[k]??null
  }
  return out
}
// These flags are private app data, accepted only in a saved library or backup.
function readPreferences(raw,p){
  const used=new Set()
  function copy(from,to){
    const flags=from.preferredFor
    if(flags==null)return
    ok(['A','B','AB'].includes(flags),'規格偏好格式有誤')
    for(const group of flags){
      ok(!used.has(group),'同組商品有多筆預設報價')
      used.add(group)
    }
    to.preferredFor=flags
  }
  function offers(src,dest){
    dest.offers.forEach((o,i)=>copy(src.offers[i],o))
  }
  offers(raw,p)
  p.variants.forEach((v,i)=>{
    if(v.offers.length)offers(raw.variants[i],v)
    else copy(raw.variants[i],v)
  })
}
function itemOf(raw,local=false,variant=false){
  const x=record(raw)
  const p={name:str(x.name,true,variant?'款式名稱':'商品名稱'),model:str(x.model),specs:specsOf(x.specs),
    offers:list(x.offers).map(quoteOf),images:list(x.images).map(i=>{
      record(i)
      const img={url:urlOf(i.url,!local),alt:str(i.alt)}
      if(local){
        ok(i.file==null||fileId(i.file),'照片識別碼無效')
        ok(img.url||i.file,'缺少照片來源')
        img.file=i.file??null
      }
      return img
    })}
  if(variant){if(x.source_url)p.source_url=urlOf(x.source_url);return p}
  const a=record(x.analysis??{}),analysis={consumer_reviews:str(a.consumer_reviews),
    source_urls:list(a.source_urls).map(u=>urlOf(u,true))}
  for(const k of ['pros','cons','warnings'])analysis[k]=list(a[k]).map(v=>str(v,true))
  Object.assign(p,{analysis,note:str(x.note),brand:str(x.brand),source_url:urlOf(x.source_url),
    variants:list(x.variants).map(v=>itemOf(v,local,true))})
  if(local){
    Object.assign(p,{id:id(x.id),cat:id(x.cat),manual:[...new Set(list(x.manual).map(k=>str(k,true)))]})
    if(x.favorite===true)p.favorite=true
    readPreferences(x,p)
  }
  else{
    p.category_path=list(x.category_path).map(n=>str(n,true,'分類名稱'))
    ok(p.category_path.length<=64,'分類層級過多')
  }
  return p
}
function fieldsOf(x){
  const used=new Set()
  return list(x).map(f=>{
    const name=safeKey(record(f).name)
    ok(!used.has(name),'欄位重複')
    used.add(name)
    return {name,show:f.show===true}
  })
}
function projectOf(x){
  record(x)
  ok([x.products,x.categories,x.fields].every(Array.isArray),'缺少商品或分類資料')
  const tree=new Map(),names=new Set()
  const categories=x.categories.map(c=>{
    const key=id(record(c).id),parent=id(c.parent),name=str(c.name,true,'分類名稱')
    const pair=parent+'|'+name.replace(/\s+/g,' ').toLowerCase()
    ok(!['all','root'].includes(key)&&!tree.has(key)&&!names.has(pair),'分類重複')
    tree.set(key,parent);names.add(pair)
    return {id:key,parent,name,fields:fieldsOf(c.fields)}
  })
  for(let key of tree.keys()){
    let depth=0
    while(key!=='root'){ok(tree.has(key)&&++depth<=64,'分類層級錯誤');key=tree.get(key)}
  }
  const products=x.products.map(p=>itemOf(p,true))
  ok(new Set(products.map(p=>p.id)).size===products.length,'商品識別碼重複')
  ok(products.every(p=>p.cat==='root'||tree.has(p.cat)),'找不到商品分類')
  const prefs={},src=record(x.prefs)
  for(const [k,vals] of Object.entries({mode:['grid','list','compare'],density:['normal','small','large'],theme:['light','dark'],sort:['manual','name','brand']}))
    if(vals.includes(src[k]))prefs[k]=src[k]
  prefs.collapsed=src.collapsed===true
  if(['A','B'].includes(src.activeGroup))prefs.activeGroup=src.activeGroup
  return {categories,products,prefs,fields:fieldsOf(x.fields)}
}
const shelvesOf=doc=>[doc,...(doc.projects||[])]
function docOf(x){
  const main=projectOf(x)
  if(x.projects===undefined)return main
  const ids=new Set(['main']),names=new Set()
  function title(raw){
    const name=str(raw,true,'專案名稱'),key=name.replace(/\s+/g,' ').toLowerCase()
    ok(name.length<=80&&!names.has(key),'專案名稱太長或重複')
    names.add(key)
    return name
  }
  ok(Array.isArray(x.projects),'專案清單格式錯誤')
  main.name=title(x.name)
  main.projects=x.projects.map(row=>{
    const key=id(record(row).id)
    ok(!ids.has(key)&&!Object.hasOwn(row,'projects'),'專案識別碼重複或層級錯誤')
    ids.add(key)
    return {...projectOf(row),id:key,name:title(row.name)}
  })
  return main
}
const refsOf=doc=>new Set(shelvesOf(doc).flatMap(s=>s.products).flatMap(p=>[p,...p.variants].flatMap(v=>v.images.map(i=>i.file).filter(Boolean))))
