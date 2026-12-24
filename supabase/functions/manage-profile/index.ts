import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const allowedOrigins=new Set(["https://food-hub-feed-food-hub7.vercel.app","https://food-hub-feed.vercel.app"]);
function cors(origin:string|null){const safe=origin&&allowedOrigins.has(origin)?origin:"https://food-hub-feed.vercel.app";return {"Access-Control-Allow-Origin":safe,"Vary":"Origin","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"}}
const json=(s:number,b:Record<string,unknown>,o:string|null)=>new Response(JSON.stringify(b),{status:s,headers:cors(o)});
async function sha256(v:string){const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,"0")).join("")}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");if(req.method==="OPTIONS")return new Response("ok",{headers:cors(origin)});if(req.method!=="POST")return json(405,{error:"Method not allowed"},origin);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return json(500,{error:"Server configuration error"},origin);
 let body:{token?:string;action?:string;instagram?:string};try{body=await req.json()}catch{return json(400,{error:"Invalid JSON"},origin)}
 const token=String(body.token||"");if(!/^[a-f0-9]{64}$/.test(token))return json(400,{error:"Enlace inválido o caducado"},origin);
 const db=createClient(url,key,{auth:{persistSession:false}}),hash=await sha256(token);
 const {data:t}=await db.from("manage_tokens").select("id,profile_id,expires_at,used_at").eq("token_hash",hash).maybeSingle();
 if(!t||t.used_at||new Date(t.expires_at).getTime()<=Date.now())return json(410,{error:"El enlace expiró o ya fue utilizado. Solicita uno nuevo."},origin);
 const {data:used,error:useErr}=await db.from("manage_tokens").update({used_at:new Date().toISOString()}).eq("id",t.id).is("used_at",null).select("id").maybeSingle();
 if(useErr||!used)return json(410,{error:"El enlace ya fue utilizado. Solicita uno nuevo."},origin);
 if(body.action==="update"){
  const ig=String(body.instagram||"").trim().replace(/^@+/,"").replace(/[^a-zA-Z0-9._]/g,"").slice(0,30);if(!ig)return json(400,{error:"Usuario de Instagram no válido"},origin);
  const {data:row,error}=await db.from("profiles").update({instagram:ig}).eq("id",t.profile_id).eq("status","approved").select("id").maybeSingle();
  if(error||!row)return json(500,{error:"No se pudo actualizar el perfil"},origin);
  return json(200,{message:"Perfil actualizado"},origin);
 }
 if(body.action==="delete"){
  const {data:p,error:readErr}=await db.from("profiles").select("id,photo_url").eq("id",t.profile_id).maybeSingle();if(readErr||!p)return json(404,{error:"Perfil no encontrado"},origin);
  try{const u=new URL(p.photo_url);const marker="/storage/v1/object/public/profiles/";const i=u.pathname.indexOf(marker);if(i>=0){const path=decodeURIComponent(u.pathname.slice(i+marker.length));if(path&&!path.includes(".."))await db.storage.from("profiles").remove([path])}}catch(_){}
  const {error}=await db.from("profiles").delete().eq("id",t.profile_id);if(error)return json(500,{error:"No se pudo eliminar el perfil"},origin);
  return json(200,{message:"Perfil eliminado"},origin);
 }
 return json(400,{error:"Acción no válida"},origin);
});