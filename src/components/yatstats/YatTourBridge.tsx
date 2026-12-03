// src/components/yatstats/YatTourBridge.tsx
// Talks to the YAT?STATS corporate site when this microsite is embedded
// inside its guided-tour iframe. Does nothing on a normal top-level visit.
//
// Two jobs:
//   1. Report our real location (postMessage `YAT_LOCATION`) so the corporate
//      page's fake address bar / "Open full site" link never goes stale as
//      the visitor navigates or switches tabs inside the iframe.
//   2. Relay pinch/pan touch gestures out to the parent (`YAT_EMBED_GESTURE`,
//      `YAT_EMBED_PAN`) so a two-finger zoom over the embedded demo magnifies
//      the parent's device-preview frame instead of escaping it and zooming
//      the whole corporate page -- the standard cross-origin-iframe
//      limitation: the parent can't see touches inside another origin's
//      document on its own, so this document has to report them itself.
//
// Deliberately isolated from YatInteractivity.tsx: nothing here touches
// search, filters, flip cards, drawers or favorites. It only reads DOM
// selectors that other components already expose (#openSearch,
// #flipAllCards, etc.) to trigger their existing click handlers.

const CORPORATE_SOURCE = 'yatstats-corporate-tour';
const MICROSITE_SOURCE = 'yatstats-microsite';

// The corporate tour page will only ever run FROM yatstats.com itself (or an
// armsreach preview while it's being built) -- never from a school subdomain,
// which is always the embedded child here, not the parent doing the embedding.
const TRUSTED_PARENT_HOSTS = [
  /^(www\.)?yatstats\.com$/i,
  /^armsreach-[a-z0-9]+-arms-reach-digital-agency\.vercel\.app$/i,
  /^armsreach-git-[a-z0-9-]+-arms-reach-digital-agency\.vercel\.app$/i,
  /^armsreach-yatstats-[a-z0-9]+-arms-reach-digital-agency\.vercel\.app$/i,
  /^armsreach-yatstats-git-[a-z0-9-]+-arms-reach-digital-agency\.vercel\.app$/i,
];

