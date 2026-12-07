// Add-on to the vendored player (vendor/podcast.js): inside the lit line, the word being said is marked (style.css, read-aloud highlight; word-timing.md 4a).
// Each word span carries data-a (start) and data-b (end) in seconds of the episode; a 60 ms tick follows the audio.
(()=>{
let a=null,last=null;
function tick(){
  if(!a){a=document.querySelector(".pod audio");if(!a)return}
  const ln=document.querySelector(".rp.now");
  let hit=null;
  if(ln&&!a.paused){const t=a.currentTime;for(const w of ln.querySelectorAll(".w[data-a]")){if(t>=+w.dataset.a-0.02)hit=w;else break}}
  if(hit!==last){if(last)last.classList.remove("on");if(hit)hit.classList.add("on");last=hit}
}
setInterval(tick,60);
})();
