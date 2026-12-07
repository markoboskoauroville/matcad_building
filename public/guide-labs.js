// The guide's waits (vendor/podcast.js stage mode, PodLabs). The player draws the same pair for each (Skip + Watch / Done / Try it),
// with its countdown and the "For later" list (pod-core.js POLICY); a lab only says what it is (kind) and mounts its content.
//   film: {lab:"film", src, poster, label, cap, subs?}   plays in the slot (subs: a WebVTT track, on); ends -> the guide continues by itself
//   q:    {lab:"q", q:"<questionnaire id>", ids:[question ids], title}   the same fields and save as the questionnaire (QForm.mount)
//   calc: {lab:"calc", calc:"<id>", title}   the calculation mockup to try in the slot (CalcView, the calculations page's own module)
(()=>{
const PL=window.PodLabs;if(!PL)return;
const hr=document.documentElement.lang==="hr";
// a form in the slot owns its scrolling: a flick inside it only scrolls the form, it never leaves the stage for the page
const BOX=document.querySelector(".pod[data-stage][data-episode]");
const EP=BOX?fetch(BOX.dataset.episode).then(r=>r.json()).catch(()=>null):Promise.resolve(null);
const audio=()=>BOX&&BOX.querySelector("audio");
const own=b=>{const el=b.closest(".st-lab")||b;if(el.dataset.own)return;el.dataset.own="1";["wheel","touchstart","touchmove"].forEach(t=>el.addEventListener(t,e=>e.stopPropagation(),{passive:true}))};
// A film in the tour has ONE set of controls, under the picture, where the tour's own were (they are hidden while it plays):
// previous step, 10 s back, play / pause, 10 s on, skip the film; the bar seeks; subtitles and full screen on the right.
// Nothing is drawn over the picture. Keys: Space, Left / Right (10 s).
const FI={play:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/></svg>',
  prev:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h2.2v12H6zM19 6v12l-9-6z"/></svg>',
  next:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.8 6H18v12h-2.2zM5 6v12l9-6z"/></svg>',
  back:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"/><text x="12" y="16.2" text-anchor="middle" font-size="6.6" font-family="IBM Plex Mono,monospace" font-weight="600">10</text></svg>',
  fwd:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z"/><text x="12" y="16.2" text-anchor="middle" font-size="6.6" font-family="IBM Plex Mono,monospace" font-weight="600">10</text></svg>',
  full:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'};
const FT=hr?{prev:"Preskoči film, korak natrag",back:"10 sekundi natrag",play:"Pokreni film",pause:"Zaustavi film",fwd:"10 sekundi naprijed",next:"Preskoči film",pos:"Mjesto u filmu",subs:"Titlovi",full:"Cijeli zaslon",of:"od"}
  :{prev:"Skip the film, one step back",back:"Back 10 seconds",play:"Play the film",pause:"Pause the film",fwd:"Forward 10 seconds",next:"Skip the film",pos:"Position in the film",subs:"Subtitles",full:"Full screen",of:"of"};
const mmss=t=>{t=Math.max(0,Math.floor(t||0));return Math.floor(t/60)+":"+String(t%60).padStart(2,"0")};
PL.add("film",{kind:"film",title:hr?"Film":"Film",mount(el,arg,ctx){
  const v=document.createElement("video");v.playsInline=true;v.preload="auto";
  if(arg.poster)v.poster=arg.poster;if(arg.label)v.setAttribute("aria-label",arg.label);v.src=arg.src;
  if(arg.subs){const t=document.createElement("track");t.kind="subtitles";t.srclang=hr?"hr":"en";t.label=hr?"HR":"EN";t.src=arg.subs;v.appendChild(t);t.track.mode="hidden"}
  el.appendChild(v);if(arg.cap){const c=document.createElement("p");c.className="st-cap";c.textContent=arg.cap;el.appendChild(c)}
  const B=(c,l,ic)=>`<button type="button" class="pb ${c}" aria-label="${l}" title="${l}">${ic}</button>`;
  const bar=document.createElement("div");bar.className="fx-bar";
  bar.innerHTML=`<input class="fx-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="${FT.pos}">
   <div class="fx-row"><span class="fx-time mono">0:00 / 0:00</span>
   <div class="fx-tp">${B("fx-prev",FT.prev,FI.prev)}${B("fx-back",FT.back,FI.back)}${B("fx-pp pod-pp",FT.pause,FI.pause)}${B("fx-fwd",FT.fwd,FI.fwd)}${B("fx-next",FT.next,FI.next)}</div>
   <div class="fx-rt">${arg.subs?`<button type="button" class="pb fx-cc" aria-pressed="false" aria-label="${FT.subs}" title="${FT.subs}">CC</button>`:""}${document.fullscreenEnabled?B("fx-full",FT.full,FI.full):""}</div></div>`;
  el.appendChild(bar);
  const $=c=>bar.querySelector(c),seek=$(".fx-seek"),time=$(".fx-time"),pp=$(".fx-pp");let drag=false;
  const paint=()=>{const d=v.duration||0,t=v.currentTime||0;if(!drag)seek.value=d?Math.round(t/d*1000):0;seek.style.setProperty("--p",(d?t/d*100:0)+"%");
    time.textContent=mmss(t)+" / "+mmss(d);seek.setAttribute("aria-valuetext",mmss(t)+" "+FT.of+" "+mmss(d))};
  const ppPaint=()=>{const p=v.paused;pp.innerHTML=p?FI.play:FI.pause;pp.setAttribute("aria-label",p?FT.play:FT.pause);pp.title=p?FT.play:FT.pause};
  const toggle=()=>{if(v.paused){const p=v.play();if(p&&p.catch)p.catch(()=>{})}else v.pause()};
  const jump=d=>{v.currentTime=Math.max(0,Math.min((v.duration||1e9)-0.2,v.currentTime+d));paint()};
  ["timeupdate","durationchange","loadedmetadata","seeked"].forEach(t=>v.addEventListener(t,paint));
  ["play","pause"].forEach(t=>v.addEventListener(t,ppPaint));
  seek.addEventListener("input",()=>{drag=true;if(v.duration){const t=seek.value/1000*v.duration;v.currentTime=Math.min(t,v.duration-0.2)}paint()});seek.addEventListener("change",()=>{drag=false});
  pp.onclick=toggle;v.addEventListener("click",toggle);$(".fx-back").onclick=()=>jump(-10);$(".fx-fwd").onclick=()=>jump(10);
  const leaveFilm=()=>{if(v.duration&&v.currentTime>v.duration*0.9)ctx.done();else ctx.skip()};
  $(".fx-next").onclick=leaveFilm;
  $(".fx-prev").onclick=async()=>{const a=audio(),ep=await EP,L=ep&&ep.lines||[],i=a?PodCore.lineAt(L,a.currentTime-0.2):0;
    ctx.skip();if(a&&i>0){a.currentTime=L[i-1].start+0.01;const p=a.play();if(p&&p.catch)p.catch(()=>{})}};
  const cc=$(".fx-cc");if(cc)cc.onclick=()=>{const tt=v.textTracks[0];if(!tt)return;const on=tt.mode!=="showing";tt.mode=on?"showing":"hidden";cc.setAttribute("aria-pressed",String(on))};
  const fs=$(".fx-full");if(fs)fs.onclick=()=>{const lab=el.closest(".st-lab")||el;document.fullscreenElement?document.exitFullscreen().catch(()=>{}):lab.requestFullscreen().catch(()=>{})};
  const keys=e=>{if(e.target.closest("input,textarea,select,button")&&e.key===" ")return;
    if(e.key===" "||e.key==="k"){e.preventDefault();e.stopPropagation();toggle()}
    else if(e.key==="ArrowLeft"){e.preventDefault();e.stopPropagation();jump(-10)}
    else if(e.key==="ArrowRight"){e.preventDefault();e.stopPropagation();jump(10)}};
  document.addEventListener("keydown",keys,true);
  v.addEventListener("ended",()=>ctx.done(),{once:true});
  ctx.onclose=()=>{document.removeEventListener("keydown",keys,true);if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});v.pause();v.removeAttribute("src");v.load()};
  paint();ppPaint();
  const p=v.play();if(p&&p.catch)p.catch(()=>{});   // the guide was started by a tap, so the film may play with sound
}});
// The host never says "your answer is saved" to someone who did not answer. A line may mark words said only after an answer
// (ifAnswered:[from,to] seconds, tools/build.py); when the question before it has no answer the voice jumps over them and the
// text leaves them out. Known from the account's saved answers at the start, and from the form itself each time it closes.
const Answered=(()=>{
  const box=BOX,cuts=[],state={};
  const key=(q,ids)=>q+"|"+(ids||[]).join(",");
  const off=t=>cuts.find(c=>!state[c.k]&&t>=c.a-0.03&&t<c.b-0.03);
  const paint=()=>{if(!box)return;box.querySelectorAll(".cw-text .w[data-a]").forEach(w=>{const a=+w.dataset.a,h=cuts.some(c=>!state[c.k]&&a>=c.a-0.03&&a<c.b-0.03);if(w.hidden!==h)w.hidden=h})};
  if(box)EP.then(ep=>{if(!ep)return;
    let last=null;const need={};
    (ep.lines||[]).forEach(l=>{if(l.ifAnswered&&last){const k=key(last.q,last.ids);cuts.push({k,a:l.ifAnswered[0],b:l.ifAnswered[1]});need[k]=last}
      if(l.wait&&l.wait.lab==="q")last=l.wait});
    if(!cuts.length)return;
    Object.entries(need).forEach(([k,w])=>{if(!(k in state))state[k]=false;
      fetch("/api/q/"+w.q).then(r=>r.json()).then(j=>{const A=j.answers||{};if((w.ids||Object.keys(A)).some(i=>A[i]&&A[i].v!=null&&A[i].v!==""))state[k]=true;paint()}).catch(()=>{})});
    const hook=()=>{const a=box.querySelector("audio"),txt=box.querySelector(".cw-text");if(!a||!txt){setTimeout(hook,300);return}
      a.addEventListener("timeupdate",()=>{const c=off(a.currentTime);if(c)a.currentTime=c.b});
      new MutationObserver(paint).observe(txt,{childList:true});paint()};
    hook();
  }).catch(()=>{});
  return {set(q,ids,v){state[key(q,ids)]=!!v;paint()}};
})();
PL.add("q",{kind:"q",title:hr?"Pitanje":"Question",mount(el,arg,ctx){
  if(!window.QForm)return;
  own(el);
  const box=document.createElement("div");box.className="qslot";el.appendChild(box);
  const f=QForm.mount(box,{q:arg.q,only:arg.ids,lang:hr?"hr":"en"});
  ctx.flush=f.flush;ctx.onclose=()=>{Answered.set(arg.q,arg.ids,f.has());f.flush().catch(()=>{})};   // what was typed is saved, whichever button closes it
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
// wipe: {lab:"wipe", html, title, note, cap}   a before/after picture in the site's one compare module (wipe.js), used by hand in the slot.
// What the voice talks about is on screen from its first word: the compare picture (halves and handle) stands in the slot as soon
// as its line starts, already usable; when the voice has finished only Skip / Continue are added, and the handle stays where it was.
(()=>{const PL=window.PodLabs;if(!PL)return;const hr=document.documentElement.lang==="hr";
const box=document.querySelector(".pod[data-stage][data-episode]");let keep=null;
const build=(el,arg)=>{
  el.insertAdjacentHTML("beforeend",arg.html||"");
  const w=el.querySelector(".cwipe");if(w&&keep!=null)w.setAttribute("data-start",String(keep));
  if(arg.note){const c=document.createElement("p");c.className="st-cap";c.textContent=arg.note;el.appendChild(c)}
  if(window.Wipe)Wipe.init(el);
  if(w)new MutationObserver(()=>{const p=parseFloat(w.style.getPropertyValue("--p"));if(!isNaN(p))keep=p}).observe(w,{attributes:true,attributeFilter:["style"]});
};
PL.add("wipe",{kind:"look",title:hr?"Usporedba":"Compare",mount(el,arg){build(el,arg)}});
// upload: {lab:"upload", title, note, kinds}   wherever the voice asks for files there is a file picker, at once: Choose files, the
// progress of each, and the list of what is already there (the site's one private upload, window.Upload; kinds = the main list).
const UT=hr?{pick:"Odaberite datoteke",have:"Vaše datoteke",sending:"Šaljem",done:"Učitano",failed:"Nije uspjelo"}
  :{pick:"Choose files",have:"Your files",sending:"Sending",done:"Uploaded",failed:"Failed"};
const upload=(el,arg)=>{
  if(!window.Upload)return;const U=window.Upload,x=U.esc;
  const b=document.createElement("div");b.className="upslot";
  b.innerHTML=`${arg.note?`<p class="upnote">${x(arg.note)}</p>`:""}<label class="btn uppick"><input type="file" multiple accept=".mcd,.xmcd,.mcdx,.pdf,.zip"><span>${x(UT.pick)}</span></label>
    ${arg.kinds?`<p class="note">${x(arg.kinds)}</p>`:""}<ul class="upnow" aria-live="polite"></ul><div class="uphave" hidden><p class="st-k">${x(UT.have)}</p><ul></ul></div>`;
  el.appendChild(b);
  const inp=b.querySelector("input"),now=b.querySelector(".upnow"),have=b.querySelector(".uphave");
  const list=async()=>{const r=await fetch("/api/files").catch(()=>null);if(!r||!r.ok)return;const j=await r.json(),F=(j.files||[]).filter(f=>!f.q);
    have.hidden=!F.length;have.querySelector("ul").innerHTML=F.map(f=>`<li><a href="/api/files/${x(f.id)}">${x(f.name)}</a> <span class="note">${U.size(f.size)}</span></li>`).join("")};
  inp.onchange=async()=>{const files=[...inp.files];inp.value="";
    for(const f of files){const li=document.createElement("li");li.innerHTML=`<span></span><div class="up-bar"><i></i></div>`;const t=li.firstChild,bar=li.querySelector("i");t.textContent=f.name+" · "+UT.sending+"…";now.appendChild(li);
      try{await U.send(f,{progress:(p,tx)=>{bar.style.width=(p*100).toFixed(1)+"%";t.textContent=f.name+" · "+UT.sending+" "+tx}});li.classList.add("ok");bar.style.width="100%";t.textContent=UT.done+": "+f.name;list()}
      catch(e){li.classList.add("err");t.textContent=UT.failed+": "+f.name+" ("+e.message+")"}}};
  list();
};
PL.add("upload",{kind:"look",title:hr?"Vaše datoteke":"Your files",mount(el,arg){upload(el,arg)}});
const EARLY={wipe:(n,w)=>{keep=null;build(n,w)},upload:(n,w)=>{n.insertAdjacentHTML("beforeend",`<h3 class="upttl">${window.Upload?Upload.esc(w.title||""):""}</h3>`);upload(n,w)}};
if(box)fetch(box.dataset.episode).then(r=>r.json()).then(ep=>{
  const L=ep.lines||[];if(!L.some(l=>l.wait&&EARLY[l.wait.lab]))return;
  const early=()=>{const slot=box.querySelector(".st-slot"),a=box.querySelector("audio");if(!slot||!a)return;
    const n=[...slot.querySelectorAll(".st-in:not(.out)")].pop();if(!n||n.classList.contains("st-lab")||n.classList.contains("st-start")||n.dataset.early)return;
    const l=L[PodCore.lineAt(L,a.currentTime)];if(!l||!l.wait||!EARLY[l.wait.lab])return;
    n.dataset.early="1";n.classList.remove("st-empty");n.classList.add("st-early","st-early-"+l.wait.lab);n.innerHTML="";EARLY[l.wait.lab](n,l.wait)};
  const hook=()=>{const slot=box.querySelector(".st-slot");if(!slot){setTimeout(hook,300);return}new MutationObserver(early).observe(slot,{childList:true});early()};
  hook();
}).catch(()=>{})})();
// the end of the tour: the host waves, and a few seconds later the stage steps aside by itself and the normal page is there,
// from its top (unless the listener has started something again meanwhile)
(()=>{const box=document.querySelector(".pod[data-stage][data-episode]");if(!box)return;
const hook=()=>{const a=box.querySelector("audio");if(!a){setTimeout(hook,300);return}let t=0;
  a.addEventListener("ended",()=>{clearTimeout(t);t=setTimeout(()=>{if(!a.ended||box.classList.contains("away"))return;
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    const d=box.querySelector(".st-det");if(d)d.click();scrollTo(0,0);setTimeout(()=>scrollTo(0,0),80)},4000)});
  ["play","seeking"].forEach(e=>a.addEventListener(e,()=>clearTimeout(t)))};
hook()})();
