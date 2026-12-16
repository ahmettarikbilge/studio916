import fs from 'node:fs'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
const url='http://127.0.0.1:8787/api'
const sessionSecret=process.env.SESSION_SECRET||'local-acceptance-secret'
const teacherEmail=process.env.TEACHER_EMAIL||'test@studio.invalid'
const makeAdminCookie=()=>{
 const data=Buffer.from(JSON.stringify({sub:'test-admin',email:teacherEmail,displayName:'Test Akademisyen',exp:Date.now()+3600_000})).toString('base64url')
 const sig=crypto.createHmac('sha256',sessionSecret).update(data).digest('base64url')
 return 'studio916_admin='+data+'.'+sig
}
const send=async(who,query='',body,extra={})=>{
 const auth=who==='admin'?{cookie:makeAdminCookie()}:who?{'x-studio-space':who}:{}
 return fetch(url+query,{method:body?'POST':'GET',headers:{...auth,'x-studio':'916',...extra},body:body instanceof Buffer?body:JSON.stringify(body)})
}
const call=async(...p)=>{let r=await send(...p),v=await r.text();assert.equal(r.status,200,v.slice(0,100));return JSON.parse(v)}
const admin='admin',n='0'+Date.now(),n2=n+'2'
assert.equal((await call(admin)).admin,true)
const students=async(action,numbers)=>await call(admin,'?op=spaces',{action,numbers})
const {keys}=await students('add',[n,n2,n])
assert.equal(keys.length,2)
assert.equal((await students('add',[n])).keys.length,0)
const a=n+':'+keys[0].code,b=n2+':'+keys[1].code
assert.equal((await send(n+':'+keys[1].code,'?op=space',{})).status,403)
assert.equal((await send(a,'?op=spaces',{action:'add',numbers:['123']})).status,403)
const pic=fs.readFileSync('public/poster0.jpg'),vid=fs.readFileSync('public/story00.mp4')
const files=[pic,vid,Buffer.concat([vid,Buffer.alloc(6720000)])]
const payload={permission:true,data:{title:'Deneme',dept:'Medya ve İletişim',genre:'Gizem',term:'Güz',members:[{first:'Örnek',last:'İsim',role:'Yönetmen'},{first:'Ad',last:'Soyad',role:''}],story:'Örnek',episodes:['A','B'],sizes:files.map(f=>f.length)}}
await call(admin,'?op=code',{open:false})
assert.equal((await send(a,'?op=create',payload)).status,403)
await call(admin,'?op=code',{open:true})
for (const patch of [{members:[]},{sizes:[100,10000,200000001]},{episodes:['1','2','3'],sizes:[100,120,120,120]}]){
 assert.equal((await send(a,'?op=create',{...payload,data:{...payload.data,...patch}})).status,400)
}
const {id}=await call(a,'?op=create',payload)
assert.equal((await send(a,'?op=create',payload)).status,400)
const chunk=6*1024*1024
for(let i=0;i<files.length;i++)for(let k=0;k<files[i].length;k+=chunk)await call(a,'?op=upload&id='+id+'&file='+i+'&part='+k/chunk,files[i].subarray(k,k+chunk))
const path='?id='+id+'&file=2', review='?op=review&id='+id
assert.equal((await send('',path)).status,403)
assert.equal((await send(b,path)).status,403)
assert.equal((await call(b,'?op=space',{})).mine.length,0)
assert.equal((await send(a,review,{status:'live',feedback:''})).status,403)
assert.equal((await call(a,'?op=space',{})).mine[0].status,'review')
assert.equal((await call(admin)).mine.find(s=>s.id===id).student,n)
await call(admin,review,{status:'live',feedback:'Saklı not'})
const feed=await call('')
for(const field of ['Saklı not',n,keys[0].code,'student','spaces'])assert(!JSON.stringify(feed).includes(field))
assert(feed.items.find(s=>s.id===id).crew.includes('Ad Soyad'))
for(let range of ['bytes=0-1','bytes=-12','bytes=6000000-'])assert.equal((await send('',path,undefined,{Range:range})).status,206)
await call(admin,review,{status:'revision',feedback:'Not'})
assert.equal((await send('',path)).status,403)
await students('disable',[n])
assert.equal((await send(a,'?op=space',{})).status,403)
await students('enable',[n])
const changed=(await students('reset',[n])).keys[0]
assert.equal((await send(a,'?op=space',{})).status,403)
const updated=n+':'+changed.code
assert.equal((await call(updated,'?op=space',{})).mine[0].feedback,'Not')
await call(updated,'?op=discard&id='+id,{})
const single={...payload,data:{...payload.data,episodes:['Bir'],sizes:[1000,200000000]}}
const attempts=await Promise.all([1,2,3].map(()=>send(b,'?op=create',single)))
assert.deepEqual(attempts.map(r=>r.status).sort(),[200,200,400])
for(const r of attempts)if(r.ok)await call(b,'?op=discard&id='+(await r.json()).id,{})
console.log('PASS · isolated spaces, reset, 2 episode total, 200 MB, permissions, review, privacy, range')
