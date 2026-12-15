import {env} from "cloudflare:workers"
import {getChatGPTUser} from "../chatgpt-auth"
import {departments,chunk,sizeLimit,maxVideo,maxPoster,type Details} from "../model"
import {z} from "zod"
export const dynamic="force-dynamic"
type Upload={index:number; upload?:string; parts:R2UploadedPart[]}
type Row={id:string;owner:string;status:string;details:string;feedback:string}
const text=(n:number)=>z.string().trim().min(1).max(n)
const member=z.object({first:text(55),last:text(55),role:z.string().trim().max(60)})
const schema=z.object({
 title:text(80),dept:text(65).refine(d=>departments.includes(d)),genre:text(30),
 story:text(500),members:z.array(member).min(1).max(25),term:text(45),
 episodes:z.array(text(80)).min(1).max(2),
 sizes:z.array(z.number().int().min(12).max(maxVideo)).min(2).max(3)
}).refine(d=>d.sizes.length===d.episodes.length+1&&d.sizes[0]<=maxPoster)
const numberPattern=/^[0-9]{3,24}$/
const encode=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')
async function digest(number:string,code:string){
 return encode(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(number+':'+code)))
}
async function studentAccess(access:string) {
 const [number,code]=access.split(':')
 if(!numberPattern.test(number)||!/^[0-9A-F]{20}$/.test(code||''))fail('Öğrenci numarası veya kişisel kod geçersiz.',403)
 const owner=await db().prepare('SELECT owner FROM student_spaces WHERE number=? AND digest=? AND enabled=1')
   .bind(number,await digest(number,code)).first<string>('owner')
 if(!owner)fail('Numara veya kod hatalı ya da alan kapalı.',403)
 return owner
}
async function manage(req:Request){
 const input=z.object({action:z.enum(['add','reset','disable','enable']),numbers:z.array(z.string().regex(numberPattern)).min(1).max(75)}).safeParse(await req.json())
 if(!input.success)fail('Tek seferde en fazla 75 öğrenci numarası girin. Yalnızca 3–24 rakam kullanın.')
 const {action,numbers}=input.data
 if(action!=='add'&&numbers.length!==1)fail('Bir öğrenci seçin.')
 if(action==='disable'||action==='enable'){
   await db().prepare("UPDATE student_spaces SET enabled=? WHERE number=?").bind(action==='enable'?1:0,numbers[0]).run()
   return json({keys:[]})
 }
 const keys=Array.from(new Set(numbers),number=>({number,code:encode(crypto.getRandomValues(new Uint8Array(10)).buffer).toUpperCase()}))
 const stmts=await Promise.all(keys.map(async({number,code})=>{
   const hash=await digest(number,code)
   return action==='add'? db().prepare("INSERT OR IGNORE INTO student_spaces(number,owner,digest) VALUES(?,?,?)").bind(number,'space-'+crypto.randomUUID(),hash):
     db().prepare("UPDATE student_spaces SET digest=? WHERE number=?").bind(hash,number)
 }))
 const results=await db().batch(stmts)
 return json({keys:keys.filter((_,i)=>results[i].meta.changes===1)})
}
function json(value:unknown,status=200){return Response.json(value,{status,headers:{'cache-control':'private,no-store'}})}
function fail(msg:string,status=400):never{throw json({error:msg},status)}
const denied=()=>fail("Bu işlem için yetkiniz yok.",403)
const db=()=>env.DB!, store=()=>env.BUCKET!
async function setting(){return (await db().prepare("SELECT value FROM settings WHERE name='open'").first<string>('value'))||''}
function unpack(row:Row){return JSON.parse(row.details) as {data:Details;state:Upload;posterType?:string}}
function safe(row:Row,privateView=false){return {...unpack(row).data,id:row.id,status:row.status,...(privateView?{feedback:row.feedback}:{})}}
async function media(key:string,request:Request,bytes:number,posterType:string){
 const range=request.headers.get("range")
 const headers=new Headers({"Content-Type":key.endsWith("/0")?posterType:"video/mp4","X-Content-Type-Options":"nosniff","Accept-Ranges":"bytes","Cache-Control":"private,no-store","Content-Security-Policy":"default-src 'none'; sandbox"})
 let start=0,end=bytes-1
 if(range){
   const match=/^bytes=(\d*)-(\d*)$/.exec(range)
   if(match){start=match[1]?Number(match[1]):Math.max(0,bytes-Number(match[2]));if(match[1]&&match[2])end=Math.min(end,Number(match[2]))}
   if(!match||start>end||(!match[1]&&!match[2]))return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+bytes}})
   headers.set("Content-Range","bytes "+start+"-"+end+"/"+bytes)
 }
 const length=end-start+1
 headers.set('Content-Length',String(length))
 const item=await store().get(key,{range:{offset:start,length}})
 if(!item)fail("Dosya bulunamadı.",404)
 return new Response(item.body,{status:range?206:200,headers})
}
async function handle(req:Request){
 const user=await getChatGPTUser()
 const p=new URL(req.url).searchParams,id=p.get('id')||'', op=p.get('op'), get=req.method==='GET'
 const access=req.headers.get('x-studio-space')
 const uid=access?await studentAccess(access):user?.userId||''
 const admin=!!uid&&!access&&!!env.TEACHER_EMAIL&&user?.email.toLowerCase()===env.TEACHER_EMAIL.toLowerCase()
 if(!get){
   if(!uid||req.headers.get('x-studio')!=='916'||req.headers.get('sec-fetch-site')==='cross-site')denied()
   if(Number(req.headers.get('content-length'))>(op==='upload'?chunk:24000))fail('Dosya boyutu sınırı aşıldı.')
 }
 if((get&&!id)||(!get&&op==='space'&&access)){
   const items=access?[]:(await db().prepare("SELECT * FROM projects WHERE status='live' ORDER BY created DESC").all<Row>()).results.map(r=>safe(r))
   const spaces=admin?(await db().prepare("SELECT number,owner,enabled FROM student_spaces ORDER BY number").all<{number:string;owner:string;enabled:number}>()).results:[]
   const mine=uid?(await (admin?db().prepare("SELECT * FROM projects ORDER BY created DESC"):db().prepare("SELECT * FROM projects WHERE owner=? ORDER BY created DESC").bind(uid)).all<Row>()).results.map(r=>({...safe(r,true),...(admin?{student:spaces.find(s=>s.owner===r.owner)?.number}:{})})):[]
   return json({account:access?access.split(':')[0]:user?.displayName||'',admin,items,mine,open:(await setting())==='yes',...(admin?{spaces:spaces.map(({number,enabled})=>({number,enabled})),bytes:await db().prepare("SELECT coalesce(sum(bytes),0) AS total FROM projects").first("total")}:{})})
 }
 if(op==='spaces'&&!get){
   if(!admin)denied()
   return manage(req)
 }
 if(op==='code'&&!get){
   if(!admin)denied()
   const open=(await req.json() as {open:boolean}).open===true
   await db().prepare("INSERT OR REPLACE INTO settings(name,value) VALUES('open',?)").bind(open?'yes':'no').run()
   return json({open})
 }
 if(op==='create'&&!get){
   const body=await req.json() as {data:Details;permission:boolean}
   if(!admin&&(!access||await setting()!=='yes'))fail('Teslimler kapalı veya kişisel alan gerekli.',403)
   const result=schema.safeParse(body.data)
   if(!result.success||body.permission!==true)fail('Künye, ekip üyeleri, yayın izni ve dosya boyutlarını kontrol edin.')
   const crew=result.data.members.map(m=>m.first+' '+m.last+(m.role?' · '+m.role:'')).join('\n')
   const data={...result.data,crew},bytes=data.sizes.reduce((a,b)=>a+b,0),key=crypto.randomUUID()
   const r=await db().prepare(`INSERT INTO projects (id,owner,status,details,created,bytes)
     SELECT ?,?,'upload',?,?,? WHERE (SELECT coalesce(sum(bytes),0) FROM projects)+?<=?
     AND (?=1 OR (SELECT coalesce(sum(json_array_length(details,'$.data.episodes')),0) FROM projects WHERE owner=?)+?<=2)`)
     .bind(key,uid,JSON.stringify({data,state:{index:0,parts:[]}}),Date.now(),bytes,bytes,sizeLimit,admin?1:0,uid,data.episodes.length).run()
   if(!r.meta.changes)fail('Toplam kapasite veya iki bölüm sınırı doldu. Varsa yarım ya da revizyon bekleyen eski sürümü kontrol edin.')
   return json({id:key})
 }
 const row=await db().prepare("SELECT * FROM projects WHERE id=?").bind(id).first<Row>()
 if(!row) fail('Teslim bulunamadı.',404)
 let {data,state,posterType="image/jpeg"}=unpack(row)
 const  n=Number(p.get('file')), owner=row.owner===uid
 if(get){
   if(row.status==='upload'||(row.status!=='live'&&!admin&&!owner)||!Number.isInteger(n)||!data.sizes[n])denied()
   return media(id+'/'+n,req,data.sizes[n],posterType)
 }
 if(op==='review'){
   if(!admin||row.status==='upload')denied()
   const {status,feedback}=await req.json() as {status:string;feedback:string}
   if(!['review','live','revision'].includes(status)||typeof feedback!=='string'||feedback.length>500)fail('Geçersiz karar.')
   await db().prepare("UPDATE projects SET status=?,feedback=? WHERE id=?").bind(status,feedback,id).run()
   return json({ok:true})
 }
 if(op==='discard'){
   if((!owner&&!admin)||!['upload','revision'].includes(row.status))denied()
   const del=await db().prepare("DELETE FROM projects WHERE id=? AND status=?").bind(id,row.status).run()
   if(!del.meta.changes)denied()
   if(state.upload)await store().resumeMultipartUpload(id+'/'+state.index,state.upload).abort().catch(()=>{})
   await store().delete(data.sizes.map((_,j)=>id+'/'+j))
   return json({ok:true})
 }
 if(op!=='upload'||!owner||row.status!=='upload'||state.index!==n||!data.sizes[n])denied()
 const part=Number(p.get('part')),size=data.sizes[n], key=id+'/'+n
 if(part!==state.parts.length||!req.body)fail('Yükleme sırası geçersiz.')
 const expected=Math.min(size-part*chunk,chunk)
 if(Number(req.headers.get('content-length'))!==expected)fail('Dosya parçası eksik.')
 const buf=new Uint8Array(await req.arrayBuffer())
 if(buf.length!==expected)fail('Eksik dosya.')
 if(!part&&n&&String.fromCharCode(...buf.slice(4,8))!=='ftyp')fail('MP4 video geçersiz.')
 if(!n){
   if(buf[0]===255&&buf[1]===216&&buf[2]===255)posterType='image/jpeg'
   else if(encode(buf.slice(0,8).buffer)==='89504e470d0a1a0a')posterType='image/png'
   else if(String.fromCharCode(...buf.slice(0,4))==='RIFF'&&String.fromCharCode(...buf.slice(8,12))==='WEBP')posterType='image/webp'
   else fail('Afiş JPEG, PNG veya WebP olmalı.')
 }
 if(size<=chunk) {
   if(!await store().put(key,buf,{onlyIf:{etagDoesNotMatch:'*'}}))fail('Dosya daha önce yüklendi.')
 }else{
   const m=state.upload?store().resumeMultipartUpload(key,state.upload):await store().createMultipartUpload(key)
   state.upload=m.uploadId
   state.parts.push(await m.uploadPart(part+1,buf))
   if((part+1)*chunk>=size)await m.complete(state.parts)
 }
 if((part+1)*chunk>=size){state.index++;state.parts=[];delete state.upload}
 const done=state.index===data.sizes.length
 const update=await db().prepare("UPDATE projects SET status=?,details=? WHERE id=? AND status='upload' AND details=?").bind(done?'review':'upload',JSON.stringify({data,state,posterType}),id,row.details).run()
 if(!update.meta.changes)fail('Bu teslim değişmiş. Paneli yenileyin.')
 return json({done})
}
async function route(req:Request){try{return await handle(req)}catch(e){if(e instanceof Response)return e; console.error('Studio API',e instanceof Error?e.message:'error');return json({error:'İşlem tamamlanamadı. Tekrar deneyin.'},500)}}
export {route as GET,route as POST}
