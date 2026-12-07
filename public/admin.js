// /admin: overview tiles, the user list (search, filters, status chips) and one panel per user with every field editable:
// Profile, Sign-in methods, Password, Sessions, Activity, Danger zone. Answers, uploaded files (rename, delete) and the audit.
// The server checks the admin role and every rule again; this page only makes them easy to use. No inline script (CSP).
(()=>{
const $=s=>document.querySelector(s), msg=$("#amsg"), dlg=$("#ud"), ubody=$("#ubody"), umsg=$("#umsg");
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const when=s=>s?new Date(s).toLocaleString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}):"never";
const size=n=>n<1048576?Math.max(1,Math.round(n/1024))+" KB":(n/1048576).toFixed(1)+" MB";
const device=ua=>{ua=ua||"";const os=/Android/.test(ua)?"Android":/iPhone|iPad/.test(ua)?"iOS":/Mac OS/.test(ua)?"Mac":/Windows/.test(ua)?"Windows":/Linux/.test(ua)?"Linux":"?";
  const br=/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"browser";return br+" · "+os};
const tick=(on,label,title)=>`<span class="chip ${on?"on":"off"}" title="${esc(title)}">${label} ${on?"✓":"–"}</span>`;
const MIN=15;
let U=[], ME="", O={audit:[],answers:[],files:[],questionnaires:[]}, filter="all", open=null;
const say=(el,t,ok)=>{el.textContent=t||"";el.classList.toggle("ok",!!ok)};
async function api(url,body,method="POST"){
  const r=await fetch(url,{method,headers:{"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));if(r.status===401){location.href="/login";throw new Error("Signed out.")}
  if(!r.ok)throw new Error(j.error||("Error "+r.status));return j}

// ---- overview ----
function tiles(){
  const now=Date.now(),week=U.filter(u=>u.lastLogin&&now-Date.parse(u.lastLogin)<7*864e5).length;
  const sent=O.answers.filter(a=>a.sent).length, pct=Math.min(100,Math.round(100*O.writes/O.writeLimit));
  $("#tiles").innerHTML=[
    ["Users",`${O.active} active`,`${O.users} in all`],
    ["Signed in",`${week}`,"in the last 7 days"],
    ["Answers",`${O.answers.length}`,`${sent} sent`],
    ["Uploads",`${O.files.length}`,size(O.bytes||0)],
    ["Storage writes today",`${O.writes}`,`<span class="meter"><i style="width:${pct}%"></i></span>of about ${Math.round(O.writeLimit).toLocaleString("en-GB")} a day (1 million a month included); counted by the site, UTC day ${esc(O.day)}`],
  ].map(([h,v,s])=>`<div class="tile"><span class="th">${h}</span><b>${esc(v)}</b><span class="note">${s}</span></div>`).join("")}

// ---- user list ----
const flt={all:()=>true,admin:u=>u.role==="admin",disabled:u=>u.disabled,must:u=>u.mustChange,never:u=>!u.lastLogin};
function list(){
  const q=$("#usearch").value.trim().toLowerCase();
  const rows=U.filter(flt[filter]).filter(u=>!q||u.email.includes(q)||(u.name||"").toLowerCase().includes(q));
  $("#ulist").innerHTML=rows.map(u=>`<li><button class="ucard${u.disabled?" off":""}" data-e="${esc(u.email)}" type="button">
    <span class="un">${esc(u.name||u.email)}${u.email===ME?' <span class="chip">you</span>':""}</span>
    <span class="ue">${esc(u.email)}</span>
    <span class="uc"><span class="chip role ${u.role}">${esc(u.role)}</span><span class="chip">${esc((u.lang||"en").toUpperCase())}</span>
      ${tick(u.google,"G","Google sign-in")}${tick(u.password,"P","Password sign-in")}${tick(u.mustChange,"M","Must change password at next sign-in")}
      ${u.disabled?'<span class="chip warn">disabled</span>':""}</span>
    <span class="ul note">Last sign-in: ${esc(when(u.lastLogin))}${u.lastVia?" · "+esc(u.lastVia):""} · ${u.sessions.length} active session${u.sessions.length===1?"":"s"}</span>
    <span class="ued">Edit ›</span></button></li>`).join("")||`<li class="note">No user matches.</li>`}
$("#usearch").addEventListener("input",list);
$("#ufilter").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;filter=b.dataset.f;
  $("#ufilter").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b));list()});
