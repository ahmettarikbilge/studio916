"use client"
import {useState,useRef,useEffect,type PointerEvent} from 'react'
import {Heart,Play,ListVideo,Clapperboard,UserRound,Compass,Landmark,X,ChevronUp,ChevronDown,ChevronsUp,Info,Send,Volume2,VolumeX,Pause,SkipForward,Undo2} from 'lucide-react'
import {Panel} from './Panel'
import {Gallery} from './Gallery'
import {InstallApp,usePwaInit} from './InstallApp'
import {api} from './api-client'
import {departments,urlFor,type Show,type Data} from './model'
import stories from './stories.json'
const examples:Show[]=stories.map((row,i)=>{
 const [title,genre,dept,story,lines]=row as [string,string,string,string,string[][]]
 return {id:'demo-'+i,demo:i,title,genre,dept,story,episodes:lines.map(l=>l[0]),captions:lines.map(l=>l.slice(1)),sizes:[],status:'live',crew:'STUDIO 916 · Örnek yapım',term:'Tanıtım seçkisi'}
})
const empty:Data={admin:false,items:[],mine:[],account:''}
const navigation=[['Keşfet',Compass],['Sergi',Landmark],['Diziler',Clapperboard],['Panel',UserRound]] as const
type LeavingSlide={key:string;poster:string;title:string;meta:string;story:string;dept:string;dir:number;startY:number}
const read=(key:string,fallback:any)=>{try{return JSON.parse(localStorage.getItem('916-'+key)||'null')??fallback}catch{return fallback}}
function remember(key:string,value:unknown){try{localStorage.setItem('916-'+key,JSON.stringify(value))}catch{}}
const time=(t:number)=> Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
function Brand(){return <span className="brand">STUDIO <b>916</b></span>}
export default function Studio({login,logout}:{login:string;logout:string}){
 usePwaInit()
 const [data,setData]=useState(empty),[idx,index]=useState(0),[ep,episode]=useState(-1),[sheet,open]=useState(''),[dept,filter]=useState(''),[query,search]=useState(''),[direction,dir]=useState(1)
 const [mode,setMode]=useState<'feed'|'gallery'>('feed'),[fromGallery,setFromGallery]=useState(false)
 const [likes,like]=useState<string[]>([]),[tip,notify]=useState(''),[error,setError]=useState(false)
 const [dragY,setDragY]=useState(0),[leaving,setLeaving]=useState<LeavingSlide|null>(null),[enterFrom,setEnterFrom]=useState<number|null>(null)
 const [elapsed,seek]=useState(0),[duration,length]=useState(0),[paused,pause]=useState(false),[muted,mute]=useState(false),[resume,setResume]=useState(0),[chrome,show]=useState(true)
 const player=useRef<HTMLVideoElement>(null),drag=useRef([0,0,0,0]),dragVel=useRef(0),dragging=useRef(false),swiping=useRef(false),wheel=useRef(0),tap=useRef(0),skip=useRef(0),alarm=useRef(0),leaveTimer=useRef(0)
 const feed=data.items.length?data.items:examples
 const s=feed[idx]||feed[0],playing=ep>=0&&ep<s.episodes.length, demo=s.demo!=null
 const active=playing?ep:0, src=urlFor(s,active+1),poster=urlFor(s,0)
 const isLiked=likes.includes(s.id)
 function tell(m:string){notify(m);clearTimeout(alarm.current);alarm.current=window.setTimeout(()=>notify(''),2200)}
 async function load(){try{const v:Data=await api();setData(v);setError(false);return v}catch{setError(true);return empty}}
 async function reload(){await load();index(0);episode(-1)}
 useEffect(()=>{
   like(read('likes',[]));mute(read('muted',false))
   const params=new URLSearchParams(location.search)
   if(params.get('panel'))open('Panel')
   if(params.get('mod')==='sergi')setMode('gallery')
   load().then(v=>{
    const f=v.items.length?v.items:examples
    const a=f.findIndex(item=>item.id===params.get('dizi'))
    if(a>=0)index(a)
   })
   return ()=>{clearTimeout(alarm.current);clearTimeout(tap.current);clearTimeout(leaveTimer.current)}
 },[])
 useEffect(()=>{
  const last=read(s.id,{});setResume(last.ep>=0&&last.ep<s.episodes.length?last.ep:0)
  seek(0);length(0);pause(false);show(true)
 },[s.id,ep])
 useEffect(()=>{
  const v=player.current;if(!v)return
  if(sheet||mode==='gallery')v.pause()
  else {v.muted=!playing||muted;v.play().catch(()=>{if(v===player.current)pause(true)})}
 },[sheet,ep,s.id,mode])
 useEffect(()=>{
  if(!playing||paused||!chrome)return
  const id=setTimeout(()=>show(false),3300);return()=>clearTimeout(id)
 },[playing,paused,chrome,ep])
 function go(n:number,e=-1,d=1,animate=false,startOffset=0){
  const j=(n+feed.length)%feed.length
  if(animate&&(j!==idx||e!==ep)){
   clearTimeout(leaveTimer.current)
   setLeaving({
    key:s.id+'-'+ep+'-'+Date.now(),
    poster,
    title:playing?s.episodes[ep]:s.title,
    meta:playing?s.title+' · '+(ep+1)+'. bölüm':s.genre+'  ·  '+s.episodes.length+' bölüm',
    story:playing?'':s.story,
    dept:playing?'':s.dept,
    dir:d,
    startY:startOffset
   })
   setEnterFrom(startOffset)
   leaveTimer.current=window.setTimeout(()=>{setLeaving(null);setEnterFrom(null)},360)
  }else{
   setLeaving(null);setEnterFrom(null)
  }
  setDragY(0)
  dir(d);index(j);episode(e);open('');notify('')
  history.replaceState(null,'','/?dizi='+feed[j].id)
 }
 function move(d:number,startOffset=0){
  if(!playing){if(feed.length===1){open('Bölümler');setDragY(0);return}go(idx+d,-1,d,true,startOffset)}
  else if(ep+d<0||ep+d>=s.episodes.length)go(idx,-1,d,true,startOffset)
  else go(idx,ep+d,d,true,startOffset)
 }
 function toggle(){
  if(!playing)return go(idx,resume)
  const v=player.current;if(!v)return
  show(true);if(v.paused)v.play().catch(()=>tell('Videoyu başlatmak için tekrar dokunun.'));else v.pause()
 }
 useEffect(()=>{
  function key(ev:KeyboardEvent){
   if(mode==='gallery')return
   if(sheet){if(ev.key==='Escape')open('');return}
   if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){ev.preventDefault();move(ev.key==='ArrowDown'?1:-1)}
   if(ev.key==='Escape'&&playing)go(idx)
   if(ev.key==='ArrowLeft')open('Künye')
   if(ev.code==='Space'&&ev.target===document.body){ev.preventDefault();toggle()}
  }
  window.addEventListener('keydown',key)
  return()=>window.removeEventListener('keydown',key)
 })
 function mark(){
  const included=likes.includes(s.id)
  const next=included?likes.filter(id=>id!==s.id):[...likes,s.id]
  like(next)
  remember('likes',next)
  tell(included?'Beğeni kaldırıldı':'Beğendin')
 }
 async function share(){
  const url=location.origin+'/?dizi='+s.id
  try{if(navigator.share)await navigator.share({title:s.title,url})
  else{await navigator.clipboard.writeText(url);tell('Bağlantı kopyalandı')}}catch(err){if((err as Error).name!=='AbortError')open('Paylaş')}
 }
 function swipeStart(ev:PointerEvent<HTMLElement>){
  if(!ev.isPrimary||(ev.target as Element).closest('input'))return
  drag.current=[ev.clientX,ev.clientY,performance.now(),0]
  dragVel.current=0
  dragging.current=true
  swiping.current=false
 }
 function swipeMove(ev:PointerEvent<HTMLElement>){
  if(!dragging.current||!ev.isPrimary)return
  const now=performance.now()
  const x=ev.clientX-drag.current[0],y=ev.clientY-drag.current[1]
  if(!swiping.current){
   if(Math.abs(y)>8&&Math.abs(y)>Math.abs(x)){
    swiping.current=true
    try{ev.currentTarget.setPointerCapture(ev.pointerId)}catch{}
   }else{
    return
   }
  }
  const dt=Math.max(1,now-drag.current[2])
  dragVel.current=(y-drag.current[3])/dt
  drag.current[2]=now
  drag.current[3]=y
  setDragY(y)
 }
 function swipe(ev:PointerEvent<HTMLElement>){
  if(!ev.isPrimary||(ev.target as Element).closest('input'))return
  const wasDragging=dragging.current,wasSwiping=swiping.current
  dragging.current=false
  swiping.current=false
  if(!wasDragging){setDragY(0);return}
  const x=ev.clientX-drag.current[0],y=ev.clientY-drag.current[1]
  if(wasSwiping){
   skip.current=performance.now()+350;clearTimeout(tap.current);tap.current=0
   const h=ev.currentTarget.clientHeight||window.innerHeight||700
   const fastFlick=Math.abs(dragVel.current)>0.32&&Math.abs(y)>22
   if(Math.abs(y)>h*0.16||fastFlick)move(y<0?1:-1,y)
   else setDragY(0)
   return
  }
  if(Math.abs(x)>52&&Math.abs(x)>Math.abs(y)*1.3){
   skip.current=performance.now()+350;clearTimeout(tap.current);tap.current=0
   setDragY(0)
   if(x<0)open('Künye');else if(playing)go(idx)
  }else{
   setDragY(0)
  }
 }
 function press(){
   if(tap.current){clearTimeout(tap.current);tap.current=0;mark()}
   else tap.current=window.setTimeout(()=>{tap.current=0;toggle()},225)
 }
 function nav(title:string){
  if(title==='Keşfet'){setFromGallery(false);setMode('feed');go(idx)}
  else if(title==='Sergi'){open('');setMode('gallery')}
  else{filter('');search('');open(title);if(title==='Panel')void load()}
 }
 function watchFromGallery(show:Show,epIndex=0){
  const target=feed.findIndex(item=>item.id===show.id)
  if(target>=0){setFromGallery(true);setMode('feed');go(target,epIndex)}
 }
 function backFromPlayer(){
  if(fromGallery){setFromGallery(false);episode(-1);setMode('gallery')}
  else go(idx)
 }
 const visible=feed.filter(a=>(!dept||a.dept===dept)&&[a.title,a.genre,a.crew,a.term].join(' ').toLocaleLowerCase('tr').includes(query.trim().toLocaleLowerCase('tr')))
 const controls=chrome||paused||!playing
 const peekShow=dragY!==0&&feed.length>1?feed[(idx+(dragY<0?1:-1)+feed.length)%feed.length]:null
 return mode==='gallery'?<Gallery shows={feed} onWatch={watchFromGallery} onExit={()=>{setFromGallery(false);setMode('feed')}}/>:<main>
 <div className="ambient" style={{backgroundImage:'url('+poster+')'}}/>
 <aside className="desktop"><Brand/><span>Dikey Dizi Sergisi</span></aside>
 <div className="shell">
 {peekShow&&<section className="screen peek" style={{transform:`translate3d(0,calc(${dragY<0?'100%':'-100%'} + ${dragY}px),0)`}} aria-hidden="true">
 <img className="film" src={urlFor(peekShow,0)} alt=""/>
 <div className="gradient"/>
 <div className="overlay"><div className="info"><div className="meta">{peekShow.genre}  ·  {peekShow.episodes.length} bölüm</div><h1>{peekShow.title}</h1><p className="synopsis">{peekShow.story}</p><small>{peekShow.dept}</small></div></div>
 </section>}
 {leaving&&<section key={leaving.key} className={'screen leaving '+(leaving.dir<0?'down':'up')} style={{['--start-y' as string]:leaving.startY+'px'}} aria-hidden="true">
 <img className="film" src={leaving.poster} alt=""/>
 <div className="gradient"/>
 <div className="overlay"><div className="info"><div className="meta">{leaving.meta}</div><h1>{leaving.title}</h1>{leaving.story&&<><p className="synopsis">{leaving.story}</p><small>{leaving.dept}</small></>}</div></div>
 </section>}
 <section className={'screen '+(playing?'playing ':'')+(leaving?(direction<0?'enterDown':'enterUp'):'')+(dragY!==0?' dragging':'')} key={s.id+'-'+ep}
 style={dragY!==0?{transform:`translate3d(0,${dragY}px,0)`}:enterFrom!=null?{['--start-y' as string]:enterFrom+'px'}:undefined}
 onPointerDown={swipeStart}
 onPointerMove={swipeMove}
 onPointerUp={swipe}
 onPointerCancel={()=>{dragging.current=false;swiping.current=false;setDragY(0)}}
 onClickCapture={ev=>{if(performance.now()<skip.current)ev.stopPropagation()}}
 onWheel={ev=>{if(Math.abs(ev.deltaY)<4)return;const t=performance.now();if(t>wheel.current)move(Math.sign(ev.deltaY));wheel.current=t+380}}>
 <video className="film" ref={player} playsInline muted={!playing||muted} autoPlay loop={!playing} poster={poster} src={src}
 onLoadedMetadata={ev=>{const v=ev.currentTarget;length(v.duration);const last=read(s.id,{});if(playing&&last.ep===ep&&last.at>1&&last.at<v.duration-1)v.currentTime=last.at}}
 onTimeUpdate={ev=>{const v=ev.currentTarget;seek(v.currentTime);if(playing&&!v.ended)remember(s.id,{ep,at:v.currentTime})}}
 onPlay={()=>pause(false)} onPause={()=>pause(true)} onError={()=>tell('Video açılamadı. Diğer bölümleri deneyin.')}
 onEnded={()=>{if(!playing)return;const next=ep+1<s.episodes.length?ep+1:-1;remember(s.id,{ep:Math.max(next,0),at:0});go(idx,next)}}/>
 <div className="gradient"/>
 <button className="surface" aria-label={playing?(paused?'Oynat':'Duraklat'):'Diziyi izle'} onClick={press}/>
 {playing&&demo&&<p className="captions">{s.captions?.[ep][Math.min(Math.floor(elapsed/4),2)]}</p>}
 {playing&&paused&&<button className="bigplay" onClick={toggle} aria-label="Devam et"><Play fill="currentColor"/></button>}
 <div className={'overlay '+(!controls?'hide':'')}>
 <header>{playing?<button onClick={backFromPlayer}><Undo2 size={19}/> {fromGallery?'Sergi':'Keşfet'}</button>:<Brand/>}
 {playing?<button aria-label={muted?'Sesi aç':'Sesi kapat'} onClick={()=>{mute(!muted);remember('muted',!muted)}}>{muted?<VolumeX/>:<Volume2/>}</button>:<div className="steps">{demo?'Örnek seçki':'Keşfet'} <span>{(idx%feed.length)+1} / {feed.length}</span></div>}
 </header>
 <div className="rail">
 <button aria-label="Beğen" aria-pressed={isLiked} onClick={mark}><Heart fill={isLiked?'currentColor':'none'}/></button>
 <button aria-label="Paylaş" onClick={share}><Send/></button>
 <button aria-label="Künye" onClick={()=>open('Künye')}><Info/></button>
 </div>
 <div className="info">
 <div className="meta">{playing?s.title+' · '+(ep+1)+'. bölüm':s.genre+'  ·  '+s.episodes.length+' bölüm'}</div>
 <h1>{playing?s.episodes[ep]:s.title}</h1>
 {!playing?<><p className="synopsis">{s.story}</p><small>{s.dept}</small></>:<div className="meter"><span>{time(elapsed)}</span><input aria-label="Video konumu" type="range" min="0" step=".1" max={duration||1} value={elapsed} onChange={ev=>{if(player.current)player.current.currentTime=Number(ev.target.value)}}/><span>{time(duration)}</span></div>}
 <div className="actions">
 {!playing?<button className="primary" onClick={()=>go(idx,resume)}><Play size={17} fill="currentColor"/>{resume?'Devam et':'İzle'}</button>:<>
 <button aria-label={paused?'Oynat':'Duraklat'} className="secondary toggle" onClick={toggle}>{paused?<Play size={18}/>:<Pause size={18}/>}</button>
 <button className="primary" onClick={()=>move(1)}>{ep===s.episodes.length-1?'Keşfet':'Sonraki'} <SkipForward size={16}/></button></>}
 <button className="secondary" onClick={()=>open('Bölümler')}><ListVideo size={19}/>Bölümler</button>
 </div>
 {!playing&&<button className="hint" onClick={()=>move(1)}><ChevronsUp size={17}/>{feed.length>1?'Yeni dizi için yukarı kaydır':'Bölümleri gör'}</button>}
 </div></div></section>
 {!playing&&<nav>{navigation.map(([t,I])=><button key={t} className={(sheet||'Keşfet')===t?'on':''} onClick={()=>nav(t)}><I size={21}/>{t}</button>)}</nav>}
 {sheet&&<div className="shade" onClick={()=>open('')}><div className="drawer" role="dialog" aria-modal="true" aria-label={sheet} onClick={ev=>ev.stopPropagation()}>
 <div className="drawerTop"><h2>{sheet}</h2><button autoFocus aria-label="Kapat" onClick={()=>open('')}><X/></button></div>
 {error&&<button className="secondary" onClick={()=>void load()}>Bağlantıyı tekrar dene</button>}
 {sheet==='Panel'&&<><InstallApp/><Panel data={data} reload={reload} login={login} logout={logout}/></>}
 {sheet==='Paylaş'&&<input aria-label="Dizi bağlantısı" readOnly onFocus={ev=>ev.target.select()} value={location.origin+'/?dizi='+s.id}/>}
 {sheet==='Künye'&&<><div className="meta">{s.genre} · {s.term}</div><h2>{s.title}</h2><p>{s.story}</p><h3>{s.dept}</h3><p>{s.crew}</p><button className="primary wide" onClick={()=>open('Bölümler')}>Bölümleri gör</button></>}
 {sheet==='Bölümler'&&<><div className="meta">{s.title}</div>{s.episodes.map((name,k)=><button key={k} className={'ep '+(k===ep?'on':'')} onClick={()=>go(idx,k)}><span>{String(k+1).padStart(2,'0')}</span>{name}<Play size={17}/></button>)}</>}
 {sheet==='Diziler'&&<>
 <InstallApp/><input type="search" placeholder="Dizi, tür, dönem veya ekip ara" aria-label="Ara" value={query} onChange={ev=>search(ev.target.value)}/><select aria-label="Akademik bölüm" value={dept} onChange={ev=>filter(ev.target.value)}><option value="">Tüm akademik bölümler</option>{departments.map(d=><option key={d}>{d}</option>)}</select>
 {!visible.length&&<p>Eşleşen dizi bulunamadı.</p>}
 <div className="grid">{visible.map(a=><button key={a.id} onClick={()=>go(feed.indexOf(a))}><img src={urlFor(a,0)} alt=""/><b>{a.title}</b><small>{a.genre} · {a.episodes.length} bölüm</small></button>)}</div>
 </>}
 </div></div>}
 {tip&&<div className="toast" role="status">{tip}</div>}
 </div>
 <div className="pager"><button aria-label="Önceki" onClick={()=>move(-1)}><ChevronUp/></button><button aria-label="Sonraki" onClick={()=>move(1)}><ChevronDown/></button></div>
 </main>
}
