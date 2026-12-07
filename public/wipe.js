/* The compare wipe: one module for every before/after picture of the site (7.12.2026).
   Markup (tools/build.py wipe_html writes it):
     <div class="cwipe" data-start="50" data-knob-label="...">
       <picture class="cwipe-b">...<img></picture> <picture class="cwipe-a">...<img></picture>
       <span class="cwipe-tag l">left</span><span class="cwipe-tag r">right</span></div>
   Touch: drag the handle at once; a drag that starts elsewhere on the picture moves the line only once it is clearly
   sideways, so a vertical swipe always scrolls the page (touch-action: pan-y). A tap jumps the line there.
   Mouse: press anywhere and drag. Keyboard on the handle: Left/Right 2 %, PageUp/PageDown 10 %, Home/End. */
(function () {
  var ARROWS = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M40 30 L20 50 L40 70 M60 30 L80 50 L60 70" ' +
    'fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function setup(el) {
    if (el._wipe) return;
    var bar = document.createElement('span'); bar.className = 'cwipe-bar';
    var knob = document.createElement('span'); knob.className = 'cwipe-knob'; knob.innerHTML = ARROWS;
    knob.setAttribute('role', 'slider'); knob.setAttribute('tabindex', '0');
    knob.setAttribute('aria-valuemin', '0'); knob.setAttribute('aria-valuemax', '100');
    knob.setAttribute('aria-label', el.getAttribute('data-knob-label') || 'Compare');
    el.appendChild(bar); el.appendChild(knob);
    var p = parseFloat(el.getAttribute('data-start') || '50'), st = null;   // st: the pointer being followed
    function set(v) {
      p = Math.max(0, Math.min(100, v));
      el.style.setProperty('--p', p + '%');
      knob.setAttribute('aria-valuenow', String(Math.round(p)));
      knob.setAttribute('aria-valuetext', Math.round(p) + '%');
      el.toggleAttribute('data-p-low', p < 12); el.toggleAttribute('data-p-high', p > 88);
    }
    function at(e) { var r = el.getBoundingClientRect(); return (e.clientX - r.left) / r.width * 100; }
    function grab(e) { st.drag = true; try { el.setPointerCapture(e.pointerId); } catch (x) {} el.classList.add('dragging'); }
    el.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      var onKnob = knob.contains(e.target);
      st = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: false, touch: e.pointerType !== 'mouse' };
      if (onKnob || !st.touch) { grab(e); if (!onKnob) set(at(e)); knob.focus({ preventScroll: true }); e.preventDefault(); }
    });
    el.addEventListener('pointermove', function (e) {
      if (!st || e.pointerId !== st.id) return;
      if (!st.drag) {   // a touch that began on the picture: decide sideways (wipe) or not (the page scrolls)
        var dx = Math.abs(e.clientX - st.x), dy = Math.abs(e.clientY - st.y);
        if (dx > 8 && dx > dy * 1.5) grab(e); else if (dy > 8) { st = null; return; } else return;
      }
      set(at(e)); e.preventDefault();
    });
    function end(e) {
      if (!st || e.pointerId !== st.id) return;
      if (!st.drag && e.type === 'pointerup') set(at(e));   // a tap
      st = null; el.classList.remove('dragging');
      try { el.releasePointerCapture(e.pointerId); } catch (x) {}
    }
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    knob.addEventListener('keydown', function (e) {
      var k = e.key, d = null;
      if (k === 'ArrowLeft' || k === 'ArrowDown') d = p - 2; else if (k === 'ArrowRight' || k === 'ArrowUp') d = p + 2;
      else if (k === 'PageDown') d = p - 10; else if (k === 'PageUp') d = p + 10;
      else if (k === 'Home') d = 0; else if (k === 'End') d = 100;
      if (d !== null) { set(d); e.preventDefault(); }
    });
    set(p);
    el._wipe = { set: set, get: function () { return p; } };
  }
  function init(root) { (root || document).querySelectorAll('.cwipe').forEach(setup); }
  window.Wipe = { init: init, setup: setup };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); }); else init();
})();
