export const departments=['Medya ve İletişim','Halkla İlişkiler ve Reklamcılık','Görsel İletişim Tasarımı']
export const sizeLimit=8000000000, chunk=6*1024*1024
export type Details={title:string;dept:string;genre:string;story:string;crew:string;members?:Member[];term:string;episodes:string[];sizes:number[]}
export type Show=Details & {id:string;status:string;feedback?:string;student?:string;demo?:number;captions?:string[][]}
export type Data={account:string;admin:boolean;open?:boolean;defaultDept?:string;spaces?:StudentSpace[];bytes?:number;items:Show[];mine:Show[]}
export function urlFor(s:Show,n:number){
 if(s.demo!=null)return n===0?'/poster'+s.demo+'.jpg':'/story'+s.demo+(n-1)+'.mp4'
 return '/api?id='+s.id+'&file='+n
}
export const maxVideo = 200_000_000, recommended = 95_000_000, maxPoster = 3_000_000
export type Member = {first:string;last:string;role:string}
export type StudentSpace = {number:string;name?:string;enabled:number}
export type Access = {number:string;code:string;name?:string}
export function deptForNumber(number:string){
 const u=number.toUpperCase()
 if(u.includes('LGIT'))return 'Görsel İletişim Tasarımı'
 if(u.includes('LHIR'))return 'Halkla İlişkiler ve Reklamcılık'
 if(u.includes('LMIT'))return 'Medya ve İletişim'
 return ''
}
