"use client";
import {useActionState} from "react";
import {finalAction} from "./final-action";
export default function FinalPanel(){
 const [result,action,pending]=useActionState(finalAction,"");
 return <section className="my-5 border-y border-black/20 py-4">
 <h2 className="!text-xl">Phase 5 · One temporary project</h2>
 <p>Install the one-time helper first. Only synthetic images will briefly be public. Keep this tab open and avoid other edits until cleanup finishes.</p>
 <form action={action}><button className="my-3 bg-black text-white px-4 py-3" disabled={pending}>
 {pending?"Checking files and cleaning up…":"Run final file lifecycle check"}</button></form>
 <p role="status" className="whitespace-pre-line">{result}</p></section>
}
