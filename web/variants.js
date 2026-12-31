// Shared by the app and the Worker. A GET only normalizes the returned copy.
// Saving the next owner edit commits the project structure under the existing revision.
const distinct = xs => [...new Set(xs.filter(Boolean))]
const sameValue = (a,b) => JSON.stringify(a)===JSON.stringify(b)
const cleanName = s => (s||'').trim().toLowerCase().replace(/[\s/／·｜|-]+/g,'')
const familyName = p => p.name.split(/[｜|]/)[0].trim()

export function relatedModel(a,b){
  if(!a.brand||cleanName(a.brand)!==cleanName(b.brand))return false
  const left=cleanName(familyName(a)),right=cleanName(familyName(b))
  return left.length>2 && left===right
}

function plainLabel(p){
  const spec=p.specs
  const pair=spec['深度']||spec['長度'],w=spec['寬度']
  const size=w?.unit&&w.unit===pair?.unit?w.value+'×'+pair.value+' '+w.unit:spec['尺寸']
  const finish=spec['顏色']||[spec['桌面顏色'],spec['桌腳顏色']].filter(Boolean).join('／')
  return [size,finish].filter(x=>typeof x==='string').join('／')||p.name.split(/[｜|]/).slice(1).join('／')||p.model||p.name
}

export function combineModels(items,title=familyName(items[0])){
  const rows=structuredClone(items), out=structuredClone(rows[0])
  const variants=[], preferred={A:[],B:[]}, favoriteDefaults=[]
  // Every part receives its own effective specs, model, images and links first.
  // Only values identical across *all* parts may move up to the shared record.
  for(const p of rows){
    const parts=p.offers.length||!p.variants.length?[p,...p.variants]:p.variants
    for(const v of parts){
      const root=v===p
      const dest={
        name:root?plainLabel(p):v.name,model:v.model||p.model,
        specs:{...p.specs,...v.specs},offers:v.offers,
        images:root?v.images:[...v.images,...(parts.includes(p)?[]:p.images)],
        source_url:v.source_url||p.source_url||null
      }
      const entries=dest.offers.length?dest.offers:[dest]
      for(const entry of entries){
        const flags=entry.preferredFor||(!dest.offers.length?v.preferredFor:'')||''
        for(const k of flags)preferred[k].push({entry,starred:!!p.favorite})
        delete entry.preferredFor
      }
      if(p.favorite&&parts.length===1&&entries.length===1)favoriteDefaults.push(entries[0])
      variants.push(dest)
    }
  }
  // Preserve the A/B quote independently. Prefer an explicit selection over
  // an implied single-quote favourite. Never set a comparison checkbox here.
  for(const k of ['A','B']){
    const choices=preferred[k]
    const entry=(choices.find(x=>x.starred)||choices[0])?.entry||
      (favoriteDefaults.length===1?favoriteDefaults[0]:null)
    if(entry)entry.preferredFor=(entry.preferredFor||'')+k
  }
  const shared=Object.create(null)
  for(const [key,value] of Object.entries(variants[0].specs)){
    if(variants.every(v=>Object.hasOwn(v.specs,key)&&sameValue(value,v.specs[key]))){
      shared[key]=value
      for(const v of variants)delete v.specs[key]
    }
  }
  const names=variants.map(v=>v.name)
  for(const [i,v] of variants.entries()){
    if(names.indexOf(v.name)!==names.lastIndexOf(v.name))v.name+=' · '+(v.model||String(i+1))
  }
  Object.assign(out,{name:title.trim(),model:null,specs:{...shared},offers:[],images:[],variants,
    source_url:rows.find(x=>x.source_url)?.source_url||null,
    note:distinct(rows.map(x=>x.note)).join('\n\n')||null,
    manual:distinct(rows.flatMap(x=>[...(x.manual||[]),...((x.manual||[]).some(k=>['offers','images','specs','model','source_url'].includes(k))?['variants']:[])]))})
  if(rows.some(x=>x.favorite))out.favorite=true
  for(const key of ['pros','cons','warnings','source_urls'])
    out.analysis[key]=distinct(rows.flatMap(x=>x.analysis[key]||[]))
  out.analysis.consumer_reviews=distinct(rows.map(x=>x.analysis.consumer_reviews)).join('\n\n')||null
  return out
}

// One-time, reviewed legacy migration. Series names alone cannot distinguish
// fixed desks from electric desks. Match the actual SKU sets and folder too.
export function upgradeLibrary(doc){
  if(Array.isArray(doc.projects))return doc
  const pairs=[
    ['MITTZON 電動升降式工作桌',['795.261.32','495.275.81','595.285.75'],['795.299.65']],
    ['MITTZON 書桌／工作桌',['695.261.04','695.290.89','795.291.16'],['495.291.13']],
    ['TROTTEN 書桌／工作桌',['596.219.22'],['196.219.24']]
  ]
  for(const [name,left,right] of pairs){
    const match=(p,models)=>{
      if(p.brand!=='IKEA'||!p.name.startsWith(name))return false
      const parts=p.variants.length&&!p.offers.length?p.variants:[p,...p.variants]
      return parts.length===models.length&&models.every(code=>parts.some(v=>v.model===code))
    }
    const main=doc.products.filter(p=>match(p,left)), next=doc.products.filter(p=>match(p,right))
    if(main.length!==1||next.length!==1||main[0].cat!==next[0].cat)continue
    const joined=combineModels([main[0],next[0]],name)
    doc.products[doc.products.indexOf(main[0])]=joined
    doc.products.splice(doc.products.indexOf(next[0]),1)
  }
  doc.name=doc.categories.some(c=>c.name==='家具')?'家具採購':'我的採購'
  doc.projects=[]
  return doc
}

// Catalogue references are a display fallback only. Never replace a saved
// merchant URL or turn a photographed in-store bundle into a made-up SKU.
const ikeaOrigin='https://www.ikea.com.tw/zh/products/'
const verifiedPages=new Map([
  ['905.129.68','chests-and-other-furniture/complementary-bedroom-furniture/mulig-art-90512968'],
  ['296.219.09','office-workspace/office-desks-and-tables/trotten-spr-29621909'],
  ['305.316.96','mattresses-and-accessories/mattresses/valevag-art-30531696'],
  ['606.130.87','mattresses-and-accessories/mattresses/valevag-art-60613087'],
  ['705.699.89','mattresses-and-accessories/mattresses/valevag-art-70569989']
])
const wardrobeSeries=ikeaOrigin+'wardrobes/wardrobe-lastare-system'
export function cataloguePage(p,v){
  if(p.brand!=='IKEA')return
  const path=verifiedPages.get(v.model)
  if(path)return ikeaOrigin+path
  if(!v.model&&p.name.startsWith('LASTARE／ALTARLIDEN 衣櫃組合'))return wardrobeSeries
}
export function destination(p,q){
  const url=q.o?.url||q.v.source_url
  const verified=cataloguePage(p,q.v)
  if(!url)return verified||p.source_url
  if(verified&&verified!==wardrobeSeries&&url.startsWith(ikeaOrigin)&&!url.includes(q.v.model.replaceAll('.','')))return verified
  return url
}
export function seriesOnly(p,url){
  return url===wardrobeSeries||(!p.model&&p.name.startsWith('LASTARE／ALTARLIDEN 衣櫃組合')&&/lastare-system/i.test(url))
}
