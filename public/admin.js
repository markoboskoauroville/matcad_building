// /admin: users (add, password, disable/enable, last login) and every uploaded file. The server checks the admin role.
(()=>{
const $=s=>document.querySelector(s), msg=$("#amsg");
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const when=s=>s?new Date(s).toLocaleString(undefined,{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}):"never";
const size=n=>n<1048576?(n/1024).toFixed(0)+" KB":(n/1048576).toFixed(1)+" MB";
const gen=()=>{const a="abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789",b=crypto.getRandomValues(new Uint8Array(16));return [...b].map(x=>a[x%a.length]).join("")};
const say=(t,ok)=>{msg.textContent=t;msg.classList.toggle("ok",!!ok)};
async function post(body){const r=await fetch("/api/admin/users",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||r.status);return j}
async function users(){
  const j=await (await fetch("/api/admin/users")).json();
  $("#users tbody").innerHTML=j.users.map(u=>`<tr class="${u.disabled?"off":""}" data-e="${esc(u.email)}"><td>${esc(u.email)}</td><td>${esc(u.name)}</td><td>${esc(u.role)}${u.lang?" · "+esc(u.lang):""}</td>
    <td>${u.disabled?"disabled":"active"}${u.hasPassword?"":" · Google only"}</td><td class="n">${when(u.lastLogin)}${u.lastVia?" · "+esc(u.lastVia):""}</td>
    <td><button data-a="password">Set password</button><button data-a="${u.disabled?"enable":"disable"}">${u.disabled?"Enable":"Disable"}</button></td></tr>`).join("");
}
$("#users").addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;const email=b.closest("tr").dataset.e,a=b.dataset.a;
  try{if(a==="password"){const p=prompt("New password for "+email+" (at least 10 characters). Leave as it is to use this generated one:",gen());if(!p)return;
      await post({action:"password",email,password:p});say("Password set for "+email+". Give it to them yourself.",true)}
    else{await post({action:a,email});say(email+": "+a+"d.",true)}users()}catch(err){say(err.message)}});
$("#gen").onclick=()=>{$("#add").password.value=gen()};
$("#add").onsubmit=async e=>{e.preventDefault();const f=e.target;
  try{await post({action:"add",email:f.email.value,name:f.name.value,role:f.role.value,lang:f.lang.value,password:f.password.value||null});say("Added "+f.email.value+".",true);f.reset();users()}catch(err){say(err.message)}};
async function files(){
  const j=await (await fetch("/api/files")).json();
  $("#allfiles tbody").innerHTML=j.files.map(f=>`<tr data-id="${f.id}"><td><a href="/api/files/${f.id}">${esc(f.name)}</a></td><td class="n">${size(f.size)}</td><td class="n">${when(f.created)}</td><td>${esc(f.owner)}</td><td><button data-del>Delete</button></td></tr>`).join("")||'<tr><td colspan="5" class="note">No files yet.</td></tr>';
}
$("#allfiles").addEventListener("click",async e=>{const b=e.target.closest("button[data-del]");if(!b)return;const tr=b.closest("tr");
  if(!confirm("Delete "+tr.querySelector("a").textContent+"?"))return;await fetch("/api/files/"+tr.dataset.id,{method:"DELETE"});files()});
async function answers(){
  const j=await (await fetch("/api/admin/answers")).json();
  $("#answers tbody").innerHTML=j.answers.map(a=>`<tr><td>${esc(a.q)}</td><td>${esc(a.email)}</td><td class="n">${a.answered}</td><td class="n">${when(a.updated)}</td><td class="n">${a.sent?when(a.sent):"not yet"}</td></tr>`).join("")||'<tr><td colspan="5" class="note">No answers yet.</td></tr>';
}
users();files();answers();
})();
