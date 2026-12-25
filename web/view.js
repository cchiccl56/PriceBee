import {esc as e,fmt,money,options,selected,choiceKey,images,totals,descendants} from './core.js'
import {s,$,btn as b,icon,opt,catLabel,category,photo,picks,show} from './ui.js'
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
        <button type="button" class="nav" data-act="cat" data-id="${id}" title="${e(name)}" ${id===s.cat?'aria-current="true"':''}>
          <i class="folderGrip">${icon('folder')}</i><span>${e(name)}</span><small>${counts.get(id)}</small>
        </button>
        ${b('folderMenu','','more','ghost',id,'「'+name+'」的更多操作')}
        ${nested?`<button type="button" class="disclosure" data-act="branch" data-id="${id}" aria-expanded="${open}" aria-label="${label}" title="${label}"></button>`:''}
      </div>${open?branch(id,depth+1):''}`
    }).join('')
  }
  return children.has('root')?branch('root',0):b('newcat','建立第一個分類','folder','ghost muted')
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
    <div class="sideTitle" data-top title="拖曳資料夾到這裡即可移回最上層">商品分類${b('manage','','edit','ghost','','管理分類')}${b('newcat','','plus','ghost','','新增分類')}</div>
    <div id="categoryTree">${categoryTree()}</div></nav>
    <div class="tools">${b('help','使用說明','copy','ghost')}${b('backup','備份與還原','storage','ghost')}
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
function selector(p,g=s.group){
  const list=options(p), key=choiceKey(selected(p,g,list))
  return list.length===1?`<div class="choice">${e(list[0].i?list[0].v.name:'商品本身')} · ${e(list[0].o?.merchant||'通路未知')}</div>`:
  `<select aria-label="規格與通路" data-select="${p.id}" data-group="${g}">${opt('','請選擇規格與通路',key)}${list.map(a=>opt(a.i+':'+a.j,a.label,key)).join('')}</select>`
}
const specs=(p,a)=>({...p.specs,...a?.v.specs})
export const photosOf=p=>{
  const a=getChoice(p)
  return a?.i?[...a.v.images,...p.images]:images(p)
}
function cardSpecs(p,a){
  const entries=specs(p,a), fields=(category(p.cat)||s.doc).fields
  const keys=fields.length?fields.filter(f=>f.show).map(f=>f.name):Object.keys(entries).slice(0,4)
  return keys.map(k=>`<span>${e(k)} ${e(fmt(entries[k]))}</span>`).join('')
}
function cardPrice(a){
  return a?`<div data-price class="price"><strong>${e(a.o?a.o.currency||'幣別未知':'TWD')}</strong><input type="number" min="0" step="any" inputmode="decimal" data-quick="price" aria-label="價格" placeholder="價格未知" value="${a.o?.price??''}"></div>`:'<p data-price class="muted">選擇後可編輯價格</p>'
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
function card(p){
  const a=getChoice(p), chosen=Object.hasOwn(s.groups[s.group],p.id)
  const imgs=photosOf(p)
  return `<article data-p="${p.id}" class="${chosen?'chosen':''}">
   <div class="visual">${star(p)}<button class="pic" data-act="zoom" data-id="${p.id}">${photo(imgs[0])}</button>
   <input type="checkbox" aria-label="勾選 ${e(p.name)}" data-pick="${p.id}" ${chosen?'checked':''}>
   <small ${imgs.length>1?'':'hidden'}>${imgs.length} 張</small></div>
   <div class="info"><div class="row"><small>${e([p.brand,p.model].filter(Boolean).join(' · ')||catLabel(p.cat))}</small>
   <div class="itemTools">${b('moveItem','','relocate','ghost',p.id,'移動分類 · '+catLabel(p.cat))}${b('edit','','edit','ghost',p.id,'編輯商品')}</div></div>
   ${b('edit',p.name,'','name',p.id)}${selector(p)}
   ${cardPrice(a)}
   <div class="specs">${cardSpecs(p,a)}</div>
   <textarea data-quick="note" rows="1" aria-label="個人備註" placeholder="＋ 加入個人備註">${e(p.note)}</textarea></div></article>`
}
const tr=(title,cells,raw=false)=>`<tr><th>${e(title)}</th>${cells.map(x=>`<td>${raw?x:e(fmt(x))}</td>`).join('')}</tr>`
function comparisonValues(rows){
  const choices=rows.map(p=>getChoice(p)), specsList=rows.map((p,i)=>specs(p,choices[i]))
  const keys=[...new Set(specsList.flatMap(o=>Object.keys(o)))]
  const offers=Object.entries({price:'商品價格',shipping:'運費',installation:'安裝費',price_note:'價格條件'}).map(([k,n])=>tr(n,choices.map(a=>k==='price_note'?a?.o?.[k]:money(a?.o?.[k],a?.o?.currency)))).join('')
  return `${tr('品牌',rows.map(p=>p.brand))}${tr('型號',rows.map((p,i)=>choices[i]?.v.model||p.model))}
  ${offers}${keys.map(k=>{
    const vals=specsList.map(o=>Object.hasOwn(o,k)?o[k]:null)
    if(s.hide && vals[0]!=null && vals.every(x=>JSON.stringify(x)===JSON.stringify(vals[0])))return ''
    return tr(k,vals)
  }).join('')}
  ${[['pros','GPT 優點'],['cons','GPT 缺點'],['consumer_reviews','消費者評價'],['warnings','注意事項']].map(([k,n])=>tr(n,rows.map(p=>Array.isArray(p.analysis[k])?p.analysis[k].join('\n'):p.analysis[k]))).join('')}
  ${tr('個人備註',rows.map(p=>p.note))}`
}
function comparison(rows){
  if(rows.length<2)return '<div class="empty"><h2>先勾選兩件以上商品</h2><p>在卡片或清單中勾選，可跨分類比較。</p><div class="actions">'+b('mode','回到卡片','grid','','grid')+(s.doc.products.some(p=>p.favorite)?b('cat','我的最愛','star','primary','@favorites'):'')+'</div></div>'
  return `<label class="inline"><input type="checkbox" id="hide" ${s.hide?'checked':''}>隱藏相同規格</label>
  <div class="scroll"><table><thead>${tr('商品',rows.map(p=>star(p)+b('edit',p.name,'','name',p.id)+b('removePick','移除','','ghost',p.id)),true)}
  ${tr('照片',rows.map(p=>`<button class="pic" data-act="zoom" data-id="${p.id}">${photo(photosOf(p)[0])}</button>`),true)}
  ${tr('規格與通路',rows.map(p=>selector(p)),true)}</thead>
  <tbody>${comparisonValues(rows)}</tbody></table></div>`
}
function feeRows(o){
  return ['價格','運費','安裝費'].map((n,i)=>`<p class="row">${n}<b>${e(money(o?.[['price','shipping','installation'][i]],o?.currency))}</b></p>`).join('')
}
export function groupSummary(g){
  const {amounts,incomplete}=totals(picks(g).map(p=>getChoice(p,g)))
  return `<strong>${e(amounts)}</strong> ${incomplete?'<small class="warn">總額不完整</small>':''}`
}
export function summary(){
  show('A／B 組合比較',`<p>各幣別分開加總，含已知運費與安裝費。未知費用、幣別或未選通路皆不計入。</p><div class="duo">${[0,1].map(g=>
    `<div><h3>組合 ${groupName(g)} · ${picks(g).length} 件</h3><div data-total="${g}">${groupSummary(g)}</div>
    ${picks(g).map(p=>{
      const o=getChoice(p,g)?.o
      return `<div class="block"><div class="row">${star(p)}<b>${e(p.name)}</b>${b('removePick','','close','ghost',g+'|'+p.id,'取消勾選')}</div>${selector(p,g)}
        <div class="fees">${feeRows(o)}</div></div>`
    }).join('')}</div>`).join('')}</div>`,b('close','完成','','primary'),true)
}
// Keep the active select and its scrolling ancestors mounted during a quote change.
export function refreshChoice(p,g){
  const a=getChoice(p,g)
  const count=$(`[data-act="group"][data-id="${g}"] span`)
  count.textContent=groupName(g)+' 組 '+picks(g).length
  const entry=$(`#modal[open] [data-group="${g}"][data-select="${p.id}"]`)
  if(entry){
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
    article.querySelector('[data-price]').outerHTML=cardPrice(a)
    article.querySelector('.specs').innerHTML=cardSpecs(p,a)
    const badge=article.querySelector('.visual small'),n=photosOf(p).length
    badge.hidden=n<2
    badge.textContent=n+' 張'
  }
  const pic=$(`#rows .pic[data-id="${p.id}"]`)
  if(pic)pic.innerHTML=photo(photosOf(p)[0])
  const values=$('#rows table tbody')
  if(values)values.innerHTML=comparisonValues(picks())
  drawBar()
}
export function drawRows(){
  const {density,mode}=s.doc.prefs, rows=visible()
  $('#rows').className=mode+' '+density
  $('#rows').innerHTML=mode==='compare'?comparison(picks()):rows.length?rows.map(card).join(''):s.cat==='@favorites'&&!s.query?
    `<div class="empty">${icon('star')}<h2>還沒有最愛商品</h2><p>在商品或比較表點一下星號，就能把選好的商品留在這裡。</p>${b('cat','瀏覽全部商品','box','primary','all')}</div>`:
    `<div class="empty">${emptyArt}<h2>${s.query?'找不到符合的商品':s.cat==='all'?'加入第一批商品':'這裡還沒有商品'}</h2>
     ${s.query?b('clearSearch','清除搜尋'):`<p>把商品網址交給 ChatGPT 整理，再貼上 JSON。<br>一次匯入多件商品，並排比較規格與價格。</p>
     <div class="actions">${b('import','匯入商品','upload','primary')}${b('copy','複製 GPT 指令','copy')}</div>
     ${b('add','或手動新增一件','','ghost muted')}`}</div>`
  $('#qty').textContent=(mode==='compare'?picks():rows).length+' 件'
}
export function drawBar(){
  const n=picks().length
  $('#bar').hidden=!n
  $('#bar').innerHTML=`<div><b>${groupName(s.group)} 組 · ${n} 件</b>　${groupSummary(s.group)}</div><div class="actions">${b('batch','批次操作','more')}${b('summary','明細與加總')}${b('mode','比較','compare','primary','compare')}</div>`
}
export function render(){
  const scroll=$('aside nav')?.scrollTop||0
  const {mode,density,theme,sort,collapsed}=s.doc.prefs
  document.body.classList.toggle('dark',theme==='dark')
  document.body.classList.toggle('collapsed',!!collapsed)
  $('#app').innerHTML=side()+`<main><header class="top"><div class="actions">${b('menu','','menu','ghost','','切換分類')}<button id="status" data-act="status"></button></div>
   <div class="actions">${b('export','匯出','download','compact')}${b('import','匯入','upload','compact')}${b('add','新增商品','plus','primary')}</div></header>
   <div class="content"><div class="heading"><h1>${e(catLabel(s.cat))}<small id="qty"></small></h1>
   <div class="actions">${!['all','@favorites'].includes(s.cat)?b('fields','顯示欄位','settings'):''}<label class="search">${icon('search')}<input id="search" type="search" placeholder="搜尋商品" value="${e(s.query)}"></label></div></div>
   <div class="toolbar"><div class="actions"><div class="segment">${[['grid','卡片'],['list','清單'],['compare','比較']].map(([k,n])=>b('mode',n,k,mode===k?'on':'',k)).join('')}</div>
   ${mode!=='compare'?`<select id="density" aria-label="卡片密度">${[['large','大圖'],['normal','標準'],['small','緊湊']].map(([k,n])=>opt(k,n,density)).join('')}</select>
   <select id="sort" aria-label="商品排序">${[['manual','手動排序'],['name','名稱排序'],['brand','品牌排序']].map(([k,n])=>opt(k,n,sort)).join('')}</select>`:''}</div>
   <div class="actions"><div class="segment">${[0,1].map(g=>b('group',groupName(g)+' 組 '+picks(g).length,'',s.group===g?'on':'',g)).join('')}</div>${b('summary','加總','','')}</div></div>
   <div id="rows"></div></div><div id="bar"></div></main>`
  drawRows();drawBar();s.updateStatus()
  $('aside nav').scrollTop=scroll
}
