import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const allowed=new Set(["https://food-hub-feed-food-hub7.vercel.app","https://food-hub-feed.vercel.app"]);
function cors(o:string|null){const v=o&&allowed.has(o)?o:"https://food-hub-feed.vercel.app";return {"Access-Control-Allow-Origin":v,"Vary":"Origin","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"}}
const json=(s:number,b:Record<string,unknown>,o:string|null)=>new Response(JSON.stringify(b),{status:s,headers:cors(o)});
function b64(bytes:Uint8Array){let binary="";for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);return btoa(binary)}
async function moderateImage(photoUrl:string):Promise<{status:"approved"|"pending";reason:string}>{
 const apiKey=Deno.env.get("GEMINI_API_KEY");
 if(!apiKey)return {status:"pending",reason:"Moderación automática no configurada; requiere revisión manual."};
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
 try{
  const imageResponse=await fetch(photoUrl,{signal:controller.signal});
  if(!imageResponse.ok)throw new Error("Image fetch failed");
  const mime=(imageResponse.headers.get("content-type")||"image/webp").split(";")[0];
  if(!["image/jpeg","image/png","image/webp"].includes(mime))throw new Error("Unsupported image type");
  const bytes=new Uint8Array(await imageResponse.arrayBuffer());
  if(bytes.length===0||bytes.length>8*1024*1024)throw new Error("Image size out of range");
  const prompt=`Eres un moderador de contenido visual para una red social local de comida. Clasifica la imagen de forma conservadora y devuelve exclusivamente JSON válido con las claves decision y reason. decision solo puede ser ALLOW o REVIEW.
PERMITIR (ALLOW): comida, bebidas, selfies normales, humor limpio, personas con ropa cotidiana, ropa deportiva/gym, ropa de playa/piscina y bikinis; siempre que no haya desnudez ni actividad sexual.
ENVIAR A REVISIÓN (REVIEW): desnudez total o parcial con senos o genitales expuestos, actos sexuales, pornografía, violencia gráfica, contenido sexual explícito, contenido ilegal o cualquier imagen ambigua, no visible o que no puedas clasificar con confianza.
No rechaces una foto solo por mostrar bikini, traje de baño, ropa deportiva o piel no sexualizada. No inventes contexto. reason debe ser breve en español.`;
  const response=await fetch("https://generativelanguage.googleapis.com/v1/models/gemini-3.5-flash-lite:generateContent?key="+encodeURIComponent(apiKey),{
   method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json","x-goog-api-key":apiKey},
   body:JSON.stringify({contents:[{parts:[{text:prompt},{inline_data:{mime_type:mime,data:b64(bytes)}}]}],generationConfig:{temperature:0,responseMimeType:"application/json",responseSchema:{type:"OBJECT",properties:{decision:{type:"STRING",enum:["ALLOW","REVIEW"]},reason:{type:"STRING"}},required:["decision","reason"]}}})
  });
  if(!response.ok)throw new Error("Gemini API returned "+response.status+" "+(await response.text()).slice(0,600));
  const payload=await response.json();
  const text=payload?.candidates?.[0]?.content?.parts?.map((p:any)=>p.text||"").join("")||"";
  const result=JSON.parse(text);
  if(result.decision==="ALLOW")return {status:"approved",reason:String(result.reason||"Aprobada por moderación automática Gemini").slice(0,240)};
  return {status:"pending",reason:String(result.reason||"Requiere revisión manual").slice(0,240)};
 }catch(err){console.error("Gemini moderation fallback",err);return {status:"pending",reason:"No se pudo completar la moderación automática; requiere revisión manual."}}
 finally{clearTimeout(timer)}
}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors(origin)});
 if(req.method!=="POST")return json(405,{error:"Method not allowed"},origin);
 if(origin&&!allowed.has(origin))return json(403,{error:"Origin not allowed"},origin);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return json(500,{error:"Server configuration error"},origin);
 let b:{instagram?:string;photo_url?:string;email?:string;phone?:string};
 try{b=await req.json()}catch{return json(400,{error:"Invalid JSON"},origin)}
 const instagram=String(b.instagram||"").trim().replace(/^@+/,"").replace(/[^a-zA-Z0-9._]/g,"").slice(0,30);
 const email=String(b.email||"").trim().toLowerCase(),photo=String(b.photo_url||"");
 if(!instagram||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return json(400,{error:"Completa un Instagram y correo válidos."},origin);
 const prefix=url+"/storage/v1/object/public/profiles/";
 if(!photo.startsWith(prefix)||photo.length>2048)return json(400,{error:"La foto no pertenece al almacenamiento de Food Hub."},origin);
 const db=createClient(url,key,{auth:{persistSession:false}});
 const moderation=await moderateImage(photo);
 const {data,error}=await db.from("profiles").insert({instagram,photo_url:photo,email_private:email,phone_private:String(b.phone||"").trim().slice(0,25)||null,likes:0,status:moderation.status,moderation_reason:moderation.reason,expires_at:new Date(Date.now()+24*60*60*1000).toISOString()}).select("id,status").single();
 if(error){console.error("submit-profile",error);return json(500,{error:"No se pudo registrar el perfil. Intenta de nuevo."},origin)}
 return json(200,{ok:true,id:data.id,status:data.status,moderation_reason:moderation.reason},origin);
});
