// The user's own account: change the password (also the change an admin can require at the next sign-in) and the active sessions.
(()=>{
const TX={
 en:{title:"Your account",pw_h:"Password",current:"Current password",new:"New password",again:"New password again",show:"Show passwords",
  rule:"At least 15 characters. A few words with spaces are easy to remember and strong. Paste and password managers are fine.",
  save:"Change password",busy:"Saving…",done:"Your password is changed. Other devices are signed out.",
  must:"Please choose a new password before you continue.",wrong:"The current password is not right.",short:"The new password needs at least 15 characters.",
  weak:"That password is too easy to guess.",same:"The new password must be different from the current one.",differ:"The two new passwords are not the same.",
  breached:"This password appears in known data breaches. Please choose another.",many:"Too many tries. Please wait and try again later.",net:"No connection. Please try again.",
  ses_h:"Where you are signed in",others:"Sign out all other devices",this:"this device",started:"since",seen:"last active",gone:"Signed out.",
  home:"Back to the site",logout:"Log out",nopw:"You sign in with Google. A password can be set for you by the administrator.",via_google:"Google",via_password:"password",
  tour_h:"The tour",tour_first:"Open the tour first after sign-in",tour_note:"Off: you arrive on the ordinary pages, and the tour waits behind its button. Your place in the tour is kept on your account.",tour_go:"Open the tour",saved:"Saved."},
 hr:{title:"Vaš račun",pw_h:"Lozinka",current:"Sadašnja lozinka",new:"Nova lozinka",again:"Nova lozinka još jednom",show:"Prikaži lozinke",
  rule:"Najmanje 15 znakova. Nekoliko riječi s razmacima lako se pamti i jako je. Lijepljenje i upravitelji lozinki su u redu.",
  save:"Promijeni lozinku",busy:"Spremanje…",done:"Lozinka je promijenjena. Ostali uređaji su odjavljeni.",
  must:"Prije nastavka odaberite novu lozinku.",wrong:"Sadašnja lozinka nije točna.",short:"Nova lozinka treba imati najmanje 15 znakova.",
  weak:"Tu je lozinku previše lako pogoditi.",same:"Nova lozinka mora biti drukčija od sadašnje.",differ:"Dvije nove lozinke nisu iste.",
  breached:"Ova se lozinka pojavila u poznatim curenjima podataka. Odaberite drugu.",many:"Previše pokušaja. Pokušajte kasnije.",net:"Nema veze. Pokušajte ponovno.",
  ses_h:"Gdje ste prijavljeni",others:"Odjavi sve ostale uređaje",this:"ovaj uređaj",started:"od",seen:"zadnja aktivnost",gone:"Odjavljeno.",
  home:"Natrag na stranice",logout:"Odjava",nopw:"Prijavljujete se putem Googlea. Lozinku vam može postaviti administrator.",via_google:"Google",via_password:"lozinka",
  tour_h:"Obilazak",tour_first:"Nakon prijave najprije otvori obilazak",tour_note:"Isključeno: dolazite na obične stranice, a obilazak čeka iza svog gumba. Mjesto u obilasku čuva se na Vašem računu.",tour_go:"Otvori obilazak",saved:"Spremljeno."}};
const ck=(document.cookie.match(/(?:^|;\s*)lang=(en|hr)/)||[])[1];
let L=ck||(/^(hr|bs|sr|sh)\b/i.test(navigator.language||"")?"hr":"en"), me={}, sessions=[], last=null;
const $=s=>document.querySelector(s), f=$("#pwf"), msg=$("#msg");
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const when=s=>new Date(s).toLocaleString(L==="hr"?"hr-HR":"en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const device=ua=>{ua=ua||"";const os=/Android/.test(ua)?"Android":/iPhone|iPad/.test(ua)?"iOS":/Mac OS/.test(ua)?"Mac":/Windows/.test(ua)?"Windows":/Linux/.test(ua)?"Linux":"?";
  const br=/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"browser";return br+" · "+os};
const say=(k,ok)=>{last=k?[k,ok]:null;msg.textContent=k?(TX[L][k]||k):"";msg.classList.toggle("ok",!!ok)};
function paint(){document.documentElement.lang=L;document.title=TX[L].title;
  document.querySelectorAll("[data-t]").forEach(x=>x.textContent=TX[L][x.dataset.t]);
  document.querySelectorAll(".lsw a").forEach(a=>a.toggleAttribute("aria-current",a.dataset.l===L));
  $("#home").href=L==="hr"?"/hr/":"/";$("#tourgo").href=L==="hr"?"/hr/?tour":"/?tour";
  $("#who").textContent=me.email?(me.name?me.name+" · ":"")+me.email:"";
  $("#must").hidden=!me.mustChange;f.hidden=me.password===false;$("#nopw").hidden=me.password!==false;$("#sesbox").hidden=!!me.mustChange;
  $("#ses").innerHTML=sessions.map(s=>`<li><b>${esc(device(s.device))}</b>${s.current?` <span class="chip on">${esc(TX[L].this)}</span>`:""}<br>
    <span class="note">${esc(TX[L]["via_"+s.via]||s.via)} · ${esc(TX[L].started)} ${esc(when(s.created))} · ${esc(TX[L].seen)} ${esc(when(s.seen))}</span>
    ${s.current?"":`<button class="btn ghost sm" data-id="${esc(s.id)}" type="button">✕</button>`}</li>`).join("");
  $("#others").hidden=sessions.filter(s=>!s.current).length===0;
  if(last)say(...last)}
document.querySelectorAll(".lsw a").forEach(a=>a.addEventListener("click",e=>{e.preventDefault();L=a.dataset.l;
  document.cookie=`lang=${L}; Path=/; Secure; SameSite=Lax; Max-Age=31536000`;paint()}));
$("#show").addEventListener("change",e=>f.querySelectorAll('input[type=password],input[data-pw]').forEach(i=>{i.type=e.target.checked?"text":"password";i.dataset.pw=1}));
const post=(url,body)=>fetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
async function load(){
  const r=await fetch("/api/me");if(r.status===401){location.href="/login";return}me=await r.json();
  if(!ck&&me.lang)L=me.lang;f.username.value=me.email||"";
  if(!me.mustChange){fetch("/api/tour").then(x=>x.ok?x.json():null).then(t=>{if(!t)return;$("#tourfirst").checked=!!t.first;$("#tourbox").hidden=false}).catch(()=>{})}
  if(!me.mustChange){const s=await fetch("/api/sessions").then(x=>x.json()).catch(()=>({sessions:[]}));sessions=s.sessions||[]}
  paint()}
f.addEventListener("submit",async e=>{e.preventDefault();
  if(f.password.value!==f.again.value){say("differ");return}
  const b=f.querySelector("button[type=submit]");b.disabled=true;say("busy",true);
  try{const r=await post("/api/password",{current:f.current.value,password:f.password.value});const j=await r.json().catch(()=>({}));
    if(r.ok){f.reset();const was=me.mustChange;say("done",true);if(was){setTimeout(()=>location.href=L==="hr"?"/hr/":"/",1200);return}load()}
    else say(r.status===429?"many":j.error||"net")}
  catch(_){say("net")}b.disabled=false});
$("#ses").addEventListener("click",async e=>{const b=e.target.closest("button[data-id]");if(!b)return;
  const r=await post("/api/sessions",{id:b.dataset.id});if(r.ok){sessions=(await r.json()).sessions;say("gone",true);paint()}});
$("#others").addEventListener("click",async()=>{const r=await post("/api/sessions",{all:true});if(r.ok){sessions=(await r.json()).sessions;say("gone",true);paint()}});
$("#tourfirst").addEventListener("change",async e=>{const r=await post("/api/tour",{first:e.target.checked}).catch(()=>null);
  if(r&&r.ok){const t=await r.json();e.target.checked=!!t.first;say("saved",true)}else{e.target.checked=!e.target.checked;say("net")}});
paint();load();
})();
