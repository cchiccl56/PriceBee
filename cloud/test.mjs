import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {archive,readZip} from './storage.js'
import {selected,rememberChoice,choiceKey,exchange,merge,addOffer} from '../web/core.js'
import {upgradeLibrary,combineModels,destination,seriesOnly} from '../web/variants.js'
import worker from '../dist/server/index.js'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const db=new DatabaseSync(':memory:')
db.exec(readFileSync(resolve(root,'drizzle/0000_library.sql'),'utf8'))
const objects=new Map()
const env={
  DB:{prepare:sql=>({bind:(...values)=>({first:async()=>db.prepare(sql).get(...values)})})},
  BUCKET:{
    put:async(k,body,args)=>objects.set(k,{body,...args}),
    head:async k=>objects.has(k),get:async k=>objects.get(k)
  }
}
const guestPreview=process.argv.includes('--guest-preview')
const port=guestPreview?8937:8936,base='http://127.0.0.1:'+port
const call=(url,method='GET',body,owner='first',origin=base)=>worker.fetch(new Request(base+url,{method,headers:{origin,...(owner?{'oai-authenticated-user-id':owner}:{})},body:body instanceof Uint8Array?body:JSON.stringify(body)}),env)
const state=async owner=>(await call('/api/state','GET',undefined,owner)).json()
assert.equal((await call('/api/state','GET',undefined,'')).status,401)
assert.equal((await call('/api/state','PUT',{},'first','https://other.example')).status,403)
assert.equal((await call('/api/image-source','POST',{url:'http://127.0.0.1/'})).status,400)
assert.equal((await call('/')).status,200)
assert.equal((await call('/assets/app.js')).status,200)
const row={name:'測試',offers:[{price:10,currency:'TWD'}],variants:[{name:'大',offers:[{merchant:'A',currency:'TWD',price:52}]}]}
const preview=await (await call('/api/preview','POST',{schema_version:1,products:[row,{name:'錯誤',offers:[{price:-1}]}]})).json()
assert.equal(preview.rows[0].p.variants[0].offers[0].price,52)
assert(preview.rows[1].error)
const photo=readFileSync(resolve(root,'web/icon-192.png'))
const {file}=await (await call('/api/photo','POST',photo)).json()
assert(file)
assert.equal((await call('/api/photo/'+file,'GET',undefined,'second')).status,404)
const doc=(await state()).doc
doc.products.push({...row,id:'test',cat:'root',images:[{file}],note:'備註'})
const writes=await Promise.all([call('/api/state','PUT',{rev:0,doc}),call('/api/state','PUT',{rev:0,doc})])
assert.deepEqual(writes.map(r=>r.status).sort(),[200,409])
assert.equal((await state()).doc.products[0].note,'備註')
assert.equal((await state('second')).doc.products.length,0)
assert.equal((await call('/api/state','PUT',{rev:1,doc})).status,200)
assert.equal((await call('/api/state','PUT',{rev:1,doc})).status,409)
assert.equal((await call('/api/version')).status,200)
const preferred=structuredClone(doc)
const p=preferred.products[0]
p.favorite=true
p.variants[0].offers.push({merchant:'B',currency:'TWD',price:88})
p.variants.push({name:'小',offers:[]})
preferred.prefs.activeGroup='B'
rememberChoice(p,0,'1:1')
rememberChoice(p,1,'2:0')
assert.equal((await call('/api/state','PUT',{rev:2,doc:preferred})).status,200)
const saved=(await state()).doc, item=saved.products[0]
assert.equal(item.favorite,true)
assert.equal(merge(item,row,true).favorite,true)
assert(!JSON.stringify(exchange(saved,[item],true)).includes('favorite'))
assert.equal(saved.prefs.activeGroup,'B')
assert.equal(selected(item,0).o.merchant,'B')
assert.equal(selected(item,1).v.name,'小')
assert(!JSON.stringify(exchange(saved,[item],true)).includes('preferredFor'))
const external=await (await call('/api/preview','POST',{schema_version:1,products:[{...item,images:[]}]})).json()
assert(external.rows[0].p,external.rows[0].error)
assert(!JSON.stringify(external).includes('preferredFor'))
assert(!JSON.stringify(external).includes('favorite'))
const merged=merge(item,external.rows[0].p,false)
assert.equal(selected(merged,0).o.merchant,'B')
item.variants[0].offers.shift()
assert.equal(choiceKey(selected(item,0)),'1:0')
assert.equal(selected(item,0).o.merchant,'B')
addOffer(item.variants[1]).price=45
assert.equal(selected(item,1).o.price,45)
rememberChoice(item,1,'1:0')
assert.equal(selected(item,0).o.preferredFor,'AB')
rememberChoice(item,0,'')
assert.equal(selected(item,0),undefined)
assert.equal(selected(item,1).o.merchant,'B')
item.variants[0].offers.pop()
assert.equal(selected(item,1),undefined)
rememberChoice(item,0,'0:0')
assert.equal((await call('/api/state','PUT',{rev:3,doc:saved})).status,200)
assert.equal(selected((await state()).doc.products[0],0).o.price,10)
assert.equal((await state('second')).doc.products.length,0)
console.log('PASS private A/B preferences, reordering, re-import, clear and device reload')
const zip=archive()
zip.add('manifest.json',new TextEncoder().encode(JSON.stringify({pricebee:1,doc})))
zip.add('photos/'+file+'.png',photo)
assert.equal((await readZip(zip.blob())).size,2)
const corrupted=new Uint8Array(await zip.blob().arrayBuffer())
corrupted[69]^=1
await assert.rejects(readZip(new Blob([corrupted])))
console.log('PASS identity, isolation, SQL migration, photo, ZIP, conflict, document, preview')
// A shared deployment pins the catalogue to one existing Sites identity.
const secondPhoto=readFileSync(resolve(root,'web/icon-512.png'))
const {file:unlinked}=await (await call('/api/photo','POST',secondPhoto)).json()
const {file:variantPhoto}=await (await call('/api/photo','POST',secondPhoto,'second')).json()
assert.equal(variantPhoto,unlinked)
const otherDoc=(await state('second')).doc
otherDoc.products.push({id:'other',name:'Other private library',cat:'root',images:[{file:variantPhoto}]})
assert.equal((await call('/api/state','PUT',{rev:0,doc:otherDoc},'second')).status,200)
assert.equal((await call('/','GET',undefined,'')).status,401)
env.PRICEBEE_LIBRARY=createHash('sha256').update('first').digest('hex')
const catalog=(await state()).doc
catalog.categories=[{name:'家具',parent:'root',id:'home',fields:[{name:'私有欄位',show:false}]}]
catalog.fields=[{name:'私有欄位',show:true}]
catalog.products[0].cat='home'
const testItem=catalog.products[0], privateUrl='https://private.example/item'
testItem.source_url=privateUrl
testItem.manual=['note']
testItem.images[0].url=privateUrl
testItem.images[0].alt='不可分享'
testItem.specs={寬度:{value:80,unit:'cm'}}
testItem.analysis={pros:['輕巧'],cons:['偏小'],consumer_reviews:'方便',warnings:[],source_urls:[privateUrl]}
Object.assign(testItem.offers[0],{merchant:'商店',shipping:20,installation:30,price_note:'限時',url:privateUrl})
testItem.variants[0].offers=[{merchant:'選物店',price:52,currency:'TWD',preferredFor:'B',url:privateUrl}]
testItem.variants[0].images=[{url:privateUrl}]
assert.equal((await call('/api/state','PUT',{rev:4,doc:catalog})).status,200)
const owner=await state()
assert.equal(owner.guest,false)
assert.equal(owner.locked,true)
assert.equal(owner.doc.products[0].note,'備註')
assert.equal(owner.doc.products[0].favorite,true)
assert.equal((await call('/api/prompt')).status,200)
assert.deepEqual(await (await call('/api/version')).json(),{rev:5,guest:false})
for(const visitor of ['', 'second']){
  const get=path=>call(path,'GET',undefined,visitor)
  assert.equal((await get('/')).status,200)
  assert.equal((await get('/assets/app.js')).status,200)
  assert.equal((await get('/api/prompt')).status,403)
  assert.equal((await get('/api/backup')).status,403)
  assert.deepEqual(await (await get('/api/version')).json(),{rev:5,guest:true})
  const result=await get('/api/state')
  assert.match(result.headers.get('cache-control'),/no-store/)
  const view=await result.json()
  assert.equal(view.rev,5)
  assert.equal(view.remote,true)
  assert.equal(view.locked,false)
  assert.equal(view.guest,true)
  assert.deepEqual(view.doc.prefs,{})
  assert.equal(view.doc.categories[0].name,'家具')
  const product=view.doc.products[0]
  assert.equal(product.name,'測試')
  assert.deepEqual(product.specs.寬度,{value:80,unit:'cm'})
  assert.deepEqual(product.images,[{file}])
  assert.deepEqual(product.offers[0],{merchant:'商店',price:10,currency:'TWD',shipping:20,installation:30,price_note:'限時'})
  assert.equal(product.variants[0].offers[0].price,52)
  assert.equal(product.analysis.consumer_reviews,'方便')
  assert.doesNotMatch(JSON.stringify(view),/private\.example|不可分享|私有欄位|備註|"(note|favorite|manual|preferredFor|source_urls?|url|activeGroup|owner)"|Other private library/)
  assert.equal((await get('/api/photo/'+file)).status,200)
  assert.equal((await get('/api/photo/'+unlinked)).status,404)
  for(const [path,method] of [['state','PUT'],['photo','POST'],['image-source','POST'],['preview','POST'],['validate','POST'],['restore','POST']])
    assert.equal((await call('/api/'+path,method,{rev:5,doc:catalog},visitor)).status,403)
}
assert.deepEqual(await state(),owner)
testItem.images=[]
testItem.variants[0].images=[{file:unlinked}]
assert.equal((await call('/api/state','PUT',{rev:5,doc:catalog})).status,200)
assert.equal((await call('/api/photo/'+file,'GET',undefined,'')).status,404)
assert.equal((await call('/api/photo/'+unlinked,'GET',undefined,'')).status,200)
assert.equal((await call('/api/photo/'+file)).status,200)
console.log('PASS shared catalogue, anonymous and signed-in visitors, private fields, write guards and current photo references')

