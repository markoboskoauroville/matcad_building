// The guide's waits (vendor/podcast.js stage mode, PodLabs). The player draws the same pair for each (Skip + Watch / Done / Try it),
// with its countdown and the "For later" list (pod-core.js POLICY); a lab only says what it is (kind) and mounts its content.
//   film: {lab:"film", src, poster, label, cap, subs?}   plays in the slot (subs: a WebVTT track, on); ends -> the guide continues by itself
//   q:    {lab:"q", q:"<questionnaire id>", ids:[question ids], title}   the same fields and save as the questionnaire (QForm.mount)
//   calc: {lab:"calc", calc:"<id>", title}   the calculation mockup to try in the slot (CalcView, the calculations page's own module)
(()=>{
const PL=window.PodLabs;if(!PL)return;
const hr=document.documentElement.lang==="hr";
// a form in the slot owns its scrolling: a flick inside it only scrolls the form, it never leaves the stage for the page
const own=b=>{const el=b.closest(".st-lab")||b;if(el.dataset.own)return;el.dataset.own="1";["wheel","touchstart","touchmove"].forEach(t=>el.addEventListener(t,e=>e.stopPropagation(),{passive:true}))};
PL.add("film",{kind:"film",title:hr?"Film":"Film",mount(el,arg,ctx){
  const v=document.createElement("video");v.controls=true;v.playsInline=true;v.preload="auto";
  if(arg.poster)v.poster=arg.poster;if(arg.label)v.setAttribute("aria-label",arg.label);v.src=arg.src;
  if(arg.subs){const t=document.createElement("track");t.kind="subtitles";t.srclang=hr?"hr":"en";t.label=hr?"HR":"EN";t.src=arg.subs;t.default=true;v.appendChild(t)}
  el.appendChild(v);if(arg.cap){const c=document.createElement("p");c.className="st-cap";c.textContent=arg.cap;el.appendChild(c)}
  v.addEventListener("ended",()=>ctx.done(),{once:true});
  ctx.onclose=()=>{v.pause();v.removeAttribute("src");v.load()};
  const p=v.play();if(p&&p.catch)p.catch(()=>{});   // the guide was started by a tap, so the film may play with sound
}});
PL.add("q",{kind:"q",title:hr?"Pitanje":"Question",mount(el,arg,ctx){
  if(!window.QForm)return;
  own(el);
  const box=document.createElement("div");box.className="qslot";el.appendChild(box);
  const f=QForm.mount(box,{q:arg.q,only:arg.ids,lang:hr?"hr":"en"});
  ctx.flush=f.flush;ctx.onclose=()=>{f.flush().catch(()=>{})};   // what was typed is saved, whichever button closes it
}});
let calcData=null;
PL.add("calc",{kind:"calc",title:hr?"Proračun":"Calculation",
  offer(el,arg){el.innerHTML=`<div class="st-offer">${arg.img?`<img src="${arg.img}" alt="" decoding="async">`:""}<p class="st-k"></p></div>`;el.querySelector(".st-k").textContent=arg.title||""},
  mount(el,arg){
    if(!window.CalcView)return;
    own(el);
    if(!calcData){const d=document.getElementById("calcdata");if(!d)return;calcData=JSON.parse(d.textContent)}
    const box=document.createElement("div");box.className="cx-slot";el.appendChild(box);
    CalcView(box,calcData).mount(arg.calc);
  }});
})();
// wipe: {lab:"wipe", html, title, note, cap}   a before/after picture in the site's one compare module (wipe.js), used by hand in the slot
(()=>{const PL=window.PodLabs;if(!PL)return;const hr=document.documentElement.lang==="hr";
PL.add("wipe",{kind:"look",title:hr?"Usporedba":"Compare",mount(el,arg){
  el.insertAdjacentHTML("beforeend",arg.html||"");
  if(arg.note){const c=document.createElement("p");c.className="st-cap";c.textContent=arg.note;el.appendChild(c)}
  if(window.Wipe)Wipe.init(el);
}})})();
