// Shared page behaviour: admin link, language switch (kept on the account), the chunked private upload (window.Upload)
// and, where the page has one, the main upload box with its file list.
(()=>{
const T=(window.TXT||{}).upload||{}, $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const size=n=>n<1048576?Math.max(1,Math.round(n/1024))+" KB":(n/1048576).toFixed(1)+" MB";
const date=s=>new Date(s).toLocaleString(document.documentElement.lang,{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
fetch("/api/me").then(r=>r.json()).then(m=>{if(m.role==="admin"){const a=$("#adminlink");if(a)a.hidden=false}}).catch(()=>{});
{const out=document.querySelector('.topnav a[href="/api/logout"]');   // "Account": own password and sessions
 if(out&&!document.querySelector('.topnav a[href="/account"]')){const a=document.createElement("a");a.href="/account";
  a.textContent=document.documentElement.lang==="hr"?"Račun":"Account";out.before(a)}}
// the Menu button of the top bar (below 1280px the links sit behind it; style.css ".top.hasmenu"): one press opens the list,
// a press outside, Escape or a chosen link closes it; the page's own entry is marked
{const top=document.querySelector("header.top"),nav=top&&top.querySelector(".topnav");
 if(nav&&nav.children.length>3){const hr=document.documentElement.lang==="hr",b=document.createElement("button");
  b.type="button";b.className="navbtn";b.setAttribute("aria-expanded","false");b.setAttribute("aria-label",hr?"Izbornik":"Menu");
  if(!nav.id)nav.id="topnav";b.setAttribute("aria-controls",nav.id);
  b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span>'+(hr?"Izbornik":"Menu")+"</span>";
  nav.before(b);top.classList.add("hasmenu");
  const set=o=>{top.classList.toggle("open",o);b.setAttribute("aria-expanded",String(o))};
  b.addEventListener("click",()=>set(!top.classList.contains("open")));
  document.addEventListener("click",e=>{if(!top.contains(e.target))set(false)});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&top.classList.contains("open")){set(false);b.focus()}});
  nav.addEventListener("click",e=>{if(e.target.closest("a"))set(false)});
  const here=location.pathname.replace(/\/$/,"")||"/";
  for(const a of nav.querySelectorAll(":scope > a")){const h=(a.getAttribute("href")||"").replace(/\/$/,"")||"/";if(h===here)a.setAttribute("aria-current","page")}}}
// the language switch: every .lsw link, also ones drawn later (the guide's own EN/HR); the choice is kept on the account
document.addEventListener("click",async e=>{const a=e.target.closest(".lsw a[data-lang]");if(!a)return;e.preventDefault();
  await fetch("/api/lang",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({lang:a.dataset.lang})}).catch(()=>{});
  location.href=a.getAttribute("href")});
// "Back to the guide" on the pages without it: shown once the guide has been started on this device (its progress is kept there)
if(!document.querySelector(".pod[data-stage]")){let started=false;try{started=Object.keys(localStorage).some(k=>k.startsWith("pod:resume:"))}catch(_){}
  if(started){const hr=document.documentElement.lang==="hr",b=document.createElement("a");b.className="st-back";b.href=hr?"/hr/":"/";
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg><span>'+(hr?"Natrag u vodiča":"Back to the guide")+"</span>";document.body.appendChild(b)}}
const errText=(j,st)=>(T.err&&T.err[j.code])||j.error||String(st);
// send(file, {q, qid, progress(fraction, text)}) -> file meta; throws Error(text)
async function send(file,o={}){
  let r=await fetch("/api/files",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:file.name,size:file.size,q:o.q,qid:o.qid})});
  let j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(errText(j,r.status));
  const {id,chunk,chunks}=j;
  for(let n=0;n<chunks;n++){
    const part=file.slice(n*chunk,Math.min(file.size,(n+1)*chunk));
    for(let k=0;;k++){r=await fetch(`/api/files/${id}?n=${n}`,{method:"PUT",headers:{"content-type":"application/octet-stream"},body:part}).catch(()=>null);
      if(r&&r.ok)break;if(r&&r.status<500){j=await r.json().catch(()=>({}));throw new Error(errText(j,r.status))}if(k>=2)throw new Error("connection")}
    if(o.progress)o.progress((n+1)/chunks,`${size(Math.min(file.size,(n+1)*chunk))} / ${size(file.size)}`);
  }
  r=await fetch(`/api/files/${id}`,{method:"POST",headers:{"content-type":"application/json"},body:"{}"});j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(errText(j,r.status));
  return j.file;
}
// rename / delete one of my files (the owner, or an admin); the extension stays
const FT={en:{ren:"Rename",del:"Delete",ask:"New name (the ending stays):",sure:n=>`Delete "${n}"? This cannot be undone.`},
          hr:{ren:"Preimenuj",del:"Obriši",ask:"Novi naziv (nastavak ostaje):",sure:n=>`Obrisati „${n}”? To se ne može poništiti.`}};
