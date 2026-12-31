import {replaceCurrent} from './projects.js'
import {relatedModel,combineModels} from './variants.js'
import {esc as e,uid,parse,exchange,duplicate,matchingVariant,merge,images,ensure,path,descendants,options} from './core.js'
import {s,$,modal,btn as b,show,toast,opt,catLabel,byId,api,photo,saveFile,picks} from './ui.js'
let rows,session=0,archive,single,promptText=''
const help=`<ol><li>複製指令，貼到一般 ChatGPT 的對話中。</li><li>在同一則訊息後面加上多個商品網址，再送出。</li><li>複製回覆的 JSON，貼回這裡預覽並確認匯入。</li></ol>`
export async function preload(){
  const res=await fetch('/api/prompt')
  if(res.ok)promptText=await res.text()
}
function start(){
  session++
  show('匯入商品',`<p class="contextLabel">匯入至「${e(s.doc.name)}」</p><div class="guide">${help}${b('copy','複製 GPT 指令','copy')}</div>
   <label class="drop" id="drop">拖曳或選擇 JSON 檔案<input id="jsonFile" type="file" accept=".json,application/json"></label>
   <label>貼上 JSON<textarea id="json" rows="8" placeholder="貼上 ChatGPT 整理好的整份資料…"></textarea></label>
   <small>預覽時會嘗試下載圖片至私人資料庫，失敗仍可匯入商品。</small>`,b('close','取消')+b('preview','預覽商品','','primary'))
}
export async function readJson(file){
  if(file.size>12000000)throw Error('檔案過大，請分批匯入')
  $('#json').value=await file.text()
  await preview()
}
function imageStatus(p){
  const imgs=images(p), done=imgs.filter(i=>i.file).length, pending=imgs.filter(i=>i.file===undefined).length
  return photo(imgs[0])+`<small>${!imgs.length?'未提供照片':pending?'圖片下載中…':done===imgs.length?done+' 張已保存':done+' 張已保存，'+(imgs.length-done)+' 張需補圖'}</small>`
}
async function preview(){
  const source=parse($('#json').value), ticket=++session
  const result=await api('preview',source)
  if(ticket!==session||!modal.open)return
  rows=result.rows
  const seen=[...s.doc.products],queue=[]
  const names=s.doc.categories.map(c=>path(s.doc,c.id).join(' / '))
  const html=rows.map(({p,error},i)=>{
    if(error)return `<div class="block warn">第 ${i+1} 件 · ${e(error)}（已排除）</div>`
    const match=seen.filter(x=>duplicate(x,p))
    const related=seen.filter(x=>!match.includes(x)&&relatedModel(x,p))
    p.id=uid();p.manual=[];seen.push(p)
    const cat=p.category_path.length?p.category_path:(s.cat==='all'?[]:path(s.doc,s.cat))
    rows[i].initial=cat
    images(p).forEach(img=>queue.push({img,p,i}))
    return `<div class="block preview" data-row="${i}"><div id="img${i}">${imageStatus(p)}</div><div>
      <label class="inline"><input type="checkbox" checked class="include">第 ${i+1} 件</label>
      <input class="productName" aria-label="商品名稱" value="${e(p.name)}">
      <small>${e([p.brand,p.model].filter(Boolean).join(' '))}</small>
      <p>${options(p).map(a=>e(a.label)).join('<br>')}</p>
      <label>分類路徑<input class="path" value="${e(cat.join(' / '))}" list="paths" placeholder="留空為未分類"></label>
      ${p.analysis.warnings.map(w=>`<p class="warn">${e(w)}</p>`).join('')}
      ${match.length?`<label class="warn">疑似重複 · 請選擇處理方式<select class="dup">
       ${opt('skip','略過這件')+opt('new','保留為不同商品')}
       ${match.map(x=>opt('merge:'+x.id,'合併並保留手動修改 · '+x.name)+opt('variant:'+x.id,'加入為規格 · '+x.name)+(matchingVariant(x,p)?'':opt('replace:'+x.id,'完全覆蓋含價格與備註 · '+x.name))).join('')}</select></label>`:related.length?`<label>可能是同款的其他規格<select class="dup">
       ${opt('new','保留為不同商品')}${related.map(x=>opt('variant:'+x.id,'加入為規格 · '+x.name)).join('')}</select></label>`:''}
    </div></div>`
  }).join('')
  const valid=rows.filter(r=>r.p).length
  show('匯入預覽',`<p>有效 ${valid} 件，錯誤 ${rows.length-valid} 件。可直接修改商品名稱與分類，用「 / 」區分層級，輸入新名稱會自動建立分類。</p>
   <datalist id="paths">${names.map(n=>opt(n,n)).join('')}</datalist>${html}`,
   b('import','返回')+b('applyImport','匯入勾選商品','','primary'),true)
  const button=$('[data-act=applyImport]')
  button.disabled=true
  async function worker(){
    while(queue.length&&session===ticket&&modal.open){
      const {img,p,i}=queue.shift()
      try{img.file=(await api('photo',{url:img.url})).file}catch{img.file=null}
      const box=$('#img'+i)
      if(session===ticket&&box)box.innerHTML=imageStatus(p)
    }
  }
  await Promise.all([worker(),worker(),worker()])
  if(session===ticket)button.disabled=!valid
}
function applyImport(){
  const doc=structuredClone(s.doc)
  let n=0,replaced=false
  for(const el of modal.querySelectorAll('[data-row]')){
    const row=rows[el.dataset.row]
    const [action,target]=(el.querySelector('.dup')?.value||'new').split(':')
    if(!el.querySelector('.include').checked||action==='skip')continue
    const p=structuredClone(row.p)
    p.name=el.querySelector('.productName').value.trim()
    if(!p.name)throw Error('請補上商品名稱')
    const text=el.querySelector('.path').value
    const names=text===row.initial.join(' / ')?row.initial:text.split(/\s*\/\s*/).map(x=>x.trim()).filter(Boolean)
    if(names.length>64)throw Error('分類層級過多')
    p.cat=target&&action==='variant'?doc.products.find(x=>x.id===target)?.cat:ensure(doc,names)
    delete p.category_path
    if(target){
      const i=doc.products.findIndex(x=>x.id===target)
      if(i<0)throw Error('合併對象已排除，請保留為不同商品或重新勾選對象')
      if(action==='replace')replaced=true
      doc.products[i]=action==='variant'?combineModels([doc.products[i],p]):merge(doc.products[i],p,action==='replace')
    }else doc.products.push(p)
    n++
  }
  if(!n)throw Error('請勾選至少一件商品，重複商品預設略過')
  if(replaced&&!confirm('確定完全覆蓋指定商品？原有照片、手動價格與個人備註都可能遺失。'))return
  replaceCurrent(doc);s.cat='all';s.query='';if(s.doc.prefs.mode==='compare')s.doc.prefs.mode='grid'
  modal.close();s.commit();toast('已加入或更新 '+n+' 件商品')
}
async function restorePreview(file){
  const form=new FormData()
  form.append('file',file)
  const result=await api('restore',form)
  archive=file
  show('還原預覽',`<p>已驗證 ${result.projects||1} 個專案、${result.count} 件商品、${result.categories} 個分類、${result.photos} 個照片檔案。</p><p class="warn">將取代全部專案和顯示設定。建議先下載現有備份。</p><a href="/api/backup" download>下載目前備份</a>`,
    b('close','取消')+b('restore','確認取代','','danger'))
}
export async function fileChanged(el){
  if(!el.files?.length)return
  if(el.id==='jsonFile')return readJson(el.files[0])
  if(el.id==='restoreFile')return restorePreview(el.files[0])
}
export async function exchangeAction(act,id){
  switch(act){
    case 'help':return show('開始使用 PriceBee',help+'<p>點左上角的專案名稱建立或切換專案。商品、分類、愛心和 A／B 比較都依專案分開。專案名稱與商品可由持有本站網址的訪客瀏覽，私人備註和最愛不公開。</p><p>在「我的最愛」按「全選」就能將目前畫面符合的商品加入比較，不會影響其他已勾選項目。若同款分開輸入，可勾選後到「批次操作」合併為規格。</p><p>點商品照片或名稱查看詳情，按方向鍵切換商品，點大圖放大。</p><p>點照片左下的「＋ 比較」勾選商品，再按「比較」。也可以直接打開比較頁，點兩件商品並排查看。匯入、匯出在分類選單內，手機也可用商品標題旁的調整圖示。用 A 組和 B 組建立不同搭配，按「加總」查看明細。</p><p>兩組會分別記住規格與通路。更換規格或通路不會改變比較勾選。取消勾選或重新整理只會移除暫時的比較勾選。要清除已記住的選擇，請選回「請選擇規格與通路」。</p><p>點商品或比較表上的愛心，將最後選定的商品留在「我的最愛」。愛心會跨裝置同步，不影響 A／B 組加總。</p><p>把商品拖到左側分類，或點商品鉛筆旁的資料夾圖示。逐層開啟資料夾，需要時按「新增資料夾」在本層建立並進入。按「移到這裡」才會移動商品。拖曳資料夾圖示到兩列之間可排序，放到另一個資料夾中央可移入，放到「商品分類」標題可移回最上層。點分類旁的「⋯」可移動、改名或刪除資料夾。</p><p>選擇左側分類後，可透過「顯示欄位」設定卡片規格。</p>',b('copy','複製 GPT 指令','copy')+b('import','匯入商品','','primary'))
    case 'copy':
      if(!promptText)await preload()
      if(!promptText)throw Error('請重新登入後再試')
      try{await navigator.clipboard.writeText(promptText);toast('已複製完整 GPT 指令')}
      catch{show('請選取並複製指令',`<textarea id="copyText" rows="14" readonly>${e(promptText)}</textarea>`);$('#copyText').select()}
      return
    case 'import':return start()
    case 'preview':return preview()
    case 'applyImport':return applyImport()
    case 'single':case 'export':{
      single=byId(id)
      if(single&&s.editing&&!confirm('將匯出上次儲存的內容，並離開編輯。繼續？'))return
      s.editing=false
      show('匯出商品',`<p>匯出「${e(s.doc.name)}」的 v1 JSON 供 ChatGPT 分析。私人照片需用完整備份保留。</p>
        <label>範圍<select id="scope">${single?opt('single',single.name):''}${opt('all','全部商品')+opt('@favorites','我的最愛',s.cat)+opt('group','本組已勾選（'+picks().length+' 件）')+opt('root','未分類')+s.doc.categories.map(c=>opt(c.id,catLabel(c.id))).join('')}</select></label>
        <label class="inline"><input type="checkbox" id="children" checked>包含子分類</label><label class="inline"><input type="checkbox" id="notes">包含個人備註</label>`,b('download','下載 JSON','download','primary'))
      return
    }
    case 'download':{
      const key=$('#scope').value, ids=$('#children').checked?descendants(s.doc,key):[key]
      const items=key==='single'?[single]:key==='group'?picks():key==='@favorites'?s.doc.products.filter(p=>p.favorite):s.doc.products.filter(p=>key==='all'||ids.includes(p.cat))
      if(!items.length)throw Error('此範圍尚無商品')
      saveFile(exchange(s.doc,items,$('#notes').checked),'PriceBee-v1');modal.close();return
    }
    case 'backup':
      if(s.dirty)throw Error('請先完成儲存或解決衝突，再備份與還原')
      return show('備份與還原',`<p>ZIP 包含所有專案的商品、個人備註、分類、設定及照片，請妥善保管。未下載成功的照片僅能保留網址。</p><a class="button primary" download href="/api/backup">下載完整備份</a><hr><label>從備份還原 · 先驗證再確認<input type="file" accept=".zip" id="restoreFile"></label>`)
    case 'restore':{
      if(!confirm('確認取代目前整個資料庫？'))return
      const form=new FormData()
      form.append('file',archive);form.append('apply','yes');form.append('rev',s.rev)
      await api('restore',form);location.reload();return
    }
  }
}
