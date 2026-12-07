
/* MantraReader: the sister's reader (page.py) as a library for any page.
   MantraReader.attach(button, element[, opts])  read element's text; press again to stop
   MantraReader.read(text, element[, opts])      speak text, render it into element with the highlight
   opts: {voice, engine, speed, onstart, onend}. Needs voiced at 127.0.0.1:8837. */
(function(){
  const BASE = (document.currentScript && document.currentScript.src.replace(/\/reader\.js.*$/, '')) || 'http://127.0.0.1:8837';
  const CSS = `
  .mr-sent{padding:1px 2px;border-radius:5px;transition:background .12s,color .12s,opacity .2s;opacity:.6;cursor:pointer}
  .mr-sent.mr-done{opacity:.92}
  .mr-sent.mr-active{background:#ffd93b;color:#10120a;opacity:1;box-shadow:0 0 0 3px #ffd93b}
  .mr-sent.mr-paused{background:rgba(255,217,59,.34);opacity:1;box-shadow:0 0 0 3px rgba(255,217,59,.34)}
  .mr-sent .mr-w{border-radius:4px}
  .mr-sent.mr-active .mr-w.mr-now,.mr-sent.mr-paused .mr-w.mr-now{background:#e23b4e;color:#fff;padding:0 2px;margin:0 -2px;
    -webkit-box-decoration-break:clone;box-decoration-break:clone}
  .mr-busy{opacity:.7}`;
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  let audio = null, S = [], lastSent = -1, lastWord = -2, raf = 0, current = null, box = null, endcb = null;
  const WORD_LEAD = 0.02;
  const CLK = {pred:0,lastWall:0,lastObs:-1,ready:false};
  function clockReset(t){ CLK.pred=t||0; CLK.lastWall=performance.now(); CLK.lastObs=-1; CLK.ready=true; }
  function clockSample(obs, rate, playing){
    const now = performance.now();
    if (!CLK.ready){ clockReset(obs); return CLK.pred; }
    const dt = (now-CLK.lastWall)/1000; CLK.lastWall = now;
    if (playing) CLK.pred += dt*(rate||1);
    if (obs !== CLK.lastObs){ CLK.lastObs = obs; const err = obs-CLK.pred; if (Math.abs(err)>0.35) CLK.pred=obs; else CLK.pred+=err*0.5; }
    if (CLK.pred<0) CLK.pred=0; return CLK.pred;
  }
  function render(el, text, sents){
    el.innerHTML = ''; S = [];
    let pos = 0;
    sents.forEach((s, i) => {
      const at = text.indexOf(s.text, pos);
      if (at > pos) el.appendChild(document.createTextNode(text.slice(pos, at)));
      pos = (at >= 0 ? at : pos) + s.text.length;
      const sent = document.createElement('span'); sent.className = 'mr-sent';
      const words = s.words || [], ws = []; let p = 0;
      words.forEach(w => {
        if (w.s > p) sent.appendChild(document.createTextNode(s.text.slice(p, w.s)));
        const x = document.createElement('span'); x.className = 'mr-w'; x.textContent = s.text.slice(w.s, w.e); sent.appendChild(x);
        ws.push({el: x, t: w.t, d: w.d != null ? w.d : w.t}); p = w.e;
      });
      if (p < s.text.length) sent.appendChild(document.createTextNode(s.text.slice(p)));
      sent.onclick = () => { if (audio){ audio.currentTime = s.t; clockReset(s.t); audio.play().catch(()=>{}); } };
      el.appendChild(sent); S.push({el: sent, t: s.t, d: s.d, words: ws});
    });
    if (pos < text.length) el.appendChild(document.createTextNode(text.slice(pos)));
  }
  function sentAt(t){ let lo=0, hi=S.length-1, k=0; while(lo<=hi){ const m=(lo+hi)>>1; if (S[m].t<=t){k=m;lo=m+1;} else hi=m-1; } return k; }
  function hiSent(i, paused){
    const key = i + (paused?0.5:0); if (key===lastSent) return; lastSent = key;
    S.forEach(r => { r.el.classList.remove('mr-active','mr-paused'); });
    S.forEach((r, k) => { if (k < i) r.el.classList.add('mr-done'); });
    S[i].el.classList.add(paused?'mr-paused':'mr-active');
    const r = S[i].el.getBoundingClientRect();
    if (r.top < 60 || r.bottom > window.innerHeight*0.8) S[i].el.scrollIntoView({block:'center', behavior:'smooth'});
  }
  function hiWord(i, t){
    const sp = S[i].words; if (!sp.length) return;
    let lo=0, hi=sp.length-1, k=-1; while(lo<=hi){ const m=(lo+hi)>>1; if (sp[m].t<=t){k=m;lo=m+1;} else hi=m-1; }
    if (k===sp.length-1 && t > sp[k].d+0.12) k = -1;
    const key = i*1000+k; if (key===lastWord) return; lastWord = key;
    sp.forEach((o, wi) => o.el.classList.toggle('mr-now', wi===k));
  }
  function follow(){
    if (!audio || !S.length) return;
    const t = clockSample(audio.currentTime||0, audio.playbackRate, !audio.paused) + WORD_LEAD;
    const i = sentAt(t); hiSent(i, audio.paused); hiWord(i, t);
    raf = requestAnimationFrame(follow);
  }
  function stop(){
    if (audio){ audio.pause(); audio.src = ''; audio = null; }
    if (raf) cancelAnimationFrame(raf); raf = 0;
    S.forEach(r => r.el.classList.remove('mr-active','mr-paused','mr-done'));
    S.forEach(r => r.words.forEach(o => o.el.classList.remove('mr-now')));
    if (current && current.button){ current.button.textContent = current.label; current.button.classList.remove('mr-busy'); }
    const cb = endcb; endcb = null; current = null; if (cb) cb();
  }
  async function read(text, el, opts){
    opts = opts || {};
    stop();
    current = {button: opts.button, label: opts.button ? opts.button.textContent : ''};
    if (opts.button){ opts.button.textContent = '…'; opts.button.classList.add('mr-busy'); }
    let r;
    try {
      const resp = await fetch(BASE + '/say', {method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({text: text, voice: opts.voice, engine: opts.engine})});
      r = await resp.json();
      if (!resp.ok) throw new Error(r.error || 'voice failed');
    } catch (e) { if (opts.button){ opts.button.textContent = 'voice off'; setTimeout(stop, 1500); } else stop(); throw e; }
    if (!current) return;                       /* stopped while it was being made */
    render(el, r.text, r.sents);
    audio = new Audio(BASE + r.url); audio.playbackRate = opts.speed || 1; lastSent = -1; lastWord = -2; CLK.ready = false;
    endcb = opts.onend || null;
    audio.addEventListener('ended', stop);
    if (opts.button){ opts.button.textContent = '■ stop'; opts.button.classList.remove('mr-busy'); }
    if (opts.onstart) opts.onstart(r);
    await audio.play(); raf = requestAnimationFrame(follow);
    return r;
  }
  function attach(button, el, opts){
    opts = Object.assign({}, opts || {}, {button: button});
    const original = el.textContent;
    button.addEventListener('click', ev => {
      ev.preventDefault(); ev.stopPropagation();
      if (current && current.button === button){ stop(); el.textContent = original; return; }
      read(el.textContent, el, opts).catch(()=>{});
    });
  }
  window.MantraReader = {read: read, attach: attach, stop: stop, base: BASE};
})();
