export type UUID = string;
export type Content = {
 profile: {name:string; headline:string; shortBio:string; bio:string; location?:string; socials:string[]; portrait?:UUID};
 experience: {company:string; role:string; type:string; location:string; start:string; end?:string; current:boolean; achievements:string[]; skills:UUID[]};
 project: {title:string; summary:string; problem?:string; contribution?:string; outcome?:string; demo?:string; repo?:string; featured:boolean; skills:UUID[]; images:{media:UUID; alt:string; order:number; cover:boolean}[]};
 skill: {name:string; category:"Languages"|"Frontend"|"Backend"|"Databases"|"Tools"; icon:string; override?:string; proficiency?:string; featured:boolean};
 certificate: {title:string; issuer:string; issued?:string; expires?:string; credential?:string; verify?:string; evidence?:UUID};
 education: {institution:string; qualification:string; field:string; start:string; end?:string; description:string};
 resume: {label:string; version:string; date:string; pdf:UUID}
};
export type Revision<K extends keyof Content> = Readonly<{id:UUID; kind:K; data:Content[K]; created_at:string}>;
export type Entry<K extends keyof Content> = {
 id:UUID; is_visible:boolean; display_order:number; archived_at:string|null;
 draft: Revision<K>|null; published:Revision<K>|null
};
export function visible<K extends keyof Content>(rows:readonly Entry<K>[]) {
 return rows.filter(r=>r.is_visible && !r.archived_at && r.published)
  .sort((a,b)=>a.display_order-b.display_order || a.id.localeCompare(b.id))
  .map(r=>r.published!.data);
}
export function canonical(name:string) {
 const aliases=new Map([["reactjs","React"],["node","Node.js"],["node.js","Node.js"],["postgres","PostgreSQL"]]);
 return aliases.get(name.trim().toLowerCase()) ?? name.trim();
}
