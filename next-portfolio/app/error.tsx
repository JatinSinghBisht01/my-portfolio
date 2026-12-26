"use client";
export default function Failure({reset}:{reset:()=>void}) {
 return <main className="wrap py-12"><h2>Preview unavailable.</h2><button onClick={reset}>Try again</button></main>
}