if(!guestPreview&&!process.argv.includes('--preview')){
  const legacy={...structuredClone(catalog),products:[],categories:[{id:'home',name:'家具',parent:'root',fields:[]}]}
  delete legacy.projects
  delete legacy.name
  const desks=['596.219.22','196.219.24'].map((model,i)=>({
    ...structuredClone(testItem),id:'desk-'+i,model,name:'TROTTEN 書桌／工作桌'+(i?'｜灰色':''),brand:'IKEA',cat:'home',
    favorite:i===1,variants:[],note:'私人'+i,images:[{file:i?unlinked:file}],
    specs:{顏色:i?'灰色':'白色',寬度:{value:160,unit:'cm'}},
    source_url:'https://www.ikea.com.tw/zh/products/office-workspace/office-desks-and-tables/trotten-spr-'+model.replaceAll('.','')+'?token=secret',
    offers:[{currency:'TWD',merchant:'Store',price:100+i,url:'https://private.example/item'+i,preferredFor:i?'B':'A'}]
  }))
  legacy.products=[...desks,{...structuredClone(desks[0]),id:'electric',name:'TROTTEN 電動升降式工作桌'}]
  const migrated=upgradeLibrary(structuredClone(legacy))
  assert.equal(migrated.products.length,2)
  assert.equal(migrated.name,'家具採購')
  const family=migrated.products[0]
  assert(family.favorite&&family.note.includes('私人1')&&family.note.includes('私人0'))
  assert.equal(family.specs.寬度.value,160)
  assert(!family.specs.顏色)
  for(const i of [0,1]){
    const v=selected(family,i)
    assert.equal(v.v.model,desks[i].model)
    assert.equal(v.o.price,100+i)
    assert.equal(v.v.images[0].file,desks[i].images[0].file)
    assert.equal(v.v.source_url,desks[i].source_url)
    assert.equal(v.o.url,desks[i].offers[0].url)
  }
  assert.equal(legacy.products.length,3)
  const fresh=structuredClone(desks[1])
  fresh.offers[0].price=230
  const updated=merge(family,fresh,false)
  assert.equal(updated.name,family.name)
  assert.equal(updated.variants.length,2)
  assert.equal(selected(updated,1).o.price,230)
  assert.equal(selected(updated,0).o.price,100)
  assert.equal(updated.variants[0].source_url,desks[0].source_url)
  const repeat=combineModels([family,{...desks[1],id:'different',model:'next',favorite:false}])
  assert.equal(repeat.variants.length,3)
  assert.equal(selected(repeat,1).v.model,desks[1].model)
  assert.deepEqual(migrated,upgradeLibrary(structuredClone(migrated)))
  const all={...catalog,projects:[{...migrated,id:'second-project',name:'其他採購'}]}
  delete all.projects[0].projects
  const stats=await (await call('/api/validate','POST',{doc:all})).json()
  assert.equal(stats.projects,2)
  assert.equal(stats.count,3)
  assert.equal(stats.photos.length,2)
  assert.equal((await call('/api/state','PUT',{doc:all,rev:6})).status,200)
  const stored=(await state()).doc.projects[0]
  assert.equal(selected(stored.products[0],1).v.source_url,desks[1].source_url)
  assert.equal(stored.products[0].note,family.note)
  const visit=(await state('')).doc.projects[0]
  assert.equal(visit.name,'其他採購')
  assert.equal(visit.products[0].variants[1].source_url,desks[1].source_url.split('?')[0])
  assert.doesNotMatch(JSON.stringify(visit),/secret|token|私人|private\.example|"note"|"manual"|"favorite"|"preferredFor"/)
  assert.equal((await call('/api/photo/'+file,'GET',undefined,'')).status,200)
  assert.equal((await call('/api/state','PUT',{doc:legacy,rev:7})).status,409)
  const invalid=structuredClone(all)
  invalid.projects[0].products[0].cat='missing'
  assert.equal((await call('/api/state','PUT',{doc:invalid,rev:7})).status,400)
  for(const change of [{name:all.name},{id:'main'},{projects:[]}]){
    const invalid=structuredClone(all)
    Object.assign(invalid.projects[0],change)
    assert.equal((await call('/api/validate','POST',{doc:invalid})).status,400)
  }
  const base={brand:'IKEA',name:'MULIG 吊衣桿',source_url:'https://www.ikea.com.tw/zh/products/chests-and-other-furniture/complementary-bedroom-furniture/mulig-art-80179433'}
  const variant={model:'905.129.68'}
  assert.match(destination(base,{v:variant}),/mulig-art-90512968$/)
  assert.equal(destination(base,{v:variant,o:{url:'https://shop.example/offer'}}),'https://shop.example/offer')
  const bundle={brand:'IKEA',name:'LASTARE／ALTARLIDEN 衣櫃組合｜白色'}
  assert(seriesOnly(bundle,destination(bundle,{v:bundle})))
  console.log('PASS SKU-safe migration, per-project photos, source privacy, validation and stale client protection')
}
if(guestPreview){
  const examples=['白橡木雙人床架','亞麻布面床架','胡桃木收納床架']
  const products=examples.map((name,i)=>({id:'bed-'+i,cat:'home',name,brand:['Mori','Haven','Tori'][i],
    model:'PB-0'+(i+1),specs:{材質:['橡木','亞麻','胡桃木'][i],保固:'2 年'},
    variants:['標準雙人','雙人加大'].map((label,j)=>({name:label,specs:{寬度:{value:152+30*j,unit:'cm'}},
      offers:['品牌官網','線上商城'].map((merchant,k)=>({merchant,price:13800+i*2500+j*3200-k*300,currency:'TWD',shipping:k*150,installation:350}))}))}))
  assert.equal((await call('/api/state','PUT',{rev:6,doc:{...catalog,products}})).status,200)
}else delete env.PRICEBEE_LIBRARY
if(guestPreview||process.argv.includes('--preview')){
  createServer(async (req,res)=>{
    const data=[]
    for await(const chunk of req)data.push(chunk)
    const headers=new Headers(req.headers)
    if(guestPreview)headers.delete('oai-authenticated-user-id')
    else headers.set('oai-authenticated-user-id','preview-only')
    const r=await worker.fetch(new Request(base+req.url,{method:req.method,headers,body:data.length?Buffer.concat(data):undefined}),env)
    res.writeHead(r.status,Object.fromEntries(r.headers))
    res.end(Buffer.from(await r.arrayBuffer()))
  }).listen(port,'127.0.0.1',()=>console.log('Local: '+base+'/'))
}
