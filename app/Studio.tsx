"use client"
import {useState,useRef,useEffect,type PointerEvent} from 'react'
import {Heart,Lock,MessageCircle,Play,ListVideo,Clapperboard,UserRound,Users,LayoutGrid,Landmark,X,ChevronUp,ChevronDown,ChevronsUp,Info,Send,Volume2,VolumeX,Pause,SkipForward,Undo2} from 'lucide-react'
import {Panel} from './Panel'
import {Gallery} from './Gallery'
import {CommentsDrawer} from './CommentsDrawer'
import {usePwaInit} from './InstallApp'
import {api} from './api-client'
import {departments,urlFor,thumbFor,type Show,type Data} from './model'
const empty:Data={admin:false,items:[],mine:[],account:''}
const navigation=[['Katalog',LayoutGrid],['Diziler',Clapperboard],['Sergi',Landmark],['Kişiler',Users],['Panel',UserRound]] as const
const isBireysel=(s:Show)=>s.genre==='Bireysel'
type LeavingSlide={key:string;poster:string;title:string;meta:string;story:string;dept:string;dir:number;startY:number}
const read=(key:string,fallback:any)=>{try{return JSON.parse(localStorage.getItem('916-'+key)||'null')??fallback}catch{return fallback}}
function remember(key:string,value:unknown){try{localStorage.setItem('916-'+key,JSON.stringify(value))}catch{}}
const time=(t:number)=> Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
function formatCreators(s:Show){
 if(s.members&&s.members.length)return s.members.map(m=>m.last&&m.last!=='-'?m.first+' '+m.last:m.first).join(' & ')
 return s.crew.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).join(' & ')
}
function shuffleShows(list:Show[]){
 const a=[...list]
 for(let i=a.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1))
  const tmp=a[i];a[i]=a[j];a[j]=tmp
 }
 return a
}
function Brand(){
 const [compact,setCompact]=useState(false)
 useEffect(()=>{
  let timer=0
  let cur=false
  const schedule=(delay:number)=>{
   timer=window.setTimeout(()=>{
    cur=!cur
    setCompact(cur)
    // Stay much longer in S916 (7.5–15.5s), briefer & irregular in STUDIO 916 (2.6–5.4s)
    const nextDelay=cur?7500+Math.random()*8000:2600+Math.random()*2800
    schedule(nextDelay)
   },delay)
  }
  schedule(2400+Math.random()*1400)
  return()=>clearTimeout(timer)
 },[])
 return <span className={'brand'+(compact?' compact':'')} aria-label="STUDIO 916"><span>S</span><span className="brandMid">TUDIO&nbsp;</span><b>916</b></span>
}
export default function Studio({initialItems=[],login,logout}:{initialItems?:Show[];login:string;logout:string}){
 usePwaInit()
 const [data,setData]=useState<Data>(()=>({...empty,items:initialItems})),[seriesFeed,setSeriesFeed]=useState<Show[]>(()=>initialItems.filter(a=>!isBireysel(a))),[peopleFeed,setPeopleFeed]=useState<Show[]>(()=>initialItems.filter(isBireysel)),[feedTab,setFeedTab]=useState<'series'|'people'>('series'),[catalogTab,setCatalogTab]=useState<'series'|'people'>('series'),[seriesIdx,setSeriesIdx]=useState(0),[peopleIdx,setPeopleIdx]=useState(0),[ep,episode]=useState(-1),[sheet,open]=useState(''),[dept,filter]=useState(''),[query,search]=useState(''),[direction,dir]=useState(1)
 const [mode,setMode]=useState<'feed'|'catalog'|'gallery'>('feed'),[fromGallery,setFromGallery]=useState(false)
 const [likes,like]=useState<string[]>([]),[likeCounts,setLikeCounts]=useState<Record<string,number>>({}),[commentCounts,setCommentCounts]=useState<Record<string,number>>({}),[views,setViews]=useState<Record<string,number>>({}),[tip,notify]=useState(''),[audioHud,setAudioHud]=useState<'on'|'off'|null>(null),[heartBurst,setHeartBurst]=useState(0),[error,setError]=useState(false)
 const [dragY,setDragY]=useState(0),[leaving,setLeaving]=useState<LeavingSlide|null>(null),[enterFrom,setEnterFrom]=useState<number|null>(null)
 const [elapsed,seek]=useState(0),[duration,length]=useState(0),[paused,pause]=useState(false),[muted,mute]=useState(false),[resume,setResume]=useState(0),[chrome,show]=useState(true),[buffering,setBuffering]=useState(false),[readyForNext,setReadyForNext]=useState(false),[speed2x,setSpeed2x]=useState(false),[locked2x,setLocked2x]=useState(false)
 const player=useRef<HTMLVideoElement>(null),drag=useRef([0,0,0,0]),dragVel=useRef(0),dragging=useRef(false),swiping=useRef(false),wheel=useRef(0),tap=useRef(0),skip=useRef(0),alarm=useRef(0),audioTimer=useRef(0),heartTimer=useRef(0),leaveTimer=useRef(0),holdTimer=useRef(0),is2xRef=useRef(false),locked2xRef=useRef(false),viewedRef=useRef(new Set<string>()),userMutedRef=useRef(false),handledSrcRef=useRef(''),warmedThumbsRef=useRef(false)
 const galleryShows=data.items
 const activeSeries=seriesFeed.length?seriesFeed:galleryShows.filter(a=>!isBireysel(a))
 const activePeople=peopleFeed.length?peopleFeed:galleryShows.filter(isBireysel)
 const feed=feedTab==='people'?(activePeople.length?activePeople:galleryShows):(activeSeries.length?activeSeries:galleryShows)
 const idx=feedTab==='people'?peopleIdx:seriesIdx
 const index=(n:number)=>{if(feedTab==='people')setPeopleIdx(n);else setSeriesIdx(n)}
 const fallbackShow:Show={id:'',title:'',genre:'',dept:'',story:'',episodes:[],sizes:[],status:'live',crew:'',term:''}
 const s=feed[idx]||feed[0]||fallbackShow,playing=ep>=0&&ep<s.episodes.length, demo=s.demo!=null
 const active=playing?ep:0, src=s.id?urlFor(s,active+1):'',poster=s.id?urlFor(s,0):''
 const nextFeedShow=feed.length>1?feed[(idx+1)%feed.length]:null
 const nextSrc=playing&&ep+1<s.episodes.length?urlFor(s,ep+2):nextFeedShow?urlFor(nextFeedShow,1):''
 const nextPoster=nextFeedShow?urlFor(nextFeedShow,0):''
 const isLiked=likes.includes(s.id)
 function tell(m:string){notify(m);clearTimeout(alarm.current);alarm.current=window.setTimeout(()=>notify(''),2200)}
 async function load(reshuffle=false){
  try{
   const v:Data=await api()
   setData(v)
   setError(false)
   const base=v.items
   const baseSeries=base.filter(a=>!isBireysel(a))
   const basePeople=base.filter(isBireysel)
   let nextSeries=seriesFeed
   let nextPeople=peopleFeed
   if(reshuffle||seriesFeed.length!==baseSeries.length){
    nextSeries=shuffleShows(baseSeries)
    setSeriesFeed(nextSeries)
   }
   if(reshuffle||peopleFeed.length!==basePeople.length){
    nextPeople=shuffleShows(basePeople)
    setPeopleFeed(nextPeople)
   }
   return {v,nextSeries,nextPeople}
  }catch{
   setError(true)
   return {v:empty,nextSeries:seriesFeed,nextPeople:peopleFeed}
  }
 }
 async function reload(){await load(true);setSeriesIdx(0);setPeopleIdx(0);episode(-1)}
 async function loadViews(){try{const r=await fetch('/api/views',{cache:'no-store'});if(r.ok){const j=await r.json() as {views?:Record<string,number>};if(j.views)setViews(j.views)}}catch{}}
 async function loadLikes(){try{const r=await fetch('/api/likes',{cache:'no-store'});if(r.ok){const j=await r.json() as {likes?:Record<string,number>};if(j.likes)setLikeCounts(j.likes)}}catch{}}
 async function loadCommentCounts(){try{const r=await fetch('/api/comments',{cache:'no-store'});if(r.ok){const j=await r.json() as {counts?:Record<string,number>};if(j.counts)setCommentCounts(j.counts)}}catch{}}
 async function recordView(id:string){
  if(!id||viewedRef.current.has(id))return
  viewedRef.current.add(id)
  setViews(prev=>({...prev,[id]:(prev[id]??0)+1}))
  try{
   const r=await fetch('/api/views',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})})
   if(r.ok){const j=await r.json() as {id:string;count:number};setViews(prev=>({...prev,[j.id]:j.count}))}
  }catch{}
 }
 function formatViews(n:number){if(n>=1000000)return (n/1000000).toFixed(1).replace(/\.0$/,'')+'M';if(n>=1000)return (n/1000).toFixed(1).replace(/\.0$/,'')+'B';return String(n)}
 useEffect(()=>{
   like(read('likes',[]));void loadViews();void loadLikes();void loadCommentCounts()
   const params=new URLSearchParams(location.search)
   if(params.get('panel'))open('Panel')
   if(params.get('mod')==='sergi')setMode('gallery')
   load(!initialItems.length).then(({nextSeries,nextPeople})=>{
    const targetId=params.get('dizi')
    if(!targetId)return
    const si=nextSeries.findIndex(item=>item.id===targetId)
    if(si>=0){setFeedTab('series');setSeriesIdx(si);return}
    const pi=nextPeople.findIndex(item=>item.id===targetId)
    if(pi>=0){setFeedTab('people');setPeopleIdx(pi)}
   })
   return ()=>{clearTimeout(alarm.current);clearTimeout(audioTimer.current);clearTimeout(heartTimer.current);clearTimeout(tap.current);clearTimeout(leaveTimer.current);clearTimeout(holdTimer.current)}
 },[])
 useEffect(()=>{
  const last=read(s.id,{});setResume(last.ep>=0&&last.ep<s.episodes.length?last.ep:0)
  clearTimeout(holdTimer.current);is2xRef.current=false
  const keep2x=locked2xRef.current
  setSpeed2x(keep2x)
  if(player.current)player.current.playbackRate=keep2x?2:1
  seek(0);length(0);pause(false);show(true);setReadyForNext(false);setBuffering(true)
 },[s.id,ep])
 useEffect(()=>{
  if(!nextPoster||mode!=='feed')return
  const img=new Image()
  img.src=nextPoster
 },[nextPoster,mode])
 useEffect(()=>{
  if(!readyForNext||warmedThumbsRef.current||!data.items.length)return
  if((navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData)return
  warmedThumbsRef.current=true
  let cancelled=false
  const urls=data.items.map(item=>thumbFor(item))
  let i=0
  const pump=()=>{
   if(cancelled||i>=urls.length)return
   const end=Math.min(i+6,urls.length)
   for(;i<end;i++){
    const img=new Image()
    img.decoding='async'
    img.src=urls[i]
   }
   if(i<urls.length)window.setTimeout(pump,120)
  }
  const t=window.setTimeout(pump,200)
  return()=>{cancelled=true;clearTimeout(t)}
 },[readyForNext,data.items])
 function playVideo(v:HTMLVideoElement,wantMuted:boolean){
  v.muted=wantMuted
  v.playbackRate=locked2xRef.current||is2xRef.current?2:1
  v.play().then(()=>{
   if(v===player.current&&!wantMuted)mute(false)
  }).catch((err:unknown)=>{
   if(v!==player.current)return
   const name=(err as {name?:string})?.name||''
   // Ignore AbortError caused by rapid swiping / src switch — NEVER mute on AbortError!
   if(name==='AbortError')return
   if(!wantMuted){
    // Browser blocked unmuted autoplay on initial cold load; sync muted state so 1 tap unlocks cleanly
    v.muted=true
    mute(true)
    v.play().catch(()=>{if(v===player.current)pause(true)})
   }else{
    pause(true)
   }
  })
 }
 useEffect(()=>{
  const v=player.current;if(!v)return
  if(sheet||mode!=='feed'){v.pause();return}
  // If go() already started this exact src synchronously inside the swipe gesture, don't double-call play()!
  if(handledSrcRef.current===src&&!v.paused){
   v.muted=userMutedRef.current
   return
  }
  handledSrcRef.current=src
  playVideo(v,userMutedRef.current)
 },[sheet,ep,s.id,mode,src])
 useEffect(()=>{
  const unlockAudio=()=>{
   const v=player.current
   if(!v||userMutedRef.current)return
   if(v.muted){
    v.muted=false
    mute(false)
    if(v.paused)v.play().catch(()=>{})
   }
  }
  window.addEventListener('touchstart',unlockAudio,{passive:true})
  window.addEventListener('pointerdown',unlockAudio,{passive:true})
  window.addEventListener('keydown',unlockAudio)
  return()=>{
   window.removeEventListener('touchstart',unlockAudio)
   window.removeEventListener('pointerdown',unlockAudio)
   window.removeEventListener('keydown',unlockAudio)
  }
 },[])
 useEffect(()=>{
  if(mode!=='feed'||sheet||paused)return
  let sentinel:WakeLockSentinel|null=null
  let active=true
  const acquire=async()=>{
   try{
    if(active&&'wakeLock' in navigator&&document.visibilityState==='visible'){
     sentinel=await navigator.wakeLock.request('screen')
    }
   }catch{}
  }
  const onVis=()=>{if(document.visibilityState==='visible')void acquire()}
  void acquire()
  document.addEventListener('visibilitychange',onVis)
  return()=>{
   active=false
   document.removeEventListener('visibilitychange',onVis)
   sentinel?.release().catch(()=>{})
  }
 },[mode,sheet,paused,s.id])
 useEffect(()=>{
  if(paused||!chrome||sheet||mode!=='feed')return
  const id=setTimeout(()=>show(false),2800);return()=>clearTimeout(id)
 },[paused,chrome,sheet,mode,s.id,ep])
 function goInTab(targetTab:'series'|'people',n:number,e=-1,d=1,animate=false,startOffset=0){
  const targetList=targetTab==='people'?(activePeople.length?activePeople:galleryShows):(activeSeries.length?activeSeries:galleryShows)
  const j=(n+targetList.length)%targetList.length
  const nextShow=targetList[j]||targetList[0]
  const nextActive=e>=0&&e<nextShow.episodes.length?e:0
  const sameTab=targetTab===feedTab
  if(animate&&sameTab&&(j!==idx||e!==ep)){
   clearTimeout(leaveTimer.current)
   setLeaving({
    key:s.id+'-'+ep+'-'+Date.now(),
    poster,
    title:playing?s.episodes[ep]:s.title,
    meta:'',
    story:formatCreators(s),
    dept:'',
    dir:d,
    startY:startOffset
   })
   setEnterFrom(startOffset)
   leaveTimer.current=window.setTimeout(()=>{setLeaving(null);setEnterFrom(null)},360)
  }else{
   setLeaving(null);setEnterFrom(null)
  }
  setDragY(0)
  setFeedTab(targetTab)
  if(targetTab==='people')setPeopleIdx(j);else setSeriesIdx(j)
  dir(d);episode(e);open('');notify('')
  history.replaceState(null,'','/?dizi='+nextShow.id)
  // Synchronously switch source & play on the persistent <video> inside the user gesture so mobile keeps sound unlocked!
  const v=player.current
  if(v&&mode!=='gallery'){
   const nextSrc=urlFor(nextShow,nextActive+1)
   handledSrcRef.current=nextSrc
   if(v.getAttribute('src')!==nextSrc){
    setBuffering(true)
    setReadyForNext(false)
    v.poster=urlFor(nextShow,0)
    v.src=nextSrc
   }
   playVideo(v,userMutedRef.current)
  }
 }
 function go(n:number,e=-1,d=1,animate=false,startOffset=0){
  goInTab(feedTab,n,e,d,animate,startOffset)
 }
 function move(d:number,startOffset=0){
  if(!playing){if(feed.length===1){open('Bölümler');setDragY(0);return}go(idx+d,-1,d,true,startOffset)}
  else if(ep+d<0||ep+d>=s.episodes.length)go(idx,-1,d,true,startOffset)
  else go(idx,ep+d,d,true,startOffset)
 }
 function toggleMute(){
  const v=player.current
  const next=v?!v.muted:!muted
  userMutedRef.current=next
  mute(next)
  if(v){
   v.muted=next
   if(v.paused)v.play().catch(()=>{})
  }
  setAudioHud(next?'off':'on')
  clearTimeout(audioTimer.current)
  audioTimer.current=window.setTimeout(()=>setAudioHud(null),950)
 }
 function toggle(){
  const v=player.current;if(!v)return
  show(true)
  if(v.paused){v.muted=userMutedRef.current||muted;v.play().catch(()=>{})}
  else toggleMute()
 }
 function scrubAt(ev:PointerEvent<HTMLDivElement>){
  const v=player.current
  if(!v||!duration)return
  const rect=ev.currentTarget.getBoundingClientRect()
  const ratio=Math.max(0,Math.min(1,(ev.clientX-rect.left)/Math.max(1,rect.width)))
  v.currentTime=ratio*duration
  seek(ratio*duration)
 }
 useEffect(()=>{
  function key(ev:KeyboardEvent){
   if(mode!=='feed')return
   if(sheet){if(ev.key==='Escape')open('');return}
   if(ev.key==='AudioVolumeUp'||ev.key==='VolumeUp'||ev.code==='AudioVolumeUp'||ev.code==='VolumeUp'){
    const v=player.current
    if(v&&(v.muted||userMutedRef.current)){
     userMutedRef.current=false
     v.muted=false
     mute(false)
     if(v.paused)v.play().catch(()=>{})
     setAudioHud('on')
     clearTimeout(audioTimer.current)
     audioTimer.current=window.setTimeout(()=>setAudioHud(null),950)
    }
    return
   }
   if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){ev.preventDefault();move(ev.key==='ArrowDown'?1:-1)}
   if(ev.key==='Escape'&&playing)go(idx)
   if(ev.code==='Space'&&ev.target===document.body){ev.preventDefault();toggle()}
  }
  window.addEventListener('keydown',key)
  return()=>window.removeEventListener('keydown',key)
 })
 async function mark(){
  const included=likes.includes(s.id)
  const delta:1|-1=included?-1:1
  const next=included?likes.filter(id=>id!==s.id):[...likes,s.id]
  like(next)
  remember('likes',next)
  setLikeCounts(prev=>({...prev,[s.id]:Math.max(0,(prev[s.id]??0)+delta)}))
  if(!included){
   setHeartBurst(Date.now())
   clearTimeout(heartTimer.current)
   heartTimer.current=window.setTimeout(()=>setHeartBurst(0),760)
  }
  try{
   const r=await fetch('/api/likes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:s.id,delta})})
   if(r.ok){const j=await r.json() as {id:string;count:number};setLikeCounts(prev=>({...prev,[j.id]:j.count}))}
  }catch{}
 }
 async function share(){
  const url=location.origin+'/?dizi='+s.id
  try{if(navigator.share)await navigator.share({title:s.title,url})
  else{await navigator.clipboard.writeText(url);tell('Bağlantı kopyalandı')}}catch(err){if((err as Error).name!=='AbortError')open('Paylaş')}
 }
 function unlock2x(){
  clearTimeout(holdTimer.current)
  is2xRef.current=false
  locked2xRef.current=false
  setLocked2x(false)
  setSpeed2x(false)
  if(player.current)player.current.playbackRate=1
 }
 function stop2x(){
  clearTimeout(holdTimer.current)
  if(is2xRef.current){
   is2xRef.current=false
   if(!locked2xRef.current){
    setSpeed2x(false)
    if(player.current)player.current.playbackRate=1
   }
   return true
  }
  return false
 }
 function swipeStart(ev:PointerEvent<HTMLElement>){
  if(!ev.isPrimary||(ev.target as Element).closest('input,.scrubWrap,.rail,.speedBadge'))return
  drag.current=[ev.clientX,ev.clientY,performance.now(),0]
  dragVel.current=0
  dragging.current=true
  swiping.current=false
  clearTimeout(holdTimer.current)
  holdTimer.current=window.setTimeout(()=>{
   if(!dragging.current||swiping.current)return
   is2xRef.current=true
   setSpeed2x(true)
   if(player.current){
    player.current.playbackRate=2
    if(player.current.paused)player.current.play().catch(()=>{})
   }
  },260)
 }
 function swipeMove(ev:PointerEvent<HTMLElement>){
  if(!dragging.current||!ev.isPrimary)return
  const now=performance.now()
  const x=ev.clientX-drag.current[0],y=ev.clientY-drag.current[1]
  if(is2xRef.current){
   if(y>38&&y>Math.abs(x)*1.1){
    const nextLock=!locked2xRef.current
    locked2xRef.current=nextLock
    setLocked2x(nextLock)
    setSpeed2x(nextLock)
    if(player.current)player.current.playbackRate=nextLock?2:1
    is2xRef.current=false
    dragging.current=false
    swiping.current=false
    skip.current=performance.now()+350
    clearTimeout(tap.current);tap.current=0
    setDragY(0)
   }
   return
  }
  if(Math.hypot(x,y)>10)clearTimeout(holdTimer.current)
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
  if(!ev.isPrimary||(ev.target as Element).closest('input,.scrubWrap,.rail,.speedBadge'))return
  const was2x=stop2x()
  const wasDragging=dragging.current,wasSwiping=swiping.current
  dragging.current=false
  swiping.current=false
  if(was2x){
   skip.current=performance.now()+350;clearTimeout(tap.current);tap.current=0
   setDragY(0)
   return
  }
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
   open('');filter('');search('');setCatalogTab(feedTab);setMode('catalog');void loadViews()
  }else{
   setDragY(0)
  }
 }
 function press(){
   if(tap.current){clearTimeout(tap.current);tap.current=0;mark()}
   else tap.current=window.setTimeout(()=>{tap.current=0;toggle()},225)
 }
 function reshuffleTab(targetTab:'series'|'people'){
  const currentList=targetTab==='people'?activePeople:activeSeries
  if(!currentList.length)return
  const curId=s?.id
  const nextList=shuffleShows(currentList)
  if(nextList.length>1&&nextList[0].id===curId){
   const tmp=nextList[0];nextList[0]=nextList[1];nextList[1]=tmp
  }
  if(targetTab==='people'){setPeopleFeed(nextList);setPeopleIdx(0)}
  else{setSeriesFeed(nextList);setSeriesIdx(0)}
  const nextShow=nextList[0]
  setDragY(0);setLeaving(null);setEnterFrom(null)
  setFeedTab(targetTab);episode(-1);open('');notify('')
  history.replaceState(null,'','/?dizi='+nextShow.id)
  const v=player.current
  if(v){
   const nextSrc=urlFor(nextShow,1)
   handledSrcRef.current=nextSrc
   if(v.getAttribute('src')!==nextSrc){
    setBuffering(true)
    setReadyForNext(false)
    v.poster=urlFor(nextShow,0)
    v.src=nextSrc
   }
   playVideo(v,userMutedRef.current)
  }
 }
 function nav(title:string){
  if(title==='Diziler'){
   if(mode==='feed'&&!sheet&&feedTab==='series'){reshuffleTab('series');return}
   setFromGallery(false);setMode('feed');goInTab('series',seriesIdx)
  }
  else if(title==='Kişiler'){
   if(mode==='feed'&&!sheet&&feedTab==='people'){reshuffleTab('people');return}
   setFromGallery(false);setMode('feed');goInTab('people',peopleIdx)
  }
  else if(title==='Sergi'){open('');void loadLikes();setMode('gallery')}
  else if(title==='Katalog'){open('');filter('');search('');setCatalogTab(feedTab);setMode('catalog');void loadViews()}
  else{filter('');search('');open(title);if(title==='Panel')void load()}
 }
 function watchFromGallery(show:Show,epIndex=0){
  const targetTab:'series'|'people'=isBireysel(show)?'people':'series'
  const list=targetTab==='people'?activePeople:activeSeries
  const target=list.findIndex(item=>item.id===show.id)
  if(target>=0){setFromGallery(true);setMode('feed');goInTab(targetTab,target,epIndex)}
 }
 function backFromPlayer(){
  if(fromGallery){setFromGallery(false);episode(-1);setMode('gallery')}
  else go(idx)
 }
 const visible=feed.filter(a=>(!dept||a.dept===dept)&&[a.title,a.genre,a.crew,a.term].join(' ').toLocaleLowerCase('tr').includes(query.trim().toLocaleLowerCase('tr')))
 const showText=chrome||paused||dragY!==0
 const peekShow=dragY!==0&&feed.length>1?feed[(idx+(dragY<0?1:-1)+feed.length)%feed.length]:null
 return mode==='gallery'?<Gallery shows={galleryShows} likeCounts={likeCounts} commentCounts={commentCounts} isAdmin={data.admin} onLikeCountChange={(id,count)=>setLikeCounts(prev=>({...prev,[id]:count}))} onCommentCountChange={(id,count)=>setCommentCounts(prev=>({...prev,[id]:count}))} onWatch={watchFromGallery} onExit={()=>{setFromGallery(false);setMode('feed')}}/>:<main>
 <div className="ambient" style={poster?{backgroundImage:'url('+poster+')'}:undefined}/>
 <aside className="desktop"><Brand/><span>Dikey Dizi Sergisi</span></aside>
 <div className="shell">
 {peekShow&&<section className="screen peek" style={{transform:`translate3d(0,calc(${dragY<0?'100%':'-100%'} + ${dragY}px),0)`}} aria-hidden="true">
 <img className="film" src={urlFor(peekShow,0)} alt=""/>
 <div className="overlay"><header><Brand/><div className="headerTitle">{peekShow.title}</div></header><div className="creators">{formatCreators(peekShow)}</div></div>
 </section>}
 {leaving&&<section key={leaving.key} className={'screen leaving '+(leaving.dir<0?'down':'up')} style={{['--start-y' as string]:leaving.startY+'px'}} aria-hidden="true">
 <img className="film" src={leaving.poster} alt=""/>
 <div className="overlay"><header><Brand/><div className="headerTitle">{leaving.title}</div></header>{leaving.story&&<div className="creators">{leaving.story}</div>}</div>
 </section>}
 <section className={'screen '+(playing?'playing ':'')+(leaving?(direction<0?'enterDown':'enterUp'):'')+(dragY!==0?' dragging':'')}
 style={dragY!==0?{transform:`translate3d(0,${dragY}px,0)`}:enterFrom!=null?{['--start-y' as string]:enterFrom+'px'}:undefined}
 onPointerDown={swipeStart}
 onPointerMove={swipeMove}
 onPointerUp={swipe}
 onPointerCancel={()=>{stop2x();dragging.current=false;swiping.current=false;setDragY(0)}}
 onContextMenu={ev=>ev.preventDefault()}
 onClickCapture={ev=>{if(performance.now()<skip.current)ev.stopPropagation()}}
 onWheel={ev=>{if(Math.abs(ev.deltaY)<4)return;const t=performance.now();if(t>wheel.current)move(Math.sign(ev.deltaY));wheel.current=t+380}}>
 <video className="film" ref={player} playsInline muted={muted} autoPlay loop preload="auto" poster={poster||undefined} src={src||undefined}
 onLoadedMetadata={ev=>{const v=ev.currentTarget;length(v.duration);v.playbackRate=locked2xRef.current||is2xRef.current?2:1}}
 onCanPlay={()=>{setBuffering(false);setReadyForNext(true)}}
 onPlaying={()=>{setBuffering(false);setReadyForNext(true)}}
 onWaiting={()=>setBuffering(true)}
 onTimeUpdate={ev=>{seek(ev.currentTarget.currentTime)}}
 onPlay={()=>{pause(false);void recordView(s.id)}} onPause={()=>{pause(true);setBuffering(false)}} onError={()=>{setBuffering(false);tell('Video açılamadı. Diğer eserleri deneyin.')}}/>
 {readyForNext&&nextSrc&&nextSrc!==src&&!sheet&&<video key={nextSrc} src={nextSrc} muted playsInline preload={(typeof navigator!=='undefined'&&(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData)?'metadata':'auto'} style={{display:'none'}} aria-hidden="true"/>}
 <button className="surface" aria-label={muted?'Sesi aç':'Sesi kapat'} onClick={press}/>
 {buffering&&!paused&&!sheet&&<div className="bufferRing" aria-label="Video yükleniyor" role="status"/>}
 {paused&&<button className="bigplay" onClick={toggle} aria-label="Oynat"><Play fill="currentColor"/></button>}
 <div className="overlay">
 <header><Brand/>
 <div className="headerTitle">{s.title}</div>
 </header>
 <div className="rail">
 <button className="railCountBtn" aria-label="Beğen" aria-pressed={isLiked} onClick={mark}><Heart fill={isLiked?'currentColor':'none'}/>{(likeCounts[s.id]??0)>0&&<span>{formatViews(likeCounts[s.id]??0)}</span>}</button>
 <button className="railCountBtn" aria-label="Yorumlar" onClick={()=>open('Yorumlar')}><MessageCircle/>{(commentCounts[s.id]??0)>0&&<span>{formatViews(commentCounts[s.id]??0)}</span>}</button>
 <button aria-label="Paylaş" onClick={share}><Send/></button>
 <button aria-label="Künye" onClick={()=>open('Künye')}><Info/></button>
 </div>
 {audioHud&&<div className="audioHud" aria-hidden="true">{audioHud==='off'?<VolumeX size={28}/>:<Volume2 size={28}/>}</div>}
 {heartBurst>0&&<div key={heartBurst} className="heartBurst" aria-hidden="true"><Heart size={78} fill="currentColor"/></div>}
 {speed2x&&<button type="button" className={'speedBadge'+(locked2x?' locked':'')} aria-live="polite" onClick={ev=>{ev.stopPropagation();if(locked2x)unlock2x()}}>{locked2x&&<Lock size={11}/>}2×</button>}
 <div className={'creators '+(!showText?'fadeOut':'')}>{formatCreators(s)}</div></div></section>
 {!playing&&<nav>{navigation.map(([t,I])=><button key={t} className={(sheet||(mode==='catalog'?'Katalog':feedTab==='people'?'Kişiler':'Diziler'))===t?'on':''} onClick={()=>nav(t)}><I size={20}/>{t}</button>)}</nav>}
 {mode==='catalog'&&<section className="catalogPage" aria-label="Katalog">
  <div className="catalogHead">
   <div className="catalogBar"><Brand/></div>
   <div className="catalogTabs" role="tablist" aria-label="Katalog bölümü">
    <button role="tab" aria-selected={catalogTab==='series'} className={catalogTab==='series'?'on':''} onClick={()=>setCatalogTab('series')}>Diziler ({activeSeries.length})</button>
    <button role="tab" aria-selected={catalogTab==='people'} className={catalogTab==='people'?'on':''} onClick={()=>setCatalogTab('people')}>Kişiler ({activePeople.length})</button>
   </div>
  </div>
  <div className="catalogPageGrid">{(catalogTab==='people'?activePeople:activeSeries).map((a,i)=><button key={a.id} className="catalogTile" aria-label={a.title} onClick={()=>{setMode('feed');goInTab(catalogTab,i)}}><img src={thumbFor(a)} alt={a.title} loading="eager" decoding="async" fetchPriority={i<12?'high':'auto'}/><span className="catalogShade"/><span className="catalogViews"><Play size={11} fill="currentColor"/>{formatViews(views[a.id]??0)}</span></button>)}</div>
 </section>}
 {!sheet&&mode==='feed'&&<div
  className="scrubWrap"
  role="slider"
  aria-label="Video ilerleme çubuğu"
  aria-valuemin={0}
  aria-valuemax={Math.round(duration)}
  aria-valuenow={Math.round(elapsed)}
  onPointerDown={ev=>{ev.stopPropagation();try{ev.currentTarget.setPointerCapture(ev.pointerId)}catch{};scrubAt(ev)}}
  onPointerMove={ev=>{if(ev.buttons||ev.pointerType==='touch'){ev.stopPropagation();scrubAt(ev)}}}
  onClick={ev=>ev.stopPropagation()}
 >
  <div className="scrubTrack">
   <div className="scrubFill" style={{width:(duration>0?Math.min(100,(elapsed/duration)*100):0)+'%'}}><span className="scrubThumb"/></div>
  </div>
 </div>}
 {sheet==='Yorumlar'&&<CommentsDrawer projectId={s.id} title={s.title} isAdmin={data.admin} onClose={()=>open('')} onCountChange={(pid,cnt)=>setCommentCounts(prev=>({...prev,[pid]:cnt}))}/>}
 {sheet==='Panel'&&<div className="panelOverlay" role="dialog" aria-modal="true" aria-label="Panel"
  onPointerDown={ev=>{if(!ev.isPrimary||(ev.target as Element).closest('input,textarea,select,button,a,label'))return;drag.current=[ev.clientX,ev.clientY,performance.now(),0]}}
  onPointerUp={ev=>{if(!ev.isPrimary||!drag.current[0])return;const dx=ev.clientX-drag.current[0],dy=ev.clientY-drag.current[1];drag.current=[0,0,0,0];if(Math.abs(dx)>64&&Math.abs(dx)>Math.abs(dy)*1.3)open('')}}>
  <div className="panelModal">
   <div className="panelModalTop"><strong>Panel</strong><button type="button" className="guestbookCloseBtn" aria-label="Kapat" onClick={()=>open('')}><X size={20}/></button></div>
   <div className="panelModalBody">
    {error&&<button className="secondary" onClick={()=>void load()}>Bağlantıyı tekrar dene</button>}
    <Panel data={data} reload={reload} login={login} logout={logout}/>
   </div>
  </div>
 </div>}
 {sheet&&sheet!=='Yorumlar'&&sheet!=='Panel'&&<div className="shade" onClick={()=>open('')}><div className="drawer" role="dialog" aria-modal="true" aria-label={sheet} onClick={ev=>ev.stopPropagation()}>
 <div className="drawerTop"><h2>{sheet}</h2><button autoFocus aria-label="Kapat" onClick={()=>open('')}><X/></button></div>
 {error&&<button className="secondary" onClick={()=>void load()}>Bağlantıyı tekrar dene</button>}
 {sheet==='Paylaş'&&<input aria-label="Dizi bağlantısı" readOnly onFocus={ev=>ev.target.select()} value={location.origin+'/?dizi='+s.id}/>}
 {sheet==='Künye'&&<div className="creditCard">
  <div className="creditBlock"><span className="creditLabel">Film Adı</span><h2>{s.title}</h2></div>
  <div className="creditBlock"><span className="creditLabel">Eser Sahipleri</span><p className="creditStrong">{formatCreators(s)}</p></div>
  <div className="creditGrid">
   <div className="creditBlock"><span className="creditLabel">Bölüm</span><p className="creditStrong">{s.dept}</p></div>
   <div className="creditBlock"><span className="creditLabel">Hazırlanma Yılı</span><p className="creditStrong">{s.term||'2026'}</p></div>
  </div>
  <div className="creditGrid">
   <div className="creditBlock"><span className="creditLabel">İzlenme</span><p className="creditStrong">{formatViews(views[s.id]??0)}</p></div>
   <div className="creditBlock"><span className="creditLabel">Beğeni</span><p className="creditStrong">{formatViews(likeCounts[s.id]??0)}</p></div>
  </div>
 </div>}
 {sheet==='Bölümler'&&<><div className="meta">{s.title}</div>{s.episodes.map((name,k)=><button key={k} className={'ep '+(k===ep?'on':'')} onClick={()=>go(idx,k)}><span>{String(k+1).padStart(2,'0')}</span>{name}<Play size={17}/></button>)}</>}
 </div></div>}
 {tip&&<div className="toast" role="status">{tip}</div>}
 </div>
 {mode==='feed'&&<div className="pager"><button aria-label="Önceki" onClick={()=>move(-1)}><ChevronUp/></button><button aria-label="Sonraki" onClick={()=>move(1)}><ChevronDown/></button></div>}
 </main>
}
