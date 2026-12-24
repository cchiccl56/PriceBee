import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {archive,readZip} from './storage.js'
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
const base='http://127.0.0.1:8936'
const call=(url,method='GET',body,owner='first',origin=base)=>worker.fetch(new Request(base+url,{method,headers:{origin,'oai-authenticated-user-id':owner},body:body instanceof Uint8Array?body:JSON.stringify(body)}),env)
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
const zip=archive()
zip.add('manifest.json',new TextEncoder().encode(JSON.stringify({pricebee:1,doc})))
zip.add('photos/'+file+'.png',photo)
assert.equal((await readZip(zip.blob())).size,2)
const corrupted=new Uint8Array(await zip.blob().arrayBuffer())
corrupted[69]^=1
await assert.rejects(readZip(new Blob([corrupted])))
console.log('PASS identity, isolation, SQL migration, photo, ZIP, conflict, document, preview')
if(process.argv.includes('--preview')){
  createServer(async (req,res)=>{
    const data=[]
    for await(const chunk of req)data.push(chunk)
    const r=await worker.fetch(new Request(base+req.url,{method:req.method,headers:{...req.headers,'oai-authenticated-user-id':'preview-only'},body:data.length?Buffer.concat(data):undefined}),env)
    res.writeHead(r.status,Object.fromEntries(r.headers))
    res.end(Buffer.from(await r.arrayBuffer()))
  }).listen(8936,'127.0.0.1',()=>console.log('Local: '+base+'/'))
}
