import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {archive,readZip} from './storage.js'
import {selected,rememberChoice,choiceKey,exchange,merge,addOffer} from '../web/core.js'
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
