import {esc as e,fmt,money,options,selected,choiceKey,images,totals,descendants} from './core.js'
import {s,$,modal,btn as b,icon,opt,catLabel,category,photo,picks,show} from './ui.js'
const groupName=g=>g?'B':'A'
const getChoice=(p,g=s.group)=>selected(p,g)
// Expansion belongs to this tab. Reopening PriceBee starts at the top level.
const expanded=new Set()
const emptyArt=`<svg class="art" viewBox="0 0 270 150" aria-hidden="true">
<ellipse fill="#efdfb4" opacity=".45" cx="133" cy="132" rx="97" ry="8"/>
<path fill="none" stroke="#bf9945" stroke-width="1.7" stroke-dasharray="4 5" stroke-linecap="round" d="M10 85C5 37 79 37 58 65S9 20 98 23Q146 23 164 47"/>
<g stroke="#393328" stroke-width="2.6" stroke-linejoin="round">
<path d="M77 72l56-22 56 22-56 29z" fill="#c88e32"/>
<path d="M90 76l11-42 36 9-10 41z" fill="#fffdf8"/><path d="M101 61l9-9 5 7 7-4 2 12z" fill="#ffcc48"/>
<path d="M130 86l-1-57 43-1 2 51z" fill="#fffdf8"/><path d="M138 40h26m-26 8h18m-18 8h22" stroke-width="2"/>
<path d="M77 72v44l56 19 56-20V72l-56 19z" fill="#ffcf57"/><path d="M133 91v44l56-20V72z" fill="#eda932"/>
<path d="M77 72L57 87l56 20 20-16 16 16 58-22-18-13-56 19z" fill="#ffe7a2"/>
<path d="M87 111l15 5" stroke-linecap="round"/></g>
<image href="/assets/bee.svg" x="189" y="15" width="49" height="49"/>
<path d="M69 22v12m-6-6h12m155 64v14m-7-7h14M45 108v8m-4-4h8" stroke="#eeb02a" stroke-width="3" stroke-linecap="round"/></svg>`