const ft=()=>Object.assign({},FT[document.documentElement.lang==="hr"?"hr":"en"],T.manage||{});
const tools=f=>`<span class="ftools"><button type="button" class="fbtn" data-ren="${esc(f.id)}">${esc(ft().ren)}</button><button type="button" class="fbtn" data-del="${esc(f.id)}">${esc(ft().del)}</button></span>`;
async function manage(e){const b=e.target.closest("button[data-ren],button[data-del]");if(!b)return null;
  const id=b.dataset.ren||b.dataset.del,link=b.closest("li,tr").querySelector("a"),name=link?link.textContent:"";
  if(b.dataset.ren){const n=prompt(ft().ask,name.replace(/\.[^.]+$/,""));if(!n)return null;
    const r=await fetch("/api/files/"+id,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({name:n})});
    const j=await r.json().catch(()=>({}));if(!r.ok){alert(j.error||r.status);return null}return {id,file:j.file}}
  if(!confirm(ft().sure(name)))return null;
  const r=await fetch("/api/files/"+id,{method:"DELETE"});if(!r.ok){alert(r.status);return null}return {id,deleted:true}}
window.Upload={send,size,date,esc,tools,manage};
// the list of questionnaires (new, in progress, sent) where the page has one
const ql=$("#qlist");
if(ql)fetch("/api/q").then(r=>r.json()).then(j=>{const L=document.documentElement.lang,ST=(window.TXT||{}).qstate||{},base=L==="hr"?"/hr":"";
  ql.innerHTML=j.questionnaires.map(q=>`<li class="qli ${q.state}"><a href="${base}/q/${esc(q.id)}/"><b>${esc((q.title||{})[L]||q.id)}</b><span class="qst">${esc(ST[q.state]||q.state)}</span></a></li>`).join("")}).catch(()=>{});
const inp=$("#file");if(!inp)return;
const box=$("#up"),bar=box.querySelector(".up-bar i"),nm=box.querySelector(".up-name"),um=box.querySelector(".up-msg"),drop=$("#drop");
$("#files").addEventListener("click",async e=>{if(await manage(e))list()});
async function list(){
  const r=await fetch("/api/files");if(!r.ok)return;const j=await r.json();
  $("#files tbody").innerHTML=j.files.map(f=>`<tr><td><a href="/api/files/${f.id}">${esc(f.name)}</a></td><td class="n">${size(f.size)}</td><td class="n">${date(f.created)}</td><td>${tools(f)}</td></tr>`).join("");
  $("#nofiles").hidden=j.files.length>0;$("#files").hidden=!j.files.length;
}
async function go(file){
  box.hidden=false;box.classList.remove("err");nm.textContent=file.name;bar.style.width="0";um.textContent=T.sending+"…";
  try{await send(file,{progress:(p,t)=>{bar.style.width=(p*100).toFixed(1)+"%";um.textContent=T.sending+" "+t}});um.textContent=T.done+": "+file.name;list()}
  catch(e){box.classList.add("err");um.textContent=T.failed+": "+e.message}
}
inp.onchange=()=>{if(inp.files[0])go(inp.files[0]);inp.value=""};
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add("over")}));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove("over")}));
drop.addEventListener("drop",e=>{const f=e.dataTransfer.files[0];if(f)go(f)});
list();
})();
