// The application updates synchronously. Only visual layers travel; scroll
// positions, native inputs, focus and drop zones always use the final layout.
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
const $=q=>document.querySelector(q)
const all=q=>Array.from(document.querySelectorAll(q))
const ease='cubic-bezier(.2,.78,.15,1)'
const glide='cubic-bezier(.37,0,.11,1)'
const view=r=>r&&r.bottom>0&&r.top<innerHeight&&r.left<innerWidth&&r.right>0
const allowed=()=>!reduce.matches&&!!Element.prototype.animate
const active=new Set()
function motion(el,frames,duration,delay=0,easing=ease,temporary=false){
  if(!el)return
  const a=el.animate(frames,{duration,delay,easing,fill:'backwards'})
  active.add(a)
  const done=()=>{active.delete(a);if(temporary)el.remove()}
  a.finished.then(done,done)
  return a
}
function stop(){
  for(const a of active)a.cancel()
  active.clear()
  for(const layer of all('.transit:not(.flightPhoto)'))layer.remove()
}
let raf=0,watch
const tiles=new Set()
function tick(){
  raf=0
  const mast=$('.mast')
  if(!mast)return
  const small=scrollY>36
  mast.classList.toggle('compactNav',small)
  if(!allowed())return
  const height=innerHeight
  const state=[]
  for(const tile of tiles){
    if(!tile.isConnected){tiles.delete(tile);continue}
    const r=tile.getBoundingClientRect()
    const progress=(height-r.top)/(height+r.height)
    const edge=Math.min(1,Math.max(0,(height-r.top)/Math.min(.35*height,.85*r.height)))
    state.push([tile,progress,1-edge])
  }
  for(const [tile,p,d] of state){
    const lift=Math.max(-1,Math.min(1,(p-.5)*2))
    const img=tile.querySelector('img')
    // As the card crosses the viewport the photograph floats inside it.
    if(img){
      img.style.translate='0 '+(lift*5+d*d*10).toFixed(2)+'%'
      img.style.scale=String(1.025-.065*lift*lift-d*d*.09)
    }
    tile.style.setProperty('--rise',(d*d).toFixed(3))
  }
}
function requestTick(){if(!raf)raf=requestAnimationFrame(tick)}
export function observeRows(){
  tiles.clear()
  watch?.disconnect()
  if(!allowed()||!window.IntersectionObserver)return
  watch??=new IntersectionObserver(entries=>{
    for(const item of entries){
      if(item.isIntersecting)tiles.add(item.target)
      else tiles.delete(item.target)
    }
    requestTick()
  },{rootMargin:'80px'})
  for(const el of all('#rows.grid .visual,.contactSheet .proof'))watch.observe(el)
  requestTick()
}
export function sceneReady(){
  requestTick()
}
function selection(image,from){
  if(!image?.naturalWidth||!view(from))return
  const target=$('#bar:not([hidden]) .picked')?.getBoundingClientRect()
  if(!target)return
  const copy=document.createElement('canvas')
  copy.width=240;copy.height=240
  const ctx=copy.getContext('2d')
  if(!ctx)return
  const w=image.naturalWidth,h=image.naturalHeight,scale=202/Math.max(w,h)
  ctx.fillStyle='#fff';ctx.fillRect(0,0,240,240)
  ctx.drawImage(image,(240-w*scale)/2,(240-h*scale)/2,w*scale,h*scale)
  const x=from.x+from.width/2,y=from.y+from.height/2
  const dx=target.x+28-x,dy=target.y+target.height/2-y
  Object.assign(copy.style,{position:'fixed',left:x-36+'px',top:y-36+'px',width:'72px',height:'72px',
    pointerEvents:'none',borderRadius:'50%',boxShadow:'0 10px 40px #10204630',zIndex:'50'})
  document.body.append(copy)
  const a=copy.animate([{transform:'scale(1.2)',opacity:0},{opacity:1,offset:.12},
    {transform:`translate(${dx*.34}px,${Math.min(dy*.4,-43)}px) scale(1)`,offset:.39},
    {transform:`translate(${dx}px,${dy}px) scale(.43)`,opacity:0}],
    {duration:560,easing:'cubic-bezier(.3,.03,.17,1)'})
  a.finished.then(()=>copy.remove(),()=>copy.remove())
  motion($('#bar .picked'),[{scale:1},{scale:1.06},{scale:1}],310,320)
}

