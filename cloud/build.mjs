// Build the hosted Worker from the same frontend as the Windows app.
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const read=(path,encoding='utf8')=>readFileSync(resolve(root,path),encoding)
const assets={}
function add(path,file,mime,transform=x=>x){
  const binary=['image/png','image/webp','font/woff2'].includes(mime)
  assets[path]=[binary?mime:mime+'; charset=utf-8',transform(read(file,binary?'base64':'utf8'))]
}
const replace=(text,from,to)=>{
  if(!text.includes(from))throw Error('Frontend contract changed: '+from)
  return text.replaceAll(from,to)
}
add('/','web/index.html','text/html',text=>replace(text,'<title>PriceBee · 商品比較','<title>PriceBee · 選品與比較'))
add('/sw.js','web/sw.js','application/javascript')
add('/api/prompt','product_import_prompt.md','text/plain')
add('/assets/bee.svg','web/bee.svg','image/svg+xml')
for(const size of [192,512])add('/assets/icon-'+size+'.png','web/icon-'+size+'.png','image/png')
add('/assets/app.webmanifest','web/app.webmanifest','application/manifest+json')
add('/assets/app.css','web/app.css','text/css')
for(const photo of ['lounge','suite','study','lounge-square','suite-square','study-square'])add('/assets/'+photo+'.webp','web/'+photo+'.webp','image/webp')
for(const font of ['display','wordmark','italic'])add('/assets/'+font+'.woff2','web/'+font+'.woff2','font/woff2')
for(const font of ['notoseriftc','dmserifdisplay','instrumentserif'])add('/assets/LICENSE-'+font+'.txt','web/LICENSE-'+font+'.txt','text/plain')
for(const name of ['album','core','organize','editor','exchange','view','app','ui']){
  add('/assets/'+name+'.js','web/'+name+'.js','application/javascript',text=>{
    if(name==='ui'){
      text="import {cloudApi} from './storage.js'\n"+text
      text=replace(text,'  const form=body instanceof FormData',`  const special=cloudApi(path,body)
  if(special)return special
  const form=body instanceof FormData`)
    }
    if(name==='app'){
      text=replace(text,"'已同步'","'雲端已同步'")
      text=replace(text,"if(err.code===401)return login()",`if(err.code===401){$('#app').innerHTML='<div class="login"><a href="/signin-with-chatgpt?return_to=%2F" target="_top">登入 ChatGPT 後開啟 PriceBee</a></div>';return}`)
      text=replace(text,"await api('logout',{});location.reload();return","location.assign('/signout-with-chatgpt?return_to=%2F');return")
      text=replace(text,"'PriceBee-draft-v1'","'PriceBee-sites-draft-v1'")
    }
    if(name==='view'){
      text=replace(text,"s.locked?b('logout','登出','','ghost'):''","s.locked?b('logout','登出 ChatGPT','','ghost'):''")
    }
    return text
  })
}
add('/assets/storage.js','cloud/storage.js','application/javascript')
const prod=resolve(root,'dist')
mkdirSync(resolve(prod,'server'),{recursive:true})
mkdirSync(resolve(prod,'.openai'),{recursive:true})
const config=resolve(root,'.openai/hosting.json')
if(existsSync(config))cpSync(config,resolve(prod,'.openai/hosting.json'))
cpSync(resolve(root,'drizzle'),resolve(prod,'.openai/drizzle'),{recursive:true})
const worker='const ASSETS='+JSON.stringify(assets)+';\n'+read('cloud/schema.js')+'\n'+read('cloud/worker.js')
writeFileSync(resolve(prod,'server/index.js'),worker)
console.log('PriceBee Worker built:',Object.keys(assets).length,'routes')
