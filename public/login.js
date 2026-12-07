// The login page, in two languages: email + password (/api/login) or Google (an existing user only, /api/google).
(()=>{
const TX={
 en:{title:"Sign in",email:"Email or username",password:"Password",submit:"Sign in",or:"or",google:"Sign in with Google",busy:"Signing in…",
  loading:"Google is still loading, please try again.",gfail:"Google sign-in could not start. Please use your email and password.",
  wrong:"Wrong email, username or password.",many:"Too many tries. Please wait and try again later, or sign in with Google.",empty:"Please enter your email or username, and your password.",
  net:"No connection. Please try again.",google_err:"Google sign-in failed.",nogoogle:"Google sign-in is switched off for this account. Please use your email and password.",
  notcreated:"Account is not created. Please contact {c} to create an account."},
 hr:{title:"Prijava",email:"E-pošta ili korisničko ime",password:"Lozinka",submit:"Prijava",or:"ili",google:"Prijava putem Googlea",busy:"Prijava u tijeku…",
  loading:"Google se još učitava, pokušajte ponovno.",gfail:"Prijava putem Googlea nije uspjela. Prijavite se e-poštom i lozinkom.",
  wrong:"Pogrešna e-pošta, korisničko ime ili lozinka.",many:"Previše pokušaja. Pričekajte pa pokušajte kasnije ili se prijavite putem Googlea.",empty:"Upišite e-poštu i lozinku.",
  net:"Nema veze. Pokušajte ponovno.",google_err:"Prijava putem Googlea nije uspjela.",nogoogle:"Za ovaj račun prijava putem Googlea je isključena. Prijavite se e-poštom i lozinkom.",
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
    if(r.ok){const j=await r.json().catch(()=>({}));location.href=j.mustChange?"/account":"/";return}say(CODES[r.status]||"wrong")}
  catch(_){say("net")}b.disabled=false};
const CID="260195292447-iucr95n1oc2burmm9o598ilh43vhompd.apps.googleusercontent.com";
// Sign in with Google: Google's own button gives an ID token (credential) that the server verifies (signature, audience, issuer, expiry).
async function onCredential(r){
  if(!r||!r.credential){say("gfail");return}say("busy",true);
  const x=await fetch("/api/google",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({credential:r.credential})}).catch(()=>null);
  if(!x){say("net");return}if(x.ok){const j=await x.json().catch(()=>({}));location.href=j.mustChange?"/account":"/";return}
  const j=await x.json().catch(()=>({}));if(j.error==="notcreated")for(const k in TX)TX[k].notcreated=TX[k].notcreated.replace("{c}",j.contact||"");
  say(j.error==="notcreated"?"notcreated":j.error==="nogoogle"?"nogoogle":x.status===429?"many":"google_err")}
let gReady=false;
function gButton(){const box=document.getElementById("gbtn");if(!box)return;
  if(!window.google||!google.accounts||!google.accounts.id){return}
  if(!gReady){google.accounts.id.initialize({client_id:CID,callback:onCredential,ux_mode:"popup",auto_select:false,cancel_on_tap_outside:true,itp_support:true});gReady=true}
  box.textContent="";google.accounts.id.renderButton(box,{type:"standard",theme:"filled_black",size:"large",shape:"pill",text:"signin_with",logo_alignment:"left",
    width:Math.min(380,box.clientWidth||320),locale:L})}
window.addEventListener("load",()=>{gButton();if(!gReady)setTimeout(()=>{gButton();if(!gReady)say("gfail")},2500)});
document.querySelectorAll(".lsw a").forEach(a=>a.addEventListener("click",()=>setTimeout(gButton,0)));
})();
