// The questionnaire: ONE renderer for every questionnaire (definition = /questionnaires/<id>.json).
// One section on screen, progress shown, every answer saved as it is written, any question may stay empty,
// files attach to their question, "Send" can be repeated. Types: text, long, link, date, choice, files, photos, factcheck,
// checklist (lines with have/show + files), repeat (blocks of fields, "add another").
// QForm.mount(el, {q, all:true, lang}) draws the whole questionnaire at once (every section, then Send): the folder list.
// QForm.mount(el, {q, only:[question ids], lang}) draws just those questions anywhere (the guide's questionnaire step): same fields,
// same save (PUT /api/q/<id>), no sections, no Send; it returns {flush()} which saves what is still waiting,
// and {has()}: is any of those questions answered now.
(()=>{
function mount(root,o={}){
const id=o.q||root.dataset.q, L=(o.lang||root.dataset.lang)==="hr"?"hr":"en", T=window.TXT.q, RD=window.TXT.read, FACTS=window.TXT.facts||[], ONLY=o.only||null, ALL=!!o.all;
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const rp=(text,tag="p",cls="")=>`<div class="rp ${cls}"><button class="rd" type="button" aria-label="${esc(RD)}">${esc(RD)}</button><${tag} class="rt" data-read>${esc(text)}</${tag}></div>`;
const EX=L==="hr"?{h:"Dodatni dokumenti",p:"Sve drugo što nam želite dati: dokumenti, fotografije, nacrti, bilo koja datoteka. Učitajte što god želite."}
  :{h:"Additional documents",p:"Anything else you want to give us: documents, photographs, drawings, any file. Upload whatever you like."};
const extra=()=>`<div class="qextra"><h3>${esc(EX.h)}</h3><p class="note">${esc(EX.p)}</p>${filesBox("_extra")}</div>`;   // at the end of every questionnaire
let Q,A={},F=[],sent=[],sec=0;const timers={},puts={},status=document.createElement("p");status.className="qstat note";status.setAttribute("aria-live","polite");
const qs=()=>Q.sections.flatMap(s=>s.questions);
const answered=()=>qs().filter(q=>A[q.id]!=null||F.some(f=>f.qid===q.id||String(f.qid).startsWith(q.id+":"))).length;
async function load(){
  const [q,a,f]=await Promise.all([fetch(`/questionnaires/${id}.json`).then(r=>r.json()),fetch(`/api/q/${id}`).then(r=>r.json()),fetch(`/api/files?q=${id}`).then(r=>r.json())]);
  Q=q;Object.entries(a.answers||{}).forEach(([k,v])=>A[k]=v.v);sent=a.sent||[];F=f.files||[];
  const m=!ONLY&&!ALL&&/#s(\d+)/.exec(location.hash);sec=m?Math.min(+m[1],Q.sections.length):0;draw();
}
function save(qid,value){
  if(value===""||value==null||(typeof value==="object"&&!Object.keys(value).length))delete A[qid];else A[qid]=value;
  clearTimeout(timers[qid]);status.textContent=T.saving;
  const put=puts[qid]=async function put(){delete puts[qid];
    const r=await fetch(`/api/q/${id}`,{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({qid,value:A[qid]??null,lang:L})}).catch(()=>null);
    if(r&&r.ok){status.textContent=T.saved;prog()}else{status.textContent=T.save_failed;puts[qid]=put;timers[qid]=setTimeout(put,5000)}};
  timers[qid]=setTimeout(put,900);
}
function prog(){const p=root.querySelector(".qprog");if(!p)return;const n=qs().length,a=answered();
  if(ALL){p.querySelector("span").textContent=`${a} / ${n} ${T.answered}`;p.querySelector("i").style.width=(n?a/n*100:0)+"%";return}
  p.querySelector("span").textContent=sec<Q.sections.length?`${T.section} ${sec+1} ${T.of} ${Q.sections.length} · ${a} / ${n} ${T.answered}`:`${a} / ${n} ${T.answered}`;
  p.querySelector("i").style.width=((sec+(sec<Q.sections.length?0:0))/Q.sections.length*100)+"%"}
function field(q){
  const v=A[q.id], name=`q_${q.id}`;
  switch(q.type){
    case "text": return `<input type="text" data-q="${q.id}" value="${esc(v)}">`;
    case "link": return `<input type="url" inputmode="url" placeholder="https://" data-q="${q.id}" value="${esc(v)}">`;
    case "date": return `<input type="date" data-q="${q.id}" value="${esc(v)}">`;
    case "long": return `<textarea rows="4" data-q="${q.id}">${esc(v)}</textarea>`;
    case "choice": return `<div class="qch">${q.options.map(o=>`<label><input type="radio" name="${name}" data-q="${q.id}" value="${esc(o.v)}" ${v===o.v?"checked":""}><span>${esc(o[L])}</span></label>`).join("")}</div>`;
    case "factcheck": return `<ol class="qfc">${FACTS.map((f,i)=>{const x=(v||{})[i]||{};return `<li data-i="${i}">${rp(f)}<div class="qch">${["correct","wrong","add"].map(k=>
      `<label><input type="radio" name="${name}_${i}" value="${k}" ${x.v===k?"checked":""}><span>${esc(T[k])}</span></label>`).join("")}</div>
      <textarea rows="2" placeholder="${esc(T.comment)}">${esc(x.note)}</textarea></li>`}).join("")}</ol>`;
    case "files": case "photos": return filesBox(q.id,q.type==="photos");
    case "checklist": return `<ol class="qck" data-q="${q.id}">${q.items.map(it=>{const x=(v||{})[it.id]||{};return `<li data-item="${esc(it.id)}">${rp(it[L])}
      <div class="qch" data-k="have">${["have","get","lost"].map(k=>`<label><input type="radio" name="${name}_${it.id}_h" value="${k}" ${x.have===k?"checked":""}><span>${esc(T[k])}</span></label>`).join("")}</div>
      <div class="qch" data-k="show">${["yes","no","ask"].map(k=>`<label><input type="radio" name="${name}_${it.id}_s" value="${k}" ${x.show===k?"checked":""}><span>${esc(T["show_"+k])}</span></label>`).join("")}</div>
      ${filesBox(q.id+":"+it.id)}</li>`}).join("")}</ol>`;
    case "repeat": {const arr=Array.isArray(v)&&v.length?v:(q.prefill||[{}]).map((p,i)=>{const o={_n:i};Object.entries(p).forEach(([k,x])=>o[k]=x[L]);return o});
      return `<div class="qreps" data-q="${q.id}">${arr.map(en=>`<fieldset class="qrep" data-n="${en._n}"><legend>${esc(T.project)} ${en._n+1}</legend>${q.fields.map(f=>
        `<div class="qrf">${rp(f.label[L],"span")}${f.type==="files"?filesBox(q.id+":"+en._n):f.type==="long"?`<textarea rows="3" data-f="${f.id}">${esc(en[f.id])}</textarea>`:`<input type="text" data-f="${f.id}" value="${esc(en[f.id])}">`}</div>`).join("")}
        ${arr.length>1?`<button type="button" class="btn ghost qrm">${esc(T.remove)}</button>`:""}</fieldset>`).join("")}
        <button type="button" class="btn ghost qmore">${esc(T.add_project)}</button></div>`}
  }
  return "";
}
function filesBox(qid,photos){
  return `<div class="qfiles" data-q="${esc(qid)}"><ul class="qfl"></ul>
      <label class="btn ghost qadd"><input type="file" multiple ${photos?'accept="image/*"':""}><span>${esc(T.attach)}</span></label><div class="up" hidden><div class="up-bar"><i></i></div><div class="up-msg note"></div></div></div>`;
}
function fileList(box){
  const q=qs().find(x=>x.id===box.dataset.q.split(":")[0])||{id:box.dataset.q,type:"files"}, notes=A[q.id]||{}, mine=F.filter(f=>f.qid===box.dataset.q);
  box.querySelector(".qfl").innerHTML=mine.map(f=>`<li data-f="${f.id}"><a href="/api/files/${f.id}">${esc(f.name)}</a> <span class="note">${Upload.size(f.size)}</span> ${Upload.tools(f)}`+
    (q.type==="photos"?`<input type="text" class="qpn" placeholder="${esc(T.photo_note)}" value="${esc(notes[f.id])}">`:"")+`</li>`).join("");
}
function draw(){
  if(ONLY){const qq=qs().filter(q=>ONLY.includes(q.id));
    root.innerHTML=`<ol class="qlist qonly">${qq.map(q=>`<li class="qq" data-type="${q.type}">${rp(q.label[L],"p","qlabel")}${field(q)}</li>`).join("")}</ol>${extra()}`;
    root.appendChild(status);root.querySelectorAll(".qfiles").forEach(fileList);return}
  const N=Q.sections.length;
  if(ALL){   // the whole questionnaire open at once (the folder list): every section in order, then Send
    const keep=root.closest("details")?null:scrollY;
    root.innerHTML=rp(Q.intro[L],"p","lead")+`<div class="qprog"><span></span><b><i></i></b></div>`+
      Q.sections.map(s=>`<h2>${esc(s.title[L])}</h2>${rp(s.intro[L],"p","note")}<ol class="qlist">${s.questions.map(q=>`<li class="qq" data-type="${q.type}">${rp(q.label[L],"p","qlabel")}${field(q)}</li>`).join("")}</ol>`).join("")+
      extra()+`<h2>${esc(T.send)}</h2><p class="note">${esc(T.send_note)}</p>`+(sent.length?`<p class="qsent">${esc(T.sent)}: ${sent.map(d=>Upload.date(d)).join(", ")}</p>`:"")+
      `<div class="qnav"><span></span><button class="btn" id="qsend">${esc(sent.length?T.send_again:T.send)}</button></div>`;
    root.appendChild(status);root.querySelectorAll(".qfiles").forEach(fileList);prog();if(keep!=null)scrollTo(0,keep);return}
  let h=`<div class="eyebrow">${esc(Q.title[L])}</div>`;
  if(sec===0)h+=`<h1 class="qh1">${esc(Q.title[L])}</h1>${rp(Q.intro[L],"p","lead")}`;
  h+=`<div class="qprog"><span></span><b><i></i></b></div>`;
  if(sec<N){
    const s=Q.sections[sec];
    h+=`<h2>${esc(s.title[L])}</h2>${rp(s.intro[L],"p","note")}<ol class="qlist">${s.questions.map(q=>`<li class="qq" data-type="${q.type}">${rp(q.label[L],"p","qlabel")}${field(q)}</li>`).join("")}</ol>`;
    h+=`<div class="qnav">${sec>0?`<button class="btn ghost" data-go="-1">${esc(T.back)}</button>`:"<span></span>"}<button class="btn" data-go="1">${esc(T.next)}</button></div>`;
  }else{
    h+=`<h2>${esc(T.send)}</h2><p class="note">${esc(T.send_note)}</p>`+(sent.length?`<p class="qsent">${esc(T.sent)}: ${sent.map(d=>Upload.date(d)).join(", ")}</p>`:"")+extra()+
       `<div class="qnav"><button class="btn ghost" data-go="-1">${esc(T.back)}</button><button class="btn" id="qsend">${esc(sent.length?T.send_again:T.send)}</button></div>`;
  }
  root.innerHTML=h;root.appendChild(status);
  root.querySelectorAll(".qfiles").forEach(fileList);prog();
  location.hash=sec?"s"+sec:"";
}
root.addEventListener("input",e=>{
  const t=e.target;
  if(t.matches("input[data-q]:not([type=radio]),textarea[data-q]"))save(t.dataset.q,t.value);
  else if(t.matches("input[type=radio][data-q]"))save(t.dataset.q,t.value);
  else if(t.closest(".qfc")){const li=t.closest("li[data-i]"),qid=qs().find(q=>q.type==="factcheck").id;
    const v=Object.assign({},A[qid]||{});const r=li.querySelector("input:checked"),n=li.querySelector("textarea").value;
    if(r||n.trim())v[li.dataset.i]={v:r?r.value:null,note:n};else delete v[li.dataset.i];save(qid,v)}
  else if(t.closest(".qck")&&t.type==="radio"){const qid=t.closest(".qck").dataset.q;
    const li=t.closest("li[data-item]"),v=Object.assign({},A[qid]||{}),h=li.querySelector('[data-k="have"] input:checked'),s=li.querySelector('[data-k="show"] input:checked');
    v[li.dataset.item]={have:h?h.value:null,show:s?s.value:null};save(qid,v)}
  else if(t.closest(".qreps")&&t.dataset.f){const box=t.closest(".qreps"),qid=box.dataset.q;save(qid,repVal(box))}
  else if(t.matches(".qpn")){const box=t.closest(".qfiles"),qid=box.dataset.q,v=Object.assign({},A[qid]||{});
    if(t.value.trim())v[t.closest("li").dataset.f]=t.value;else delete v[t.closest("li").dataset.f];save(qid,v)}
});
function repVal(box){return [...box.querySelectorAll(".qrep")].map(fs=>{const o={_n:+fs.dataset.n};fs.querySelectorAll("[data-f]").forEach(x=>{if(x.value.trim())o[x.dataset.f]=x.value});return o})}
root.addEventListener("click",async e=>{const box=e.target.closest(".qfiles");if(!box)return;
  const r=await Upload.manage(e);if(!r)return;
  if(r.deleted){F=F.filter(f=>f.id!==r.id);const q=box.dataset.q.split(":")[0];if(A[q]&&typeof A[q]==="object"&&A[q][r.id]!==undefined){const v={...A[q]};delete v[r.id];save(q,v)}}else F=F.map(f=>f.id===r.id?{...f,name:r.file.name}:f);fileList(box);prog()});
root.addEventListener("change",async e=>{
  const t=e.target;if(!t.matches(".qadd input[type=file]"))return;
  const box=t.closest(".qfiles"),up=box.querySelector(".up"),bar=up.querySelector("i"),msg=up.querySelector(".up-msg");
  for(const file of [...t.files]){up.hidden=false;up.classList.remove("err");bar.style.width="0";msg.textContent=file.name;
    try{const f=await Upload.send(file,{q:id,qid:box.dataset.q,progress:(p,tx)=>{bar.style.width=(p*100)+"%";msg.textContent=file.name+" · "+tx}});F.push(f);fileList(box);prog()}
    catch(err){up.classList.add("err");msg.textContent=file.name+": "+err.message}}
  t.value="";up.hidden=up.classList.contains("err")?false:true;
});
root.addEventListener("click",async e=>{
  const more=e.target.closest(".qmore"),rm=e.target.closest(".qrm");
  if(more||rm){const box=e.target.closest(".qreps"),qid=box.dataset.q;let v=repVal(box);
    if(more)v.push({_n:Math.max(-1,...v.map(x=>x._n))+1});else{const n=+rm.closest(".qrep").dataset.n;v=v.filter(x=>x._n!==n)}
    A[qid]=v;save(qid,v.filter(x=>Object.keys(x).length>1).length?v:null);A[qid]=v;draw();return}
  const g=e.target.closest("[data-go]");
  if(g){if(window.Readers)Readers.stop();sec=Math.max(0,Math.min(Q.sections.length,sec+ +g.dataset.go));draw();root.scrollIntoView({block:"start"});return}
  if(e.target.closest("#qsend")){const b=e.target.closest("#qsend");b.disabled=true;
    await Promise.all(Object.keys(timers).map(k=>new Promise(r=>setTimeout(r,950))));
    const r=await fetch(`/api/q/${id}?send`,{method:"POST",headers:{"content-type":"application/json"},body:"{}"}).catch(()=>null);
    if(r&&r.ok){sent=(await r.json()).sent;draw();status.textContent=T.done}else{b.disabled=false;status.textContent=T.save_failed}}
});
load();
return {flush:()=>Promise.all(Object.keys(puts).map(k=>{clearTimeout(timers[k]);return puts[k]()})),
  has:()=>(ONLY||Object.keys(A)).some(k=>A[k]!=null||F.some(f=>f.qid===k||String(f.qid).startsWith(k+":")))};
}
window.QForm={mount};
const el=document.getElementById("qf");if(el)mount(el);
// The folder list (menu "Questionnaire"): every questionnaire as one line with a triangle; a press opens the whole questionnaire
// under its title, a second press closes it. Several may be open. #<id> in the address opens that one.
const fold=document.getElementById("qall");
if(fold)fetch("/api/q").then(r=>r.json()).then(j=>{const L=fold.dataset.lang==="hr"?"hr":"en",ST=(window.TXT||{}).qstate||{},esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  fold.innerHTML=(j.questionnaires||[]).map(q=>`<details class="qfold ${esc(q.state)}" id="${esc(q.id)}"><summary><span class="qtri" aria-hidden="true"></span><b>${esc((q.title||{})[L]||q.id)}</b><span class="qst">${esc(ST[q.state]||q.state)}</span></summary><div class="qbody"></div></details>`).join("");
  fold.querySelectorAll("details").forEach(d=>d.addEventListener("toggle",()=>{if(d.open&&!d.dataset.on){d.dataset.on="1";mount(d.querySelector(".qbody"),{q:d.id,lang:L,all:true})}
    if(!d.open){if(window.Readers)Readers.stop();if(d.getBoundingClientRect().top<0)d.scrollIntoView({block:"start"})}}));
  const top=document.querySelector("header.top");if(top)fold.style.setProperty("--toph",top.offsetHeight+"px");
  const want=location.hash.slice(1),d=want&&document.getElementById(want);if(d&&d.matches("details")){d.open=true;d.scrollIntoView({block:"start"})}
}).catch(()=>{});
})();