$("#ulist").addEventListener("click",e=>{const b=e.target.closest(".ucard");if(b)panel(b.dataset.e)});
$("#addbtn").addEventListener("click",()=>panel(null));

// ---- one user: the panel ----
const seg=(name,val,opts)=>`<div class="seg" role="radiogroup">${opts.map(([v,l])=>`<label><input type="radio" name="${name}" value="${v}" ${v===val?"checked":""}><span>${l}</span></label>`).join("")}</div>`;
const sw=(name,on,label,hint)=>`<label class="sw"><input type="checkbox" role="switch" name="${name}" ${on?"checked":""}><i></i><span>${label}${hint?`<br><span class="note">${hint}</span>`:""}</span></label>`;
const pwFields=(mustOn)=>`<label>New password<input type="password" name="password" autocomplete="new-password" minlength="${MIN}" maxlength="200"></label>
  <label>Type it again<input type="password" name="again" autocomplete="new-password"></label>
  <label class="chk"><input type="checkbox" name="show"><span>Show</span></label>
  <p class="note">At least ${MIN} characters; a few words with spaces are fine. Nothing is generated: you choose it and give it to the person yourself. Passwords found in known breaches are refused.</p>
  <label class="chk"><input type="checkbox" name="mustChange" ${mustOn?"checked":""}><span>Must change password at next sign-in</span></label>`;
function panel(email){
  open=email;const u=U.find(x=>x.email===email);say(umsg,"");
  if(!u){   // add a user
    $("#udh").textContent="Add user";
    ubody.innerHTML=`<form class="psec" data-s="add"><h3>Profile</h3>
      <label>Email or username<input type="text" name="email" required autocomplete="off" autocapitalize="none" spellcheck="false"></label><label>Name<input name="name" maxlength="80"></label>
      <div class="lab">Role</div>${seg("role","user",[["user","User"],["admin","Admin"]])}
      <div class="lab">Language</div>${seg("lang","en",[["en","English"],["hr","Hrvatski"]])}
      <h3>Sign-in methods</h3>${sw("google",true,"Google sign-in allowed","Only with this exact Google address.")}
      ${sw("pwAllowed",false,"Password sign-in allowed","")}<div class="pwbox" hidden>${pwFields(true)}</div>
      <button class="btn" type="submit">Add user</button></form>`;
    const f=ubody.querySelector("form");f.pwAllowed.addEventListener("change",()=>f.querySelector(".pwbox").hidden=!f.pwAllowed.checked);
    // a name without @ is a username: no Google, a password typed here
    f.email.addEventListener("input",()=>{const un=f.email.value.trim()!==""&&!f.email.value.includes("@");f.google.disabled=un;if(un){f.google.checked=false;if(!f.pwAllowed.checked){f.pwAllowed.checked=true;f.querySelector(".pwbox").hidden=false}}});
  } else {
    $("#udh").textContent=u.name||u.email;
    const acts=O.audit.filter(a=>a.what.includes(u.email)||a.who===u.email).slice(0,15);
    ubody.innerHTML=`
    <form class="psec" data-s="profile"><h3>Profile</h3>
      <label>${u.username?"Username":"Email"} (the sign-in name)<input type="text" name="newEmail" value="${esc(u.email)}" required autocapitalize="none" spellcheck="false"></label>
      <label>Name<input name="name" value="${esc(u.name)}" maxlength="80"></label>
      <div class="lab">Role</div>${seg("role",u.role,[["user","User"],["admin","Admin"]])}
      <div class="lab">Language</div>${seg("lang",u.lang||"en",[["en","English"],["hr","Hrvatski"]])}
      <p class="note">An email address, or a username without @ for a person who has no email (then: password only, no Google). Changing it or the role signs the person out everywhere.</p>
      <button class="btn" type="submit">Save profile</button></form>
    <form class="psec" data-s="methods"><h3>Sign-in methods</h3>
      ${u.username?'<p class="note">Google sign-in: not possible, this account has a username and no email.</p><input type="checkbox" name="google" hidden>':sw("google",u.google,"Google sign-in allowed","With the Google account of "+esc(u.email)+".")}
      ${sw("pwAllowed",u.password,"Password sign-in allowed",u.hasPassword?"":"No password yet: set one below first.")}
      <p class="note">At least one must stay on.</p><button class="btn" type="submit">Save sign-in methods</button></form>
    <form class="psec" data-s="password"><h3>Password</h3>
      <p class="note">${u.hasPassword?"A password is set.":"No password is set."} ${u.mustChange?"The person must choose a new one at the next sign-in.":""}</p>
      ${pwFields(u.mustChange)}<button class="btn" type="submit">${u.hasPassword?"Reset password":"Set password"}</button></form>
    <form class="psec" data-s="must"><h3>Require a new password</h3>
      ${sw("mustChange",u.mustChange,"Must change password at next sign-in","After signing in, the person sees only the change-password screen until it is done.")}
      <button class="btn ghost" type="submit">Save</button></form>
    <section class="psec"><h3>Sessions</h3>
      <ul class="ses">${u.sessions.map(s=>`<li><b>${esc(device(s.device))}</b>${s.current?' <span class="chip on">this device</span>':""}<br>
        <span class="note">${esc(s.via)} · since ${esc(when(s.created))} · last active ${esc(when(s.seen))}</span>
        <button class="btn ghost sm" data-end="${esc(s.id)}" type="button">End</button></li>`).join("")||'<li class="note">Not signed in anywhere.</li>'}</ul>
      <button class="btn ghost" data-revoke type="button" ${u.sessions.length?"":"disabled"}>Sign out everywhere</button></section>
    <section class="psec"><h3>Activity</h3><p class="note">Created ${esc(when(u.created))} · last sign-in ${esc(when(u.lastLogin))}${u.lastVia?" with "+esc(u.lastVia):""}</p>
      <ol class="audit">${acts.map(a=>`<li><span class="note">${esc(when(a.t))} · ${esc(a.who)}</span><br>${esc(a.what)}</li>`).join("")||'<li class="note">No admin actions yet.</li>'}</ol></section>
    <section class="psec danger"><h3>Danger zone</h3>
      <button class="btn ghost" data-toggle type="button">${u.disabled?"Enable account":"Disable account"}</button>
      <p class="note">${u.disabled?"The account is disabled: it cannot sign in.":"Disabling signs the person out everywhere and blocks sign-in; nothing is deleted."}</p>
      <form data-s="delete"><label>To delete, type the email or username<input name="confirm" autocomplete="off" placeholder="${esc(u.email)}"></label>
      <button class="btn danger" type="submit" disabled>Delete user</button></form></section>`;
    const del=ubody.querySelector('[data-s="delete"]');
    del.confirm.addEventListener("input",()=>del.querySelector("button").disabled=del.confirm.value.trim().toLowerCase()!==u.email);
  }
  ubody.querySelectorAll('input[name="show"]').forEach(c=>c.addEventListener("change",()=>
    c.form.querySelectorAll('input[name="password"],input[name="again"]').forEach(i=>i.type=c.checked?"text":"password")));
  if(!dlg.open)dlg.showModal();ubody.scrollTop=0}

