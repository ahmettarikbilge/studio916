"use client"
import {useEffect,useRef,useState} from 'react'
import {Shrink} from 'lucide-react'
import {maxVideo,recommended} from './model'

export const mb=(n:number)=>(n/1e6).toLocaleString('tr-TR',{maximumFractionDigits:2})+' MB'
export function usePreview(file?:File){
 const [url,set]=useState('')
 useEffect(()=>{
  if(!file){set('');return}
  const u=URL.createObjectURL(file)
  set(u)
  return ()=>URL.revokeObjectURL(u)
 },[file])
 return url
}
export async function shrink(file:File,signal:AbortSignal,report:(n:number)=>void){
 const {Input,Output,BlobSource,BufferTarget,Mp4OutputFormat,MP4,Conversion,Quality}=await import('mediabunny')
 const input=new Input({source:new BlobSource(file),formats:[MP4]})
 try{
  const v=await input.getPrimaryVideoTrack(),a=await input.getPrimaryAudioTrack()
  if(!v)throw Error('video')
  const w=await v.getDisplayWidth(),h=await v.getDisplayHeight()
  if(!h||Math.abs(w/h-9/16)>.035)throw Error('ratio')
  const duration=await input.computeDuration()
  if(!Number.isFinite(duration)||duration<=0)throw Error('duration')
  const audioRate=a?(await a.getBitrate()||192000):0
  const bitrate=Math.floor(Math.min(3200000,(Math.min(file.size*.78,recommended*.92)*8/duration)-audioRate))
  if(bitrate<500000)throw Error(file.size<=recommended?'small':'duration')
  const width=Math.min(720,Math.floor(w/2)*2), height=Math.round(width*h/w/2)*2
  const target=new BufferTarget()
  const output=new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target})
  const conversion=await Conversion.init({input,output,tracks:'primary',tags:{},showWarnings:false,
   video:{codec:'avc',width,height,fit:'contain',allowTransformationMetadata:false,quality:new Quality({bitrate}),forceTranscode:true},
   audio:{codec:'aac'}})
  if(!conversion.isValid||conversion.discardedTracks.length||!conversion.utilizedTracks.includes(v)||(a&&!conversion.utilizedTracks.includes(a)))throw Error('codec')
  const cancel=()=>{void conversion.cancel().catch(()=>{})}
  if(signal.aborted)throw Error('canceled')
  signal.addEventListener('abort',cancel)
  conversion.onProgress=n=>report(Math.round(100*n))
  try{await conversion.execute()}finally{signal.removeEventListener('abort',cancel)}
  if(!target.buffer||target.buffer.byteLength>=file.size)throw Error('small')
  const result=new File([target.buffer],file.name.replace(/\.mp4$/i,'-kucuk.mp4'),{type:'video/mp4'})
  const check=new Input({source:new BlobSource(result),formats:[MP4]})
  try{
   if(!await check.getPrimaryVideoTrack()||(a&&!await check.getPrimaryAudioTrack())||Math.abs(await check.computeDuration()-duration)>1)throw Error('codec')
  }finally{check.dispose()}
  return result
 }finally{input.dispose()}
}
export function VideoField({index,onChange,busy,onBusy}:{index:number;onChange:(f?:File)=>void;busy:boolean;onBusy:(busy:boolean)=>void}){
 const [original,setOriginal]=useState<File>(),[result,setResult]=useState<File>(),[selected,choose]=useState(false)
 const [pct,report]=useState<number|null>(null),[warn,message]=useState('')
 const controller=useRef<AbortController|null>(null)
 const file=selected?result:original,src=usePreview(file)
 useEffect(()=>()=>{controller.current?.abort()},[])
 async function compress(){
  if(!original||busy)return
  const token=new AbortController()
  controller.current=token;report(0);message('');onBusy(true)
  try{
   const small=await shrink(original,token.signal,report)
   if(token.signal.aborted)return
   setResult(small);choose(true);onChange(small)
  }catch(e){
   if(!token.signal.aborted)message(e instanceof Error&&e.message==='small'?'Video zaten küçük. Orijinali kullanabilirsiniz.':e instanceof Error&&e.message==='ratio'?'Video 9:16 oranında dikey olmalı.':'Bu dosya burada küçültülemedi. Boyut uygunsa orijinali gönderin veya 720 × 1280, H.264 ve AAC olarak dışa aktarın.')
  }finally{controller.current=null;report(null);onBusy(false)}
 }
 return <div className="block clip">
 <label>{index+1}. bölüm<input name="episode" maxLength={80} placeholder="Bölüm adı (isteğe bağlı)"/></label>
 <label>Video seç<input disabled={busy} required type="file" accept="video/mp4,.mp4" onChange={ev=>{
  const f=ev.target.files?.[0];setOriginal(f);onChange(f);setResult(undefined);choose(false);message('')
 }}/></label>
 {original&&<><small>Orijinal · {mb(original.size)}</small>
 {result?<><small>Küçültülmüş · {mb(result.size)} · %{Math.round((1-result.size/original.size)*100)} tasarruf</small>
 <div className="version">{[false,true].map((v,i)=><button key={i} type="button" aria-pressed={selected===v} disabled={busy} onClick={()=>{choose(v);onChange(v?result:original)}}>{v?'Küçük sürüm':'Orijinal'}</button>)}</div></>:
 pct===null?<button disabled={busy} type="button" className="secondary" onClick={compress}><Shrink size={17}/>Boyutu küçült</button>:<>
 <progress value={pct} max={100}/><button type="button" onClick={()=>controller.current?.abort()}>Vazgeç · %{pct}</button><small>Bu sekmeyi açık tutun.</small></>}
 {warn&&<p role="status">{warn}</p>}
 {file&&file.size>recommended&&<p className="message">{file.size>maxVideo?'200 MB sınırı aşıldı. Göndermeden önce küçültün.':'Sınıfa yer kalması için 95 MB veya altını öneriyoruz.'}</p>}
 {src&&<video key={src} src={src} playsInline controls preload="metadata"/>}
 <small>Gönderilecek sürüm · {selected?'Küçültülmüş':'Orijinal'} · {mb(file?.size||0)}</small>
 </>}
 </div>
}
