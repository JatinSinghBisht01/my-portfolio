import type {Content} from "./contracts";
export const sections={
 profile:"Profile",experience:"Experience",project:"Projects",skill:"Skills",certificate:"Certifications",education:"Education",resume:"Résumé"
} satisfies Record<keyof Content,string>;
export type Section=keyof typeof sections;
export const fields:Record<Section,string[]>={
 profile:["name","headline","short_bio","bio","location","socials"],
 experience:["company","role","employment_type","location","starts","ends","is_current","achievements","skills"],
 project:["title","summary","problem","contribution","outcome","demo","repo","featured","skills"],
 skill:["name","category","override_icon","proficiency","featured"],
 certificate:["title","issuer","issued","expires","credential","verify"],
 education:["institution","qualification","field","starts","ends","description"],
 resume:["label","version","dated"]
};
export const required:Record<Section,string[]>={
 profile:["name","headline","short_bio","bio"],experience:["company","role","starts"],project:["title","summary"],
 skill:["name","category"],certificate:["title","issuer"],education:["institution","qualification"],resume:["label","version"]
};
export const dates=["starts","ends","issued","expires","dated"];
export const paragraphs=["bio","short_bio","summary","problem","contribution","outcome","description","socials","achievements"];
export const categories=["Languages","Frontend","Backend","Databases","Tools"];
export const icons=["Generic","React","Node.js","PostgreSQL","Python","JavaScript","C++","HTML","CSS","Tailwind CSS","Express.js","MongoDB","MySQL","Spring Boot","Git"];
export type Data=Record<string,string|boolean|string[]>;
export type Row={rollback_until?:string|null;assets?:{id:string;mime:string;bytes:number;alt:string|null;cover:boolean|null;state:string}[];skill_ids?:string[];id:string;kind:Section;updated_at:string;display_order:number;is_visible:boolean;archived_at:string|null;draft_id:string|null;published_id:string|null;data:Data;revision:number};
export const label=(key:string)=>({short_bio:"Short bio",bio:"Full bio",demo:"Demo URL",repo:"Repository URL",verify:"Verification URL",credential:"Credential ID",socials:"Social links · one HTTPS URL per line",achievements:"Achievements · one per line",is_current:"Current role",override_icon:"Icon override",dated:"Version date"} as Record<string,string>)[key]??key[0].toUpperCase()+key.slice(1).replaceAll("_"," ");
export function skillName(value:string){
 const name=value.trim(),alias=({reactjs:"React","react.js":"React",nodejs:"Node.js",reactnative:"React Native",express:"Express.js",tailwind:"Tailwind CSS",js:"JavaScript",node:"Node.js",postgres:"PostgreSQL","react native":"React Native"} as Record<string,string>)[name.toLowerCase()];
 return typeof alias==="string"?alias:icons.find(i=>i.toLowerCase()===name.toLowerCase())??name;
}
export function parse(section:Section,raw:Data){
 if(!Object.hasOwn(fields,section) || !raw || Object.keys(raw).some(f=>!fields[section].includes(f)))throw Error("Unknown field.");
 const data:Data={};
 for(const key of fields[section]){
  if(key==="skills"){
   const ids=raw.skills;
   if(ids===undefined)continue;
   if(!Array.isArray(ids)||ids.length>64||ids.some(id=>typeof id!=="string"||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))throw Error("Select up to 64 available skills.");
   data.skills=[...new Set(ids.map(id=>id.toLowerCase()))];continue;
  }
  const v=raw[key]??"";
  if(["featured","is_current"].includes(key)){data[key]=v===true;continue}
  if(typeof v!=="string")throw Error("Invalid text.");
  const t=v.trim();
  if(!t){if(required[section].includes(key))throw Error(label(key)+" is required.");continue}
  if(t.length>(paragraphs.includes(key)?5500:500))throw Error(label(key)+" is too long.");
  const lines=t.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(["demo","repo","verify","socials"].includes(key)){
   for(const url of key==="socials"?lines:[t]){
    if(!/^https:\/\/[^\s]+$/.test(url)||!URL.canParse(url)||new URL(url).username||new URL(url).password)throw Error(label(key)+" requires HTTPS.");
   }
  }
  if(dates.includes(key)&&(!/^\d{4}-\d\d-\d\d$/.test(t)||!Number.isFinite(Date.parse(t))||new Date(t).toISOString().slice(0,10)!==t))throw Error("Check "+label(key)+".");
  data[key]=["socials","achievements"].includes(key)?lines:t;
 }
 if((data.starts && data.ends && data.starts>data.ends)||(data.issued&&data.expires&&data.issued>data.expires)||(data.is_current&&data.ends))throw Error("Check the date range.");
 if(section==="skill"){
  if(!categories.includes(String(data.category))||(data.override_icon&&!icons.includes(String(data.override_icon))))throw Error("Choose a catalogue value.");
  const name=skillName(String(data.name));
  data.name=name;data.icon=name==="React Native"?"React":icons.includes(name)?name:"Generic";
 }
 return data;
}

const files=["","react","nodejs","postgresql","python","javascript","cplusplus","html5","css3","tailwindcss","express","mongodb","mysql","springboot","git"];
export function iconFile(name:string){
 const file=files[icons.indexOf(name==="React Native"?"React":name)];
 return file?"/skills/"+file+".svg":null;
}