// Paint a temporary photograph from decoded pixels without fetching the
// owner's images twice. Capture the visible object-fit area, not its padding.
export function photoFrame(img,source=img){
  if(!img||!source?.naturalWidth||!source.naturalHeight)return
  const r=img.getBoundingClientRect(),s=getComputedStyle(img)
  const w=r.width-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)
  const h=r.height-parseFloat(s.paddingTop)-parseFloat(s.paddingBottom)
  const ratio=Math.min(w/source.naturalWidth,h/source.naturalHeight)
  const width=source.naturalWidth*ratio,height=source.naturalHeight*ratio
  if(!(width>0&&height>0)||!view(r))return
  const x=r.left+r.width/2,y=r.top+r.height/2
  const pane=img.closest('.scroll,dialog section')
  if(pane){
    const clip=pane.getBoundingClientRect()
    if(x<clip.x||x>clip.right||y<clip.y||y>clip.bottom)return
  }
  return {x,y,width,height}
}
export function printPhoto(img,box,host=document.body){
  if(!box||!img?.naturalWidth)return
  const layer=document.createElement('canvas'),ctx=layer.getContext('2d')
  if(!ctx)return
  const k=Math.min(1,1450/Math.max(img.naturalWidth,img.naturalHeight))
  layer.width=Math.max(1,Math.round(img.naturalWidth*k))
  layer.height=Math.max(1,Math.round(img.naturalHeight*k))
  try{ctx.drawImage(img,0,0,layer.width,layer.height)}catch{return}
  layer.className='transit'
  layer.setAttribute('aria-hidden','true')
  Object.assign(layer.style,{left:box.x-box.width/2+'px',top:box.y-box.height/2+'px',width:box.width+'px',height:box.height+'px'})
  host.append(layer)
  return layer
}
export const delta=(from,to)=>'translate('+ (from.x-to.x)+'px,'+(from.y-to.y)+'px) scale('+from.width/to.width+')'
function photos(previous){
  const map=new Map()
  for(const img of all('#rows .pic img,.proof img')){
    const id=img.closest('[data-id]').dataset.id
    const frame=photoFrame(img,previous?.get(id)?.img||img)
    if(frame||(previous&&view(img.getBoundingClientRect())))map.set(id,{img,frame})
  }
  return map
}
const controls=['.views .on','.groups .on','.shelves .here','.chaptersNav .here']
const routes=['project','saveProject','home','shelf','favourites','cat','compareNow','mode','group','returnToItems','removePick','pair','menu','clearPicks','theme']
export function navigate(act,invoke){
  if(!allowed()||!routes.includes(act)||($('dialog[open]')&&!['project','saveProject'].includes(act)))return invoke()
  const before=photos(),rows=$('#rows')
  const previous=$('.projectTrigger')?.textContent
  const tab=act==='group'?'.groups':act==='mode'?'.views':null
  const tabStart=tab?$(tab+' .on')?.getBoundingClientRect():null
  const indicators=controls.map(q=>$(q)?.getBoundingClientRect())
  stop()
  const result=invoke()
  if(rows===$('#rows'))return result
  if(act==='project'||act==='saveProject'){
    if(previous!==$('.projectTrigger')?.textContent){
      motion($('.projectTrigger span'),[{opacity:.2,translate:'0 -7px'},{opacity:1,translate:'0 0'}],275)
      motion($('aside nav'),[{opacity:.38,translate:'-9px 0'},{opacity:1,translate:'none'}],335)
      motion($('.indexLine'),[{opacity:.55},{opacity:1}],320)
      const fresh=all('#rows .visual,.selectFrom .proof,.empty img').filter(el=>view(el.getBoundingClientRect()))
      fresh.forEach((el,i)=>motion(el.querySelector('img')||el,[{opacity:.18,scale:.91,translate:'0 9px'},{opacity:1,scale:1,translate:'none'}],385,Math.min(i,6)*22))
      motion($('.titles h2'),[{opacity:.3,translate:'0 7px'},{opacity:1,translate:'none'}],315)
    }
    return result
  }
  if(tabStart){
    const node=$(tab+' .on'),to=node?.getBoundingClientRect()
    if(to?.width&&Math.abs(tabStart.y-to.y)<12){
      const dx=tabStart.x-to.x+(tabStart.width-to.width)/2
      const pill=document.createElement('i')
      pill.className='slidingSurface'
      node.append(pill)
      motion(pill,[{transform:'translateX('+dx+'px) scaleX('+tabStart.width/to.width+')'},
        {transform:'translateX('+(dx*.24)+'px) scaleX(1.15)',offset:.58},{transform:'none'}],310,0,ease,true)
    }
  }
  const after=photos(before)
  const backwards=['returnToItems','home'].includes(act)
  const side=backwards?-1:1
  const distance=Math.min(innerWidth*.06,68)
  const travel=act==='mode'||act==='compareNow'||act==='returnToItems'||act==='menu'||act==='pair'
  const start=0
  for(const [id,{img,frame}] of before){
    const dest=after.get(id)
    if(dest?.frame&&dest.img.src===img.src){
      const diff=Math.abs(frame.x-dest.frame.x)+Math.abs(frame.y-dest.frame.y)+Math.abs(frame.width-dest.frame.width)
      if(diff<3)continue
      const layer=printPhoto(img,dest.frame)
      if(!layer)continue
      motion(layer,[{transform:delta(frame,dest.frame),opacity:1},{opacity:1,offset:.991},{transform:'none',opacity:0}],465,start,glide,true)
      motion(dest.img,[{opacity:0},{opacity:0,offset:.991},{opacity:1}],465,start,glide)
    }else{
      const layer=printPhoto(img,frame)
      motion(layer,[{opacity:1},{opacity:0,translate:(-side*distance)+'px -12px',scale:.84}],185,0,'ease-out',true)
    }
  }
  let n=0
  for(const [id,{img}] of after){
    if(before.has(id)&&before.get(id).img.src===img.src)continue
    const delay=20+Math.min(6,n++)*23
    motion(img,[{opacity:0,transform:'translate('+side*distance+'px,12px) scale(.91)'},{opacity:1,transform:'none'}],395,delay)
  }
  // Keep button and input hit areas stationary, even during rapid taps.
  for(const el of all('#rows article,.contactSheet button,#rows table,.empty,.pickTitle')){
    if(!view(el.getBoundingClientRect()))continue
    if(act==='group'||act==='theme')continue
    motion(el,[{opacity:travel ? .43 : .24},{opacity:1}],295)
    for(const label of el.querySelectorAll('.identity>small,.specs,.comparePrice td,.section th')){
      if(view(label.getBoundingClientRect()))motion(label,[{opacity:.18,translate:'0 9px'},{opacity:1,translate:'none'}],285,travel?70:25)
    }
  }
  if(act!=='group'&&act!=='theme')motion($('.titles h2'),[{opacity:.25,translate:'0 16%',filter:'blur(2px)'},{opacity:1,translate:'none',filter:'none'}],315)
  controls.forEach((q,i)=>{
    const el=$(q),old=indicators[i],r=el?.getBoundingClientRect()
    if(!r||!old?.width||Math.abs(r.y-old.y)>24||!r.width)return
    const offset=old.x-r.x+(old.width-r.width)/2
    if(Math.abs(offset)>1&&i>1){
      const ink=document.createElement('i')
      ink.className='movingTab'
      el.append(ink)
      if(i===3){ink.style.width='16px';ink.style.left='calc(50% - 8px)'}
      motion(ink,[{translate:offset+'px 0',opacity:1},{translate:'0 0',opacity:0}],480,0,ease,true)
    }
  })
  return result
}
export function installMotion(){
  if(!Element.prototype.animate)return
  document.addEventListener('scroll',()=>{
    requestTick()
  },{passive:true})
  window.addEventListener('resize',()=>{stop(); requestTick()},{passive:true})
  reduce.addEventListener?.('change',()=>{
    stop()
    for(const el of all('#rows .visual,.proof')){
      el.style.removeProperty('--rise')
      const img=el.querySelector('img')
      if(img){img.style.removeProperty('scale');img.style.removeProperty('translate')}
    }
    observeRows()
  })
  for(const event of ['pointerdown','wheel','keydown','touchstart'])document.addEventListener(event,()=>{
    if(active.size)stop()
  },{capture:true,passive:true})
  document.addEventListener('click',e=>{
    if(reduce.matches||e.target.closest('dialog'))return
    const trigger=e.target.closest('[data-act]')
    const act=trigger?.dataset.act
    if(act==='branch'){
      const arrow=trigger.getAttribute('aria-expanded')==='true'
      const id=trigger.dataset.id
      requestAnimationFrame(()=>{
        const row=$('.branch[data-folder="'+CSS.escape(id)+'"]')
        if(!row)return
        motion(row.querySelector('.disclosure svg'),[{transform:arrow?'rotate(90deg)':'rotate(0)'},{transform:arrow?'rotate(0)':'rotate(90deg)'}],270)
        if(arrow)return
        let item=row.nextElementSibling
        for(let n=0;item&&n<12&&+item.style.getPropertyValue('--level')>+row.style.getPropertyValue('--level');n++,item=item.nextElementSibling){
          motion(item.querySelector('.nav span'),[{opacity:0,translate:'-6px 0'},{opacity:1,translate:'none'}],275,n*16)
        }
      })
    }
    if(e.isTrusted&&e.target.matches('article [data-pick]:checked')){
      const source=e.target.closest('article').querySelector('.pic img')
      if(!source)return
      const from=source.getBoundingClientRect()
      requestAnimationFrame(()=>selection(source,from))
    }
  },true)
}

