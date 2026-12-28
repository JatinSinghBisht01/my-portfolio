// The server always decodes and validates the submitted bytes independently.
export async function compress(file:File,slot:string):Promise<Blob>{
 if(file.type==="application/pdf"||file.size<=500000||typeof createImageBitmap!=="function")return file;
 const b=new Uint8Array(await file.arrayBuffer());
 const signature=Array.from(b.slice(0,8),v=>v.toString(16).padStart(2,"0")).join("");
 const text=new TextDecoder("latin1").decode(b);
 if((file.type==="image/jpeg"&&!signature.startsWith("ffd8ff"))||
    (file.type==="image/png"&&(!signature.startsWith("89504e470d0a1a0a")||text.includes("acTL")))||
    (file.type==="image/webp"&&(!text.startsWith("RIFF")||text.slice(8,12)!=="WEBP"||text.includes("ANIM"))))return file;
 const img=await createImageBitmap(file);
 try{
  const {width:w,height:h}=img;
  if(w*h>24000000||Math.max(w,h)>8192)throw Error();
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,(slot==="portrait"?1200:2048)/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext("2d");
  if(!ctx)return file;
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let best:Blob=file;
  for(const quality of [.9,.8,.7]){
   const encoded=await new Promise<Blob|null>(done=>canvas.toBlob(done,"image/webp",quality));
   if(encoded?.type==="image/webp"&&encoded.size<best.size)best=encoded;
   if(best.size<=500000)break;
  }
  return best;
 }finally{img.close()}
}
