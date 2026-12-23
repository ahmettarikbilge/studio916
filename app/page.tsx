import {env} from 'cloudflare:workers'
import {adminSignInPath,adminSignOutPath} from './admin-auth'
import type {Details,Show} from './model'
import Studio from './Studio'
export const dynamic='force-dynamic'

function shuffle<T>(list:T[]):T[]{
 const a=[...list]
 for(let i=a.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1))
  const tmp=a[i];a[i]=a[j];a[j]=tmp
 }
 return a
}

export default async function Page(){
 let initialItems:Show[]=[]
 try{
  const db=env.DB
  if(db){
   const res=await db.prepare("SELECT id,status,details FROM projects WHERE status='live' ORDER BY created DESC").all<{id:string;status:string;details:string}>()
   initialItems=shuffle(res.results.map(r=>({...(JSON.parse(r.details) as {data:Details}).data,id:r.id,status:r.status})))
  }
 }catch{}
 return <Studio initialItems={initialItems} login={adminSignInPath('/?panel=1')} logout={adminSignOutPath('/')}/>
}