// Cross-dissolve decoded photographs in place without losing the select,
// disrupting vertical scroll, or briefly showing an unrelated price.
export function quoteMotion(id,g){
  if(!allowed())return
  const selector='[data-select="'+CSS.escape(id)+'"][data-group="'+g+'"]'
  const find=()=>{
    const nodes=[]
    for(const el of all(selector)){
      const panel=el.closest('article,.details,.summaryItem,table')
      if(!panel||(!panel.closest('dialog[open]')&&$('dialog[open]')))continue
      const pic=panel.matches('table')?panel.querySelector('.pic[data-id="'+CSS.escape(id)+'"]'):
        panel.querySelector('.heroPic,.visual .pic,.row>img')
      const img=pic?.matches('img')?pic:pic?.querySelector('img')
      const label=panel.matches('table')?panel.querySelectorAll('.comparePrice td')[el.closest('td').cellIndex-1]:
        panel.querySelector('.costLine,.detailPrice,.fees')
      nodes.push({img,label,panel})
    }
    return nodes
  }
  const prev=find()
  return ()=>{
    const next=find()
    for(const [i,{img,label,panel}] of next.entries()){
      const old=prev[i]?.img
      if(img&&old&&img.src!==old.src&&old.naturalWidth&&view(img.getBoundingClientRect())){
        const dest=img.parentElement
        if(dest.matches('.pic')){
          const layer=old.cloneNode()
          layer.removeAttribute('style');layer.alt='';layer.className='lastQuote'
          layer.loading='eager';layer.setAttribute('aria-hidden','true')
          dest.append(layer)
          const fade=()=>{
            if(!img.isConnected||!layer.isConnected||!allowed()){layer.remove();return}
            motion(layer,[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.95)'}],230,0,ease,true)
            motion(img,[{opacity:0,transform:'scale(1.08)'},{opacity:1,transform:'scale(1)'}],335)
          }
          img.loading='eager'
          if(img.complete)fade()
          else img.decode().then(fade,()=>layer.remove())
        }
      }
      motion(label,[{opacity:.48,translate:'0 4px'},{opacity:1,translate:'none'}],250)
      motion(panel.querySelector('.detailData,.specs'),[{opacity:.5},{opacity:1}],280)
      motion(panel.querySelector('.quoteOption[aria-pressed=true] img'),[{scale:.9},{scale:1.05},{scale:1}],310)
    }
  }
}
export function favoriteMotion(id,added){
  if(!allowed())return
  for(const node of all('[data-act=favorite][data-id="'+CSS.escape(id)+'"] svg')){
    motion(node,added?[{scale:.6,rotate:'-14deg'},{scale:1.23,rotate:'4deg',offset:.42},{scale:1,rotate:'0deg'}]:
      [{scale:1.08},{scale:.84},{scale:1}],added?370:225,0,'cubic-bezier(.25,.56,.4,1)')
  }
}
