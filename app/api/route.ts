import {env} from "cloudflare:workers"
import {getChatGPTUser} from "../chatgpt-auth"
import {departments,chunk,sizeLimit,type Details} from "../model"
import {z} from "zod"
export const dynamic="force-dynamic"
type Upload={index:number; upload?:string; parts:R2UploadedPart[]}
type Row={id:string;owner:string;status:string;details:string;feedback:string}
const text=(n:number)=>z.string().trim().min(1).max(n)
const schema=z.object({title:text(80),dept:text(65).refine(d=>departments.includes(d)),genre:text(30),story:text(500),crew:text(600),term:text(45),episodes:z.array(text(80)).min(1).max(10),sizes:z.array(z.number().int().min(12).max(100000000)).min(2).max(11)}).refine(d=>d.sizes.length===d.episodes.length+1&&d.sizes[0]<=3000000)
function json(value:unknown,status=200){return Response.json(value,{status,headers:{'cache-control':'private,no-store'}})}
function fail(msg:string,status=400):never{throw json({error:msg},status)}
const denied=()=>fail("Bu işlem için yetkiniz yok.",403)
const db=()=>env.DB!, store=()=>env.BUCKET!
async function setting(){return (await db().prepare("SELECT value FROM settings WHERE name='class'").first<string>('value'))||''}
function unpack(row:Row){return JSON.parse(row.details) as {data:Details;state:Upload}}
function safe(row:Row,privateView=false){return {...unpack(row).data,id:row.id,status:row.status,...(privateView?{feedback:row.feedback}:{})}}
async function media(key:string,request:Request,bytes:number){
 const range=request.headers.get("range")
 const headers=new Headers({"Content-Type":key.endsWith("/0")?"image/jpeg":"video/mp4","X-Content-Type-Options":"nosniff","Accept-Ranges":"bytes","Cache-Control":"private,no-store","Content-Security-Policy":"default-src 'none'; sandbox"})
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
 const uid=user?.userId||'', admin=!!uid&&!!env.TEACHER_EMAIL&&user?.email.toLowerCase()===env.TEACHER_EMAIL.toLowerCase()
 const p=new URL(req.url).searchParams,id=p.get('id')||'', op=p.get('op'), get=req.method==='GET'
 if(!get){
   if(!uid||req.headers.get('x-studio')!=='916'||req.headers.get('sec-fetch-site')==='cross-site')denied()
   if(Number(req.headers.get('content-length'))>(op==='upload'?chunk:24000))fail('Dosya boyutu sınırı aşıldı.')
 }
 if(get&&!id){
   const items=(await db().prepare("SELECT * FROM projects WHERE status='live' ORDER BY created DESC").all<Row>()).results.map(r=>safe(r))
   const mine=uid?(await (admin?db().prepare("SELECT * FROM projects ORDER BY created DESC"):db().prepare("SELECT * FROM projects WHERE owner=? ORDER BY created DESC").bind(uid)).all<Row>()).results.map(r=>safe(r,true)):[]
   return json({account:user?.displayName||'',admin,items,mine,...(admin?{code:await setting(),bytes:await db().prepare("SELECT coalesce(sum(bytes),0) AS total FROM projects").first("total")}:{})})
 }
 if(op==='code'&&!get){
   if(!admin)denied()
   const code=(await req.json() as {open:boolean}).open?crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase():''
   await db().prepare("INSERT OR REPLACE INTO settings(name,value) VALUES('class',?)").bind(code).run()
   return json({code})
 }
 if(op==='create'&&!get){
   const body=await req.json() as {data:Details;code:string;permission:boolean}
   if(!admin&&(!body.code||body.code!==await setting())) fail('Ders kodunu kontrol edin. Teslimler kapalı olabilir.',403)
   const result=schema.safeParse(body.data)
   if(!result.success||body.permission!==true)fail('Künye, yayın izni ve dosya boyutlarını kontrol edin.')
   const data=result.data, bytes=data.sizes.reduce((a,b)=>a+b,0),key=crypto.randomUUID()
   const r=await db().prepare("INSERT INTO projects (id,owner,status,details,created,bytes) SELECT ?,?,'upload',?,?,? WHERE (SELECT coalesce(sum(bytes),0) FROM projects)+?<=? AND (SELECT count(*) FROM projects WHERE owner=? AND status='upload')<3")
     .bind(key,uid,JSON.stringify({data,state:{index:0,parts:[]}}),Date.now(),bytes,bytes,sizeLimit,uid).run()
   if(!r.meta.changes)fail('Kapasite dolu veya çok sayıda yarım yükleme var. Panelden yarım teslimleri kaldırın.')
   return json({id:key})
 }
 const row=await db().prepare("SELECT * FROM projects WHERE id=?").bind(id).first<Row>()
 if(!row) fail('Teslim bulunamadı.',404)
 const {data,state}=unpack(row), n=Number(p.get('file')), owner=row.owner===uid
 if(get){
   if(row.status==='upload'||(row.status!=='live'&&!admin&&!owner)||!Number.isInteger(n)||!data.sizes[n])denied()
   return media(id+'/'+n,req,data.sizes[n])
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
 if(!part&&(n?String.fromCharCode(...buf.slice(4,8))!=='ftyp':buf[0]!==255||buf[1]!==216||buf[2]!==255))fail('JPEG afiş veya MP4 video geçersiz.')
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
 const update=await db().prepare("UPDATE projects SET status=?,details=? WHERE id=? AND status='upload' AND details=?").bind(done?'review':'upload',JSON.stringify({data,state}),id,row.details).run()
 if(!update.meta.changes)fail('Bu teslim değişmiş. Paneli yenileyin.')
 return json({done})
}
async function route(req:Request){try{return await handle(req)}catch(e){if(e instanceof Response)return e; console.error('Studio API',e instanceof Error?e.message:'error');return json({error:'İşlem tamamlanamadı. Tekrar deneyin.'},500)}}
export {route as GET,route as POST}
