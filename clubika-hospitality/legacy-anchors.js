// Preserve direct links to the former English DOM studio homepage.
// No arbitrary redirects; only IDs present in the archived source are accepted.
(() => {
  'use strict';
  const legacy = new Set(["#work","#offer","#case-dental","#case-more","#photo","#services","#brief-form","#how","#how-title","#scope","#pricing","#hotel-tools","#hotel-tools-title","#contact"]);
  function redirect() {
    if ((location.pathname === '/' || location.pathname === '/index.html') && legacy.has(location.hash)) {
      location.replace('/studio/' + location.search + location.hash);
    }
  }
  redirect();
  window.addEventListener('hashchange', redirect);
})();
