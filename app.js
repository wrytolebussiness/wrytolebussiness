(() => {
const $=id=>document.getElementById(id);
let user=null, authMode="login", adverts=[], nextCursor=null, loading=false, filters={};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=n=>n==null||n===""?"Contact for price":"UGX "+Number(n).toLocaleString("en-UG");
const toast=m=>{$("toast").textContent=m;$("toast").classList.add("show");setTimeout(()=>$("toast").classList.remove("show"),3000)};
const modal=id=>$(id).classList.remove("hidden");
const closeModals=()=>document.querySelectorAll(".modal-backdrop").forEach(x=>x.classList.add("hidden"));
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",closeModals));
document.querySelectorAll(".modal-backdrop").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)closeModals()}));
$("year").textContent=new Date().getFullYear();
async function api(path,opts={}) {
 const res=await fetch(path,{credentials:"same-origin",...opts,headers:{...(opts.body instanceof FormData?{}:{"Content-Type":"application/json"}),...(opts.headers||{})}});
 const data=await res.json().catch(()=>({error:"Unexpected server response"}));
 if(!res.ok)throw new Error(data.error||"Request failed");
 return data;
}
function setAuthMode(mode){
 authMode=mode;
 document.querySelectorAll("[data-auth]").forEach(b=>b.classList.toggle("active",b.dataset.auth===mode));
 $("authTitle").textContent=mode==="login"?"Welcome back":"Create your free account";
 $("authSubtitle").textContent=mode==="login"?"Sign in to manage your posts.":"Join free to publish and manage your posts.";
 $("nameWrap").classList.toggle("hidden",mode==="login");
 $("authName").required=mode==="register";
 $("authPassword").autocomplete=mode==="login"?"current-password":"new-password";
 $("authSubmit").textContent=mode==="login"?"Log in":"Create account";
 $("authMessage").textContent="";
}
document.querySelectorAll("[data-auth]").forEach(b=>b.addEventListener("click",()=>setAuthMode(b.dataset.auth)));
function openAuth(mode="login"){setAuthMode(mode);modal("authModal")}
function openPost(){if(!user){openAuth("register");toast("Create a free account to publish.");return} $("postForm").reset();$("uploadPreview").innerHTML="";$("postMessage").textContent="";modal("postModal")}
["headerPost","heroPost","dockPost"].forEach(id=>$(id).addEventListener("click",openPost));
$("accountBtn").addEventListener("click",()=>user?signOut():openAuth("login"));
$("dockAccount").addEventListener("click",()=>user?openMyPosts():openAuth("login"));
async function signOut(){try{await api("/api/auth/logout",{method:"POST",body:"{}"});user=null;updateAccount();toast("You have signed out.");}catch(e){toast(e.message)}}
function updateAccount(){$("accountBtn").textContent=user?"Log out":"Log in";$("dockAccount").querySelector("small").textContent=user?"My posts":"Account";$("accountBtn").onclick=()=>user?signOut():openAuth("login")}
$("authForm").addEventListener("submit",async e=>{
 e.preventDefault();$("authSubmit").disabled=true;$("authMessage").textContent="Please wait…";
 try{
 const body={email:$("authEmail").value.trim(),password:$("authPassword").value};
 if(authMode==="register")body.full_name=$("authName").value.trim();
 const result=await api(authMode==="register"?"/api/auth/register":"/api/auth/login",{method:"POST",body:JSON.stringify(body)});
 user=result.user;updateAccount();closeModals();toast("You are signed in."); 
 }catch(err){$("authMessage").textContent=err.message}
 finally{$("authSubmit").disabled=false}
});
async function init(){
 try{const me=await api("/api/me");user=me.user;updateAccount();await loadAdverts(true)}
 catch(e){$("listingGrid").innerHTML='<div class="empty-state">Could not connect. Refresh the page and try again.</div>'}
}
function skeletons(){return Array.from({length:8},()=>'<div class="skeleton-card"><div class="skeleton skeleton-image"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line short"></div><div class="skeleton skeleton-line"></div></div>').join("")}
async function loadAdverts(reset=false){
 if(loading)return;loading=true;
 if(reset){nextCursor=null;adverts=[];$("listingGrid").innerHTML=skeletons()}
 try{
 const p=new URLSearchParams({limit:"24"});
 if(filters.q)p.set("q",filters.q);if(filters.category)p.set("category",filters.category);if(filters.location)p.set("location",filters.location);if(nextCursor)p.set("before",nextCursor);
 const data=await api("/api/adverts?"+p.toString());
 adverts=reset?data.items:[...adverts,...data.items];nextCursor=data.nextCursor;render();
 $("loadMoreBtn").classList.toggle("hidden",!nextCursor);
 }catch(e){$("listingGrid").innerHTML='<div class="empty-state">Unable to load posts. '+esc(e.message)+'</div>'}
 finally{loading=false}
}
function ago(date){const sec=Math.max(0,Math.floor((Date.now()-new Date(date).getTime())/1000));if(sec<60)return "Just now";if(sec<3600)return Math.floor(sec/60)+"m ago";if(sec<86400)return Math.floor(sec/3600)+"h ago";if(sec<30*86400)return Math.floor(sec/86400)+"d ago";return Math.floor(sec/(30*86400))+"mo ago"}
function left(date){const ms=new Date(date).getTime()-Date.now();if(ms<=0)return "Expired";const d=Math.ceil(ms/86400000);if(d<30)return d+" days left";const m=Math.floor(d/30);return m+" months left"}
function mediaMarkup(m,detail=false){
 const url="/media/"+encodeURIComponent(m.key);
 return m.type==="video"?`<video ${detail?"controls":""} muted playsinline preload="metadata" src="${url}"></video>`:`<img loading="lazy" src="${url}" alt="Advertisement media">`;
}
function render(){
 $("listingGrid").innerHTML=adverts.map(a=>{
 const first=a.media?.[0], media=first?mediaMarkup(first):'<div class="image-placeholder"></div>';
 return `<article class="listing-card"><div class="card-media" data-detail="${esc(a.id)}">${media}${a.media?.length>1?`<span class="media-count">＋${a.media.length-1} more</span>`:""}</div><div class="card-body"><div class="card-topline"><span>${esc(a.location||"Uganda")}</span><span class="category-tag">${esc(a.category)}</span></div><a href="#" class="card-title" data-detail="${esc(a.id)}">${esc(a.title)}</a><p class="card-description">${esc((a.description||"").slice(0,110))}${a.description?.length>110?"…":""}</p><div class="card-footer"><b class="card-price">${money(a.price_ugx)}</b><div class="poster"><span class="avatar">${esc((a.posted_by||"U").trim().slice(0,1).toUpperCase())}</span><span>${esc(a.posted_by||a.business_name)}</span></div></div><div class="time-line"><span>Posted ${ago(a.created_at)} · ${new Date(a.created_at).toLocaleString()}</span><span>${left(a.expires_at)}</span></div>${a.external_link?`<a class="card-link" href="${esc(a.external_link)}" target="_blank" rel="noopener noreferrer">Open link ↗</a>`:""}</div></article>`
 }).join("");
 $("emptyState").classList.toggle("hidden",adverts.length!==0);
 document.querySelectorAll("[data-detail]").forEach(el=>el.addEventListener("click",e=>{e.preventDefault();showDetail(el.dataset.detail)}));
}
function showDetail(id){
 const a=adverts.find(x=>x.id===id);if(!a)return;
 const media=(a.media||[]).map(m=>mediaMarkup(m,true)).join("");
 const phone=(a.phone||"").replace(/[^\d+]/g,""),wa=(a.whatsapp||a.phone||"").replace(/\D/g,"");
 $("detailContent").innerHTML=`<span class="eyebrow">${esc(a.category)}</span><h2 id="detailTitle">${esc(a.title)}</h2><div class="detail-gallery">${media}</div><h3>${money(a.price_ugx)}</h3><p>${esc(a.description).replace(/\n/g,"<br>")}</p><div class="detail-facts"><p><b>Posted by</b><span>${esc(a.posted_by||a.business_name)}</span></p><p><b>Business</b><span>${esc(a.business_name)}</span></p><p><b>Location</b><span>${esc(a.location)}</span></p><p><b>Posted</b><span>${new Date(a.created_at).toLocaleString()} (${ago(a.created_at)})</span></p><p><b>Expires</b><span>${new Date(a.expires_at).toLocaleDateString()} · ${left(a.expires_at)}</span></p></div><div class="detail-actions">${phone?`<a class="btn btn-primary" href="tel:${esc(phone)}">Call</a>`:""}${wa?`<a class="btn btn-soft" target="_blank" rel="noopener" href="https://wa.me/${esc(wa)}">WhatsApp</a>`:""}${a.email?`<a class="btn btn-outline" href="mailto:${esc(a.email)}">Email</a>`:""}${a.external_link?`<a class="btn btn-outline" target="_blank" rel="noopener" href="${esc(a.external_link)}">Open link ↗</a>`:""}</div>${user&&user.id===a.user_id?`<div class="owner-actions"><button class="btn btn-outline" id="deleteOwn">Delete my post</button></div>`:""}`;
 modal("detailModal");
 if(user&&user.id===a.user_id)$("deleteOwn").onclick=()=>deletePost(a.id);
}
async function openMyPosts(){
 if(!user){openAuth("login");return}
 try{
  const data=await api("/api/my-adverts");
  $("detailContent").innerHTML=`<span class="eyebrow">YOUR ACCOUNT</span><h2 id="detailTitle">My posts</h2>${data.items.length?data.items.map(a=>`<div class="my-post-row"><div><b>${esc(a.title)}</b><small>${esc(a.category)} · ${left(a.expires_at)}</small></div><div class="my-post-actions"><button class="btn btn-soft" data-edit-post="${esc(a.id)}">Edit</button><button class="btn btn-outline" data-delete-post="${esc(a.id)}">Delete</button></div></div>`).join(""):'<p class="muted">You have not published any posts yet.</p>'}`;
  modal("detailModal");
  document.querySelectorAll("[data-edit-post]").forEach(b=>b.onclick=()=>startEdit(data.items.find(a=>a.id===b.dataset.editPost)));
  document.querySelectorAll("[data-delete-post]").forEach(b=>b.onclick=()=>deletePost(b.dataset.deletePost));
 }catch(e){toast(e.message)}
}
function startEdit(a){
 if(!a)return;
 $("postForm").dataset.editId=a.id;
 $("postForm").dataset.keepMediaIds=JSON.stringify((a.media||[]).map(m=>m.id).filter(Boolean));
 $("adTitle").value=a.title;$("adCategory").value=a.category;$("adPrice").value=a.price_ugx??"";
 $("adBusiness").value=a.business_name;$("adLocation").value=a.location;$("adPhone").value=a.phone||"";
 $("adWhatsapp").value=a.whatsapp||"";$("adEmail").value=a.email||"";$("adLink").value=a.external_link||"";
 $("adDescription").value=a.description;$("postTitle").textContent="Edit your post";
 $("publishBtn").textContent="Save changes";
 $("uploadPreview").innerHTML=(a.media||[]).map(m=>`<span class="upload-chip">Existing ${esc(m.type)}: ${esc(m.file_name)}</span>`).join("");
 $("postMessage").textContent="Existing media will be kept. Add new files if needed.";
 closeModals();modal("postModal");
}
async function deletePost(id){
 if(!confirm("Permanently delete this post and its uploaded media?"))return;
 try{await api("/api/adverts/"+id,{method:"DELETE",body:"{}"});closeModals();toast("Post deleted.");await loadAdverts(true)}catch(e){toast(e.message)}
}
$("adFiles").addEventListener("change",async()=>{
 $("uploadPreview").innerHTML="";const files=[...$("adFiles").files];
 if(files.length>10){$("postMessage").textContent="Choose up to 10 files.";return}
 for(const f of files){
  if(!(f.type.startsWith("image/")||f.type.startsWith("video/"))){$("postMessage").textContent="Only image and video files are allowed.";return}
  if(f.size>30*1024*1024){$("postMessage").textContent="Each file must be 30 MB or smaller.";return}
  if(f.type.startsWith("video/")){
   const duration=await new Promise(resolve=>{const v=document.createElement("video");v.preload="metadata";v.onloadedmetadata=()=>{URL.revokeObjectURL(v.src);resolve(v.duration)};v.onerror=()=>resolve(Infinity);v.src=URL.createObjectURL(f)});
   if(duration>30.05){$("postMessage").textContent=`${f.name} is longer than 30 seconds.`;return}
  }
  const chip=document.createElement("span");chip.className="upload-chip";chip.textContent=(f.type.startsWith("video/")?"▶ ":"▧ ")+f.name;$("uploadPreview").append(chip)
 }
 $("postMessage").textContent="";
});
$("postForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!user){openAuth("login");return}
 const btn=$("publishBtn"),files=[...$("adFiles").files];btn.disabled=true;$("postMessage").textContent="Preparing your post…";
 try{
  const editId=$("postForm").dataset.editId||null;
  if(files.length>10)throw new Error("Choose up to 10 files per post.");
  const mediaIds=editId?JSON.parse($("postForm").dataset.keepMediaIds||"[]"):[];
  for(let i=0;i<files.length;i++){
   const f=files[i];btn.textContent=`Uploading ${i+1} of ${files.length}…`;
   let duration=0;
   if(f.type.startsWith("video/"))duration=await new Promise(resolve=>{const v=document.createElement("video");v.preload="metadata";v.onloadedmetadata=()=>{URL.revokeObjectURL(v.src);resolve(v.duration)};v.onerror=()=>resolve(0);v.src=URL.createObjectURL(f)});
   if(f.type.startsWith("video/")&&duration>30.05)throw new Error("Videos must be 30 seconds or shorter.");
   const uploaded=await fetch("/api/uploads",{method:"POST",credentials:"same-origin",headers:{"Content-Type":f.type,"X-File-Name":encodeURIComponent(f.name),"X-Video-Duration":String(duration)},body:f});
   const data=await uploaded.json();if(!uploaded.ok)throw new Error(data.error||"Upload failed");mediaIds.push(data.id);
  }
  btn.textContent="Publishing…";
  const body={title:$("adTitle").value.trim(),category:$("adCategory").value,price_ugx:$("adPrice").value,business_name:$("adBusiness").value.trim(),location:$("adLocation").value.trim(),phone:$("adPhone").value.trim(),whatsapp:$("adWhatsapp").value.trim(),email:$("adEmail").value.trim(),external_link:$("adLink").value.trim(),description:$("adDescription").value.trim(),media_ids:mediaIds};
  if(editId){
   await api("/api/adverts/"+editId,{method:"PATCH",body:JSON.stringify(body)});
   delete $("postForm").dataset.editId;delete $("postForm").dataset.keepMediaIds;
   $("postTitle").textContent="Create a post";
   closeModals();toast("Your post has been updated.");
  }else{
   await api("/api/adverts",{method:"POST",body:JSON.stringify(body)});
   closeModals();toast("Your post is now published.");
  }
  await loadAdverts(true);
 }catch(err){$("postMessage").textContent=err.message}
 finally{btn.disabled=false;btn.textContent="Publish post ↗"}
});
function applyFilters(){filters={q:$("searchInput").value.trim(),category:$("categoryFilter").value,location:$("locationFilter").value.trim()};loadAdverts(true)}
$("searchBtn").onclick=applyFilters;$("searchInput").addEventListener("keydown",e=>{if(e.key==="Enter")applyFilters()});$("locationFilter").addEventListener("keydown",e=>{if(e.key==="Enter")applyFilters()});$("categoryFilter").onchange=applyFilters;$("loadMoreBtn").onclick=()=>loadAdverts(false);$("jobsBtn").onclick=()=>{$("categoryFilter").value="Jobs";applyFilters();$("feed").scrollIntoView({behavior:"smooth"})};
document.querySelectorAll("[data-category]").forEach(b=>b.onclick=()=>{$("categoryFilter").value=b.dataset.category;applyFilters();$("feed").scrollIntoView({behavior:"smooth"})});
init();
})();