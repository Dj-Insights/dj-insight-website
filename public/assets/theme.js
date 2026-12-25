/* DJ Insight theme switch. Load in <head> (synchronously) so the page never flashes the wrong theme.
   Order of choice: saved choice (localStorage "dj-theme") > system setting (prefers-color-scheme) > light. */
(function () {
  var KEY = 'dj-theme', root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function saved() { try { var v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null; } catch (e) { return null; } }
  function current() { return saved() || (mq && mq.matches ? 'dark' : 'light'); }
  function sync() {
    var t = root.getAttribute('data-theme');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0E1014' : '#F9F9F9');
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
      btns[i].setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      btns[i].setAttribute('title', t === 'dark' ? 'Light mode' : 'Dark mode');
    }
  }
  function apply(t) {
    root.setAttribute('data-theme', t);
    root.style.colorScheme = t;
    sync();
    try { window.dispatchEvent(new CustomEvent('djthemechange', { detail: { theme: t } })); } catch (e) {}
  }
  apply(current());
  window.djTheme = {
    get: function () { return root.getAttribute('data-theme'); },
    set: function (t) { try { localStorage.setItem(KEY, t); } catch (e) {} apply(t); },
    toggle: function () { this.set(this.get() === 'dark' ? 'light' : 'dark'); }
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-theme-toggle]');
    if (b) window.djTheme.toggle();
  });
  document.addEventListener('DOMContentLoaded', sync);
  if (mq) { var onSys = function () { if (!saved()) apply(current()); }; if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys); }
  // other tabs, and the homepage iframe inside the React shell, follow the same choice
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(current()); });
})();
