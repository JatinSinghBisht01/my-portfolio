import {notFound} from "next/navigation";
import {directConfig} from "../../../lib/direct-config";
import Form from "./form";
export const dynamic="force-dynamic";
export default function Direct(){
 const env=directConfig();
 if(!env)notFound();
 return <main className="mx-auto max-w-lg p-8">
 <h1 className="text-3xl">Owner sign-in</h1>
 <p>Private review · Use your existing authenticator.</p>
 <Form url={env.url} publishable={env.key}/>
 </main>
}
