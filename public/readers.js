// Read-me buttons: every <div class="rp"><button class="rd">…</button><X data-read>text</X></div> reads its own text aloud
// with reader.js (MantraReader): the sentence and the word are marked in the site palette (style.css, read-aloud highlight); a second press stops; one sound at a time.
// The page's language picks the voice. Readers.bind(root) wires buttons added later.
(()=>{
const lang=document.documentElement.lang==="hr"?"hr":"en";
let cur=null; // {btn, el, html}
function stopAll(){if(window.MantraReader)MantraReader.stop()}
function start(btn){
  const el=btn.parentElement.querySelector("[data-read]");if(!el||!window.MantraReader)return;
  if(cur&&cur.btn===btn){stopAll();return}
  stopAll();
  const a=document.querySelector(".pod audio");if(a&&!a.paused)a.pause();document.querySelectorAll("video").forEach(v=>v.pause());
  const rec={btn,el,html:el.innerHTML};cur=rec;btn.parentElement.classList.add("reading");
  MantraReader.read(el.textContent.replace(/\s+/g," ").trim(),el,{button:btn,voice:lang,
    onend:()=>{el.innerHTML=rec.html;btn.parentElement.classList.remove("reading");if(cur===rec)cur=null}}).catch(()=>{});
}
// capture phase: the button and a paragraph being read keep their clicks (the whole-page player listens on the paragraph)
document.addEventListener("click",e=>{
  const b=e.target.closest(".rd");
  if(b){e.preventDefault();e.stopPropagation();start(b);return}
  if(cur&&cur.el.contains(e.target))e.stopPropagation();
},true);
// the whole-page player started: the paragraph reader and any film stop
document.addEventListener("pod:sound",()=>{stopAll();document.querySelectorAll("video").forEach(v=>v.pause())});
// a film started: the paragraph reader and the whole-page player stop (play does not bubble, so capture)
document.addEventListener("play",e=>{if(e.target.tagName!=="VIDEO")return;stopAll();const a=document.querySelector(".pod audio");if(a&&!a.paused)a.pause()},true);
window.Readers={bind(){},stop:stopAll};
})();
