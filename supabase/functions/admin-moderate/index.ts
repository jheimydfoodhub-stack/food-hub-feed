import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const allowed = new Set(["https://food-hub-feed.vercel.app","https://food-hub-feed-food-hub7.vercel.app"]);
function cors(origin: string | null) {
  const safe = origin && allowed.has(origin) ? origin : "https://food-hub-feed.vercel.app";
  return {"Access-Control-Allow-Origin":safe,"Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
}
const json=(status:number,body:Record<string,unknown>,origin:string|null)=>new Response(JSON.stringify(body),{status,headers:cors(origin)});
Deno.serve(async req=>{
  const origin=req.headers.get("origin");
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors(origin)});
  if(req.method!=="POST") return json(405,{error:"Method not allowed"},origin);
  if(origin && !allowed.has(origin)) return json(403,{error:"Origin not allowed"},origin);
  const url=Deno.env.get("SUPABASE_URL");
  const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey=Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if(!url || !serviceKey || !publicKey) return json(500,{error:"Server configuration error"},origin);
  const authHeader=req.headers.get("authorization")||"";
  const match=authHeader.match(/^Bearer\s+(.+)$/i);
  if(!match) return json(401,{error:"Authorization required"},origin);
  const authClient=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:userData,error:userError}=await authClient.auth.getUser(match[1]);
  if(userError || !userData.user) return json(401,{error:"Session invalid or expired"},origin);
  const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:admin,error:adminError}=await db.from("admin_users").select("user_id").eq("user_id",userData.user.id).maybeSingle();
  if(adminError || !admin) return json(403,{error:"This account is not an authorized administrator"},origin);
  let body:{action?:string;id?:string};
  try{body=await req.json()}catch{return json(400,{error:"Invalid JSON"},origin)}
  if(body.action==="list"){
    const {data,error}=await db.from("profiles").select("id,instagram,photo_url,created_at,moderation_reason").eq("status","pending").order("created_at",{ascending:true}).limit(100);
    if(error){console.error("admin-moderate list",error);return json(500,{error:"Could not load pending profiles"},origin)}
    return json(200,{ok:true,items:data||[]},origin);
  }
  if(body.action!=="approve" && body.action!=="reject") return json(400,{error:"Invalid action"},origin);
  const id=String(body.id||"");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return json(400,{error:"Invalid profile id"},origin);
  const status=body.action==="approve"?"approved":"rejected";
  const reason=body.action==="approve"?"Aprobada por administrador":"Rechazada por administrador";
  const {data,error}=await db.from("profiles").update({status,moderation_reason:reason}).eq("id",id).eq("status","pending").select("id,status").maybeSingle();
  if(error){console.error("admin-moderate update",error);return json(500,{error:"Could not update profile"},origin)}
  if(!data) return json(409,{error:"The profile is no longer pending or does not exist"},origin);
  return json(200,{ok:true,id:data.id,status:data.status},origin);
});