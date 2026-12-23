"use client"
import {useEffect,useState,type FormEvent} from 'react'
import {Plus,Trash2,Film,KeyRound,GraduationCap,CloudUpload,Pencil} from 'lucide-react'
import {chunk,departments,urlFor,maxVideo,maxPoster,type Show,type Data,type Access} from './model'
import {api} from './api-client'
import {Spaces} from './Spaces'
import {VideoField,usePreview,mb} from './Compress'

const labels:Record<string,string>={upload:'Yarım yükleme',review:'İncelemede',revision:'Revizyon istendi',live:'Yayında'}
const authErrors:Record<string,string>={
 config:'Akademisyen girişi henüz yapılandırılmadı. Ortam değişkenlerini kontrol edin.',
 unauthorized:'Bu Google hesabı akademisyen girişi için yetkili değil.',
 canceled:'Google girişi iptal edildi.',
 failed:'Google girişi doğrulanamadı. Tekrar deneyin.'
}
async function checkVideo(file:File){
 if(!file.name.toLowerCase().endsWith('.mp4')||file.size>maxVideo)throw Error('Bölüm başına en fazla 200 MB MP4 yükleyin.')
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
export function Panel({data:initial,reload:refresh,login,logout}:{data:Data;reload:()=>Promise<void>;login:string;logout:string}){
 const [form,setForm]=useState(false),[count,setCount]=useState(1),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[filter,setFilter]=useState('')
 const [progress,setProgress]=useState(0)
 const [access,grant]=useState<Access>(),[personal,showMine]=useState<Data>()
 const [poster,setPoster]=useState<File>(),[videos,attach]=useState<(File|undefined)[]>([]),[compressing,lock]=useState(false)
 const [members,setMembers]=useState([0]),[serial,advance]=useState(1)
 const [editingId,setEditingId]=useState(''),[editTitle,setEditTitle]=useState(''),[editDept,setEditDept]=useState(''),[editGenre,setEditGenre]=useState(''),[editPoster,setEditPoster]=useState<File>(),[editVideo,setEditVideo]=useState<File>(),[adminQuery,setAdminQuery]=useState('')
 const preview=usePreview(poster)
 useEffect(()=>{
  const err=new URLSearchParams(location.search).get('auth_error')
  if(err){
   setMsg(authErrors[err]||authErrors.failed)
   const u=new URL(location.href);u.searchParams.delete('auth_error')
   history.replaceState(null,'',u.pathname+u.search+u.hash)
  }
  try{
   const saved=JSON.parse(localStorage.getItem('916-student-access')||'null') as Access|null
   if(saved&&saved.number&&saved.code){
    api('?op=space',{},saved).then((res:Data)=>{
     showMine(res)
     grant(saved)
     const displayName=(res.account||'').split('·')[0].trim()
     if(displayName){
      try{
       localStorage.setItem('916-student-name',JSON.stringify(displayName))
       localStorage.setItem('916-comment-author',JSON.stringify(displayName))
      }catch{}
     }
    }).catch(()=>{
     try{localStorage.removeItem('916-student-access');localStorage.removeItem('916-student-name')}catch{}
    })
   }
  }catch{}
 },[])
 const data=personal||initial
 const {admin,account,mine}=data
 const free=admin?2:Math.max(0,2-mine.reduce((sum,s)=>sum+s.episodes.length,0))
 const changeForm=(value:boolean)=>{setForm(value);setPoster(undefined);attach([]);setCount(1);setMembers([0]);setMsg('');setProgress(0)}
 async function reload(){
   if(access)showMine(await api('?op=space',{},access))
   else await refresh()
 }
 async function enter(ev:FormEvent<HTMLFormElement>){
  ev.preventDefault()
  const fd=new FormData(ev.currentTarget)
  const rawName=String(fd.get('fullname')||'').trim().replace(/\s+/g,' ')
  const key={number:String(fd.get('number')).trim().toUpperCase(),code:encodeURIComponent(rawName)}
  if(!/^[A-Z0-9]{3,24}$/.test(key.number)||rawName.length<2){setMsg('Ad soyad ve öğrenci numaranızı kontrol edin.');return}
  setBusy(true);setMsg('')
  try{
   const res=await api('?op=space',{},key) as Data
   showMine(res)
   grant(key)
   const displayName=(res.account||'').split('·')[0].trim()||rawName
   try{
    localStorage.setItem('916-student-access',JSON.stringify(key))
    localStorage.setItem('916-student-name',JSON.stringify(displayName))
    localStorage.setItem('916-comment-author',JSON.stringify(displayName))
   }catch{}
  }catch(e){setMsg((e as Error).message)}finally{setBusy(false)}
 }
 if(!access&&!admin)return <section className="student">
 <h2>Öğrenci girişi</h2>
 <form onSubmit={enter}>
 <label>Ad Soyad<input name="fullname" required maxLength={80} autoComplete="name"/></label>
 <label>Öğrenci numarası<input name="number" required maxLength={24} autoCapitalize="characters" autoComplete="username"/></label>
 {msg&&<p role="alert" className="message">{msg}</p>}
 <button className="primary wide" disabled={busy}><KeyRound size={18}/>{busy?'Kontrol ediliyor…':'Giriş yap'}</button>
 </form>
 {initial.account?<><p>{initial.account}</p><a href={logout} target="_top">Hesaptan çık</a>
 {initial.mine.map(s=><p key={s.id}>{s.title} · {labels[s.status]}<br/>{s.feedback}</p>)}</>:<a className="teacher" href={login} target="_top">Akademisyen girişi</a>}
 </section>
 async function run(fn:()=>Promise<void>){
  if(busy)return
  setBusy(true);setMsg('')
  try{await fn();await reload()}catch(e){setMsg(e instanceof Error?e.message:'Tekrar deneyin.')}finally{setBusy(false)}
 }
 function submit(ev:FormEvent<HTMLFormElement>){
  ev.preventDefault()
  const fd=new FormData(ev.currentTarget),field=(key:string)=>String(fd.get(key)||'').trim()
  run(async()=>{
   const files=[poster,...videos.slice(0,count)] as File[]
   if(!poster||poster.size>maxPoster||!['image/jpeg','image/png','image/webp'].includes(poster.type))throw Error('En fazla 3 MB JPEG, PNG veya WebP afiş seçin.')
   if(files.length!==count+1||files.some(f=>!f))throw Error('Her bölüm için bir video seçin.')
   setMsg('Dosyalar kontrol ediliyor…')
   for(const f of files.slice(1))await checkVideo(f)
   const people=members.map(n=>({first:field('first'+n),last:field('last'+n),role:field('role'+n)}))
   const details={title:field('title'),story:field('story'),dept:field('dept'),genre:field('genre'),term:field('term'),members:people,episodes:fd.getAll('episode').map((e,i)=>String(e).trim()||((i+1)+'. Bölüm')),sizes:files.map(f=>f.size)}
   const {id}=await api('?op=create',{data:details,permission:fd.has('permission')},access)
   let sent=0
   try{
    for(let n=0;n<files.length;n++){
     setMsg(n===0?'Afiş yükleniyor…':n+'. bölüm yükleniyor…')
     for(let k=0;k<files[n].size;k+=chunk){
      const part=files[n].slice(k,k+chunk)
      await api('?op=upload&id='+id+'&file='+n+'&part='+k/chunk,part,access)
      sent+=part.size;setProgress(Math.round(sent*100/details.sizes.reduce((a,b)=>a+b,0)))
     }
    }
   }catch(error){await api('?op=discard&id='+id,{},access).catch(()=>{});throw error}
   changeForm(false);setMsg('Eseriniz anında yayına alındı.');setFilter('')
  })
 }
 async function uploadReplace(id:string,fileIdx:number,file:File){
  await api('?op=replaceStart&id='+id,{file:fileIdx,size:file.size},access)
  let sent=0
  for(let k=0;k<file.size;k+=chunk){
   const part=file.slice(k,k+chunk)
   await api('?op=replaceUpload&id='+id+'&file='+fileIdx+'&part='+(k/chunk),part,access)
   sent+=part.size
   setProgress(Math.round(sent*100/file.size))
  }
 }
 function saveEdit(s:Show,ev:FormEvent<HTMLFormElement>){
  ev.preventDefault()
  run(async()=>{
   const nextTitle=editTitle.trim()
   const nextDept=editDept.trim()
   const nextGenre=editGenre.trim()
   const metaChanged=(nextTitle&&nextTitle!==s.title)||(admin&&nextDept&&nextDept!==s.dept)||(admin&&nextGenre&&nextGenre!==s.genre)
   if(!metaChanged&&!editPoster&&!editVideo)throw Error('Değiştirmek için başlık, bölüm, tür, afiş veya video seçin.')
   if(editPoster){
    if(editPoster.size>maxPoster||!['image/jpeg','image/png','image/webp'].includes(editPoster.type))throw Error('En fazla 3 MB JPEG, PNG veya WebP afiş seçin.')
   }
   if(editVideo){
    setMsg('Yeni video kontrol ediliyor…')
    await checkVideo(editVideo)
   }
   if(metaChanged){
    setMsg('Bilgiler güncelleniyor…')
    await api('?op=update&id='+s.id,{title:nextTitle||s.title,...(admin?{dept:nextDept||s.dept,genre:nextGenre||s.genre}:{})},access)
   }
   if(editPoster){
    setMsg('Yeni afiş yükleniyor…')
    setProgress(0)
    await uploadReplace(s.id,0,editPoster)
   }
   if(editVideo){
    setMsg('Yeni video yükleniyor…')
    setProgress(0)
    await uploadReplace(s.id,1,editVideo)
   }
   setEditingId('');setEditTitle('');setEditDept('');setEditGenre('');setEditPoster(undefined);setEditVideo(undefined);setProgress(0)
   setMsg('Değişiklikler anında canlıya yansıtıldı.')
  })
 }
 function review(s:Show,status:string,feedback:string){run(async()=>{await api('?op=review&id='+s.id,{status,feedback});setMsg(s.title+' · '+labels[status])})}
 return <section className="panel">
 <div className="row"><div><strong>{admin?'Akademisyen paneli':'Teslim alanım'}</strong><small>{account}</small></div>
 {admin?<a href={logout} target="_top">Çıkış</a>:<button disabled={busy||compressing} onClick={()=>{
  changeForm(false);grant(undefined);showMine(undefined)
  try{localStorage.removeItem('916-student-access');localStorage.removeItem('916-student-name')}catch{}
 }}>Çıkış</button>}</div>
 {!form&&admin&&<Spaces data={data} reload={reload}/>}
 {!admin&&<div className="quota"><strong>{2-free} / 2 bölüm</strong><span>{data.open?'Teslimler açık':'Teslimler kapalı'}</span></div>}
 {(admin||form||(data.open&&free>0))&&<button className={form?'secondary wide':'primary wide'} disabled={busy||compressing} onClick={()=>changeForm(!form)}>{form?'Teslimlere dön':<><CloudUpload size={18}/>Yeni film teslimi</>}</button>}
 {form?<form onSubmit={submit}><fieldset disabled={busy}>
 <h3>Film bilgileri</h3>
 <label>Film adı<input name="title" required maxLength={80} placeholder="Filminizin adı"/></label>
 <label>Akademik bölüm<select name="dept" defaultValue={data.defaultDept||""} required><option value="" disabled>Bölüm seçin</option>{departments.map(d=><option key={d}>{d}</option>)}</select></label>
 <div className="pair"><label>Dönem<input name="term" required defaultValue="2026–2027 Güz" maxLength={45}/></label>
 <label>Tür<input name="genre" required placeholder="Dram, gizem…" maxLength={30}/></label></div>
 <label>Kısa özet<textarea name="story" required maxLength={500} placeholder="Filminizi birkaç cümleyle anlatın."/></label>
 <h3>Ekip üyeleri</h3>
 <small>Kendinizi de ekleyin. Ad, soyad ve görevler onaydan sonra künyede görünür. Öğrenci numarası yazmayın.</small>
 {members.map((n,i)=><div className="block person" key={n}>
 <div className="row"><b>{i+1}. ekip üyesi</b>{members.length>1&&<button type="button" aria-label={(i+1)+'. kişiyi çıkar'} onClick={()=>setMembers(members.filter(x=>x!==n))}><Trash2 size={17}/></button>}</div>
 <div className="pair"><label>Ad<input name={'first'+n} required maxLength={55} autoComplete="off"/></label>
 <label>Soyad<input name={'last'+n} required maxLength={55} autoComplete="off"/></label></div>
 <label>Görev (isteğe bağlı)<input name={'role'+n} placeholder="Yönetmen, oyuncu…" maxLength={60}/></label></div>)}
 {members.length<25&&<button className="secondary wide" type="button" onClick={()=>{setMembers([...members,serial]);advance(serial+1)}}><Plus size={18}/>Ekip üyesi ekle</button>}
 <h3>Afiş ve bölümler</h3>
 <label>Dikey afiş · JPEG, PNG veya WebP · 3 MB<input type="file" accept="image/jpeg,image/png,image/webp" required onChange={ev=>setPoster(ev.target.files?.[0])}/></label>
 {preview&&<img src={preview} alt="Afiş önizlemesi" className="mini"/>}
 <p>9:16 dikey MP4 · En fazla 200 MB / bölüm</p>
 <small>Mobil veride hızlı açılması için önerilen boyut 25 MB veya daha az. Desteklenen tarayıcılarda videoyu göndermeden küçültebilirsiniz. Orijinal dosya değişmez.</small>
 {Array.from({length:count},(_,i)=><VideoField key={i} index={i} busy={compressing} onBusy={lock} onChange={f=>attach(prev=>{const next=[...prev];next[i]=f;return next})}/>)}
 {free>1&&<button className="secondary wide" type="button" disabled={compressing} onClick={()=>{setCount(count===1?2:1);attach(v=>v.slice(0,1))}}>{count===1?'İkinci bölümü ekle':'İkinci bölümü çıkar'}</button>}
 <div className="quota"><span>Toplam yükleme</span><strong>{mb((poster?.size||0)+videos.reduce((n,f)=>n+(f?.size||0),0))}</strong></div>
 <label className="check"><input required type="checkbox" name="permission"/>Ekip üyelerinin adları, afiş ve videolar için herkese açık yayın izni aldım. Görüntü ve müzik haklarını kontrol ettim.</label>
 <button type="submit" disabled={compressing||busy||videos.some(f=>f&&f.size>maxVideo)} className="primary wide">{busy?'Yükleniyor… '+progress+'%':'Yükle ve hemen yayınla'}</button>
 {busy&&<progress value={progress} max={100}/>}
 </fieldset></form>:null}
 {msg&&<p role="status" className="message">{msg}</p>}
 {!form&&<><div className="row"><h3>{admin?'Tüm Projeler ('+mine.length+')':'Teslimler'}</h3><select className="filter" aria-label="Teslim durumu" value={filter} onChange={ev=>setFilter(ev.target.value)}><option value="">Tümü</option>{Object.entries(labels).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></div>
 {admin&&<input type="search" placeholder="Eser, öğrenci veya bölüm ara..." value={adminQuery} onChange={ev=>setAdminQuery(ev.target.value)} style={{marginBottom:8}}/>}
 {!mine.length&&<p>Henüz teslim yok.</p>}
 {mine.filter(s=>(!filter||s.status===filter)&&(!adminQuery.trim()||[s.title,s.crew,s.dept,s.genre,s.student||''].join(' ').toLocaleLowerCase('tr').includes(adminQuery.trim().toLocaleLowerCase('tr')))).map(s=><details className="block" key={s.id+s.status}>
 <summary><b>{s.title}</b><small>{labels[s.status]} · {s.episodes.length} bölüm</small></summary>
 <p>{s.student&&<>Öğrenci no · {s.student}<br/></>}{s.dept} · {s.term} · {s.genre}</p><p>{s.story}</p><p>{s.crew}</p>
 {(admin||s.status==='live')&&s.status!=='upload'&&<><img className="mini" src={urlFor(s,0)} alt="Afiş"/>{s.episodes.map((name,k)=><details key={k}><summary><Film size={16}/> {k+1}. {name}</summary><video preload="none" controls playsInline src={urlFor(s,k+1)}/></details>)}</>}
 {s.feedback&&<p>Geri bildirim · {s.feedback}</p>}
 {admin&&s.status!=='upload'&&<form onSubmit={ev=>{ev.preventDefault();const btn=(ev.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;const next=btn.value;if(next!=='live'||confirm('Tüm bölümler herkese açılsın mı?'))review(s,next,String(new FormData(ev.currentTarget).get('note')||''))}}>
 <label>Özel geri bildirim<textarea name="note" maxLength={500} defaultValue={s.feedback}/></label>
 <div className="row"><button disabled={busy} className="primary" value={s.status==='live'?'review':'live'}>{s.status==='live'?'Yayından kaldır':'Yayınla'}</button><button disabled={busy} value="revision">Revizyon iste</button></div></form>}
 {s.status==='revision'&&<p>Geri bildirimi kaydedin. Eski teslimi kaldırıp düzeltilmiş halini yeniden yükleyebilirsiniz.</p>}
 <div className="row" style={{marginTop:10}}>
  <button type="button" className="secondary" disabled={busy||compressing} onClick={()=>{
   if(editingId===s.id){setEditingId('');setEditPoster(undefined);setEditVideo(undefined)}
   else{setEditingId(s.id);setEditTitle(s.title);setEditDept(s.dept);setEditGenre(s.genre);setEditPoster(undefined);setEditVideo(undefined);setMsg('')}
  }}><Pencil size={16}/> {editingId===s.id?'Vazgeç':'Değiştir'}</button>
  <button type="button" disabled={busy||compressing} onClick={()=>{if(confirm('Bu eser ve dosyaları kalıcı olarak kaldırılsın mı?'))run(async()=>{await api('?op=discard&id='+s.id,{},access);setMsg(s.title+' kaldırıldı.')})}}><Trash2 size={16}/> Kaldır</button>
 </div>
 {editingId===s.id&&<form onSubmit={ev=>saveEdit(s,ev)} style={{marginTop:12}}><fieldset disabled={busy}>
  <label>Eser adı<input value={editTitle} onChange={ev=>setEditTitle(ev.target.value)} required maxLength={80}/></label>
  {admin&&<><label>Bölüm<select value={editDept} onChange={ev=>setEditDept(ev.target.value)}>{departments.map(d=><option key={d} value={d}>{d}</option>)}</select></label>
  <label>Tür<input value={editGenre} onChange={ev=>setEditGenre(ev.target.value)} maxLength={30} placeholder="Dizi, Bireysel..."/></label></>}
  <label>Yeni afiş (isteğe bağlı · JPEG/PNG/WebP · 3 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={ev=>setEditPoster(ev.target.files?.[0])}/></label>
  <p style={{margin:'8px 0 4px'}}>Yeni 9:16 MP4 video (isteğe bağlı)</p>
  <VideoField index={0} busy={compressing} onBusy={lock} onChange={f=>setEditVideo(f)}/>
  <button type="submit" className="primary wide" disabled={busy||compressing||(editVideo&&editVideo.size>maxVideo)}>{busy?'Güncelleniyor… '+progress+'%':'Anında güncelle'}</button>
  {busy&&progress>0&&<progress value={progress} max={100}/>}
 </fieldset></form>}
 </details>)}</>}
 </section>
}
