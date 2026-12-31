// Only Sites may supply the trusted identity header. Never expose bare Workers.
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow, noarchive',
  'Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; form-action 'self'"}
const json=(data,status=200)=>Response.json(data,{status,headers})
const enc=new TextEncoder()
const empty=()=>({categories:[],products:[],fields:[],prefs:{}})
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('')
const maxPhoto=10485760

// An explicit catalogue projection keeps new library fields private by default.
// Never publish arbitrary source, tracking, shopping-list, signed or private URLs.
// Strip the query and fragment from known public IKEA product paths only.
function storefront(value){
  if(!value)return
  try{
    const u=new URL(value)
    if(u.origin==='https://www.ikea.com.tw'&&!u.username&&!u.password&&
      /^\/(?:zh|en)\/products\/(?:[a-z0-9-]+\/){1,4}[a-z0-9-]+-(?:spr|art)-\d{8}\/?$/i.test(u.pathname))
      return u.origin+u.pathname
  }catch{}
}
function guestProject(doc){
  function part(v,p){
    const {name,model,specs,images,offers,source_url}=v
    return {name,model,specs:specsOf(specs),source_url:storefront(source_url)||cataloguePage(p,v),
      images:images.filter(i=>fileId(i.file)).map(({file})=>({file})),
      offers:offers.map(({merchant,currency,price,shipping,installation,price_note,url})=>
        ({merchant,currency,price,shipping,installation,price_note,url:storefront(url)}))}
  }
  return {id:doc.id,name:doc.name,prefs:{},fields:[],
    categories:doc.categories.map(({id,name,parent})=>({id,name,parent,fields:[]})),
    products:doc.products.map(p=>{
      const {id,cat,brand,variants,analysis:{pros,cons,consumer_reviews,warnings}}=p
      return {id,cat,brand,...part(p,p),variants:variants.map(v=>part(v,p)),analysis:{pros,cons,consumer_reviews,warnings}}
    })}
}
function guestLibrary(doc){
  return {...guestProject(doc),projects:doc.projects.map(guestProject)}
}

