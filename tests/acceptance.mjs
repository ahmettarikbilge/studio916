import fs from 'node:fs'
import assert from 'node:assert/strict'
const url='http://127.0.0.1:8787/api'
const send=async(who,query='',body,extra={})=>{
 let r=await fetch(url+query,{method:body?'POST':'GET',headers:{...(who?{'oai-authenticated-user-id':who,'oai-authenticated-user-email':who+'@studio.invalid'}:{}),'x-studio':'916',...extra},body:body instanceof Buffer?body:JSON.stringify(body)})
 return r
}
const call=async(...p)=>{let r=await send(...p),v=await r.text();assert.equal(r.status,200,v.slice(0,120));return JSON.parse(v)}
assert.equal((await call('test')).admin,true)
assert.equal((await send('student','?op=code',{open:true})).status,403)
const {code}=await call('test','?op=code',{open:true})
const pic=fs.readFileSync('public/poster0.jpg'),vid=fs.readFileSync('public/story00.mp4')
const files=[pic,vid,Buffer.concat([vid,Buffer.alloc(6720000)])]
const payload={permission:true,data:{title:'Deneme',dept:'Medya ve İletişim',genre:'Gizem',term:'Güz',crew:'Ekip',story:'Örnek',episodes:['A','B'],sizes:files.map(f=>f.length)}}
assert.equal((await send('student','?op=create',payload)).status,403)
const {id}=await call('student','?op=create',{...payload,code})
const chunk=6*1024*1024
for(let n=0;n<files.length;n++)for(let k=0;k<files[n].length;k+=chunk)await call('student','?op=upload&id='+id+'&file='+n+'&part='+k/chunk,files[n].subarray(k,k+chunk))
const path='?id='+id+'&file=2'
const review='?op=review&id='+id
assert.equal((await send('',path)).status,403)
assert.equal((await send('other',path)).status,403)
assert.equal((await send('student',review,{status:'live',feedback:''})).status,403)
assert.equal((await call('student')).mine[0].status,'review')
await call('test',review,{status:'live',feedback:'Saklı not'})
const feed=await call('')
assert(!JSON.stringify(feed).includes('Saklı not'));assert.equal(feed.items[0].id,id)
for(let range of ['bytes=0-1','bytes=-12','bytes=6000000-']){let r=await send('',path,undefined,{Range:range});assert.equal(r.status,206);console.log(r.headers.get('content-range'),(await r.arrayBuffer()).byteLength)}
await call('test',review,{status:'revision',feedback:'Not'})
assert.equal((await send('',path)).status,403)
await call('student','?op=discard&id='+id,{})
console.log('PASS')