async function act(body,okText){
  try{const j=await api("/api/admin/users",body);say(umsg,okText,true);
    if(j.relogin){say(umsg,okText+" You signed yourself out; sign in again.",true);setTimeout(()=>location.href="/login",1500);return}
    await load();if(!j.user){dlg.close();say(msg,okText,true);return}panel(j.user.email);say(umsg,okText,true)}
  catch(e){say(umsg,e.message)}}
ubody.addEventListener("submit",e=>{e.preventDefault();const f=e.target,s=f.dataset.s,email=open;
  const pw=()=>{if(!f.password||!f.password.value)return null;if(f.password.value!==f.again.value){say(umsg,"The two passwords are not the same.");return false}return f.password.value};
  if(s==="add"){const p=f.pwAllowed.checked?pw():null;if(p===false)return;if(f.pwAllowed.checked&&!p){say(umsg,"Type the password, or switch password sign-in off.");return}
    act({action:"add",email:f.email.value,name:f.name.value,role:f.role.value,lang:f.lang.value,google:f.google.checked,pwAllowed:f.pwAllowed.checked,password:p,mustChange:f.pwAllowed.checked&&f.mustChange.checked},"User added.");return}
  if(s==="profile")act({action:"edit",email,newEmail:f.newEmail.value,name:f.name.value,role:f.role.value,lang:f.lang.value},"Profile saved.");
  if(s==="methods")act({action:"edit",email,google:f.google.checked,pwAllowed:f.pwAllowed.checked},"Sign-in methods saved.");
  if(s==="password"){const p=pw();if(p===false)return;if(!p){say(umsg,"Type the new password.");return}
    act({action:"edit",email,password:p,pwAllowed:true,mustChange:f.mustChange.checked},"Password set. The person's sessions have ended; give them the password yourself.")}
  if(s==="must")act({action:"edit",email,mustChange:f.mustChange.checked},f.mustChange.checked?"A new password will be required at the next sign-in.":"No password change required.");
  if(s==="delete")act({action:"delete",email,confirm:f.confirm.value},"User deleted.")});
