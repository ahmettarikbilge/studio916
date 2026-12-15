import type {Access} from './model'
export async function api(query='',payload?:unknown,access?:Access){
 const headers:Record<string,string>={'x-studio':'916','content-type':payload instanceof Blob?'application/octet-stream':'application/json'}
 if(access)headers['x-studio-space']=access.number+':'+access.code
 const result=await fetch('/api'+query,payload===undefined?{cache:'no-store'}:{method:'POST',headers,body:payload instanceof Blob?payload:JSON.stringify(payload)})
 const value:any=await result.json().catch(()=>null)
 if(!result.ok||!value)throw Error(value?.error||'Bağlantı kurulamadı. Tekrar deneyin.')
 return value
}
