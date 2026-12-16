import "./globals.css";
export const metadata = {
  title:"STUDIO 9:16 • Dikey Dizi Sergisi",
  description:"Dijital İçerik Tasarımı öğrencilerinin dikey dizilerini keşfet.",
  manifest:"/manifest.webmanifest",
  appleWebApp:{capable:true,statusBarStyle:"black-translucent" as const,title:"STUDIO 9:16"},
  icons:{icon:"/favicon.svg",apple:"/apple-touch-icon.png"}
};
export const viewport = {width:"device-width",initialScale:1,viewportFit:"cover",themeColor:"#090b10"};
export default function Layout({children}:{children:React.ReactNode}){
  return <html lang="tr"><body>{children}</body></html>
}
