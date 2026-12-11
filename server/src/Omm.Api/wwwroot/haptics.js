// Haptic taps for the app shell (the match page has its own copy in prototype/phase0/src/ui.js).
// Android/Chrome: the Vibration API. iPhone Safari has no Vibration API, but since iOS 18 tapping the label of an
// <input type="checkbox" switch> plays the system haptic "tick", so a hidden one stands in. Both only work during a tap,
// so call buzz() from a click handler, not after an await.
window.buzz = (function () {
  var lbl = null;
  return function (kind) {
    try {
      if (navigator.vibrate) { navigator.vibrate(kind === 'heavy' ? [20, 40, 30] : kind === 'light' ? 8 : 15); return; }
      if (!lbl) {
        lbl = document.createElement('label'); lbl.setAttribute('aria-hidden', 'true');
        lbl.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
        var i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1;
        lbl.appendChild(i); document.body.appendChild(lbl);
      }
      lbl.click(); if (kind === 'heavy') setTimeout(function () { lbl.click(); }, 90);
    } catch (e) {}
  };
})();
// Every button tap in the shell gets a light tick; primary buttons (sign, create, play) a firmer one.
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('button, .chip, li.p, .slot');
  if (!b || b.disabled) return;
  window.buzz(b.classList && b.classList.contains('primary') ? 'medium' : 'light');
}, true);