export default function YatTourBridge() {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `
(function(){
  var TRUSTED_PARENT_HOSTS = ${JSON.stringify(TRUSTED_PARENT_HOSTS.map((r) => r.source))}.map(function(src){ return new RegExp(src, 'i'); });
  var CORPORATE_SOURCE = ${JSON.stringify(CORPORATE_SOURCE)};
  var MICROSITE_SOURCE = ${JSON.stringify(MICROSITE_SOURCE)};

  var embedded = true;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }
  if (!embedded) return; // Normal top-level visit -- nothing to bridge, nothing to touch.

  var trustedOrigin = null;
  var parentZoom = 1;

  function isTrustedParentOrigin(origin){
    try {
      var host = new URL(origin).hostname;
      for (var i = 0; i < TRUSTED_PARENT_HOSTS.length; i++) {
        if (TRUSTED_PARENT_HOSTS[i].test(host)) return true;
      }
      return false;
    } catch (e) { return false; }
  }

  // window.name is the one piece of state that survives a full, cross-origin
  // navigation of this exact frame -- referrer and sessionStorage do not,
  // because a same-app hop between school subdomains (hamilton.az... ->
  // basha.az...) is a brand-new origin as far as the browser is concerned.
  // Without this, trust drops to zero on every subdomain jump and can only
  // be re-established by the parent re-sending HELLO, which it only does
  // after this iframe's own 'load' event fires -- and 'load' waits for
  // every image on the new page to finish downloading, several real
  // seconds on a page like this one. Saving/restoring trust here lets a
  // fresh subdomain load report its location the instant its own script
  // runs, no round-trip required.
  var WINDOW_NAME_PREFIX = 'yat-tour-trust:';
  var WINDOW_NAME_TTL_MS = 10 * 60 * 1000;

  function saveTrustToWindowName(origin){
    try { window.name = WINDOW_NAME_PREFIX + JSON.stringify({ origin: origin, at: Date.now() }); } catch (e) {}
  }

  function loadTrustFromWindowName(){
    try {
      if (typeof window.name !== 'string' || window.name.indexOf(WINDOW_NAME_PREFIX) !== 0) return null;
      var data = JSON.parse(window.name.slice(WINDOW_NAME_PREFIX.length));
      if (!data || typeof data.origin !== 'string' || typeof data.at !== 'number') return null;
      if (Date.now() - data.at > WINDOW_NAME_TTL_MS) return null;
      if (!isTrustedParentOrigin(data.origin)) return null;
      return data.origin;
    } catch (e) { return null; }
  }

  // Seed trust from the referrer immediately, so the very first location
  // report doesn't have to wait for the parent's HELLO round-trip. This is
  // best-effort only -- a strict Referrer-Policy can leave it empty -- and
  // is always reconfirmed (or corrected) the moment any validated message
  // actually arrives below.
  try {
    if (document.referrer) {
      var referrerOrigin = new URL(document.referrer).origin;
      if (isTrustedParentOrigin(referrerOrigin)) trustedOrigin = referrerOrigin;
    }
  } catch (e) {}

  // Referrer only carries the *immediate* previous page, which after a
  // subdomain hop is the last microsite page, not the original corporate
  // parent -- so fall back to the trust this same frame already earned.
  if (!trustedOrigin) trustedOrigin = loadTrustFromWindowName();
  if (trustedOrigin) saveTrustToWindowName(trustedOrigin);

  function report(type, extra){
    if (!trustedOrigin) return;
    var payload = { source: MICROSITE_SOURCE, type: type, href: window.location.href };
    if (extra) { for (var k in extra) payload[k] = extra[k]; }
    try { window.parent.postMessage(payload, trustedOrigin); } catch (e) {}
  }

  function reportLocation(){ report('YAT_LOCATION'); }

  var lastHref = window.location.href;
  function checkHref(){
    if (window.location.href !== lastHref) {
      lastHref = window.location.href;
      reportLocation();
    }
  }
  window.addEventListener('hashchange', checkHref);
  window.addEventListener('popstate', checkHref);
  window.addEventListener('pageshow', checkHref);

  // Next's router (and any in-app tab switcher) drives navigation through
  // these two calls; patching them catches a location change the instant it
  // happens instead of waiting on a poll tick.
  var originalPushState = window.history.pushState;
  var originalReplaceState = window.history.replaceState;
  window.history.pushState = function(){
    var result = originalPushState.apply(window.history, arguments);
    checkHref();
    return result;
  };
  window.history.replaceState = function(){
    var result = originalReplaceState.apply(window.history, arguments);
    checkHref();
    return result;
  };
  // Belt-and-suspenders: none of the above is guaranteed to fire for every
  // possible way a hash or path can change, so a light poll backstops it.
  setInterval(checkHref, 600);

  function firstMatchingElement(selector){
    if (!selector) return null;
    var candidates = String(selector).split(',').map(function(value){ return value.trim(); }).filter(Boolean);
    for (var i = 0; i < candidates.length; i++) {
      try {
        var found = document.querySelector(candidates[i]);
        if (found) return found;
      } catch (e) {}
    }
    return null;
  }

  function sameDocumentTarget(href){
    if (!href) return null;
    try {
      var target = new URL(href, window.location.href);
      if (target.origin !== window.location.origin) return null;
      return target;
    } catch (e) { return null; }
  }

  function closeTourDrawers(exceptAction){
    try {
      var body = document.body;
      if (!body) return;
      if (exceptAction !== 'openSearch') body.classList.remove('drawer-left-open', 'yat-left-search-mode');
      if (exceptAction !== 'openLogin') body.classList.remove('drawer-account-open');
      if (exceptAction !== 'openFavorites') body.classList.remove('drawer-favorites-open');
      body.classList.remove('drawer-sort-open', 'drawer-right-open', 'drawer-contribute-open', 'drawer-story-open');
      var anyOpen = body.classList.contains('drawer-left-open')
        || body.classList.contains('drawer-account-open')
        || body.classList.contains('drawer-favorites-open')
        || body.classList.contains('drawer-sort-open')
        || body.classList.contains('drawer-right-open')
        || body.classList.contains('drawer-contribute-open')
        || body.classList.contains('drawer-story-open');
      if (!anyOpen) body.classList.remove('drawer-open');
    } catch (e) {}
  }

  function runTourAction(action, selector, href){
    try {
      closeTourDrawers(action);
      var el = firstMatchingElement(selector);
      if (el && (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button')) {
        el.click();
        return true;
      }

      // Player-card containers are intentionally not clicked here: their normal
      // click behavior flips the card. The corporate tour's profile stop needs
      // deterministic navigation to the profile instead.
      if (action === 'openPlayerProfile' && href) {
        try {
          var profileTarget = new URL(href, window.location.href);
          var currentPath = window.location.pathname.replace(/\/$/, '');
          var profilePath = profileTarget.pathname.replace(/\/$/, '');
          if (profileTarget.origin === window.location.origin
              && profilePath === currentPath
              && profileTarget.search === window.location.search) return true;
        } catch (e) {}
        window.location.assign(href);
        return true;
      }

      var target = sameDocumentTarget(href);
      if (target) {
        var currentPath = window.location.pathname.replace(/\/$/, '');
        var targetPath = target.pathname.replace(/\/$/, '');
        if (targetPath !== currentPath || target.search !== window.location.search) {
          window.location.assign(target.href);
          return true;
        }
        if (target.hash) {
          window.location.hash = target.hash;
          checkHref();
          return true;
        }
      }

      if (el && el.id) {
        window.location.hash = el.id;
        checkHref();
        return true;
      }

      // Last-resort hash fallback for selectors such as #sec-alltime or
      // #playerCareerImages when the element mounts after the first message.
      if (selector) {
        var simple = String(selector).split(',').map(function(value){ return value.trim(); }).find(function(value){
          return /^#[A-Za-z][A-Za-z0-9_:-]*$/.test(value);
        });
        if (simple) {
          window.location.hash = simple.slice(1);
          checkHref();
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  window.addEventListener('message', function(event){
    var data = event.data;
    if (!data || data.source !== CORPORATE_SOURCE) return;
    if (!isTrustedParentOrigin(event.origin)) return;
    trustedOrigin = event.origin;
    saveTrustToWindowName(trustedOrigin);

    if (data.type === 'YAT_TOUR_HELLO') {
      report('YAT_TOUR_ACK');
      reportLocation();
      return;
    }
    if (data.type === 'YAT_REQUEST_LOCATION') { reportLocation(); return; }
    if (data.type === 'YAT_TOUR_ACTION') {
      var ok = runTourAction(data.action, data.selector, data.href);
      report('YAT_TOUR_ACTION_RESULT', {
        requestId: data.requestId || null,
        action: data.action || null,
        topic: data.topic || null,
        ok: ok
      });
      return;
    }
    if (data.type === 'YAT_EMBED_ZOOM_STATE') {
      var z = Number(data.zoom);
      if (isFinite(z) && z > 0) parentZoom = z;
      return;
    }
  });

  if (trustedOrigin) reportLocation();

  // ---- Pinch-to-zoom / pan relay, contained to this document's own touches ----
  var clamp = function(v, min, max){ return Math.min(max, Math.max(min, v)); };
  var point = function(t){ return { x: t.clientX, y: t.clientY }; };
  var dist = function(a, b){ return Math.hypot(a.x - b.x, a.y - b.y); };
  var center = function(a, b){ return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  var fraction = function(pt){
    return {
      x: clamp(pt.x / Math.max(1, window.innerWidth), 0, 1),
      y: clamp(pt.y / Math.max(1, window.innerHeight), 0, 1)
    };
  };

  var pinchActive = false;
  var pinchStartDist = 0;
  var pinchCenter = { x: .5, y: .5 };
  var panPoint = null;
  var panMoved = false;
  var panActive = false;
  var lastTapAt = 0;

  document.addEventListener('touchstart', function(e){
    if (!trustedOrigin) return; // Not yet handshaken with a verified parent -- leave native behavior alone.
    if (e.touches.length === 2) {
      pinchActive = true;
      panActive = false;
      panPoint = null;
      var a = point(e.touches[0]), b = point(e.touches[1]);
      pinchStartDist = dist(a, b) || 1;
      pinchCenter = fraction(center(a, b));
      report('YAT_EMBED_GESTURE', { phase: 'start' });
      e.preventDefault();
    } else if (e.touches.length === 1 && !pinchActive) {
      panPoint = point(e.touches[0]);
      panMoved = false;
    }
  }, { passive: false, capture: true });

  document.addEventListener('touchmove', function(e){
    if (!trustedOrigin) return;
    if (pinchActive && e.touches.length === 2) {
      var a = point(e.touches[0]), b = point(e.touches[1]);
      var d = dist(a, b) || 1;
      report('YAT_EMBED_GESTURE', { phase: 'change', scale: d / pinchStartDist, centerX: pinchCenter.x, centerY: pinchCenter.y });
      e.preventDefault();
    } else if (!pinchActive && panPoint && e.touches.length === 1 && parentZoom > 1.001) {
      var p = point(e.touches[0]);
      var dx = p.x - panPoint.x, dy = p.y - panPoint.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) panMoved = true;
      if (!panActive) { panActive = true; report('YAT_EMBED_PAN', { phase: 'start' }); }
      report('YAT_EMBED_PAN', { phase: 'change', deltaX: dx, deltaY: dy });
      e.preventDefault();
    }
  }, { passive: false, capture: true });

  function endTouch(e){
    if (pinchActive) { pinchActive = false; report('YAT_EMBED_GESTURE', { phase: 'end' }); }
    if (panActive) { report('YAT_EMBED_PAN', { phase: 'end' }); }

    // A clean tap (no drag) while already zoomed in, twice in quick
    // succession, resets the zoom -- the same convention as a native photo
    // viewer, and proven out already in the version of this component that
    // briefly ran in production.
    if (panPoint && !panMoved && !panActive && parentZoom > 1.001) {
      var now = Date.now();
      if (now - lastTapAt < 320) {
        report('YAT_EMBED_ZOOM_RESET');
        lastTapAt = 0;
      } else {
        lastTapAt = now;
      }
    }

    panActive = false;
    panPoint = null;
  }
  document.addEventListener('touchend', endTouch, { passive: true, capture: true });
  document.addEventListener('touchcancel', endTouch, { passive: true, capture: true });
})();
        `,
      }}
    />
  );
}
