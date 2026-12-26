import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {title:"Jatin Singh Bisht · Foundation",robots:{index:false,follow:false}};
export default function Layout({children}:{children:React.ReactNode}) {
 return <html lang="en"><body>
 <nav aria-label="Cloud review" className="flex items-center justify-center gap-5 bg-[#292b28] py-3 font-mono text-xs">
 <span className="text-[#c9cbc4]">Phase 2 · Fixtures</span><Link href="/">Portfolio</Link><Link href="/admin">Studio</Link>
 </nav>{children}</body></html>
}
