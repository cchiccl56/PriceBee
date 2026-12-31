import {destination,seriesOnly} from './variants.js'
import {projectSwitch} from './projects.js'
import {sceneReady,observeRows,quoteMotion,favoriteMotion} from './motion.js'
import {shelfLinks} from './album.js'
import {esc as e,fmt,money,options,selected,choiceKey,images,totals,descendants} from './core.js'
import {s,$,modal,btn as b,icon,opt,catLabel,category,photo,picks,show} from './ui.js'
const groupName=g=>g?'B':'A'
const getChoice=(p,g=s.group)=>selected(p,g)
// Expansion belongs to this tab. Reopening PriceBee starts at the top level.
const expanded=new Set()
const emptyArt='<img class="art" src="/assets/bee.svg?v=11" alt="">'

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
      return `<div data-folder="${id}" class="branch ${id===s.cat?'active':''}" style="--level:${Math.min(depth,6)}">
        <button type="button" class="nav" data-act="cat" data-id="${id}" title="${e(catLabel(id))}" ${id===s.cat?'aria-current="true"':''}>
          <i class="folderGrip">${icon('folder')}</i><span>${e(name)}</span><small>${counts.get(id)}</small>
        </button>
        ${s.guest?'':b('folderMenu','','more','ghost',id,'「'+name+'」的更多操作')}
        ${nested?`<button type="button" class="disclosure" data-act="branch" data-id="${id}" aria-expanded="${open}" aria-label="${label}" title="${label}">${icon('nextFolder')}</button>`:''}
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
  return `<div class="scrim" data-act="dismiss"></div><aside id="folders"><div class="drawerHead">${e(s.doc.name)}${b('dismiss','','close','ghost mobile','','關閉導覽')}</div>
    <nav aria-label="商品分類">${nav('all','box',s.doc.products.length)}${nav('@favorites','star',s.doc.products.filter(p=>p.favorite).length)}${nav('root','inbox',s.doc.products.filter(p=>p.cat==='root').length)}
    <div class="sideTitle" data-top title="${s.guest?'瀏覽分類':'拖曳資料夾到這裡即可移回最上層'}"><span>商品分類</span>${s.guest?'':b('manage','','settings','ghost','','管理分類')+b('newcat','','plus','ghost','','新增分類')}</div>
    <div id="categoryTree">${categoryTree()}</div></nav>
    <div class="tools">${s.guest?'':b('import','匯入商品','upload','ghost')+b('export','匯出商品','download','ghost')+b('help','使用說明','help','ghost')+b('backup','備份與還原','storage','ghost')}
    ${b('theme',s.doc.prefs.theme==='dark'?'淺色模式':'深色模式',s.doc.prefs.theme==='dark'?'sun':'moon','ghost')}
    ${s.locked?b('logout','登出','logout','ghost'):''}</div></aside>`
}
export function visible(){
  const ids=descendants(s.doc,s.cat)
  const rows=s.doc.products.filter(p=>(s.cat==='@favorites'?p.favorite:s.cat==='all'||ids.includes(p.cat)) &&
    [p.name,p.model,p.brand,p.note,...p.variants.flatMap(v=>[v.name,v.model])].join(' ').toLowerCase().includes(s.query.trim().toLowerCase()))
  const {sort}=s.doc.prefs
  return sort==='name'||sort==='brand'?rows.sort((a,b)=>(a[sort]||'').localeCompare(b[sort]||'','zh-TW')):rows
}
function quoteText(a){
  return a?[a.i?a.v.name:'',a.o?.merchant||'通路未知'].filter(Boolean).join(' · '):'選擇規格與通路'
}
function selector(p,g=s.group){
  const list=options(p), a=selected(p,g,list), key=choiceKey(a)
  const caption=a?quoteText(a):'選擇規格與通路 · '+list.length
  const text=`<span title="${e(caption)}">${e(caption)}</span>`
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
  const primary=['尺寸','寬度','長度','深度','高度','厚度','材質','主要材質','顏色','重量','保固']
  const keys=fields.length?fields.filter(f=>f.show).map(f=>f.name):
    [...new Set([...primary.filter(k=>Object.hasOwn(entries,k)),...Object.keys(entries)])].slice(0,4)
  return keys.map(k=>`<span><small>${e(k)}</small>${e(fmt(entries[k]))}</span>`).join('')
}
function amount(o){
  if(o?.price==null)return '價格未知'
  const currency=o.currency==='TWD'?'NT$':(o.currency||'幣別未知')+' '
  return currency+o.price.toLocaleString('zh-TW',{maximumFractionDigits:12})
}
// Direct to the selected offer. With no selection, show every destination
// instead of silently linking a different size or changing the user's quote.
function linksFor(p,a){
  const rows=new Map()
  for(const q of a?[a]:options(p)){
    const url=destination(p,q)
    if(!url||rows.has(url))continue
    try{
      const u=new URL(url)
      if(!['http:','https:'].includes(u.protocol)||u.username||u.password)continue
      rows.set(url,{url,series:seriesOnly(p,url),host:u.host.replace(/^www\./,''),label:q.label})
    }catch{}
  }
  return [...rows.values()]
}
function storeAnchor(row,text){
  return `<a class="storeLink" href="${e(row.url)}" target="_blank" rel="noopener noreferrer" title="${e(row.url)}" aria-label="開啟${row.series?'系列':'商品'}頁 · ${e(row.host)}（新分頁）">${icon('link')}<span>${e(text)}</span></a>`
}
function linkChoices(rows){
  return `<div class="linkChoices">${rows.map(r=>storeAnchor(r,r.label+' · '+r.host)).join('')}</div>`
}
export function productLinks(p){
  show('選擇商品頁',`<h3>${e(p.name)}</h3>`+linkChoices(linksFor(p)),b('close','完成','','primary'))
}
function sourceLink(p,a,detail=false){
  const rows=linksFor(p,a)
  if(!rows.length)return ''
  if(rows.length===1){
    const label=rows[0].series?'系列頁':'商品頁'
    if(!detail)return storeAnchor(rows[0],label)
    return `<span class="directStore">${storeAnchor(rows[0],'開啟'+label)}${b('copySource','','copy','ghost','','複製商品網址')}</span>`
  }
  if(detail)return `<details class="moreLinks"><summary>${icon('link')}商品頁 · ${rows.length} 款</summary>${linkChoices(rows)}</details>`
  return b('links','商品頁','link','storeLink',p.id,'選擇規格的商品頁')
}
function costLine(p,a,detail=false){
  return cardPrice(p,a,s.guest||detail)+sourceLink(p,a,detail)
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
  $('aside [data-id="@favorites"] small').textContent=s.doc.products.filter(item=>item.favorite).length
  for(const el of document.querySelectorAll(`[data-act="favorite"][data-id="${p.id}"]`)){
    el.outerHTML=star(p)
  }
  if(s.cat==='@favorites'&&s.doc.prefs.mode!=='compare')drawRows()
  favoriteMotion(p.id,!!p.favorite)
}
function detailMedia(p){
  const photos=photosOf(p)
  const allShown=p.variants.length>1&&!getChoice(p)&&!p.images.length&&p.variants.every(v=>v.images.length<=1)
  return `<button class="pic heroPic" data-act="zoom" data-id="${p.id}" aria-label="放大照片">${photo(photos[0])}</button>
    ${photos.length>1&&!allShown?`<div class="film">${photos.map((img,i)=>`<button class="${i===0?'on':''}" data-act="detailPhoto" data-id="${i}" aria-label="第 ${i+1} 張照片">${photo(img)}</button>`).join('')}</div>`:''}`
}
// Keep a native picker for keyboard and assistive input. In the product sheet
// prices and finishes are also visible side by side with the artwork.
function detailChoices(p){
  const list=options(p)
  if(list.length===1)return selector(p)
  const current=choiceKey(getChoice(p))
  return `<div class="quotePanel">
    <div class="quoteHeading"><strong>規格與通路 · ${list.length}</strong>
      <button data-act="chooseQuote" data-id="" class="ghost clearQuote" ${current?'':'disabled'}>清除選擇</button></div>
    <div class="quoteRows">${list.map(q=>{
      const key=choiceKey(q),name=q.i?q.v.name:q.o?.merchant||p.model||'商品本身'
      const image=q.v.images[0]||p.images[0]
      return `<button class="quoteOption" data-act="chooseQuote" data-id="${key}" aria-pressed="${current===key}">
        ${image?.file?photo(image):''}<span>${e(name)}${q.i&&q.o?.merchant?`<small>${e(q.o.merchant)}</small>`:q.o?.price_note?`<small>${e(q.o.price_note)}</small>`:''}</span><strong>${e(amount(q.o))}</strong>
      </button>`
    }).join('')}</div>
    ${selector(p).replace('<select ','<select tabindex="-1" aria-hidden="true" ')}
  </div>`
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
    <div class="detailPrice">${costLine(p,a,true)}</div>${detailChoices(p)}
    <div class="detailData">${detailData(p,a)}</div></div></div>`,
    (s.guest?'':b('edit','編輯商品','edit','ghost',p.id))+
    `<label class="compareToggle"><input type="checkbox" data-pick="${p.id}" ${chosen?'checked':''}>加入 ${groupName(s.group)} 組比較</label>`+
    b('close','完成','','primary'),true)
  modal.classList.add('detailDialog')
  if((s.doc.prefs.mode==='compare'?picks():visible()).length>1)
    modal.querySelector('header h2').insertAdjacentHTML('afterend',b('browseItem','','nextFolder','ghost previous','-1','上一件商品')+b('browseItem','','nextFolder','ghost','1','下一件商品'))
}
function card(p){
  const a=getChoice(p), chosen=Object.hasOwn(s.groups[s.group],p.id)
  const imgs=photosOf(p)
  const count=p.variants.length>1?p.variants.length+' 款':imgs.length>1?imgs.length+' 張':''
  const brand=[p.brand,s.guest?category(p.cat)?.name||p.model:catLabel(p.cat)].filter(Boolean).join('   /   ')||catLabel(p.cat)
  return `<article data-p="${p.id}" class="${chosen?'chosen':''}">
    <div class="visual">
      <button class="pic" data-act="details" data-id="${p.id}" aria-label="查看${e(p.name)}">${photo(imgs[0])}</button>
      <label class="addCompare"><input type="checkbox" aria-label="勾選 ${e(p.name)}" title="加入${groupName(s.group)}組比較" data-pick="${p.id}" ${chosen?'checked':''}>
        ${icon(chosen?'check':'plus')}<span>${chosen?'已選':'比較'}</span></label>
      ${star(p)}<small ${count?'':'hidden'}>${count}</small>
    </div>
    <div class="identity"><small title="${e(brand)}">${e(brand)}</small>
    ${b('details',p.name,'','name',p.id,'查看商品 · '+p.name)}</div>
    <div class="costLine">${costLine(p,a)}</div>${selector(p)}
    <div class="specs">${cardSpecs(p,a)}</div>
    ${s.guest?'':`<label class="quickNote">${icon('note')}<textarea data-quick="note" rows="1" aria-label="個人備註" placeholder="備註">${e(p.note)}</textarea></label>
    <div class="itemTools">${b('moveItem','','relocate','ghost',p.id,'移動分類 · '+catLabel(p.cat))}${b('edit','','edit','ghost',p.id,'編輯商品')} </div>`}
  </article>`
}
const tr=(title,cells,raw=false)=>`<tr><th>${e(title)}</th>${cells.map(x=>`<td>${raw?x:x==null?'<span class="unreported" aria-label="未提供">—</span>':e(fmt(x))}</td>`).join('')}</tr>`
function comparisonValues(rows){
  const choices=rows.map(p=>getChoice(p)), specsList=rows.map((p,i)=>specs(p,choices[i]))
  const keys=[...new Set(specsList.flatMap(o=>Object.keys(o)))]
  const section=name=>`<tr class="section"><th>${name}</th><td colspan="${rows.length}"></td></tr>`
  const fees=Object.entries({shipping:'運費',installation:'安裝費',price_note:'價格條件'}).map(([k,n])=>{
    if(k==='price_note'&&!choices.some(a=>a?.o?.price_note))return ''
    return tr(n,choices.map(a=>k==='price_note'?a?.o?.[k]:displayMoney(a?.o?.[k],a?.o?.currency)))
  }).join('')
  const analysis=[['pros','優點'],['cons','缺點'],['consumer_reviews','消費者評價'],['warnings','注意事項']].map(([k,n])=>{
    const values=rows.map(p=>Array.isArray(p.analysis[k])?p.analysis[k].join('\n'):p.analysis[k])
    return values.some(Boolean)?tr(n,values):''
  }).join('')
  return `<tr class="comparePrice"><th>商品價格</th>${choices.map(a=>`<td>${a?e(amount(a.o)):'待選擇報價'}</td>`).join('')}</tr>
  ${rows.some((p,i)=>linksFor(p,choices[i]).length)?tr('商品連結',rows.map((p,i)=>sourceLink(p,choices[i])||'—'),true):''}
  ${fees}${section('商品規格')}${tr('品牌',rows.map(p=>p.brand))}${tr('型號',rows.map((p,i)=>choices[i]?.v.model||p.model))}
  ${keys.map(k=>{
    const vals=specsList.map(o=>Object.hasOwn(o,k)?o[k]:null)
    if(s.hide && vals[0]!=null && vals.every(x=>JSON.stringify(x)===JSON.stringify(vals[0])))return ''
    return tr(k,vals)
  }).join('')}
  ${analysis?section('評價與分析')+analysis:''}${s.guest?'':tr('個人備註',rows.map(p=>p.note))}`
}
function titleButton(p){
  return `<button type="button" class="name" data-act="details" data-id="${p.id}" title="${e(p.name)}"><span>${e(p.name)}</span><strong class="pinnedPrice">${e(shortPrice(p))}</strong></button>`
}
function shortPrice(p){
  const choice=getChoice(p)
  return choice?amount(choice.o):'待選規格'
}
function pinPrices(){
  const pane=$('#rows .scroll')
  if(!pane)return
  const head=pane.querySelector('thead tr')
  const update=()=>{
    const price=pane.querySelector('tr.comparePrice')
    const cutoff=price.offsetTop-head.offsetHeight+price.offsetHeight
    pane.classList.toggle('keepPrice',pane.scrollTop>cutoff)
  }
  pane.addEventListener('scroll',update,{passive:true})
  update()
}
export function showDifferences(){
  const body=$('#rows table tbody')
  if(!body)return
  const box=body.closest('.scroll')
  const position=[box.scrollLeft,box.scrollTop]
  body.innerHTML=comparisonValues(picks())
  box.scrollTo(...position)
}
function comparison(rows){
  if(rows.length<2){
    if(!s.doc.products.length)return `<div class="empty">${emptyArt}<h2>還沒有商品</h2>${b('mode','回到商品','grid','','grid')}</div>`
    const choices=visible(),seen=new Set(choices.map(p=>p.id))
    const all=[...choices,...s.doc.products.filter(p=>!seen.has(p.id))]
    return `<div class="selectFrom">
      <div class="pickTitle"><h3>${rows.length?'再選一件商品':'選兩件商品開始比較'}</h3>${rows.length?'':b('returnToItems','回到商品','grid','ghost')}</div>
      <div class="contactSheet">${all.map(p=>{
        const checked=rows.includes(p)
        return `<button data-act="pair" data-id="${p.id}" aria-pressed="${checked}">
          <span class="proof">${photo(photosOf(p)[0])}${icon(checked?'check':'plus')}</span>
          <span>${e(p.name)}</span>${cardPrice(p,getChoice(p),true)}
        </button>`
      }).join('')}</div>
    </div>`
  }
  return `<div class="scroll" tabindex="0"><table aria-label="商品比較"><colgroup><col class="labels"><col span="${rows.length}"></colgroup><thead>${tr('商品',rows.map(p=>`<div class="compareName">${star(p)}${titleButton(p)}${b('removePick','','close','ghost',p.id,'從比較移除')}</div>`),true)}
  ${tr('照片',rows.map(p=>`<button class="pic" aria-label="查看${e(p.name)}照片" data-act="details" data-id="${p.id}">${photo(photosOf(p)[0])}</button>`),true)}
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
        <div class="fees">${sourceLink(p,getChoice(p,g),true)}${feeRows(o)}</div></div>`
    }).join('')}</div>`).join('')}</div>`,b('close','完成','','primary'),true)
}
// Keep the active select and its scrolling ancestors mounted during a quote change.
export function refreshChoice(p,g,change=false){
  const end=change?quoteMotion(p.id,g):null
  const a=getChoice(p,g)
  const count=$(`[data-act="group"][data-id="${g}"] span`)
  count.textContent=groupName(g)+' 組 '+picks(g).length
  for(const el of document.querySelectorAll(`[data-select="${p.id}"][data-group="${g}"]`)){
    const label=el.parentElement.querySelector('span')
    label.title=label.textContent=a?quoteText(a):'選擇規格與通路 · '+options(p).length
  }
  const details=$(`#modal[open] .details[data-item="${p.id}"]`)
  if(details&&change){
    const item=details.querySelector('[data-select]')
    if(item)item.value=choiceKey(a)
    for(const row of details.querySelectorAll('.quoteOption'))row.setAttribute('aria-pressed',row.dataset.id===choiceKey(a))
    const reset=details.querySelector('.clearQuote')
    if(reset)reset.disabled=!a
    details.querySelector('.detailPrice').innerHTML=costLine(p,a,true)
    details.querySelector('.detailData').innerHTML=detailData(p,a)
    details.querySelector('.detailGallery').innerHTML=detailMedia(p)
  }
  if(details)$('#modal footer [data-pick]').checked=Object.hasOwn(s.groups[g],p.id)
  const entry=$(`#modal[open] .summaryItem [data-group="${g}"][data-select="${p.id}"]`)
  if(entry){
    entry.closest('.block').querySelector('.row').firstElementChild.outerHTML=photo(a?.v.images[0]||images(p)[0])
    entry.closest('.block').querySelector('.fees').innerHTML=sourceLink(p,a,true)+feeRows(a?.o)
    $(`#modal [data-total="${g}"]`).innerHTML=groupSummary(g)
  }
  if(g!==s.group){end?.();return}
  const select=$(`#rows [data-select="${p.id}"]`)
  if(select)select.value=choiceKey(a)
  const article=$(`#rows article[data-p="${p.id}"]`)
  if(article){
    const chosen=Object.hasOwn(s.groups[g],p.id)
    article.classList.toggle('chosen',chosen)
    article.querySelector('[data-pick]').checked=chosen
    article.querySelector('.addCompare .ic').outerHTML=icon(chosen?'check':'plus')
    article.querySelector('.addCompare span').textContent=chosen?'已選':'比較'
    if(change)article.querySelector('.costLine').innerHTML=costLine(p,a)
    article.querySelector('.specs').innerHTML=cardSpecs(p,a)
    const badge=article.querySelector('.visual small'),n=photosOf(p).length
    badge.hidden=n<2&&p.variants.length<2
    badge.textContent=p.variants.length>1?p.variants.length+' 款':n+' 張'
  }
  const pic=$(`#rows .pic[data-id="${p.id}"]`)
  if(pic&&change)pic.innerHTML=photo(photosOf(p)[0])
  const values=$('#rows table tbody')
  if(values){
    const items=picks()
    if(items.length<2||values.closest('table').querySelectorAll('.compareName').length!==items.length)render()
    else{
      values.innerHTML=comparisonValues(items)
      const pinned=$(`#rows .compareName [data-id="${p.id}"] .pinnedPrice`)
      if(pinned)pinned.textContent=shortPrice(p)
    }
  }
  if($('#rows .selectFrom'))render()
  else drawBar()
  end?.()
}
export function paintFavoritePicks(){
  const group=s.groups[s.group]
  let animationIndex=0
  for(const card of document.querySelectorAll('article[data-p]')){
    const picked=Object.hasOwn(group,card.dataset.p)
    if(card.classList.contains('chosen')===picked)continue
    card.classList.toggle('chosen',picked)
    card.querySelector('[data-pick]').checked=picked
    const control=card.querySelector('.addCompare')
    control.querySelector('.ic').outerHTML=icon(picked?'check':'plus')
    control.querySelector('span').textContent=picked?'已選':'比較'
    control.style.setProperty('--delay',Math.min(6,animationIndex++)*24+'ms')
    control.classList.toggle('pulse',picked)
  }
  $(`[data-act="group"][data-id="${s.group}"] span`).textContent=groupName(s.group)+' 組 '+picks().length
  drawBar()
}
function syncFavorites(){
  const control=$('[data-act=pickFavorites]')
  if(!control)return
  const items=visible(),n=items.filter(p=>Object.hasOwn(s.groups[s.group],p.id)).length
  control.hidden=!items.length
  const all=n>0&&n===items.length
  control.setAttribute('aria-checked',all?'true':n?'mixed':'false')
  control.innerHTML='<i>'+icon(all?'check':n?'minus':'check')+'</i><span>'+(all?'取消全選':s.query?'全選結果':'全選最愛')+'</span>'
  control.title=(all?'取消勾選':'勾選')+'目前 '+items.length+' 件最愛 · '+groupName(s.group)+' 組'
}
export function drawRows(){
  const {density,mode}=s.doc.prefs, rows=visible()
  $('#rows').className=mode+' '+density
  $('#rows').style.setProperty('--columns',Math.max(2,picks().length))
  $('#rows').innerHTML=mode==='compare'?comparison(picks()):rows.length?rows.map(card).join(''):s.cat==='@favorites'&&!s.query?
    `<div class="empty">${icon('star')}<h2>還沒有最愛商品</h2><p>在商品或比較表點一下愛心，就能把選好的商品留在這裡。</p>${b('cat','瀏覽全部商品','box','primary','all')}</div>`:
    s.guest?`<div class="empty"><h2>${s.query?'找不到符合的商品':'這裡還沒有商品'}</h2>${s.query?b('clearSearch','清除搜尋'):b('cat','瀏覽全部商品','box','primary','all')}</div>`:
    `<div class="empty">${emptyArt}<h2>${s.query?'找不到符合的商品':s.cat==='all'?'加入第一批商品':'這裡還沒有商品'}</h2>
     ${s.query?b('clearSearch','清除搜尋'):`<p>把商品網址交給 ChatGPT 整理，再貼上 JSON。<br>一次匯入多件商品，並排比較規格與價格。</p>
     <div class="actions">${b('import','匯入商品','upload','primary')}${b('copy','複製 GPT 指令','copy')}</div>
     ${b('add','或手動新增一件','','ghost muted')}`}</div>`
  if(mode==='compare')pinPrices()
  document.body.classList.toggle('searching',!!s.query)
  const indexTitle=$('.titles h2')
  if(mode!=='compare')indexTitle.textContent=s.query?'搜尋結果':category()?.name||catLabel(s.cat)
  syncFavorites()
  observeRows()
  $('#qty').textContent=(mode==='compare'?picks():rows).length+' 件'
}
export function drawBar(){
  syncFavorites()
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
function toolbar(mode,density,sort,heading){
  const comparing=mode==='compare',parent=category()?.parent
  const views=[['grid','卡片'],['list','清單'],['compare','比較']]
  const back=!comparing&&parent?b('shelf',parent==='root'?'全部商品':category(parent)?.name||'上一層','back','ancestor',parent==='root'?'all':parent):''
  return `<div class="toolbar">
    <div class="titles">${back}<h2>${e(heading)}</h2><small id="qty"></small></div>
    <div class="switches">
    ${comparing?`<label class="inline" ${picks().length<2?'hidden':''}><input type="checkbox" id="hide" ${s.hide?'checked':''}>隱藏相同<span>規格</span></label>`:`
      <label class="setting" title="商品排序">${icon('sort')}<select id="sort" aria-label="商品排序">${sorts.map(([k,n])=>opt(k,s.guest&&k==='manual'?'預設排序':n,sort)).join('')}</select></label>
      <label class="setting" title="調整顯示密度">${icon('density')}<select id="density" aria-label="卡片密度">${sizes.map(([k,n])=>opt(k,n,density)).join('')}</select></label>
      ${!s.guest&&!['all','@favorites'].includes(s.cat)?b('fields','','settings','ghost fieldsBtn','','顯示欄位'):''}`}
    <div class="views">${views.map(([k,n])=>b('mode',n,k,mode===k?'on':'',k)).join('')}</div>
    ${comparing?'':b('libraryOptions','','settings','ghost libraryOptionsBtn','','商品工具')}
    </div>
    <div class="indexLine">
      ${comparing?'':`<div class="shelves">${s.cat==='@favorites'?'<button type="button" data-act="pickFavorites" role="checkbox" class="pickFavorites"></button>':b('shelf','全部','',s.cat==='all'?'here':'','all')+shelfLinks()}</div>`}
      <div class="groups">${[0,1].map(g=>b('group',groupName(g)+' 組 '+picks(g).length,'',s.group===g?'on':'',g,'切換到 '+groupName(g)+' 組')).join('')}${b('summary','加總','sum','ghost totalBtn','','A／B 組合加總')}</div>
    </div>
  </div>`
}
function mast(comparing){
  return `<header class="mast">
    <div class="brandLockup"><button class="brand" data-act="home" aria-label="PriceBee 首頁"><img src="/assets/bee.svg?v=11" alt=""><span>PriceBee</span></button>${projectSwitch()}</div>
    <div class="chaptersNav">
      ${b('home','商品總覽','',s.cat==='all'&&!comparing?'here':'')}
      ${b('menu','商品分類','menu','openMenu','','商品分類')}
      ${b('favourites','我的最愛','star',s.cat==='@favorites'&&!comparing?'here':'','@favorites')}
      ${b('compareNow','商品比較','compare',comparing?'here':'')}
    </div>
    <div class="utilities">
      ${comparing?'':`<label class="find">${icon('search')}<input type="search" placeholder="搜尋商品" aria-label="搜尋商品" id="search" value="${e(s.query)}"></label>`}
      ${b('theme','',s.doc.prefs.theme==='dark'?'sun':'moon','ghost','','切換外觀')}
      ${s.guest?`<a href="/signin-with-chatgpt?return_to=%2F" target="_top" title="管理登入" aria-label="管理登入">${icon('user')}<span>管理登入</span></a>`:`<button id="status" data-act="status"></button>${b('add','新增商品','plus','primary')}`}
    </div>
  </header>`
}
export function syncFolderButton(){
  const btn=$('.openMenu')
  if(!btn)return
  btn.setAttribute('aria-controls','folders')
  btn.setAttribute('aria-expanded',document.body.classList.contains('drawer')?document.body.classList.contains('open'):!s.doc.prefs.collapsed)
}
export function render(){
  const scroll=$('aside nav')?.scrollTop||0
  const {mode,density,theme,sort,collapsed}=s.doc.prefs
  document.body.classList.toggle('viewer',!!s.guest)
  document.body.classList.toggle('drawer',!!s.guest||matchMedia('(max-width: 800px)').matches)
  document.body.classList.toggle('dark',theme==='dark')
  document.body.classList.toggle('collapsed',!!collapsed)
  document.body.classList.toggle('comparing',mode==='compare')
  document.body.classList.toggle('searching',!!s.query)
  document.title=s.doc.name+' · PriceBee'
  const heading=mode==='compare'?'商品比較':category()?.name||catLabel(s.cat)
  $('#app').innerHTML=`<main>${mast(mode==='compare')}
    <div class="work">${side()}
      <section class="catalog" aria-label="${e(heading)}">${toolbar(mode,density,sort,heading)}
      <div id="rows"></div>
      <footer class="end">${b('top','回到頂端','', 'ghost')}<span><img src="/assets/bee.svg?v=11" alt="">PriceBee</span></footer></section>
    </div>
    <div id="bar"></div></main>`
  drawRows();drawBar();s.updateStatus()
  syncFolderButton()
  sceneReady()
  $('aside nav').scrollTop=scroll
  const active=$('.shelves .here')
  if(active)active.parentNode.scrollLeft=active.offsetLeft-active.parentNode.offsetLeft-28
}
