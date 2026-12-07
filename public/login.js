// The login page, in two languages: email + password (/api/login) or Google (an existing user only, /api/google).
(()=>{
const TX={
 en:{title:"Sign in",email:"Email",password:"Password",submit:"Sign in",or:"or",google:"Sign in with Google",busy:"Signing in…",
  loading:"Google is still loading, please try again.",gfail:"Google sign-in could not start. Please use your email and password.",
  wrong:"Wrong email or password.",many:"Too many tries. Please wait 15 minutes and try again.",empty:"Please enter your email and password.",
  net:"No connection. Please try again.",google_err:"Google sign-in failed.",
  notcreated:"Account is not created. Please contact {c} to create an account."},
 hr:{title:"Prijava",email:"E-pošta",password:"Lozinka",submit:"Prijava",or:"ili",google:"Prijava putem Googlea",busy:"Prijava u tijeku…",
  loading:"Google se još učitava, pokušajte ponovno.",gfail:"Prijava putem Googlea nije uspjela. Prijavite se e-poštom i lozinkom.",
  wrong:"Pogrešna e-pošta ili lozinka.",many:"Previše pokušaja. Pričekajte 15 minuta pa pokušajte ponovno.",empty:"Upišite e-poštu i lozinku.",
  net:"Nema veze. Pokušajte ponovno.",google_err:"Prijava putem Googlea nije uspjela.",
  notcreated:"Račun nije otvoren. Za otvaranje računa javite se na {c}."}};
const ck=(document.cookie.match(/(?:^|;\s*)lang=(en|hr)/)||[])[1];
let L=ck||(/^(hr|bs|sr|sh)\b/i.test(navigator.language||"")?"hr":"en");
const msg=document.getElementById("msg"),f=document.getElementById("pw");
let last=null;
const say=(k,ok)=>{last=k?[k,ok]:null;msg.textContent=k?(TX[L][k]||k):"";msg.classList.toggle("ok",!!ok)};
function paint(){document.documentElement.lang=L;document.title=TX[L].title;
  document.querySelectorAll("[data-t]").forEach(x=>x.textContent=TX[L][x.dataset.t]);
  document.querySelectorAll(".lsw a").forEach(a=>a.toggleAttribute("aria-current",a.dataset.l===L));
  if(last)say(...last)}
document.querySelectorAll(".lsw a").forEach(a=>a.onclick=e=>{e.preventDefault();L=a.dataset.l;
  document.cookie=`lang=${L}; Path=/; Secure; SameSite=Lax; Max-Age=31536000`;paint()});
paint();
const CODES={401:"wrong",429:"many",400:"empty"};
f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;say("busy",true);
  try{const r=await fetch("/api/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:f.email.value,password:f.password.value})});
    if(r.ok){location.href="/";return}say(CODES[r.status]||"wrong")}
  catch(_){say("net")}b.disabled=false};
const CID="260195292447-iucr95n1oc2burmm9o598ilh43vhompd.apps.googleusercontent.com";
document.getElementById("google").onclick=()=>{
  if(!window.google||!google.accounts){say("loading");return}
  google.accounts.oauth2.initTokenClient({client_id:CID,scope:"openid email profile",prompt:"select_account",
    error_callback:()=>say("gfail"),
    callback:async r=>{if(!r||!r.access_token){say("gfail");return}say("busy",true);
      const x=await fetch("/api/google",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({access_token:r.access_token})}).catch(()=>null);
      if(!x){say("net");return}if(x.ok){location.href="/";return}
      const j=await x.json().catch(()=>({}));if(j.error==="notcreated")for(const k in TX)TX[k].notcreated=TX[k].notcreated.replace("{c}",j.contact||"");say(j.error==="notcreated"?"notcreated":x.status===429?"many":"google_err")}}).requestAccessToken();
};
})();
