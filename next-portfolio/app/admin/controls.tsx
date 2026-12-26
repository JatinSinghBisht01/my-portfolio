"use client";
import {useActionState} from "react";
import type {Gate} from "../../lib/access";
import {ownerAction} from "./actions";

export default function Controls({gate}:{gate:Gate}){
 const [result,action,pending]=useActionState(ownerAction,{message:""});
 const button=(intent:string,text:string)=><><input type="hidden" name="intent" value={intent}/><button type="submit" disabled={pending}>{text}</button></>;
 const email=<label>Email<input type="email" name="email" autoComplete="username" required/></label>;
 const otp=<label>One-time code<input name="code" inputMode="numeric" autoComplete="one-time-code" required/></label>;
 return <div className="owner">
 {gate==="login" ? <>
 <form action={action}>{email}<label>Password<input type="password" name="password" autoComplete="current-password" required/></label>{button("login","Sign in →")}</form>
 <details><summary>Forgot password?</summary>
 <form action={action}>{email}{button("request","Send recovery code")}</form>
 <form action={action}>{email}{otp}{button("recover","Verify recovery code")}</form></details></>:
 <>
 {gate==="enroll" && !result.qr && <form action={action}>{button("enroll","Set up authenticator")}</form>}
 {gate==="enroll" && result.qr &&
 // eslint-disable-next-line @next/next/no-img-element -- Private data URI must never reach an optimizer.
 <img src={result.qr} width="210" height="210" alt="Private authenticator setup code"/>}
 {(gate==="challenge" || (gate==="enroll" && result.factor)) &&
 <form action={action}><input type="hidden" name="factor" value={result.factor??""}/>{otp}{button("verify","Verify authenticator")}</form>}
 {gate==="owner" && <details><summary>Set a new password</summary><form action={action}>
 <label>New password · 14+ characters<input type="password" name="password" autoComplete="new-password" minLength={14} required/></label>
 <label>Confirm password<input type="password" name="confirm" autoComplete="new-password" required/></label>
 {button("password","Change password and sign out")}</form></details>}
 <form action={action}>{button("logout","Sign out")}</form></>}
 <p role="status" className="my-4">{pending?"Checking…":result.message}</p></div>
}