async function readBounded(stream,max){
  ok(stream,'檔案沒有內容')
  const reader=stream.getReader(),chunks=[]
  let size=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    size+=value.byteLength
    if(size>max){await reader.cancel();fail('檔案超過大小上限',413)}
    chunks.push(value)
  }
  const out=new Uint8Array(size)
  let at=0
  for(const buf of chunks){out.set(buf,at);at+=buf.length}
  return out
}
function photoType(bytes){
  const head=String.fromCharCode(...bytes.subarray(0,16))
  if(head.startsWith('RIFF')&&head.slice(8,12)==='WEBP'&&/^VP8[ XL]$/.test(head.slice(12,16)))return 'image/webp'
  if(head.startsWith('\x89PNG\r\n\x1a\n'))return 'image/png'
  if(head.startsWith('\xff\xd8\xff'))return 'image/jpeg'
  fail('僅支援 JPG、PNG 及 WebP 圖片')
}
function publicV4(addr){
  const parts=addr.split('.').map(Number)
  if(parts.length!==4||!parts.every(n=>Number.isInteger(n)&&n>=0&&n<256))return false
  const [a,b,c]=parts
  if([0,10,127].includes(a)||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||
    a===100&&b>=64&&b<=127||a===192&&[0,168,88].includes(b)||a===198&&[18,19].includes(b)||
    a===198&&b===51&&c===100||a===203&&b===0&&c===113)return false
  return true
}
async function fetchImage(value){
  // Use only the Workers public HTTP gateway. No arbitrary IP literals, credentials or cookies.
  const signal=AbortSignal.timeout(12000)
  for(let n=0;n<4;n++){
    const u=new URL(urlOf(value,true))
    const host=u.hostname
    ok(!u.port&&/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)&&!/\.(local|internal|localhost|onion|home|lan|invalid|test)$/i.test(host),'拒絕非公開圖片網址')
    const dns=await fetch('https://cloudflare-dns.com/dns-query?type=A&name='+encodeURIComponent(host),{headers:{accept:'application/dns-json'},signal,redirect:'error'})
    ok(dns.ok,'無法驗證圖片來源')
    const records=(await dns.json()).Answer?.filter(row=>row.type===1)
    ok(records?.length&&records.every(row=>publicV4(row.data)),'無法驗證圖片來源')
    const r=await fetch(u.href,{signal,redirect:'manual',headers:{accept:'image/jpeg,image/webp,image/png'}})
    if([301,302,303,307,308].includes(r.status)){
      const to=r.headers.get('location')
      await r.body?.cancel()
      ok(to,'無效的圖片重新導向')
      const next=new URL(to,u)
      ok(u.protocol!=='https:'||next.protocol==='https:','不安全的重新導向')
      value=next.href
      continue
    }
    ok(r.status===200&&/^image\/(webp|png|jpeg)($|;)/i.test(r.headers.get('content-type')||''),'來源未提供支援的圖片')
    const data=await readBounded(r.body,maxPhoto)
    return new Response(data,{headers:{...headers,'Content-Type':photoType(data)}})
  }
  fail('圖片重新導向次數過多')
}
async function handle(req,env){
  const url=new URL(req.url),path=url.pathname,method=req.method
  const who=req.headers.get('oai-authenticated-user-id')
  const shared=env.PRICEBEE_LIBRARY
  if(shared&&!fileId(shared))fail('商品庫設定錯誤',503)
  if(!shared&&!who)fail('請先登入 ChatGPT',401)
  if(!path.startsWith('/api/')&&Object.hasOwn(ASSETS,path)&&['GET','HEAD'].includes(method)){
    const [type,text]=ASSETS[path]
    const data=['image/png','image/webp','font/woff2'].includes(type)?Uint8Array.from(atob(text),c=>c.charCodeAt(0)):text
    return new Response(method==='HEAD'?null:data,{headers:{...headers,'Content-Type':type,...(/\.(webp|woff2)$/.test(path)?{'Cache-Control':'public, max-age=86400'}:{})}})
  }
  const identity=who?await digest(enc.encode(who)):null
  const owner=shared||identity,guest=identity!==owner
  if(guest&&(method!=='GET'||!(path==='/api/state'||path==='/api/version'||path.startsWith('/api/photo/'))))
    fail('訪客僅能瀏覽與比較商品',403)
  if(method!=='GET'&&method!=='HEAD'){
    const site=req.headers.get('sec-fetch-site'),origin=req.headers.get('origin')
    if(site!=='same-origin'&&origin!==url.origin)fail('僅接受本站操作',403)
    if(site==='cross-site')fail('不同來源的請求',403)
  }
  if(path==='/api/prompt'&&['GET','HEAD'].includes(method)){
    const [type,text]=ASSETS[path]
    return new Response(method==='HEAD'?null:text,{headers:{...headers,'Content-Type':type}})
  }
  const photoKey=key=>'owners/'+owner+'/photos/'+key
  const db=env.DB
  if(method==='GET'&&['/api/state','/api/version'].includes(path)){
    const state=path==='/api/state'
    const row=await db.prepare('SELECT revision'+(state?', document':'')+' FROM libraries WHERE owner = ?').bind(owner).first()
    const rev=row?.revision??0
    if(!state)return json({rev,guest})
    const doc=upgradeLibrary(row?JSON.parse(row.document):empty())
    return json({rev,guest,doc:guest?guestLibrary(doc):doc,remote:true,locked:!guest})
  }
  if(method==='GET'&&path.startsWith('/api/photo/')){
    const key=path.slice('/api/photo/'.length)
    ok(fileId(key),'無效的圖片檔名')
    if(guest){
      const row=await db.prepare('SELECT document FROM libraries WHERE owner = ?').bind(owner).first()
      if(!row||!refsOf(JSON.parse(row.document)).has(key))fail('找不到照片',404)
    }
    const photo=await env.BUCKET.get(photoKey(key))
    if(!photo)fail('找不到照片',404)
    return new Response(photo.body,{headers:{...headers,'Content-Type':photo.httpMetadata?.contentType||'image/webp'}})
  }
  if(method==='POST'&&path==='/api/photo'){
    const data=await readBounded(req.body,maxPhoto)
    const mime=photoType(data)
    const file=await digest(data)
    await env.BUCKET.put(photoKey(file),data,{httpMetadata:{contentType:mime}})
    return json({file})
  }
  if(!['POST','PUT'].includes(method))fail('找不到此功能',404)
  let body
  const bytes=await readBounded(req.body,12000000)
  try{body=JSON.parse(new TextDecoder().decode(bytes))}catch{fail('請確認 JSON 格式')}
  record(body)
  if(path==='/api/image-source'&&method==='POST')return fetchImage(body.url)
  if(path==='/api/preview'&&method==='POST'){
    ok(body.schema_version===1&&Array.isArray(body.products)&&body.products.length,'請提供含有商品的 v1 JSON')
    return json({rows:body.products.map(x=>{
      try{return {p:itemOf(x)}}catch(err){return {error:err.status?err.message:'資料格式有誤'}}
    })})
  }
  if(path==='/api/validate'&&method==='POST'){
    const doc=docOf(body.doc)
    ok(new TextEncoder().encode(JSON.stringify(doc)).length<=1800000,'商品文字超過雲端單庫 1.8 MB 上限')
    const books=shelvesOf(doc)
    return json({projects:books.length,count:books.reduce((n,p)=>n+p.products.length,0),categories:books.reduce((n,p)=>n+p.categories.length,0),photos:[...refsOf(doc)]})
  }
  if(path==='/api/state'&&method==='PUT'){
    const doc=docOf(body.doc),rev=body.rev
    ok(Number.isSafeInteger(rev)&&rev>=0,'版本格式錯誤')
    const data=JSON.stringify(doc)
    ok(enc.encode(data).length<=1800000,'商品文字超過雲端單庫 1.8 MB 上限')
    const old=await db.prepare('SELECT revision, document FROM libraries WHERE owner=?').bind(owner).first()
    if((old?.revision??0)!==rev)fail('其他裝置已修改資料，請先處理版本衝突',409)
    const previous=old&&JSON.parse(old.document)
    if(previous?.projects&&!doc.projects&&!body.restore)fail('此分頁版本過舊，請重新整理以保留所有專案',409)
    const prior=previous?refsOf(previous):new Set()
    const added=[...refsOf(doc)].filter(key=>!prior.has(key))
    for(let i=0;i<added.length;i+=5){
      const group=await Promise.all(added.slice(i,i+5).map(key=>env.BUCKET.head(photoKey(key))))
      ok(group.every(Boolean),'部分照片不存在，請重新上傳')
    }
    // The revision predicate is part of the mutation even after the preflight.
    const changed=rev===0
      ?await db.prepare('INSERT INTO libraries(owner,revision,document) VALUES (?,1,?) ON CONFLICT(owner) DO NOTHING RETURNING revision').bind(owner,data).first()
      :await db.prepare('UPDATE libraries SET revision=revision+1,document=? WHERE owner=? AND revision=? RETURNING revision').bind(data,owner,rev).first()
    if(!changed)fail('其他裝置已儲存新版本',409)
    return json({rev:changed.revision})
  }
  fail('找不到此功能',404)
}
export default {async fetch(req,env){
  try{return await handle(req,env)}
  catch(err){
    if(err.status>=400&&err.status<500)return json({error:err.message},err.status)
    return json({error:'無法完成雲端操作，請檢查連線後重試'},503)
  }
}}
