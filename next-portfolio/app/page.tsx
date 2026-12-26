import Image from "next/image";
import type {Content} from "../lib/contracts";

const sample:Content["profile"]={
 name:"Jatin Singh Bisht",headline:"I build useful web & mobile experiences.",
 shortBio:"I’m Jatin, a web and app developer working with React, React Native and Node.js.",
 bio:"",socials:["https://github.com/JatinSinghBisht01","https://www.linkedin.com/in/jatin-bisht-861b3b227/"]
};
const work:Content["project"][]=[
 {title:"IMDB Clone",summary:"Search movies and TV shows.",featured:true,skills:[],images:[],demo:"https://movie-clone-ebon.vercel.app/"},
 {title:"Bookstacks",summary:"Find books and manage a collection.",featured:true,skills:[],images:[],demo:"https://bookstacks-z8zj.onrender.com/"},
 {title:"Fly Detector",summary:"Explore aircraft fault detection with machine learning.",featured:true,skills:[],images:[],demo:"https://fly-detector.onrender.com/"}
];
export default function Home(){
 const [before,after]=sample.headline.split(" web & ");
 return <>
 <header className="border-b border-white/20"><nav className="wrap flex items-center gap-4 py-5 text-sm" aria-label="Portfolio">
 <a href="#" className="brand">JSB<span>.</span></a><b className="hidden sm:block">{sample.name}</b>
 <a className="ml-auto" href="#work">Work</a><a href="#contact">Contact</a>
 </nav></header>
 <main className="wrap">
 <section className="hero">
 <div><p className="eyebrow">Web &amp; App Developer</p>
 <h1>{before}<br/>web <span>&amp;</span> {after.slice(0,-1)}<span>.</span></h1>
 <p className="max-w-md text-lg leading-relaxed text-[#c8cbc3]">{sample.shortBio}</p>
 <a className="mt-8 inline-block rounded-xs bg-accent px-6 py-4 font-bold text-ink hover:bg-paper" href="#work">View work　↓</a></div>
 <figure><Image priority src={(process.env.REVIEW_EXPORT==="1"?"/foundation":"")+"/profile.jpg"} alt={sample.name} width={1512} height={1512}/>
 <figcaption>{sample.name}</figcaption></figure></section>
 <section id="work" className="border-t border-white/20 py-14">
 <p className="eyebrow">01 / Work</p><h2>Selected work<span>.</span></h2>
 {work.map(p=><a className="grid gap-2 border-t border-white/20 py-6 md:grid-cols-2" key={p.title} href={p.demo}><b>{p.title} ↗</b><span className="text-[#c8cbc3]">{p.summary}</span></a>)}</section>
 <footer id="contact" className="flex gap-6 border-t border-white/20 py-12"><a href={sample.socials[0]}>GitHub ↗</a><a href={sample.socials[1]}>LinkedIn ↗</a></footer>
 </main></>
}
