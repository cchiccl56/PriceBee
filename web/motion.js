// Everything here follows native input and scrolling. No synthetic scroll or
// transition timers for navigation; the new controls work on the first frame.
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const ease='cubic-bezier(.19,.8,.16,1)'
const $=selector=>document.querySelector(selector)
const view=el=>el&&el.bottom>0&&el.top<innerHeight
const motion=(el,frames,duration,delay=0)=>el?.animate(frames,{duration,easing:ease,delay,fill:'backwards'})
// Decorative light study. It occupies only the free space in the toolbar.
// Reuse a single canvas between renders and stop the frame loop at rest.
let canvas,observer,started=0,frame=0,previous=0,phase=0,aim=0,shift=0
function drawLight(now){
  frame=0
  if(!canvas?.isConnected||document.hidden)return
  const t=reduced.matches?1:Math.min(1,(now-started)/3400)
  if(t<1)frame=requestAnimationFrame(drawLight)
  if(now-previous<23&&t<1)return
  previous=now
  const {width:w,height:h,bottom}=canvas.getBoundingClientRect()
  if(!w||!h||bottom<0)return
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const dpr=Math.min(2,devicePixelRatio)
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0)
  ctx.clearRect(0,0,w,h)
  shift+=(aim-shift)*.095
  const wave=phase+shift+1.9*(1-Math.pow(1-t,4))
  const night=document.body.classList.contains('dark')
  const color=ctx.createLinearGradient(0,0,w,0)
  for(const [stop,tone] of [[0,'#68b8ff'],[.19,'#24bfff'],[.41,night?'#8caeff':'#124aff'],[.58,'#8550fb'],[.75,'#db87fa'],[.91,'#20afff'],[1,'#66bdff']])color.addColorStop(stop,tone)
  const {sin,cos,PI}=Math
  const strands=h<24?16:54,steps=Math.ceil(w/5)
  ctx.lineWidth=h<24?.55:.85
  ctx.strokeStyle=color
  for(let i=0;i<=strands;i++){
    const v=i/strands-.5
    ctx.globalAlpha=(.15+Math.abs(v)**3*2.5+.13*Math.cos(11*v+wave)**6)*(night?1.45:1)
    ctx.beginPath()
    for(let j=0;j<=steps;j++){
      const u=j/steps,theta=u*PI*2
      const twist=theta*1.65+wave+v*.85
      const center=.5+.175*sin(theta*1.17+wave*.8)+.052*cos(theta*2.15-wave)
      const x=w*u+h*v*.56*cos(twist)
      const y=h*(center+v*.52*sin(twist)*(.8+.2*cos(theta)))
      ctx.lineTo(x,y)
    }
    ctx.stroke()
  }
  if(t<.55){
    ctx.globalCompositeOperation='source-atop'
    const p=(t/.55*1.6-.3)*w
    const light=ctx.createLinearGradient(p-w*.23,0,p+w*.23,0)
    light.addColorStop(0,'transparent');light.addColorStop(.5,'white');light.addColorStop(1,'transparent')
    ctx.fillStyle=light;ctx.globalAlpha=.78;ctx.fillRect(0,0,w,h)
    ctx.globalCompositeOperation='source-over'
  }
}
function wake(){
  if(!frame)frame=requestAnimationFrame(drawLight)
}
export function renderLight(){
  const slot=$('.silk')
  if(!slot)return
  if(!canvas){
    canvas=document.createElement('canvas')
    if(!reduced.matches&&Element.prototype.animate){
      motion($('.brand img'),[{scale:.68,rotate:'-21deg',filter:'blur(4px)'},{scale:1,rotate:'0deg',filter:'none'}],600)
      motion($('.titles h2'),[{opacity:.15,translate:'0 .25em'},{opacity:1,translate:'none'}],440)
      const photos=document.querySelectorAll('#rows article .visual .pic img')
      Array.from(photos).slice(0,8).forEach((img,i)=>{
        if(!view(img.getBoundingClientRect()))return
        motion(img,[{opacity:0,scale:.87,translate:'0 8%',filter:'blur(6px)'},{opacity:1,scale:1,translate:'none',filter:'none'}],620,45*i)
      })
    }
    if(window.ResizeObserver){
      observer=new ResizeObserver(wake)
      observer.observe(canvas)
    }
    document.addEventListener('visibilitychange',wake)
    reduced.addEventListener?.('change',wake)
    document.addEventListener('pointermove',e=>{
      if(reduced.matches||e.pointerType!=='mouse'||e.clientY>210||!canvas.isConnected)return
      aim=2*e.clientX/innerWidth-1
      if(!frame)started=performance.now()-2150
      wake()
    },{passive:true})
  }
  slot.append(canvas)
  phase=phase+.62
  started=performance.now()
  wake()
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
function snapshot(){
  const map=new Map()
  for(const el of document.querySelectorAll('#rows article[data-p],.contactSheet button[data-id],table .pic')){
    const rect=el.getBoundingClientRect()
    if(view(rect))map.set(el.dataset.p||el.dataset.id,rect)
  }
  return map
}
function rearrange(before){
  let count=0
  for(const el of document.querySelectorAll('article[data-p],.contactSheet button[data-id],table .pic')){
    const rect=el.getBoundingClientRect()
    if(!view(rect))continue
    const old=before.get(el.dataset.p||el.dataset.id)
    if(old){
      const x=old.x+old.width/2-rect.x-rect.width/2
      const y=old.y+old.height/2-rect.y-rect.height/2
      if(Math.abs(x)+Math.abs(y)>4)
        motion(el,[{translate:x+'px '+y+'px',scale:Math.max(.72,Math.min(1.15,old.width/rect.width)),opacity:.6},{translate:'none',scale:1,opacity:1}],500)
    }else{
      motion(el,[{opacity:0,translate:'0 25px',scale:.965},{opacity:1,translate:'none',scale:1}],460,Math.min(count++,8)*32)
    }
  }
  motion($('.titles h2'),[{opacity:0,translate:'0 .24em'},{opacity:1,translate:'none'}],350)
}
export function installMotion(){
  if(!Element.prototype.animate)return
  const actions=new Set(['menu','home','shelf','favourites','cat','compareNow','mode','group','returnToItems','removePick','pair'])
  document.addEventListener('click',e=>{
    if(reduced.matches||e.target.closest('dialog'))return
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
    if(actions.has(act)){
      const before=snapshot(),rows=$('#rows')
      requestAnimationFrame(()=>{if(rows!==$('#rows'))rearrange(before)})
    }
    if(e.isTrusted&&e.target.matches('article [data-pick]:checked')){
      const source=e.target.closest('article').querySelector('.pic img')
      if(!source)return
      const from=source.getBoundingClientRect()
      requestAnimationFrame(()=>selection(source,from))
    }
  },true)
}
