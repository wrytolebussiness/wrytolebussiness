const COOKIE = "wrytole_session";
const SESSION_DAYS = 30;
const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;
const CATEGORIES = ["Products","Businesses","Services","Jobs","Events","Offers","Opportunities","Other"];

const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {
  status, headers: {"content-type":"application/json; charset=utf-8", "cache-control":"no-store", ...headers}
});
const nowISO = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
const cookie = (token, maxAge) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
function readCookie(req, name) {
  const raw=req.headers.get("Cookie")||"";
  const pair=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));
  return pair ? pair.slice(name.length+1) : null;
}
function safeName(s) { return String(s||"upload").replace(/[^\p{L}\p{N}._-]+/gu,"_").slice(0,120) || "upload"; }
function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s||"")) && String(s).length<=254; }
function addCorsHeaders(req, headers={}) {
  const origin=req.headers.get("Origin");
  const url=new URL(req.url);
  if (origin && new URL(origin).host===url.host) headers["access-control-allow-origin"]=origin;
  headers["vary"]="Origin";
  return headers;
}
async function hashPassword(password, saltText) {
  const salt=saltText ? unb64(saltText) : crypto.getRandomValues(new Uint8Array(16));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:310000,hash:"SHA-256"},key,256);
  return `${b64(salt)}.${b64(bits)}`;
}
async function verifyPassword(password, stored) {
  const [salt,expected]=String(stored).split(".");
  if(!salt||!expected) return false;
  const actual=(await hashPassword(password,salt)).split(".")[1];
  if(actual.length!==expected.length) return false;
  let diff=0; for(let i=0;i<actual.length;i++) diff|=actual.charCodeAt(i)^expected.charCodeAt(i);
  return diff===0;
}
async function getUser(req, env) {
  const token=readCookie(req,COOKIE); if(!token) return null;
  const row=await env.DB.prepare(`SELECT u.id,u.full_name,u.email,s.id AS session_id
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.id=? AND s.expires_at>?`).bind(token,nowISO()).first();
  return row||null;
}
async function requireUser(req,env) {
  const user=await getUser(req,env);
  return user || null;
}
function cleanAdvert(a) {
  return {
    title:String(a.title||"").trim().slice(0,120),
    category:String(a.category||""),
    business_name:String(a.business_name||"").trim().slice(0,120),
    location:String(a.location||"").trim().slice(0,120),
    phone:String(a.phone||"").trim().slice(0,40),
    whatsapp:String(a.whatsapp||"").trim().slice(0,40),
    email:String(a.email||"").trim().slice(0,254),
    external_link:String(a.external_link||"").trim().slice(0,1000),
    description:String(a.description||"").trim().slice(0,8000),
    price_ugx:a.price_ugx===""||a.price_ugx==null?null:Number(a.price_ugx)
  };
}
async function createSession(userId,env) {
  const token=id(), expires=new Date(Date.now()+SESSION_DAYS*86400000).toISOString();
  await env.DB.prepare("INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)").bind(token,userId,expires).run();
  return token;
}
async function handleApi(req,env) {
  const url=new URL(req.url), path=url.pathname, method=req.method;
  if(method==="GET" && path==="/api/health") return json({ok:true,service:"Wrytole Business Hub"});
  if(method==="POST" && path==="/api/auth/register") {
    const body=await req.json();
    const name=String(body.full_name||"").trim(), email=String(body.email||"").trim().toLowerCase(), password=String(body.password||"");
    if(name.length<2||name.length>100||!validEmail(email)||password.length<10||password.length>200)
      return json({error:"Enter your name, a valid email and a password of at least 10 characters."},400);
    const exists=await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    if(exists) return json({error:"An account with this email already exists. Please log in."},409);
    const userId=id(), passHash=await hashPassword(password);
    await env.DB.prepare("INSERT INTO users(id,full_name,email,password_hash) VALUES(?,?,?,?)").bind(userId,name,email,passHash).run();
    const token=await createSession(userId,env);
    return json({user:{id:userId,full_name:name,email}},201,{"set-cookie":cookie(token,SESSION_DAYS*86400)});
  }
  if(method==="POST" && path==="/api/auth/login") {
    const body=await req.json(), email=String(body.email||"").trim().toLowerCase(), password=String(body.password||"");
    const cutoff=new Date(Date.now()-15*60*1000).toISOString();
    const attempts=await env.DB.prepare("SELECT COUNT(*) AS n FROM auth_attempts WHERE email=? AND attempted_at>?").bind(email,cutoff).first();
    if((attempts?.n||0)>=10) return json({error:"Too many login attempts. Please wait 15 minutes and try again."},429);
    const user=await env.DB.prepare("SELECT id,full_name,email,password_hash FROM users WHERE email=?").bind(email).first();
    if(!user || !(await verifyPassword(password,user.password_hash))) {
      await env.DB.prepare("INSERT INTO auth_attempts(id,email,attempted_at) VALUES(?,?,?)").bind(id(),email,nowISO()).run();
      return json({error:"Email or password is incorrect."},401);
    }
    await env.DB.prepare("DELETE FROM auth_attempts WHERE email=?").bind(email).run();
    const token=await createSession(user.id,env);
    return json({user:{id:user.id,full_name:user.full_name,email:user.email}},200,{"set-cookie":cookie(token,SESSION_DAYS*86400)});
  }
  if(method==="POST" && path==="/api/auth/logout") {
    const token=readCookie(req,COOKIE); if(token) await env.DB.prepare("DELETE FROM sessions WHERE id=?").bind(token).run();
    return json({ok:true},200,{"set-cookie":cookie("",0)});
  }
  if(method==="GET" && path==="/api/me") {
    const u=await getUser(req,env);
    return json({user:u?{id:u.id,full_name:u.full_name,email:u.email}:null});
  }
  if(method==="GET" && path==="/api/adverts") {
    const q=(url.searchParams.get("q")||"").trim().slice(0,100);
    const cat=url.searchParams.get("category")||"", loc=(url.searchParams.get("location")||"").trim().slice(0,100);
    const limit=Math.min(40,Math.max(1,Number(url.searchParams.get("limit")||24)));
    const cursor=url.searchParams.get("before")||null;
    let sql=`SELECT a.*,u.full_name AS posted_by,
      (SELECT json_group_array(json_object('id',m.id,'key',m.object_key,'type',m.media_type,'content_type',m.content_type,'file_name',m.file_name,'duration_seconds',m.duration_seconds))
       FROM media m WHERE m.advert_id=a.id) AS media_json
      FROM adverts a JOIN users u ON u.id=a.user_id
      WHERE a.status='published' AND a.expires_at>?`;
    const args=[nowISO()];
    if(cat){sql+=" AND a.category=?";args.push(cat);}
    if(loc){sql+=" AND lower(a.location) LIKE ?";args.push("%"+loc.toLowerCase()+"%");}
    if(q){sql+=" AND (lower(a.title) LIKE ? OR lower(a.description) LIKE ? OR lower(a.business_name) LIKE ? OR lower(a.location) LIKE ?)";args.push(...Array(4).fill("%"+q.toLowerCase()+"%"));}
    if(cursor){sql+=" AND a.created_at<?";args.push(cursor);}
    sql+=" ORDER BY a.created_at DESC LIMIT ?";
    args.push(limit);
    const rows=await env.DB.prepare(sql).bind(...args).all();
    return json({items:(rows.results||[]).map(r=>({...r,media:JSON.parse(r.media_json||"[]")})),nextCursor:(rows.results||[]).length===limit?rows.results[rows.results.length-1].created_at:null});
  }
  if(method==="GET" && path==="/api/my-adverts") {
    const user=await requireUser(req,env); if(!user)return json({error:"Sign in required."},401);
    const rows=await env.DB.prepare(`SELECT a.*,
      (SELECT json_group_array(json_object('id',m.id,'key',m.object_key,'type',m.media_type,'content_type',m.content_type,'file_name',m.file_name,'duration_seconds',m.duration_seconds))
       FROM media m WHERE m.advert_id=a.id) AS media_json
      FROM adverts a WHERE a.user_id=? ORDER BY a.created_at DESC`).bind(user.id).all();
    return json({items:(rows.results||[]).map(r=>({...r,media:JSON.parse(r.media_json||"[]")}))});
  }
  if(method==="POST" && path==="/api/uploads") {
    const user=await requireUser(req,env); if(!user)return json({error:"Sign in to upload files."},401);
    const type=req.headers.get("Content-Type")||"application/octet-stream";
    const mediaType=type.startsWith("image/")?"image":type.startsWith("video/")?"video":null;
    if(!mediaType) return json({error:"Only image and video files are accepted."},415);
    const length=Number(req.headers.get("Content-Length")||0);
    if(length>MAX_UPLOAD_BYTES) return json({error:"Each upload must be 30 MB or smaller."},413);
    const filename=safeName(decodeURIComponent(req.headers.get("X-File-Name")||"upload"));
    const duration=Number(req.headers.get("X-Video-Duration")||0);
    if(mediaType==="video" && duration>30.05) return json({error:"Videos must be 30 seconds or shorter."},400);
    const objectId=id(), key=`${user.id}/${mediaType}/${objectId}-${filename}`;
    await env.MEDIA.put(key,req.body,{httpMetadata:{contentType:type},customMetadata:{ownerId:user.id,originalName:filename}});
    const mediaId=id();
    await env.DB.prepare(`INSERT INTO media(id,object_key,user_id,media_type,content_type,file_name,file_size,duration_seconds,created_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).bind(mediaId,key,user.id,mediaType,type,filename,length||0,mediaType==="video"?duration:null,nowISO()).run();
    return json({id:mediaId,key,type:mediaType,url:"/media/"+encodeURIComponent(key)},201);
  }
  if(method==="POST" && path==="/api/adverts") {
    const user=await requireUser(req,env); if(!user)return json({error:"Sign in to publish."},401);
    const body=await req.json(), a=cleanAdvert(body);
    if(a.title.length<3||!CATEGORIES.includes(a.category)||a.business_name.length<1||a.location.length<1||a.description.length<10)
      return json({error:"Complete the required advertisement details."},400);
    if(a.price_ugx!==null&&(!Number.isFinite(a.price_ugx)||a.price_ugx<0))return json({error:"Enter a valid price."},400);
    if(a.external_link && !/^https?:\/\//i.test(a.external_link))return json({error:"Links must begin with https:// or http://."},400);
    const mediaIds=Array.isArray(body.media_ids)?body.media_ids.slice(0,10):[];
    const advertId=id(), created=nowISO(), expires=new Date(Date.now()+365*86400000).toISOString();
    const statements=[env.DB.prepare(`INSERT INTO adverts(id,user_id,title,category,business_name,location,phone,whatsapp,email,external_link,description,price_ugx,status,created_at,updated_at,expires_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?, 'published',?,?,?)`).bind(advertId,user.id,a.title,a.category,a.business_name,a.location,a.phone,a.whatsapp,a.email,a.external_link,a.description,a.price_ugx,created,created,expires)];
    for(const mid of mediaIds) statements.push(env.DB.prepare("UPDATE media SET advert_id=? WHERE id=? AND user_id=? AND advert_id IS NULL").bind(advertId,mid,user.id));
    await env.DB.batch(statements);
    return json({ok:true,id:advertId,created_at:created,expires_at:expires},201);
  }
  const match=path.match(/^\/api\/adverts\/([0-9a-f-]+)$/i);
  if(match && method==="PATCH") {
    const user=await requireUser(req,env); if(!user)return json({error:"Sign in required."},401);
    const ad=await env.DB.prepare("SELECT id FROM adverts WHERE id=? AND user_id=?").bind(match[1],user.id).first();
    if(!ad)return json({error:"Advertisement not found or not yours."},404);
    const body=await req.json(), a=cleanAdvert(body);
    if(a.title.length<3||!CATEGORIES.includes(a.category)||!a.business_name||!a.location||a.description.length<10)
      return json({error:"Complete the required advertisement details."},400);
    if(a.price_ugx!==null&&(!Number.isFinite(a.price_ugx)||a.price_ugx<0))return json({error:"Enter a valid price."},400);
    if(a.external_link && !/^https?:\/\//i.test(a.external_link))return json({error:"Links must begin with https:// or http://."},400);
    const keepIds=Array.isArray(body.media_ids)?body.media_ids.slice(0,10):[];
    const oldMedia=await env.DB.prepare("SELECT id,object_key FROM media WHERE advert_id=?").bind(match[1]).all();
    for(const old of oldMedia.results||[]) {
      if(!keepIds.includes(old.id)) {
        await env.MEDIA.delete(old.object_key);
        await env.DB.prepare("DELETE FROM media WHERE id=?").bind(old.id).run();
      }
    }
    await env.DB.prepare(`UPDATE adverts SET title=?,category=?,business_name=?,location=?,phone=?,whatsapp=?,email=?,external_link=?,description=?,price_ugx=?,updated_at=?
      WHERE id=? AND user_id=?`).bind(a.title,a.category,a.business_name,a.location,a.phone,a.whatsapp,a.email,a.external_link,a.description,a.price_ugx,nowISO(),match[1],user.id).run();
    for(const mid of keepIds) await env.DB.prepare("UPDATE media SET advert_id=? WHERE id=? AND user_id=? AND (advert_id=? OR advert_id IS NULL)").bind(match[1],mid,user.id,match[1]).run();
    return json({ok:true});
  }
  if(match && method==="DELETE") {
    const user=await requireUser(req,env); if(!user)return json({error:"Sign in required."},401);
    const ad=await env.DB.prepare("SELECT id FROM adverts WHERE id=? AND user_id=?").bind(match[1],user.id).first();
    if(!ad)return json({error:"Advertisement not found or not yours."},404);
    const files=await env.DB.prepare("SELECT object_key FROM media WHERE advert_id=?").bind(match[1]).all();
    for(const f of files.results||[]) await env.MEDIA.delete(f.object_key);
    await env.DB.prepare("DELETE FROM adverts WHERE id=? AND user_id=?").bind(match[1],user.id).run();
    return json({ok:true});
  }
  return json({error:"Not found."},404);
}
async function serveMedia(req,env) {
  const key=decodeURIComponent(new URL(req.url).pathname.slice("/media/".length));
  if(!key || key.includes("..")) return new Response("Not found",{status:404});
  const object=await env.MEDIA.get(key); if(!object)return new Response("Not found",{status:404});
  const linked=await env.DB.prepare(`SELECT m.id FROM media m JOIN adverts a ON a.id=m.advert_id
    WHERE m.object_key=? AND a.status='published' AND a.expires_at>?`).bind(key,nowISO()).first();
  let allowed=!!linked;
  if(!allowed) {
    const user=await getUser(req,env);
    allowed=!!user && object.customMetadata?.ownerId===user.id;
  }
  if(!allowed)return new Response("Not found",{status:404});
  const headers=new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag",object.httpEtag);
  headers.set("cache-control",linked?"public, max-age=86400, s-maxage=604800":"private, no-store");
  headers.set("x-content-type-options","nosniff");
  if((headers.get("content-type")||"").includes("svg")) headers.set("content-security-policy","sandbox; default-src 'none'; style-src 'unsafe-inline'");
  if(req.method==="HEAD")return new Response(null,{headers});
  return new Response(object.body,{headers});
}
export default {
  async scheduled(controller,env,ctx) {
    const expired=await env.DB.prepare("SELECT id FROM adverts WHERE expires_at<=?").bind(nowISO()).all();
    for(const ad of expired.results||[]) {
      const files=await env.DB.prepare("SELECT object_key FROM media WHERE advert_id=?").bind(ad.id).all();
      for(const file of files.results||[]) await env.MEDIA.delete(file.object_key);
      await env.DB.prepare("DELETE FROM adverts WHERE id=?").bind(ad.id).run();
    }
    const orphaned=await env.DB.prepare("SELECT id,object_key FROM media WHERE advert_id IS NULL AND created_at<?").bind(new Date(Date.now()-7*86400000).toISOString()).all();
    for(const file of orphaned.results||[]) {
      await env.MEDIA.delete(file.object_key);
      await env.DB.prepare("DELETE FROM media WHERE id=?").bind(file.id).run();
    }
  },
  async fetch(req,env,ctx) {
    const url=new URL(req.url);
    if(req.method==="OPTIONS") return new Response(null,{status:204,headers:addCorsHeaders(req,{"access-control-allow-methods":"GET,POST,DELETE,OPTIONS","access-control-allow-headers":"Content-Type,X-File-Name,X-Video-Duration","access-control-max-age":"86400"})});
    try {
      if(url.pathname.startsWith("/api/")) {
        const res=await handleApi(req,env);
        const h=new Headers(res.headers); for(const [k,v] of Object.entries(addCorsHeaders(req)))h.set(k,v);
        return new Response(res.body,{status:res.status,headers:h});
      }
      if(url.pathname.startsWith("/media/"))return await serveMedia(req,env);
      return env.ASSETS.fetch(req);
    } catch(err) {
      console.error("Wrytole Worker error",err);
      return json({error:"The server could not complete that request. Please try again."},500);
    }
  }
};