function categoryTree(){
  const children=new Map(),counts=new Map()
  for(const c of s.doc.categories){
    if(!children.has(c.parent))children.set(c.parent,[])
    children.get(c.parent).push(c)
  }
  for(const p of s.doc.products)counts.set(p.cat,(counts.get(p.cat)||0)+1)
  function total(id){
    let n=counts.get(id)||0
    for(const child of children.get(id)||[])n+=total(child.id)
    counts.set(id,n)
    return n
  }
  for(const c of children.get('root')||[])total(c.id)
  function branch(parent,depth){
    return children.get(parent).map(({id,name})=>{
      const nested=children.has(id),open=nested&&expanded.has(id)
      const label=e((open?'收合':'展開')+'「'+name+'」的子分類')
      return `<div data-folder="${id}" class="branch ${id===s.cat?'active':''}" style="padding-left:${Math.min(depth,5)*14}px">
        <button type="button" class="nav" data-act="cat" data-id="${id}" title="${e(catLabel(id))}" ${id===s.cat?'aria-current="true"':''}>
          <i class="folderGrip">${icon('folder')}</i><span>${e(name)}</span><small>${counts.get(id)}</small>
        </button>
        ${s.guest?'':b('folderMenu','','more','ghost',id,'「'+name+'」的更多操作')}
        ${nested?`<button type="button" class="disclosure" data-act="branch" data-id="${id}" aria-expanded="${open}" aria-label="${label}" title="${label}"></button>`:''}
      </div>${open?branch(id,depth+1):''}`
    }).join('')
  }
  return children.has('root')?branch('root',0):s.guest?'':b('newcat','建立第一個分類','folder','ghost muted')
}
export function reveal(id){
  while(category(id)){
    expanded.add(id)
    id=category(id).parent
  }
}
export function toggleBranch(id){
  if(expanded.has(id)){
    for(const key of descendants(s.doc,id))expanded.delete(key)
  }else expanded.add(id)
  const tree=$('#categoryTree'),scroll=tree.parentElement.scrollTop
  tree.innerHTML=categoryTree()
  tree.parentElement.scrollTop=scroll
  tree.querySelector(`[data-act="branch"][data-id="${id}"]`)?.focus({preventScroll:true})
}
function side(){
  const nav=(id,ic,n)=>`<button data-act="cat" data-id="${id}" class="nav ${id===s.cat?'active':''}">${icon(ic)}<span>${e(catLabel(id))}</span><small>${n}</small></button>`
  return `<div class="scrim" data-act="menu"></div><aside><div class="brand"><img src="/assets/bee.svg" alt="">PriceBee${b('menu','','close','ghost mobile','','關閉導覽')}</div>
    <nav>${nav('all','box',s.doc.products.length)}${nav('@favorites','star',s.doc.products.filter(p=>p.favorite).length)}${nav('root','inbox',s.doc.products.filter(p=>p.cat==='root').length)}
    <div class="sideTitle" data-top title="${s.guest?'瀏覽分類':'拖曳資料夾到這裡即可移回最上層'}">商品分類${s.guest?'':b('manage','','settings','ghost','','管理分類')+b('newcat','','plus','ghost','','新增分類')}</div>
    <div id="categoryTree">${categoryTree()}</div></nav>
    <div class="tools">${s.guest?'':b('help','使用說明','help','ghost')+b('backup','備份與還原','storage','ghost')}
    ${b('theme',s.doc.prefs.theme==='dark'?'淺色模式':'深色模式',s.doc.prefs.theme==='dark'?'sun':'moon','ghost')}
    ${s.locked?b('logout','登出','','ghost'):''}</div></aside>`
}
export function visible(){
  const ids=descendants(s.doc,s.cat)
  const rows=s.doc.products.filter(p=>(s.cat==='@favorites'?p.favorite:s.cat==='all'||ids.includes(p.cat)) &&
    [p.name,p.model,p.brand,p.note].join(' ').toLowerCase().includes(s.query.trim().toLowerCase()))
  const {sort}=s.doc.prefs
  return sort==='name'||sort==='brand'?rows.sort((a,b)=>(a[sort]||'').localeCompare(b[sort]||'','zh-TW')):rows
}
function quoteText(a){
  return a?[a.i?a.v.name:'',a.o?.merchant||'通路未知'].filter(Boolean).join(' · '):'選擇規格與通路'
}
function selector(p,g=s.group){
  const list=options(p), a=selected(p,g,list), key=choiceKey(a)
  const text=`<span title="${e(quoteText(a))}">${e(quoteText(a))}</span>`
  return list.length===1?`<div class="choice">${text}</div>`:
    `<div class="choice picker">${text}${icon('down')}<select aria-label="規格與通路" data-select="${p.id}" data-group="${g}">${opt('','請選擇規格與通路',key)}${list.map(a=>opt(a.i+':'+a.j,a.label,key)).join('')}</select></div>`
}
const specs=(p,a)=>({...p.specs,...a?.v.specs})
export const photosOf=p=>{
  const a=getChoice(p)
  return a?.i?[...a.v.images,...p.images]:images(p)
}
function cardSpecs(p,a){
  const entries=specs(p,a), fields=(category(p.cat)||s.doc).fields
  const keys=fields.length?fields.filter(f=>f.show).map(f=>f.name):Object.keys(entries).slice(0,4)
  return keys.map(k=>`<span><small>${e(k)}</small>${e(fmt(entries[k]))}</span>`).join('')
}
function amount(o){
  if(o?.price==null)return '價格未知'
  const currency=o.currency==='TWD'?'NT$':(o.currency||'幣別未知')+' '
  return currency+o.price.toLocaleString('zh-TW',{maximumFractionDigits:12})
}
function cardPrice(p,a,readOnly=s.guest){
  if(!a){
    const quotes=options(p).map(q=>q.o).filter(o=>o?.price!=null)
    const lowest=quotes.sort((x,y)=>x.price-y.price)[0]
    const price=lowest?.currency&&quotes.every(o=>o.currency===lowest.currency)?e(amount(lowest))+' <small>起</small>':'待選擇報價'
    return `<div data-price class="price pending">${price}</div>`
  }
  if(readOnly)return `<div data-price class="price staticPrice">${e(amount(a.o))}</div>`
  return `<label data-price class="price" title="點一下修改價格">
    <span>${e(amount(a.o))}</span><input type="number" min="0" step="any" inputmode="decimal" data-quick="price" aria-label="價格" placeholder="輸入價格" value="${a.o?.price??''}"></label>`
}
export function refreshPrice(el,o){
  el.previousElementSibling.textContent=amount(o)
}
function star(p){
  const label=(p.favorite?'取消最愛':'加入我的最愛')+' · '+p.name
  return `<button class="star" data-act="favorite" data-id="${p.id}" aria-pressed="${!!p.favorite}" title="${e(label)}" aria-label="${e(label)}">${icon('star')}</button>`
}
export function toggleFavorite(p){
  if(p.favorite)delete p.favorite
  else p.favorite=true
  s.changed()
  $('[data-id="@favorites"] small').textContent=s.doc.products.filter(item=>item.favorite).length
  for(const el of document.querySelectorAll(`[data-act="favorite"][data-id="${p.id}"]`)){
    el.outerHTML=star(p)
  }
  if(s.cat==='@favorites'&&s.doc.prefs.mode!=='compare')drawRows()
}
function detailMedia(p){
  const photos=photosOf(p)
  return `<button class="pic heroPic" data-act="zoom" data-id="${p.id}" aria-label="放大照片">${photo(photos[0])}</button>
    ${photos.length>1?`<div class="film">${photos.map((img,i)=>`<button class="${i===0?'on':''}" data-act="detailPhoto" data-id="${i}" aria-label="第 ${i+1} 張照片">${photo(img)}</button>`).join('')}</div>`:''}`
}
function detailData(p,a){
  const o=a?.o
  const rows=[['品牌',p.brand],['型號',a?.v.model||p.model],...Object.entries(specs(p,a))]
  const analysis=[['優點',p.analysis.pros],['缺點',p.analysis.cons],['使用者評價',p.analysis.consumer_reviews],['注意事項',p.analysis.warnings]]
  return `<div class="breakdown">${o?`<span>運費 <b>${e(displayMoney(o.shipping,o.currency))}</b></span><span>安裝 <b>${e(displayMoney(o.installation,o.currency))}</b></span>${o.price_note?`<p>${e(o.price_note)}</p>`:''}`:''}</div>
    <dl>${rows.filter(([,v])=>v!=null).map(([k,v])=>`<div><dt>${e(k)}</dt><dd>${e(fmt(v))}</dd></div>`).join('')}</dl>
    ${analysis.filter(([,v])=>v?.length).map(([k,v])=>`<h4>${k}</h4><p>${e(Array.isArray(v)?v.join('\n'):v)}</p>`).join('')}`
}
export function productDetail(p){
  const a=getChoice(p), chosen=Object.hasOwn(s.groups[s.group],p.id)
  show(catLabel(p.cat),`<div class="details" data-item="${p.id}"><div class="detailGallery">${detailMedia(p)}</div>
    <div class="detailText"><small>${e(p.brand||p.model)}</small>
    <div class="row"><h2>${e(p.name)}</h2>${star(p)}</div>
    <div class="detailPrice">${cardPrice(p,a,true)}</div>${selector(p)}
    <div class="detailData">${detailData(p,a)}</div></div></div>`,
    (s.guest?'':b('edit','編輯商品','edit','ghost',p.id))+
    `<label class="compareToggle"><input type="checkbox" data-pick="${p.id}" ${chosen?'checked':''}>加入 ${groupName(s.group)} 組比較</label>`+
    b('close','完成','','primary'),true)
  modal.classList.add('detailDialog')
}
function card(p){
  const a=getChoice(p), chosen=Object.hasOwn(s.groups[s.group],p.id)
  const imgs=photosOf(p)
  const brand=[p.brand,p.model].filter(Boolean).join(' · ')||catLabel(p.cat)
  return `<article data-p="${p.id}" class="${chosen?'chosen':''}">
    <div class="visual">
      <button class="pic" data-act="${s.guest?'details':'zoom'}" data-id="${p.id}" aria-label="查看${e(p.name)}">${photo(imgs[0])}</button>
      <label class="addCompare"><input type="checkbox" aria-label="勾選 ${e(p.name)}" title="加入${groupName(s.group)}組比較" data-pick="${p.id}" ${chosen?'checked':''}>
        ${icon(chosen?'check':'plus')}<span>${chosen?'已選':'比較'}</span></label>
      ${star(p)}<small ${imgs.length>1?'':'hidden'}>${imgs.length} 張</small>
    </div>
    <div class="identity"><small title="${e(brand)}">${e(brand)}</small>
    ${b('details',p.name,'','name',p.id,'查看商品 · '+p.name)}</div>
    ${cardPrice(p,a)}${selector(p)}
    <div class="specs">${cardSpecs(p,a)}</div>
    ${s.guest?'':`<label class="quickNote">${icon('note')}<textarea data-quick="note" rows="1" aria-label="個人備註" placeholder="新增備註">${e(p.note)}</textarea></label>
    <div class="itemTools">${b('moveItem','','relocate','ghost',p.id,'移動分類 · '+catLabel(p.cat))}${b('edit','','edit','ghost',p.id,'編輯商品')} </div>`}
  </article>`
}
const tr=(title,cells,raw=false)=>`<tr><th>${e(title)}</th>${cells.map(x=>`<td>${raw?x:e(fmt(x))}</td>`).join('')}</tr>`
function comparisonValues(rows){
  const choices=rows.map(p=>getChoice(p)), specsList=rows.map((p,i)=>specs(p,choices[i]))
  const keys=[...new Set(specsList.flatMap(o=>Object.keys(o)))]
  const section=name=>`<tr class="section"><th>${name}</th><td colspan="${rows.length}"></td></tr>`
  const fees=Object.entries({shipping:'運費',installation:'安裝費',price_note:'價格條件'}).map(([k,n])=>{
    if(k==='price_note'&&!choices.some(a=>a?.o?.price_note))return ''
    return tr(n,choices.map(a=>k==='price_note'?a?.o?.[k]:displayMoney(a?.o?.[k],a?.o?.currency)))
  }).join('')
  const analysis=[['pros','GPT 優點'],['cons','GPT 缺點'],['consumer_reviews','消費者評價'],['warnings','注意事項']].map(([k,n])=>{
    const values=rows.map(p=>Array.isArray(p.analysis[k])?p.analysis[k].join('\n'):p.analysis[k])
    return values.some(Boolean)?tr(n,values):''
  }).join('')
  return `<tr class="comparePrice"><th>商品價格</th>${choices.map(a=>`<td>${a?e(amount(a.o)):'待選擇報價'}</td>`).join('')}</tr>
  ${fees}${section('商品規格')}${tr('品牌',rows.map(p=>p.brand))}${tr('型號',rows.map((p,i)=>choices[i]?.v.model||p.model))}
  ${keys.map(k=>{
    const vals=specsList.map(o=>Object.hasOwn(o,k)?o[k]:null)
    if(s.hide && vals[0]!=null && vals.every(x=>JSON.stringify(x)===JSON.stringify(vals[0])))return ''
    return tr(k,vals)
  }).join('')}
  ${analysis?section('評價與分析')+analysis:''}${s.guest?'':tr('個人備註',rows.map(p=>p.note))}`
}
function comparison(rows){
  if(rows.length<2)return '<div class="empty">'+icon('compare')+'<h2>先勾選兩件以上商品</h2><p>點商品照片上的「＋ 比較」，可以跨分類挑選。</p><div class="actions">'+b('mode','回到卡片','grid','','grid')+(s.doc.products.some(p=>p.favorite)?b('cat','我的最愛','star','primary','@favorites'):'')+'</div></div>'
  return `<div class="scroll" tabindex="0"><table aria-label="商品比較"><colgroup><col class="labels"><col span="${rows.length}"></colgroup><thead>${tr('商品',rows.map(p=>`<div class="compareName">${star(p)}${b('details',p.name,'','name',p.id)}${b('removePick','','close','ghost',p.id,'從比較移除')}</div>`),true)}
  ${tr('照片',rows.map(p=>`<button class="pic" aria-label="查看${e(p.name)}照片" data-act="${s.guest?'details':'zoom'}" data-id="${p.id}">${photo(photosOf(p)[0])}</button>`),true)}
  ${tr('規格／通路',rows.map(p=>selector(p)),true)}</thead>
  <tbody>${comparisonValues(rows)}</tbody></table></div>`
}
const displayMoney=(n,c)=>money(n,c).replace(/^TWD /,'NT$')
function feeRows(o){
  return ['價格','運費','安裝費'].map((n,i)=>`<p class="row">${n}<b>${e(displayMoney(o?.[['price','shipping','installation'][i]],o?.currency))}</b></p>`).join('')
}
export function groupSummary(g){
  const {amounts,incomplete}=totals(picks(g).map(p=>getChoice(p,g)))
  return `<strong>${e(amounts.replaceAll('TWD ','NT$'))}</strong> ${incomplete?'<small class="warn">總額不完整</small>':''}`
}
export function summary(){
  show('A／B 組合比較',`<p>各幣別分開加總，含已知運費與安裝費。未知費用、幣別或未選通路皆不計入。</p><div class="duo">${[0,1].map(g=>
    `<div><h3>組合 ${groupName(g)} · ${picks(g).length} 件</h3><div data-total="${g}">${groupSummary(g)}</div>
    ${picks(g).map(p=>{
      const o=getChoice(p,g)?.o
      return `<div class="block summaryItem"><div class="row">${photo(getChoice(p,g)?.v.images[0]||images(p)[0])}${star(p)}<b>${e(p.name)}</b>${b('removePick','','close','ghost',g+'|'+p.id,'取消勾選')}</div>${selector(p,g)}
        <div class="fees">${feeRows(o)}</div></div>`
    }).join('')}</div>`).join('')}</div>`,b('close','完成','','primary'),true)
}
// Keep the active select and its scrolling ancestors mounted during a quote change.
export function refreshChoice(p,g){
  const a=getChoice(p,g)
  const count=$(`[data-act="group"][data-id="${g}"] span`)
  count.textContent=groupName(g)+' 組 '+picks(g).length
  for(const el of document.querySelectorAll(`[data-select="${p.id}"][data-group="${g}"]`)){
    const label=el.parentElement.querySelector('span')
    label.title=label.textContent=quoteText(a)
  }
  const details=$(`#modal[open] .details[data-item="${p.id}"]`)
  if(details){
    const item=details.querySelector('[data-select]')
    if(item)item.value=choiceKey(a)
    details.querySelector('.detailPrice').innerHTML=cardPrice(p,a,true)
    details.querySelector('.detailData').innerHTML=detailData(p,a)
    details.querySelector('.detailGallery').innerHTML=detailMedia(p)
    $('#modal footer [data-pick]').checked=Object.hasOwn(s.groups[g],p.id)
  }
  const entry=$(`#modal[open] .summaryItem [data-group="${g}"][data-select="${p.id}"]`)
  if(entry){
    entry.closest('.block').querySelector('.row').firstElementChild.outerHTML=photo(a?.v.images[0]||images(p)[0])
    entry.closest('.block').querySelector('.fees').innerHTML=feeRows(a?.o)
    $(`#modal [data-total="${g}"]`).innerHTML=groupSummary(g)
  }
  if(g!==s.group)return
  const select=$(`#rows [data-select="${p.id}"]`)
  if(select)select.value=choiceKey(a)
  const article=$(`#rows article[data-p="${p.id}"]`)
  if(article){
    const chosen=Object.hasOwn(s.groups[g],p.id)
    article.classList.toggle('chosen',chosen)
    article.querySelector('[data-pick]').checked=chosen
    article.querySelector('.addCompare .ic').outerHTML=icon(chosen?'check':'plus')
    article.querySelector('.addCompare span').textContent=chosen?'已選':'比較'
    article.querySelector('[data-price]').outerHTML=cardPrice(p,a)
    article.querySelector('.specs').innerHTML=cardSpecs(p,a)
    const badge=article.querySelector('.visual small'),n=photosOf(p).length
    badge.hidden=n<2
    badge.textContent=n+' 張'
  }
  const pic=$(`#rows .pic[data-id="${p.id}"]`)
  if(pic)pic.innerHTML=photo(photosOf(p)[0])
  const values=$('#rows table tbody')
  if(values){
    const items=picks()
    if(items.length<2||values.closest('table').querySelectorAll('.compareName').length!==items.length)drawRows()
    else values.innerHTML=comparisonValues(items)
  }
  drawBar()
}
export function drawRows(){
  const {density,mode}=s.doc.prefs, rows=visible()
  $('#rows').className=mode+' '+density
  $('#rows').style.setProperty('--columns',Math.max(2,picks().length))
  $('#rows').innerHTML=mode==='compare'?comparison(picks()):rows.length?rows.map(card).join(''):s.cat==='@favorites'&&!s.query?
    `<div class="empty">${icon('star')}<h2>還沒有最愛商品</h2><p>在商品或比較表點一下星號，就能把選好的商品留在這裡。</p>${b('cat','瀏覽全部商品','box','primary','all')}</div>`:
    s.guest?`<div class="empty"><h2>${s.query?'找不到符合的商品':'這裡還沒有商品'}</h2>${s.query?b('clearSearch','清除搜尋'):b('cat','瀏覽全部商品','box','primary','all')}</div>`:
    `<div class="empty">${emptyArt}<h2>${s.query?'找不到符合的商品':s.cat==='all'?'加入第一批商品':'這裡還沒有商品'}</h2>
     ${s.query?b('clearSearch','清除搜尋'):`<p>把商品網址交給 ChatGPT 整理，再貼上 JSON。<br>一次匯入多件商品，並排比較規格與價格。</p>
     <div class="actions">${b('import','匯入商品','upload','primary')}${b('copy','複製 GPT 指令','copy')}</div>
     ${b('add','或手動新增一件','','ghost muted')}`}</div>`
  $('#qty').textContent=(mode==='compare'?picks():rows).length+' 件'
}
export function drawBar(){
  const items=picks(),n=items.length, comparing=s.doc.prefs.mode==='compare'
  $('#bar').hidden=!n
  const photos=items.slice(0,3).map(p=>photo(photosOf(p)[0])).join('')
  $('#bar').innerHTML=`<div class="picked"><div class="strip">${photos}</div>
    <div><span>${groupName(s.group)} 組 · ${n} 件</span><div>${groupSummary(s.group)}</div></div></div>
    <div class="actions">${s.guest?b('clearPicks','清除','close','ghost compact','','清除本組勾選'):b('batch','批次操作','more','ghost compact')}${b('summary','明細與加總','sum','compact ghost')}
    ${comparing?b('returnToItems','回到商品','grid','primary'):b('mode','比較','compare','primary','compare')}</div>`
}
const sizes=[['large','大圖'],['normal','標準'],['small','緊湊']]
const sorts=[['manual','手動排序'],['name','名稱排序'],['brand','品牌排序']]
export function libraryOptions(){
  const group=(id,label,choices)=>`<label>${label}<select data-config="${id}">${choices.map(([key,name])=>opt(key,s.guest&&key==='manual'?'預設排序':name,s.doc.prefs[id])).join('')}</select></label>`
  show('商品工具',`<div class="folderActions libraryOptions">
    ${s.doc.prefs.mode==='compare'?'':group('sort','商品排序',sorts)+group('density','顯示密度',sizes)}
    ${!s.guest&&(category()||s.cat==='root')?b('fields','顯示欄位','settings','ghost'):''}
    ${s.guest?'':b('import','匯入商品','upload','ghost')+b('export','匯出商品','download','ghost')}</div>`,b('close','完成','','primary'))
}
function toolbar(mode,density,sort){
  const comparing=mode==='compare'
  const views=[['grid','卡片'],['list','清單'],['compare','比較']]
  return `<div class="toolbar">
    <div class="views">${views.map(([k,n])=>b('mode',n,k,mode===k?'on':'',k)).join('')}</div>
    <div class="displayTools ${comparing?'difference':''}">
    ${comparing?`<label class="inline"><input type="checkbox" id="hide" ${s.hide?'checked':''}>隱藏相同<span>規格</span></label>`:`
      <label class="setting" title="商品排序">${icon('sort')}<select id="sort" aria-label="商品排序">${sorts.map(([k,n])=>opt(k,s.guest&&k==='manual'?'預設排序':n,sort)).join('')}</select></label>
      <label class="setting" title="調整顯示密度">${icon('density')}<select id="density" aria-label="卡片密度">${sizes.map(([k,n])=>opt(k,n,density)).join('')}</select></label>
      ${!s.guest&&!['all','@favorites'].includes(s.cat)?b('fields','','settings','ghost','','顯示欄位'):''}`}
    </div>
    <div class="groups"><div class="segment">${[0,1].map(g=>b('group',groupName(g)+' 組 '+picks(g).length,'',s.group===g?'on':'',g,'切換到 '+groupName(g)+' 組')).join('')}</div>${b('summary','加總','sum','ghost totalBtn','','A／B 組合加總')}</div>
  </div>`
}
function publicHeader(){
  const links=s.doc.categories.filter(c=>c.parent==='root')
  const tab=(id,label)=>b('cat',label,'',s.cat===id?'on':'',id)
  return `<header class="mast">
    ${b('menu','','menu','ghost','','全部分類')}
    <button class="brand" data-act="cat" data-id="all"><img src="/assets/bee.svg" alt="">PriceBee</button>
    <div class="collections">${tab('all','全部商品')}${links.map(c=>tab(c.id,c.name)).join('')}</div>
    <div class="utilities">${b('cat','我的最愛','star',s.cat==='@favorites'?'on':'','@favorites')}
    ${b('theme','',s.doc.prefs.theme==='dark'?'sun':'moon','ghost','','切換外觀')}
    <a href="/signin-with-chatgpt?return_to=%2F" target="_top" title="管理登入">管理登入</a></div>
  </header>`
}
function publicTitle(heading,parent,comparing){
  const children=s.doc.categories.filter(c=>c.parent===s.cat)
  return `<div class="catalogTitle">
    <div>${!comparing&&parent?b('cat',parent==='root'?'全部商品':catLabel(parent),'back','ancestor',parent==='root'?'all':parent):''}
    <div class="titleLine"><h1>${e(heading)}</h1><small id="qty"></small></div></div>
    ${comparing?'':`<label class="search">${icon('search')}<input id="search" type="search" placeholder="搜尋商品" aria-label="搜尋商品" value="${e(s.query)}"></label>`}
    ${comparing?'':b('libraryOptions','','settings','ghost libraryOptionsBtn','','顯示方式')}
    ${!comparing&&children.length?`<div class="subcats">${children.map(c=>b('cat',c.name,'folder','ghost',c.id)).join('')}</div>`:''}
    </div>`
}
export function render(){
  const scroll=$('aside nav')?.scrollTop||0
  const {mode,density,theme,sort,collapsed}=s.doc.prefs
  document.body.classList.toggle('viewer',!!s.guest)
  document.body.classList.toggle('dark',theme==='dark')
  document.body.classList.toggle('collapsed',!!collapsed)
  const comparing=mode==='compare'
  const heading=comparing?'商品比較':category()?.name||catLabel(s.cat)
  const parent=category()?.parent
  $('#app').innerHTML=side()+`<main>${s.guest?publicHeader():''}<div class="controls">
    ${s.guest?publicTitle(heading,parent,comparing):`<header class="top">${b('menu','','panel','ghost','','切換分類')}
      <div class="heading">${!comparing&&parent&&parent!=='root'?b('cat',catLabel(parent),'','ancestor',parent):''}
      <div><h1 title="${e(heading)}">${e(heading)}</h1><small id="qty"></small></div></div>
      <button id="status" data-act="status"></button>
      ${comparing?'':`<label class="search">${icon('search')}<input id="search" type="search" aria-label="搜尋商品" placeholder="搜尋商品" value="${e(s.query)}"></label>`}
      <div class="actions">${b('libraryOptions','','more','ghost libraryOptionsBtn','','顯示、匯入與匯出')}${b('export','匯出','download','ghost compact')}${b('import','匯入','upload','ghost compact')}${b('add','新增商品','plus','primary')}</div>
    </header>`}
    ${toolbar(mode,density,sort)}
    </div><div id="rows"></div><div id="bar"></div></main>`
  drawRows();drawBar();s.updateStatus()
  $('aside nav').scrollTop=scroll
}
