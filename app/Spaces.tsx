"use client"
import {useState} from 'react'
import {Check,Copy,KeyRound,UsersRound} from 'lucide-react'
import type {Access,Data} from './model'
import {sizeLimit} from './model'
import {api} from './api-client'
export function Spaces({data,reload}:{data:Data;reload:()=>Promise<void>}){
 const [input,set]=useState(''),[keys,reveal]=useState<Access[]>([]),[msg,tell]=useState(''),[busy,lock]=useState(false)
 const spaces=data.spaces||[], bytes=data.bytes||0
 async function update(action:string,numbers:(string|{number:string;name?:string;tc?:string})[]=[]){
  if(busy)return
  if(action==='reset'&&!confirm('Önceki kod geçersiz olacak. Yeni kod oluşturulsun mu?'))return
  lock(true);tell('')
  try{
   if(action==='toggle')await api('?op=code',{open:!data.open})
   else{
    const result=await api('?op=spaces',{action,numbers})
    if(action==='add'||action==='reset'){
     const added:Access[]=result.keys||[]
     const savedCount:number=result.savedCount??added.length
     if(added.length)reveal(old=>[...added,...old.filter(k=>!added.some(n=>n.number===k.number))])
     if(action==='add')set('')
     tell(savedCount?savedCount+' öğrenci alanı şifreli olarak kaydedildi.':'Değişiklik yapılmadı.')
    }
   }
   await reload()
  }catch(e){tell((e as Error).message)}finally{lock(false)}
 }
 function parseLines(raw:string){
  return raw.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
   const parts=line.split(/[\t,;]+|\s+/).map(s=>s.trim()).filter(Boolean)
   const number=(parts[0]||'').toUpperCase()
   let tc=''
   const nameParts:string[]=[]
   for(let i=1;i<parts.length;i++){
    if(!tc&&/^\d{11}$/.test(parts[i]))tc=parts[i]
    else nameParts.push(parts[i])
   }
   return {number,name:nameParts.join(' '),tc}
  })
 }
 async function copy(value:string){try{await navigator.clipboard.writeText(value);tell('Kopyalandı.')}catch{tell('Kodu seçip kopyalayabilirsiniz.')}}
 return <div className="block spaces">
 <div className="row"><strong>{data.open?'Teslimler açık':'Teslimler kapalı'}</strong><button type="button" disabled={busy} onClick={()=>update('toggle')}>{data.open?'Kapat':'Teslimleri aç'}</button></div>
 <progress value={bytes} max={sizeLimit}/>
 <small>{(bytes/1e9).toFixed(2)} / 8 GB · {spaces.length} öğrenci alanı</small>
 <details><summary><UsersRound size={18}/> Öğrenci alanlarını yönet</summary>
 <p>Her satıra <b>Öğrenci No · T.C. No · Ad Soyad</b> yazın veya Excel/OBS'den doğrudan yapıştırın. T.C. numaraları anında SHA-256 ile şifrelenir, açık olarak saklanmaz.</p>
 <label>Öğrenci listesi<textarea value={input} onChange={ev=>set(ev.target.value)} placeholder={"23LHIR039 12345678901 SİNEM TAĞHANLI\n23LMIT010 10987654321 İCLAL ŞARKO"} maxLength={8000}/></label>
 <button className="secondary" disabled={busy||!input.trim()} onClick={()=>update('add',parseLines(input))}><KeyRound size={17}/>Öğrenci alanlarını kaydet</button>
 {msg&&<p role="status" className="message">{msg}</p>}
 {keys.length>0&&<div className="keys"><strong>Kodları şimdi kaydedin</strong><p>Panel kapanınca kodlar tekrar gösterilmez. Her öğrenciye yalnızca kendi kodunu iletin.</p>
 {keys.map(k=><button key={k.number} onClick={()=>copy(k.code)}><span>{k.number}{k.name?' · '+k.name:''}<br/><code>{k.code}</code></span><Copy size={16}/></button>)}
 <button className="secondary" onClick={()=>copy(keys.map(k=>k.name?k.number+'\t'+k.name+'\t'+k.code:k.number+'\t'+k.code).join('\n'))}>Listeyi kopyala</button>
 <button onClick={()=>reveal([])}>Kodları gizle</button></div>}
 {spaces.map(s=><div key={s.number} className="space"><b>{s.number}{s.name?' · '+s.name:''}</b><div className="row">
 <button disabled={busy} onClick={()=>update('reset',[{number:s.number,name:s.name}])}>Kodu yenile</button>
 <button disabled={busy} onClick={()=>update(s.enabled?'disable':'enable',[s.number])}>{s.enabled?'Erişimi kapat':'Erişimi aç'}</button></div></div>)}
 </details></div>
}
