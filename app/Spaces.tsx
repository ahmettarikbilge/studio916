"use client"
import {useState} from 'react'
import {Check,Copy,KeyRound,UsersRound} from 'lucide-react'
import type {Access,Data} from './model'
import {sizeLimit} from './model'
import {api} from './api-client'
export function Spaces({data,reload}:{data:Data;reload:()=>Promise<void>}){
 const [input,set]=useState(''),[keys,reveal]=useState<Access[]>([]),[msg,tell]=useState(''),[busy,lock]=useState(false)
 const spaces=data.spaces||[], bytes=data.bytes||0
 async function update(action:string,numbers:string[]=[]){
  if(busy)return
  if(action==='reset'&&!confirm('Önceki kod geçersiz olacak. Yeni kod oluşturulsun mu?'))return
  lock(true);tell('')
  try{
   if(action==='toggle')await api('?op=code',{open:!data.open})
   else{
    const result=await api('?op=spaces',{action,numbers})
    if(action==='add'||action==='reset'){
     const added:Access[]=result.keys
     reveal(old=>[...added,...old.filter(k=>!added.some(n=>n.number===k.number))])
     if(action==='add')set('')
     tell(added.length?added.length+' kişisel kod hazır.':'Bu numaralar zaten kayıtlı.')
    }
   }
   await reload()
  }catch(e){tell((e as Error).message)}finally{lock(false)}
 }
 async function copy(value:string){try{await navigator.clipboard.writeText(value);tell('Kopyalandı.')}catch{tell('Kodu seçip kopyalayabilirsiniz.')}}
 return <div className="block spaces">
 <div className="row"><strong>{data.open?'Teslimler açık':'Teslimler kapalı'}</strong><button type="button" disabled={busy} onClick={()=>update('toggle')}>{data.open?'Kapat':'Teslimleri aç'}</button></div>
 <progress value={bytes} max={sizeLimit}/>
 <small>{(bytes/1e9).toFixed(2)} / 8 GB · {spaces.length} öğrenci alanı</small>
 <details><summary><UsersRound size={18}/> Öğrenci alanlarını yönet</summary>
 <p>Her ekipten bir temsilcinin numarasını yazın. Her satıra bir numara ekleyebilir veya sütunu yapıştırabilirsiniz.</p>
 <label>Öğrenci numaraları<textarea value={input} onChange={ev=>set(ev.target.value)} placeholder="Her satıra bir numara" maxLength={2000}/></label>
 <button className="secondary" disabled={busy||!input.trim()} onClick={()=>update('add',input.trim().split(/[\s,;]+/))}><KeyRound size={17}/>Kişisel kod oluştur</button>
 {msg&&<p role="status" className="message">{msg}</p>}
 {keys.length>0&&<div className="keys"><strong>Kodları şimdi kaydedin</strong><p>Panel kapanınca kodlar tekrar gösterilmez. Her öğrenciye yalnızca kendi kodunu iletin.</p>
 {keys.map(k=><button key={k.number} onClick={()=>copy(k.code)}><span>{k.number}<br/><code>{k.code}</code></span><Copy size={16}/></button>)}
 <button className="secondary" onClick={()=>copy(keys.map(k=>k.number+'\t'+k.code).join('\n'))}>Listeyi kopyala</button>
 <button onClick={()=>reveal([])}>Kodları gizle</button></div>}
 {spaces.map(s=><div key={s.number} className="space"><b>{s.number}</b><div className="row">
 <button disabled={busy} onClick={()=>update('reset',[s.number])}>Kodu yenile</button>
 <button disabled={busy} onClick={()=>update(s.enabled?'disable':'enable',[s.number])}>{s.enabled?'Erişimi kapat':'Erişimi aç'}</button></div></div>)}
 </details></div>
}
