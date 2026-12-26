import Link from "next/link";
import {backend} from "../../lib/config";

export default function Studio(){
 return <main className="min-h-screen bg-paper text-ink">
 <div className="wrap grid gap-10 py-12 md:grid-cols-[200px_1fr]">
 <aside><Link className="brand" href="/">JSB<span>.</span></Link><p className="mt-4 font-semibold">Portfolio studio</p></aside>
 <section className="max-w-2xl"><p className="eyebrow">Owner area / Phase 02</p>
 <h2>Access closed<span>.</span></h2>
 <p className="mb-10 leading-relaxed">Owner access has not been set up. Sign-in, private content and file uploads are unavailable.</p>
 <dl>{[["Supabase",backend(process.env)],["Owner session","Disabled"],["Content","Public fixtures only"]].map(([key,value])=>
 <div className="flex flex-wrap justify-between gap-2 border-t border-black/20 py-5" key={key}><dt>{key}</dt><dd className="font-bold">{value}</dd></div>)}</dl>
 <Link className="mt-8 inline-block bg-ink px-5 py-3 text-paper" href="/">← Return to portfolio</Link>
 </section></div></main>
}
