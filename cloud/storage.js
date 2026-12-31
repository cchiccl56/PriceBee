// The browser decodes images and builds ZIPs, keeping large archives out of the Worker.
const max=10*1024*1024
const check=(value,message='備份檔案損壞或版本不符')=>{if(!value)throw Error(message)}
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
async function request(path,body,method=body?'POST':'GET',binary=false){
  const blob=body instanceof Blob
  const r=await fetch('/api/'+path,{method,body:blob?body:JSON.stringify(body),
    headers:body&&!blob?{'Content-Type':'application/json'}:{},signal:AbortSignal.timeout(30000)})
  if(!r.ok)throw Object.assign(Error((await r.json().catch(()=>null))?.error||'雲端連線失敗，請重試'),{code:r.status})
  return binary?r.blob():r.json()
}
function decode(blob){
  return new Promise((resolve,reject)=>{
    const img=new Image(),src=URL.createObjectURL(blob)
    img.onload=()=>{URL.revokeObjectURL(src);resolve(img)}
    img.onerror=()=>{URL.revokeObjectURL(src);reject(Error('無法讀取圖片，請使用 JPG、PNG 或 WebP'))}
    img.src=src
  })
}
async function upload(input){
  const blob=input instanceof FormData?input.get('file'):await request('image-source',input,'POST',true)
  check(blob&&blob.size<=max&&['image/jpeg','image/png','image/webp'].includes(blob.type),'照片須為 10 MB 內的 JPG、PNG 或 WebP')
  const img=await decode(blob)
  const w=img.naturalWidth,h=img.naturalHeight
  check(w*h<=25000000,'照片超過 2,500 萬像素')
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  try{
    const ctx=el.getContext('2d')
    ctx.drawImage(img,0,0)
    const encode=mime=>new Promise(resolve=>el.toBlob(resolve,mime,.94))
    let file=await encode('image/webp')
    // Safari may fall back to PNG. Re-encode photos as JPEG on those devices.
    if(file?.type!=='image/webp'&&blob.type!=='image/png')file=await encode('image/jpeg')
    check(file&&file.size<=max,'圖片轉換失敗或檔案過大')
    return await request('photo',file)
  }finally{el.width=el.height=0}
}
const table=Uint32Array.from({length:256},(_,n)=>{
  for(let b=0;b<8;b++)n=n&1?(n>>>1)^0xedb88320:n>>>1
  return n
})
function crc(bytes){
  let c=0xffffffff
  for(const byte of bytes)c=(c>>>8)^table[(c^byte)&255]
  return (c^0xffffffff)>>>0
}
function header(size,pairs){
  const bytes=new Uint8Array(size),v=new DataView(bytes.buffer)
  for(const [i,x,len] of pairs)len===4?v.setUint32(i,x,true):v.setUint16(i,x,true)
  return bytes
}
const utf=new TextEncoder()
function archive(){
  const data=[],records=[]
  let off=0,total=0,n=0
  return {
    add(name,bytes){
      const key=utf.encode(name),size=bytes.length,common=[[4,20],[12,33],[14,crc(bytes),4],[18,size,4],[22,size,4],[26,key.length]]
      const local=header(30,[[0,0x04034b50,4],...common])
      const central=header(46,[[0,0x02014b50,4],[4,20],...common.map(([i,x,len])=>[i+2,x,len]),[42,off,4]])
      data.push(local,key,bytes);records.push(central,key)
      off+=30+key.length+size;total+=46+key.length;n++
      check(off+total+22<=512*1024*1024&&n<=20000,'備份超過容量上限')
    },
    blob(){
      const end=header(22,[[0,0x06054b50,4],[8,n],[10,n],[12,total,4],[16,off,4]])
      return new Blob([...data,...records,end],{type:'application/zip'})
    }
  }
}
const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}
async function backup(){
  const {doc}=await request('state')
  const {photos}=await request('validate',{doc})
  const out=archive()
  out.add('manifest.json',utf.encode(JSON.stringify({pricebee:1,doc})))
  for(const key of photos){
    const photo=await request('photo/'+key,null,'GET',true)
    const bytes=new Uint8Array(await photo.arrayBuffer())
    check(await hash(bytes)===key&&extensions[photo.type],'照片資料缺失，請重試')
    out.add('photos/'+key+'.'+extensions[photo.type],bytes)
  }
  const a=document.createElement('a')
  a.href=URL.createObjectURL(out.blob());a.download='PriceBee.zip'
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function readZip(blob){
  check(blob.size<=512*1024*1024&&blob.size>=22)
  const read=async (off,size)=>new Uint8Array(await blob.slice(off,off+size).arrayBuffer())
  const end=new DataView((await read(blob.size-22,22)).buffer)
  check(end.getUint32(0,true)===0x06054b50)
  const n=end.getUint16(10,true)
  check(n>0&&n<=20000)
  const items=new Map()
  let off=0
  for(let i=0;i<n;i++){
    const v=new DataView((await read(off,30)).buffer)
    check(v.getUint32(0,true)===0x04034b50&&v.getUint16(8,true)===0&&!(v.getUint16(6,true)&9))
    const len=v.getUint16(26,true),size=v.getUint32(18,true)
    check(len<=100&&size<=max&&size===v.getUint32(22,true))
    const name=new TextDecoder().decode(await read(off+30,len))
    check(!items.has(name)&&(name==='manifest.json'||/^photos\/[0-9a-f]{64}\.(webp|jpg|png)$/.test(name)))
    off+=30+len+v.getUint16(28,true)
    const data=blob.slice(off,off+size)
    check(data.size===size&&crc(new Uint8Array(await data.arrayBuffer()))===v.getUint32(14,true))
    items.set(name,data);off+=size
  }
  check(off===end.getUint32(16,true)&&off+end.getUint32(12,true)===blob.size-22)
  return items
}
async function restore(form){
  const files=await readZip(form.get('file'))
  const manifest=JSON.parse(await files.get('manifest.json')?.text())
  check(manifest.pricebee===1)
  const {doc}=manifest
  const info=await request('validate',{doc})
  check(files.size===info.photos.length+1)
  const apply=form.get('apply')==='yes'
  for(const key of info.photos){
    const file=['webp','jpg','png'].map(ext=>files.get('photos/'+key+'.'+ext)).find(Boolean)
    check(file&&await hash(await file.arrayBuffer())===key)
    const img=await decode(file)
    check(img.naturalWidth*img.naturalHeight<=25000000)
    if(apply)check((await request('photo',file)).file===key)
  }
  if(apply)return request('state',{doc,restore:true,rev:Number(form.get('rev'))},'PUT')
  return {...info,photos:info.photos.length}
}
export function cloudApi(path,body){
  if(path==='photo')return upload(body)
  if(path==='restore')return restore(body)
}
if(typeof document!=='undefined')document.addEventListener('click',async event=>{
  const anchor=event.target.closest('a[href="/api/backup"]')
  if(!anchor)return
  event.preventDefault()
  if(anchor.dataset.busy)return
  anchor.dataset.busy='1'
  const title=anchor.textContent
  anchor.textContent='正在打包照片與商品…'
  try{await backup()}catch(err){alert(err.message)}
  finally{anchor.textContent=title;delete anchor.dataset.busy}
})
export {archive,readZip}
