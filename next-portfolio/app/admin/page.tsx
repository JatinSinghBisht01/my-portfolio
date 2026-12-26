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
 support:["Recovery required","Contact the project owner through the verified recovery process. Private access remains locked."],
 owner:["Owner verified","Two-factor verification passed. Content editing is scheduled for Phase 4."]
};
export default async function Studio(){
 const ctx=await session();
 const gate=ctx?await access(ctx.client,ctx.env.id):"closed";
 const [title,description]=copy[gate];
 return <main className="min-h-screen bg-paper text-ink py-12">
 <section className="mx-auto w-[90%] max-w-lg border border-black/10 bg-[#fffefa] p-6 sm:p-12">
 <Link className="brand" href="/">JSB<span>.</span></Link>
 <p className="eyebrow mt-12">Portfolio studio / Owner</p>
 <h2 className="!text-[clamp(32px,6vw,46px)]">{title}<span>.</span></h2>
 <p className="mb-6 text-[#53554e]">{description}</p>
 {gate!=="closed" && <Controls key={gate} gate={gate}/>}
 <Link className="inline-block mt-6" href="/">← Portfolio</Link></section></main>
}
