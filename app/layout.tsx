import "./globals.css";
export const metadata = {
  title:"STUDIO 916 • Dikey Dizi Sergisi",
  description:"Dijital İçerik Tasarımı öğrencilerinin dikey dizilerini keşfet.",
  manifest:"/manifest.webmanifest",
  appleWebApp:{capable:true,statusBarStyle:"black-translucent" as const,title:"STUDIO 916"},
  icons:{icon:"/favicon.svg",apple:"/apple-touch-icon.png"}
};
export const viewport = {width:"device-width",initialScale:1,viewportFit:"cover",themeColor:"#090b10"};
export default function Layout({children}:{children:React.ReactNode}){
  return (
    <html lang="tr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  )
}