ubody.addEventListener("click",e=>{const b=e.target.closest("button");if(!b||!open)return;const u=U.find(x=>x.email===open);
  if(b.dataset.end)act({action:"endsession",email:open,id:b.dataset.end},"Session ended.");
  if(b.hasAttribute("data-revoke"))act({action:"edit",email:open,revoke:true},"Signed out everywhere.");
  if(b.hasAttribute("data-toggle"))act({action:"edit",email:open,disabled:!u.disabled},u.disabled?"Account enabled.":"Account disabled and signed out.")});

// ---- answers, files, audit ----
function tables(){
  const qn=Object.fromEntries(O.questionnaires.map(q=>[q.id,q])),nm=Object.fromEntries(U.map(u=>[u.email,u.name||u.email]));
  $("#answers tbody").innerHTML=O.answers.sort((a,b)=>String(b.updated).localeCompare(String(a.updated))).map(a=>{const q=qn[a.q]||{};
    return `<tr data-q="${esc(a.q)}" data-e="${esc(a.email)}" tabindex="0" title="Open the answers"><td>${esc(nm[a.email]||a.email)}<br><span class="note">${esc(a.email)}</span></td><td>${esc((q.title||{}).en||a.q)}</td>
    <td class="n">${a.answered}${q.questions?` / ${q.questions}`:""}</td><td class="n">${esc(when(a.updated))}</td><td class="n">${a.sent?esc(when(a.sent)):"not yet"}</td><td><button type="button" class="btn ghost">Open</button></td></tr>`}).join("")
    ||'<tr><td colspan="6" class="note">No answers yet.</td></tr>';
  $("#allfiles tbody").innerHTML=O.files.map(f=>`<tr data-id="${esc(f.id)}"><td><a href="/api/files/${esc(f.id)}">${esc(f.name)}</a>${f.q?`<br><span class="note">${esc(((qn[f.q]||{}).title||{}).en||f.q)} · ${f.qid==="_extra"?"additional documents":"question "+esc(f.qid)}</span>`:""}</td>
    <td class="n">${size(f.size)}</td><td class="n">${esc(when(f.created))}</td><td>${esc(nm[f.owner]||f.owner)}</td>
    <td><button data-ren type="button">Rename</button><button data-del type="button">Delete</button></td></tr>`).join("")||'<tr><td colspan="5" class="note">No files yet.</td></tr>';
  $("#audit").innerHTML=O.audit.map(a=>`<li><span class="note">${esc(when(a.t))} · ${esc(a.who)}</span><br>${esc(a.what)}</li>`).join("")||'<li class="note">Nothing yet.</li>'}
$("#allfiles").addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;const tr=b.closest("tr"),id=tr.dataset.id,name=tr.querySelector("a").textContent;
  try{if(b.hasAttribute("data-ren")){const n=prompt("New name (the extension stays):",name.replace(/\.[^.]+$/,""));if(!n)return;
      await api("/api/files/"+id,{name:n},"PATCH");say(msg,"Renamed.",true)}
    else{if(!confirm(`Delete "${name}"? This cannot be undone.`))return;await api("/api/files/"+id,undefined,"DELETE");say(msg,"Deleted "+name+".",true)}
    load()}catch(err){say(msg,err.message)}});

