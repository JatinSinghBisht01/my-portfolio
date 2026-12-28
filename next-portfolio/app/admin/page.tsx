import FinalPanel from "./final-panel";
import Editor from "./editor";
import Link from "next/link";
import {session} from "../../lib/server";
import {access} from "../../lib/access";
import Controls from "./controls";

export const dynamic="force-dynamic";
const copy={
 rpc:["Owner check unavailable","Sign out, then retry. [AUTH-RPC]"],
 factor:["MFA check unavailable","Sign out, then retry. [AUTH-READY]"],
 jwt:["Session expired","Sign out and retry. [AUTH-USER]"],
 closed:["Access closed","Unconfigured or invalid Cloud settings. No sign-in or private data is available."],
 login:["Owner sign-in","Use your portfolio account and authenticator."],
 denied:["Access denied","This session cannot open the studio. Sign out or check the owner configuration. [AUTH-OWNER]"],
 enroll:["Secure your account","Complete first-time enrollment privately. Keep the setup code out of screenshots."],
 challenge:["Verify your identity","Enter the current code from your authenticator."],
 support:["Access locked","The existing authenticator is required. Contact the project owner."],
 owner:["Owner verified","Two-factor verification passed."]
};
export default async function Studio(){
 const ctx=await session();
 const gate=ctx?await access(ctx.client,ctx.env.id):"closed";
 const [title,description]=copy[gate];
 if(gate==="owner")return <main className="bg-paper text-ink min-h-screen py-8">
 <div className="mx-auto w-[92%] max-w-7xl">
 <div className="flex items-center justify-between gap-4"><div><Link className="brand" href="/">JSB<span>.</span> Studio</Link><p>Owner verified</p></div>
 <Controls gate={gate}/></div>
 {!process.env.VERCEL && process.env.PORT==="3001" && <FinalPanel/>}
 <Editor/>
 </div></main>;
 return <main className="min-h-screen bg-paper text-ink py-12">
 <section className="mx-auto w-[90%] max-w-lg border border-black/10 bg-[#fffefa] p-6 sm:p-12">
 <Link className="brand" href="/">JSB<span>.</span></Link>
 <p className="eyebrow mt-12">Portfolio studio / Owner</p>
 <h2 className="!text-[clamp(32px,6vw,46px)]">{title}<span>.</span></h2>
 <p className="mb-6 text-[#53554e]">{description}</p>
 {gate!=="closed" && <Controls key={gate} gate={gate}/>}
 <Link className="inline-block mt-6" href="/">← Portfolio</Link></section></main>
}
