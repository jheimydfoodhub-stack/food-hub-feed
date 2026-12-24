import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const allowedOrigins=new Set(["https://food-hub-feed-food-hub7.vercel.app","https://food-hub-feed.vercel.app"]);
function headers(origin:string|null){const safe=origin&&allowedOrigins.has(origin)?origin:"https://food-hub-feed.vercel.app";return {"Access-Control-Allow-Origin":safe,"Vary":"Origin","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"}}
const json=(status:number,body:Record<string,unknown>,origin:string|null)=>new Response(JSON.stringify(body),{status,headers:headers(origin)});
async function sha256(v:string){const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,"0")).join("")}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");if(req.method==="OPTIONS")return new Response("ok",{headers:headers(origin)});if(req.method!=="POST")return json(405,{error:"Method not allowed"},origin);
 if(origin&&!allowedOrigins.has(origin))return json(403,{error:"Origin not allowed"},origin);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),resend=Deno.env.get("RESEND_API_KEY"),from=Deno.env.get("RESEND_FROM_EMAIL");
 if(!url||!key)return json(500,{error:"Server configuration error"},origin);
 let body:{email?:string;redirect_url?:string};try{body=await req.json()}catch{return json(400,{error:"Invalid JSON"},origin)}
 const email=String(body.email||"").trim().toLowerCase();let redirect:URL;
 try{redirect=new URL(String(body.redirect_url||"https://food-hub-feed.vercel.app"))}catch{return json(400,{error:"Invalid redirect URL"},origin)}
 if(!allowedOrigins.has(redirect.origin)||redirect.protocol!=="https:")return json(400,{error:"Invalid redirect URL"},origin);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return json(400,{error:"Correo no válido"},origin);
 const db=createClient(url,key,{auth:{persistSession:false}});
 const emailHash=await sha256(email);
 const {data:allowed,error:limitError}=await db.rpc("consume_manage_link_rate_limit",{p_email_hash:emailHash});
 if(limitError){console.error("rate limit",limitError);return json(503,{error:"El servicio de gestión no está disponible temporalmente."},origin)}
 if(!allowed)return json(429,{error:"Has alcanzado el límite de 3 solicitudes cada 15 minutos. Intenta más tarde."},origin);
 if(!resend||!from)return json(503,{error:"El envío de correo aún no está configurado. Añade RESEND_API_KEY y RESEND_FROM_EMAIL en Supabase."},origin);
 const {data:profiles}=await db.from("profiles").select("id").eq("email_private",email).eq("status","approved").limit(2);
 if(!profiles?.length||profiles.length>1)return json(200,{message:"Si el correo está registrado, recibirás un enlace temporal."},origin);
 const bytes=crypto.getRandomValues(new Uint8Array(32)),token=[...bytes].map(b=>b.toString(16).padStart(2,"0")).join("");
 const expires=new Date(Date.now()+20*60*1000).toISOString();
 const {data:saved,error}=await db.from("manage_tokens").insert({profile_id:profiles[0].id,token_hash:await sha256(token),expires_at:expires}).select("id").single();
 if(error||!saved)return json(500,{error:"No se pudo crear el enlace"},origin);
 redirect.searchParams.set("manage_token",token);
 const mail=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":`Bearer ${resend}`,"Content-Type":"application/json"},body:JSON.stringify({from,to:[email],subject:"Tu enlace seguro de Food Hub Feed",html:`<div style="font-family:Arial,sans-serif;line-height:1.6;color:#222"><h2>Gestiona tu foto de Food Hub Feed</h2><p>Este enlace permite editar o borrar tu perfil. Caduca en 20 minutos y solo puede utilizarse una vez.</p><p><a href="${redirect.toString()}" style="background:#ff7a1a;color:white;padding:12px 18px;border-radius:8px;text-decoration:none">Gestionar mi foto</a></p><p>Si no lo solicitaste, ignora este mensaje.</p></div>`})});
 if(!mail.ok){await db.from("manage_tokens").delete().eq("id",saved.id);return json(502,{error:"No se pudo enviar el correo. Revisa Resend."},origin)}
 return json(200,{message:"Si el correo está registrado, recibirás un enlace temporal."},origin);
});