// ---- the report: one person's answers to one questionnaire, in the questionnaire's own order, with every uploaded file ----
const rd=document.createElement("dialog");rd.id="rd";rd.className="panel";
rd.innerHTML=`<form method="dialog" class="phead"><h2 id="rdh">Answers</h2><button class="x" aria-label="Close">✕</button></form><div class="rep" id="rbody"></div>`;
document.body.appendChild(rd);
const fl=fs=>fs.length?`<ul>${fs.map(f=>`<li><a href="/api/files/${esc(f.id)}">${esc(f.name)}</a> <span class="note">${size(f.size)} · ${esc(when(f.created))}</span></li>`).join("")}</ul>`:"";
function val(q,v,R){
  const of=k=>R.files.filter(f=>f.qid===k), txt=x=>esc(typeof x==="object"?JSON.stringify(x):x);
  let h="";
  if(v!=null){
    if(q.type==="choice"){const o=(q.options||[]).find(o=>o.v===v);h=esc(o?o.en:v)}
    else if(q.type==="factcheck")h=`<ul>${Object.entries(v).map(([i,x])=>`<li>Fact ${+i+1}${R.facts&&R.facts[i]?": "+esc(R.facts[i]):""} — <b>${esc(x.v||"no mark")}</b>${x.note?": "+esc(x.note):""}</li>`).join("")}</ul>`;
    else if(q.type==="checklist")h=`<ul>${(q.items||[]).filter(it=>v[it.id]).map(it=>`<li>${esc(it.en)} — has it: <b>${esc(v[it.id].have||"–")}</b>, may show: <b>${esc(v[it.id].show||"–")}</b>${fl(of(q.id+":"+it.id))}</li>`).join("")}</ul>`;
    else if(q.type==="repeat")h=(Array.isArray(v)?v:[]).map(en=>`<p><b>Project ${en._n+1}</b></p><ul>${(q.fields||[]).filter(f=>en[f.id]).map(f=>`<li>${esc(f.label.en)}: ${esc(en[f.id])}</li>`).join("")}</ul>${fl(of(q.id+":"+en._n))}`).join("");
    else if(q.type==="files"||q.type==="photos")h=Object.keys(v).length?`<ul>${Object.entries(v).map(([id,n])=>{const f=R.files.find(f=>f.id===id);return `<li>${esc(f?f.name:id)}: ${esc(n)}</li>`}).join("")}</ul>`:"";
    else h=txt(v)}
  if(q.type==="files"||q.type==="photos")h+=fl(of(q.id));
  if(q.type==="checklist"&&v==null)h+=(q.items||[]).map(it=>fl(of(q.id+":"+it.id))).join("");
  if(q.type==="repeat"&&v==null)h+=fl(R.files.filter(f=>String(f.qid).startsWith(q.id+":")));
  return h}
async function report(q,email){
  $("#rbody").innerHTML='<p class="note">Loading…</p>';if(!rd.open)rd.showModal();
  let R;try{R=await api(`/api/admin/answers?q=${encodeURIComponent(q)}&email=${encodeURIComponent(email)}`,undefined,"GET")}catch(err){$("#rbody").innerHTML=`<p class="msg">${esc(err.message)}</p>`;return}
  $("#rdh").textContent=(R.def.title||{}).en||q;
  const all=R.def.sections.flatMap(s=>s.questions),n=all.filter(x=>R.answers[x.id]!=null).length,ex=R.files.filter(f=>f.qid==="_extra");
  $("#rbody").innerHTML=`<p><b>${esc(R.name)}</b> <span class="note">${esc(R.email)}</span></p>
   <p class="repmeta">${n} of ${all.length} questions answered · ${R.files.length} file${R.files.length===1?"":"s"} · last change ${esc(when(R.updated))} · ${R.sent&&R.sent.length?"sent "+R.sent.map(when).map(esc).join(", "):"not sent yet"}${R.lang?" · answered in "+esc(R.lang.toUpperCase()):""}</p>
   <p><button type="button" class="btn ghost repprint">Print or save as PDF</button></p>`+
   R.def.sections.map(s=>`<h3>${esc(s.title.en)}</h3><dl>${s.questions.map(x=>{const a=R.answers[x.id],h=val(x,a?a.v:null,R);
     return `<dt>${esc(x.label.en)}</dt><dd class="${h?"":"none"}">${h||"no answer"}${a&&a.at?`<br><span class="note">${esc(when(a.at))}</span>`:""}</dd>`}).join("")}</dl>`).join("")+
   `<h3>Additional documents</h3>${ex.length?fl(ex):'<p class="note">None uploaded.</p>'}`}
rd.addEventListener("click",e=>{if(e.target.closest(".repprint")){document.body.classList.add("printing");print();document.body.classList.remove("printing")}});
$("#answers").addEventListener("click",e=>{const tr=e.target.closest("tr[data-q]");if(tr)report(tr.dataset.q,tr.dataset.e)});
$("#answers").addEventListener("keydown",e=>{const tr=e.target.closest("tr[data-q]");if(tr&&e.key==="Enter"&&e.target===tr)report(tr.dataset.q,tr.dataset.e)});

async function load(){
  const [u,o]=await Promise.all([fetch("/api/admin/users").then(r=>r.json()),fetch("/api/admin/overview").then(r=>r.json())]);
  U=u.users||[];ME=u.me||"";O=o;tiles();list();tables()}
dlg.addEventListener("close",()=>{open=null});
load().catch(e=>say(msg,"Could not load: "+e.message));
})();
