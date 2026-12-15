export const departments=['Medya ve İletişim','Halkla İlişkiler ve Reklamcılık','Görsel İletişim Tasarımı']
export const sizeLimit=8000000000, chunk=6*1024*1024
export type Details={title:string;dept:string;genre:string;story:string;crew:string;term:string;episodes:string[];sizes:number[]}
export type Show=Details & {id:string;status:string;feedback?:string;demo?:number;captions?:string[][]}
export type Data={account:string;admin:boolean;code?:string;bytes?:number;items:Show[];mine:Show[]}
export function urlFor(s:Show,n:number){
 if(s.demo!=null)return n===0?'/poster'+s.demo+'.jpg':'/story'+s.demo+(n-1)+'.mp4'
 return '/api?id='+s.id+'&file='+n
}
