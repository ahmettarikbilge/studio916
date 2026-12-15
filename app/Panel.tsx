"use client"
import {useState,type FormEvent} from 'react'
import {Plus,Trash2,Copy,CloudUpload,LogIn,Film} from 'lucide-react'
import {chunk,departments,urlFor,sizeLimit,type Show,type Data} from './model'

export async function api(query='',payload?:unknown){
 const result=await fetch('/api'+query,payload===undefined?{cache:"no-store"}:{method:"POST",headers:{"x-studio":"916","content-type":payload instanceof Blob?'application/octet-stream':'application/json'},body:payload instanceof Blob?payload:JSON.stringify(payload)})
 const value:any=await result.json().catch(()=>null)
 if(!result.ok||!value)throw Error(value?.error||"Bağlantı kurulamadı. Tekrar deneyin.")
 return value
}
const labels:Record<string,string>={upload:'Yarım yükleme',review:'İncelemede',revision:'Revizyon istendi',live:'Yayında'}
async function checkVideo(file:File){
 if(!file.name.toLowerCase().endsWith('.mp4')||file.size>1e8)throw Error('Bölüm başına en fazla 100 MB MP4 yükleyin.')
 const player=document.createElement('video')
 player.preload='metadata';player.playsInline=true;player.muted=true
 const src=URL.createObjectURL(file)
 try{
  await new Promise<void>((resolve,reject)=>{
   const bad=()=>reject(Error(file.name+' okunamadı. H.264 ve AAC biçimli MP4 deneyin.'))
   const t=setTimeout(bad,15000)
   player.onerror=()=>{clearTimeout(t);bad()}
   player.onloadedmetadata=()=>{clearTimeout(t);resolve()}
   player.src=src
  })
  if(Math.abs(player.videoWidth/player.videoHeight-9/16)>.035||!player.videoHeight)throw Error(file.name+' dikey 9:16 olmalı.')
 }finally{URL.revokeObjectURL(src)}
}
export function Panel({data,reload,login,logout}:{data:Data;reload:()=>Promise<void>;login:string;logout:string}){
 const [form,setForm]=useState(false),[count,setCount]=useState(1),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[filter,setFilter]=useState('')
 const [progress,setProgress]=useState(0)
 const {admin,account,code,mine}=data
 if(!account)return <div className="signin"><CloudUpload size={38}/><h2>Proje teslimi</h2><p>Ekibiniz adına giriş yapın. Afişinizi ve dikey bölümlerinizi yüklemek için öğretim elemanınızdan ders kodunu alın.</p><a className="primary" href={login} target="_top"><LogIn size={19}/> ChatGPT ile giriş yap</a><small>Dizileri izlemek için hesap gerekmez.</small></div>
 async function run(fn:()=>Promise<void>){
  if(busy)return
  setBusy(true);setMsg('')
  try{await fn();await reload()}catch(e){setMsg(e instanceof Error?e.message:'Tekrar deneyin.')}finally{setBusy(false)}
 }
 function submit(ev:FormEvent<HTMLFormElement>){
  ev.preventDefault()
  const fd=new FormData(ev.currentTarget),field=(key:string)=>String(fd.get(key)||'').trim()
  run(async()=>{
   const files=[fd.get('poster'),...fd.getAll('video')] as File[]
   if(files[0].size>3000000||files[0].type!=='image/jpeg')throw Error('3 MB veya daha küçük bir JPEG afiş seçin.')
   setMsg('Dosyalar kontrol ediliyor…')
   for(const f of files.slice(1))await checkVideo(f)
   const details={title:field('title'),story:field('story'),dept:field('dept'),genre:field('genre'),term:field('term'),crew:field('crew'),episodes:fd.getAll('episode'),sizes:files.map(f=>f.size)}
   const {id}=await api('?op=create',{data:details,code:field('code').toUpperCase(),permission:fd.has('permission')})
   let sent=0
   try{
    for(let n=0;n<files.length;n++){
     setMsg(n===0?'Afiş yükleniyor…':n+'. bölüm yükleniyor…')
     for(let k=0;k<files[n].size;k+=chunk){
      const part=files[n].slice(k,k+chunk)
      await api('?op=upload&id='+id+'&file='+n+'&part='+k/chunk,part)
      sent+=part.size;setProgress(Math.round(sent*100/details.sizes.reduce((a,b)=>a+b,0)))
     }
    }
   }catch(error){await api('?op=discard&id='+id,{}).catch(()=>{});throw error}
   setMsg('Teslim alındı. Yayın kararı bu panelde görünecek.');setCount(1);setProgress(0);setForm(false);setFilter('')
  })
 }
 function review(s:Show,status:string,feedback:string){run(async()=>{await api('?op=review&id='+s.id,{status,feedback});setMsg(s.title+' · '+labels[status])})}
 return <section className="panel">
 <div className="row"><div><strong>{admin?'Akademisyen':'Öğrenci'} paneli</strong><small>{account}</small></div><a href={logout} target="_top">Çıkış</a></div>
 {!form&&admin&&<div className="block">
 <label>Ders kodu</label><div className="row"><b>{code||'Teslimler kapalı'}</b>
 {code&&<button aria-label="Kodu kopyala" onClick={async()=>{try{await navigator.clipboard.writeText(code);setMsg('Kod kopyalandı.')}catch{setMsg('Kodu seçip kopyalayın.')}}}><Copy size={18}/></button>}</div>
 <button disabled={busy} className="secondary" onClick={()=>run(async()=>{await api('?op=code',{open:!code})})}>{code?'Teslimleri kapat':'Kod oluştur ve teslimleri aç'}</button>
 <small>{((data.bytes||0)/1e9).toFixed(2)} / {sizeLimit/1e9} GB · Teslim kapasitesi</small>
 </div>}
 <button className="primary wide" disabled={busy} onClick={()=>{setForm(!form);setMsg('');setProgress(0)}}>{form?'Teslimlere dön':<><Plus size={19}/>Yeni dizi yükle</>}</button>
 {form?<form onSubmit={submit}><fieldset disabled={busy}>
 {!admin&&<label>Ders kodu<input name="code" required autoCapitalize="characters" maxLength={20}/></label>}
 <label>Dizi adı<input name="title" required maxLength={80}/></label>
 <label>Akademik bölüm<select name="dept">{departments.map(d=><option key={d}>{d}</option>)}</select></label>
 <label>Dönem<input name="term" required placeholder="2026–2027 Güz" maxLength={45}/></label>
 <label>Tür<input name="genre" required placeholder="Gizem, dram, komedi…" maxLength={30}/></label>
 <label>Sinopsis<textarea name="story" required maxLength={500}/></label>
 <label>Ekip ve görevler<textarea name="crew" required placeholder="Yönetmen, senarist, oyuncular…" maxLength={600}/></label>
 <small>Bu bilgiler yayında görünür. Telefon ve öğrenci numarası yazmayın.</small>
 <label>Dikey afiş · JPEG, en fazla 3 MB<input type="file" name="poster" accept="image/jpeg" required/></label>
 <p>Her bölüm 9:16 oranında, en fazla 100 MB MP4 olmalı. H.264 görüntü ve AAC ses önerilir.</p>
 {Array.from({length:count},(_,k)=><div className="block" key={k}><label>{k+1}. bölüm<input name="episode" required maxLength={80} placeholder="Bölüm adı"/><input type="file" name="video" accept="video/mp4,.mp4" required/></label></div>)}
 <div className="row">{count<10&&<button className="secondary" type="button" onClick={()=>setCount(count+1)}>Bölüm ekle</button>}{count>1&&<button type="button" onClick={()=>setCount(count-1)}>Sonuncuyu sil</button>}</div>
 <label className="check"><input required type="checkbox" name="permission"/>Ekip adına herkese açık yayına izin veriyorum. Görüntü, müzik ve diğer eserler için gerekli izinler alındı.</label>
 <button type="submit" className="primary wide">{busy?'Yükleniyor… '+progress+'%':'İncelemeye gönder'}</button>
 </fieldset></form>:null}
 {msg&&<p role="status" className="message">{msg}</p>}
 {!form&&<><div className="row"><h3>Teslimler</h3><select className="filter" aria-label="Teslim durumu" value={filter} onChange={ev=>setFilter(ev.target.value)}><option value="">Tümü</option>{Object.entries(labels).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></div>
 {!mine.length&&<p>Henüz teslim yok.</p>}
 {mine.filter(s=>!filter||s.status===filter).map(s=><details className="block" key={s.id+s.status}>
 <summary><b>{s.title}</b><small>{labels[s.status]} · {s.episodes.length} bölüm</small></summary>
 <p>{s.dept} · {s.term} · {s.genre}</p><p>{s.story}</p><p>{s.crew}</p>
 {s.status!=='upload'&&<><img className="mini" src={urlFor(s,0)} alt="Afiş"/>{s.episodes.map((name,k)=><details key={k}><summary><Film size={16}/> {k+1}. {name}</summary><video preload="none" controls playsInline src={urlFor(s,k+1)}/></details>)}</>}
 {s.feedback&&<p>Geri bildirim · {s.feedback}</p>}
 {admin&&s.status!=='upload'&&<form onSubmit={ev=>{ev.preventDefault();const btn=(ev.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;const next=btn.value;if(next!=='live'||confirm('Tüm bölümler herkese açılsın mı?'))review(s,next,String(new FormData(ev.currentTarget).get('note')||''))}}>
 <label>Özel geri bildirim<textarea name="note" maxLength={500} defaultValue={s.feedback}/></label>
 <div className="row"><button disabled={busy} className="primary" value={s.status==='live'?'review':'live'}>{s.status==='live'?'Yayından kaldır':'Yayınla'}</button><button disabled={busy} value="revision">Revizyon iste</button></div></form>}
 {s.status==='revision'&&<p>Düzeltilmiş sürümü yeni teslim olarak yükleyebilirsiniz.</p>}
 {['upload','revision'].includes(s.status)&&<button disabled={busy} onClick={()=>{if(confirm('Bu teslim ve dosyaları kalıcı olarak silinsin mi?'))run(async()=>{await api('?op=discard&id='+s.id,{})})}}><Trash2 size={17}/> Teslimi sil</button>}
 </details>)}</>}
 </section>
}
