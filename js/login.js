// ══════════════════════════════════════════════════════════════
// LOGIN UI — entry flow (welcome splash → picker → PIN → Home)
//   Verification/crypto/unlock live in auth.js; this file owns the DOM.
//   Built to kelda-login-wireframe.html (WCAG 2.1 AA + Nielsen audited).
//   House style: string concatenation, no template literals; try/catch
//   around every localStorage touch.
// ══════════════════════════════════════════════════════════════

var _lgProfiles = [];
var _lgActive   = null;   // profile object currently entering a PIN for
var _lgPin      = '';     // current PIN buffer
var _lgSetup    = null;   // null | 'set' | 'confirm'  (first-time PIN setup)
var _lgPending  = '';     // first entry while confirming a new PIN
var _lgFail     = 0;      // consecutive wrong attempts
var _lgLockTimer = null;
var _lgNote     = '';     // one-shot message to show on next PIN screen (e.g. session expired)
var _lgIntroDone = false; // welcome splash shows once per app load, not on every lock
var _LG_LOCK_KEY = 'kf_pin_lock_until';  // sessionStorage — survives reload, not PWA close

var PIN_LEN = 4;

// ── Profile model ─────────────────────────────────────────────
function _lgBuildProfiles() {
  var li = {}; try { li = load(K.lastIn) || {}; } catch(e) {}
  var p2 = (typeof hasSecondUser === 'function') && hasSecondUser();
  var defs = [{ id:'brenton', grad:'a1' }];
  if (p2) {
    defs.push({ id:'shelley', grad:'a2' });
    defs.push({ id:'joint',   grad:'a3', joint:true });
  }
  return defs.map(function(p) {
    var name = p.joint ? 'Joint'
             : (typeof getUserName === 'function' ? getUserName(p.id) : p.id);
    var init = (String(name).trim().charAt(0) || '?').toUpperCase();
    return { id:p.id, joint:!!p.joint, grad:p.grad, name:name, initials:init, lastIn: li[p.id] || 0 };
  });
}

// ── Screen switching ──────────────────────────────────────────
function _lgShow(which) {
  ['profiles','pin'].forEach(function(s) {
    var el = document.getElementById('kl-screen-' + s);
    if (el) el.style.display = (s === which) ? 'block' : 'none';
  });
}

// External entry point — boot, lock, and "Sign in" all funnel here.
function loginInit() {
  if (loggedIn) return;
  _lgStampVersion();
  _lgProfiles = _lgBuildProfiles();
  _lgPin = ''; _lgSetup = null; _lgPending = '';
  _lgRenderPicker();
  if (!_lgIntroDone) { _lgShowIntro(); return; }
  // Single-profile household → skip the picker entirely.
  if (_lgProfiles.length === 1) {
    _lgSelectProfile(_lgProfiles[0].id, true);
  } else {
    _lgShow('profiles');
  }
}

// ── Screen 0: welcome splash ──────────────────────────────────
function _lgShowIntro() {
  _lgShow(null);
  var intro = document.getElementById('kl-intro');
  if (!intro) { _lgIntroDone = true; loginInit(); return; }
  intro.hidden = false;
  intro.classList.remove('leaving');
  var btn = document.getElementById('kl-signin');
  if (btn) btn.focus({ preventScroll:true });
}

function _lgSignIn() {
  if (_lgIntroDone) return;
  _lgIntroDone = true;
  var intro = document.getElementById('kl-intro');
  loginInit();
  if (!intro) return;
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch(e) {}
  if (reduce) { intro.hidden = true; return; }
  intro.classList.add('leaving');
  setTimeout(function() { intro.hidden = true; intro.classList.remove('leaving'); }, 250);
}

// Straight to PIN, e.g. right after onboarding (the user has just seen the brand).
function loginSkipIntro() {
  _lgIntroDone = true;
  var intro = document.getElementById('kl-intro');
  if (intro) intro.hidden = true;
}

// Onboarding has just set this profile's PIN, so choosing it signs the person in:
// no splash and no second PIN entry. Opens the app through auth.js unlock(), as a
// correct PIN does; onboarding picks the page. A re-run from Settings is already in.
function loginAfterSetup(profileId) {
  loginSkipIntro();
  _lgProfiles = _lgBuildProfiles();
  _lgActive = _lgProfiles.filter(function(p){ return p.id === profileId; })[0] || _lgProfiles[0] || null;
  _lgPin = ''; _lgSetup = null; _lgPending = ''; _lgFail = 0;
  if (loggedIn) return false;
  activeProfile = _lgActive ? _lgActive.id : 'brenton';
  if (typeof unlock === 'function') unlock();
  return true;
}

// Show the semantic version in the bottom-left badge, which opens What's new.
function _lgStampVersion() {
  var el = document.getElementById('kl-version');
  if (el && typeof APP_VERSION === 'string') el.textContent = 'v' + APP_VERSION + ' · What’s new';
}

// ── Screen 1: profile picker ──────────────────────────────────
function _lgRenderPicker() {
  var list = document.getElementById('kl-profile-list');
  if (!list) return;
  list.innerHTML = '';
  _lgProfiles.forEach(function(p) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kl-profile';
    btn.setAttribute('aria-label', 'Sign in as ' + p.name);
    var meta = p.joint ? 'Combined view'
             : (p.lastIn ? 'Last in ' + relTime(p.lastIn) : 'Tap to sign in');
    btn.innerHTML =
      '<span class="kl-avatar ' + p.grad + '" aria-hidden="true">' + esc(p.initials) + '</span>' +
      '<span class="kl-profile-name">' + esc(p.name) + '</span>' +
      '<span class="kl-profile-meta">' + esc(meta) + '</span>';
    btn.addEventListener('click', function() { _lgSelectProfile(p.id, false); });
    list.appendChild(btn);
  });
  // "Add profile" tile
  var add = document.createElement('button');
  add.type = 'button';
  add.className = 'kl-add-profile';
  add.setAttribute('aria-label', 'Add a profile');
  add.innerHTML = '<span class="kl-plus" aria-hidden="true">+</span><span>Add profile</span>';
  add.addEventListener('click', _lgAddProfile);
  list.appendChild(add);
}

function _lgAddProfile() {
  var msg = 'To change who uses Kelda, sign in and open Settings → Profiles.';
  if (typeof toast === 'function') toast(msg);
  else { loginNote(msg); if (_lgActive) _lgRenderPinNote(); }
}

// ── Screen 2: PIN entry ───────────────────────────────────────
function _lgSelectProfile(id, fromSkip) {
  _lgActive = _lgProfiles.filter(function(p){ return p.id === id; })[0] || null;
  if (!_lgActive) return;
  activeProfile = id;
  _lgPin = ''; _lgPending = '';
  _lgSetup = null;

  // Joint view has no PIN — go straight in.
  if (_lgActive.joint) { loginShowWelcome(); return; }

  // Determine setup vs verify mode.
  if (typeof profileNeedsSetup === 'function' && profileNeedsSetup(id)) _lgSetup = 'set';

  // Populate the "who" header
  var av = document.getElementById('kl-pin-avatar');
  if (av) { av.textContent = _lgActive.initials; av.className = 'kl-avatar ' + _lgActive.grad; }
  var nm = document.getElementById('kl-pin-name'); if (nm) nm.textContent = _lgActive.name;

  // "Not you?" back-link + quick-switch chips only make sense with 2+ profiles.
  var back = document.getElementById('kl-back');
  if (back) back.style.display = (_lgProfiles.length > 1 && !fromSkip) ? 'flex' : 'none';
  _lgRenderSwitchStrip();
  _lgCloseForgot();
  _lgRenderDots();
  _lgSetLabel();
  _lgRenderPinNote();
  _lgApplyLockState();
  _lgShow('pin');
}

function _lgSetLabel() {
  var lbl = document.getElementById('kl-pin-label');
  if (!lbl) return;
  if (_lgSetup === 'set')      lbl.textContent = 'Set a 4-digit PIN';
  else if (_lgSetup === 'confirm') lbl.textContent = 'Confirm your PIN';
  else                         lbl.textContent = 'Enter your PIN';
  var banner = document.getElementById('kl-setup-banner');
  if (banner) banner.style.display = _lgSetup ? 'block' : 'none';
}

function _lgRenderPinNote() {
  var err = document.getElementById('kl-error');
  if (!err) return;
  if (_lgNote) { err.textContent = _lgNote; err.classList.add('show'); _lgNote = ''; }
  else { err.textContent = ''; err.classList.remove('show'); }
}

function _lgRenderSwitchStrip() {
  var strip = document.getElementById('kl-switch');
  if (!strip) return;
  strip.innerHTML = '';
  if (_lgProfiles.length < 2) return;
  _lgProfiles.forEach(function(p) {
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'kl-chip' + (_lgActive && _lgActive.id === p.id ? ' active' : '');
    chip.textContent = p.name;
    chip.setAttribute('aria-label', 'Switch to ' + p.name);
    if (_lgActive && _lgActive.id === p.id) chip.setAttribute('aria-current', 'true');
    chip.addEventListener('click', function() { _lgSelectProfile(p.id, false); });
    strip.appendChild(chip);
  });
}

function _lgRenderDots(state) {
  var wrap = document.getElementById('kl-dots');
  if (!wrap) return;
  wrap.innerHTML = '';
  for (var i = 0; i < PIN_LEN; i++) {
    var d = document.createElement('span');
    d.className = 'kl-dot' + (i < _lgPin.length ? ' filled' : '') + (state === 'error' ? ' error' : '');
    wrap.appendChild(d);
  }
  wrap.setAttribute('aria-label', _lgPin.length + ' of ' + PIN_LEN + ' digits entered');
}

// ── Keypad input ──────────────────────────────────────────────
function _lgLockedUntil() {
  try { return parseInt(sessionStorage.getItem(_LG_LOCK_KEY) || '0', 10) || 0; } catch(e) { return 0; }
}
function _lgIsLocked() { return _lgLockedUntil() > Date.now(); }

function _lgKey(d) {
  if (_lgIsLocked()) return;
  if (_lgPin.length >= PIN_LEN) return;
  _lgPin += d;
  _lgRenderDots();
  var err = document.getElementById('kl-error'); if (err) { err.textContent = ''; err.classList.remove('show'); }
  if (_lgPin.length === PIN_LEN) setTimeout(_lgSubmit, 140);
}

function _lgDel() {
  if (_lgIsLocked()) return;
  _lgPin = _lgPin.slice(0, -1);
  _lgRenderDots();
}

function _lgSubmit() {
  // Setup flow: capture, then confirm.
  if (_lgSetup === 'set') {
    _lgPending = _lgPin; _lgPin = ''; _lgSetup = 'confirm';
    _lgSetLabel(); _lgRenderDots();
    return;
  }
  if (_lgSetup === 'confirm') {
    if (_lgPin === _lgPending) {
      var toStore = _lgPin; _lgPin = '';
      setPin(_lgActive.id, toStore).then(function() { _lgFail = 0; loginShowWelcome(); });
    } else {
      _lgPending = ''; _lgPin = ''; _lgSetup = 'set';
      _lgSetLabel();
      _lgFlashError("PINs don't match — try again");
    }
    return;
  }

  // Verify flow.
  var attempt = _lgPin; _lgPin = '';
  verifyPin(_lgActive.id, attempt).then(function(res) {
    if (res.ok) {
      _lgFail = 0;
      try { sessionStorage.removeItem(_LG_LOCK_KEY); } catch(e) {}
      if (res.migrated) setTimeout(function(){ if (typeof toast === 'function') toast('🔒 Security updated'); }, 700);
      loginShowWelcome();
    } else {
      _lgFail++;
      if (_lgFail >= PIN_MAX_ATTEMPTS) { _lgStartLockout(); }
      else {
        var remaining = PIN_MAX_ATTEMPTS - _lgFail;
        _lgFlashError('Incorrect PIN — ' + remaining + ' attempt' + (remaining !== 1 ? 's' : '') + ' remaining');
      }
    }
  });
}

function _lgFlashError(msg) {
  _lgRenderDots('error');
  var err = document.getElementById('kl-error');
  if (err) { err.textContent = msg; err.classList.add('show'); }
  setTimeout(function() { _lgRenderDots(); }, 500);
}

// ── Lockout (survives reload via sessionStorage, resets on PWA close) ──
function _lgStartLockout() {
  var until = Date.now() + PIN_LOCKOUT_SECS * 1000;
  try { sessionStorage.setItem(_LG_LOCK_KEY, String(until)); } catch(e) {}
  _lgFail = 0;
  _lgApplyLockState();
}

function _lgApplyLockState() {
  var until = _lgLockedUntil();
  var banner = document.getElementById('kl-lockout');
  var keypad = document.getElementById('kl-keypad');
  clearInterval(_lgLockTimer);
  if (until <= Date.now()) {
    if (banner) { banner.classList.remove('show'); banner.textContent = ''; }
    if (keypad) keypad.querySelectorAll('button').forEach(function(b){ if (!b.classList.contains('kl-key-disabled-perm')) b.disabled = false; });
    return;
  }
  // Locked — disable keypad, show countdown.
  if (keypad) keypad.querySelectorAll('button').forEach(function(b){ b.disabled = true; });
  var tick = function() {
    var remaining = Math.ceil((_lgLockedUntil() - Date.now()) / 1000);
    if (remaining <= 0) {
      clearInterval(_lgLockTimer);
      try { sessionStorage.removeItem(_LG_LOCK_KEY); } catch(e) {}
      if (banner) { banner.classList.remove('show'); banner.textContent = ''; }
      if (keypad) keypad.querySelectorAll('button').forEach(function(b){ if (!b.classList.contains('kl-key-disabled-perm')) b.disabled = false; });
    } else if (banner) {
      banner.textContent = 'Too many attempts. Try again in ' + remaining + 's.';
      banner.classList.add('show');
    }
  };
  tick();
  _lgLockTimer = setInterval(tick, 1000);
}

// ── Back / forgot ─────────────────────────────────────────────
function _lgBack() {
  if (_lgProfiles.length <= 1) return;
  _lgPin = ''; _lgSetup = null; _lgPending = '';
  _lgProfiles = _lgBuildProfiles();
  _lgRenderPicker();
  _lgShow('profiles');
}

function _lgToggleForgot() {
  var panel = document.getElementById('kl-forgot-panel');
  var btn = document.getElementById('kl-forgot');
  if (!panel) return;
  var show = !panel.classList.contains('show');
  if (show) _lgRenderForgot();
  panel.classList.toggle('show', show);
  if (btn) btn.setAttribute('aria-expanded', String(show));
}
function _lgCloseForgot() {
  var panel = document.getElementById('kl-forgot-panel');
  var btn = document.getElementById('kl-forgot');
  if (panel) panel.classList.remove('show');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}
function _lgRenderForgot() {
  var head = document.getElementById('kl-forgot-head');
  var body = document.getElementById('kl-forgot-body');
  if (!body) return;
  var others = _lgProfiles.filter(function(p){ return !p.joint && (!_lgActive || p.id !== _lgActive.id); });
  // Honest about what the PIN is: a screen lock. Kelda's data isn't encrypted.
  if (others.length > 0) {
    var names = others.map(function(o){ return o.name; }).join(' or ');
    if (head) head.textContent = 'Someone else here can reset it.';
    body.textContent = 'Ask ' + names + ' to sign in and open Settings → Profiles → Reset PIN. '
      + 'You then choose a new PIN the next time you sign in, and your data stays as it is. '
      + 'Kelda has no online account, so there’s no email reset.';
  } else {
    if (head) head.textContent = 'This is the only profile on this device.';
    body.textContent = 'The PIN only locks Kelda’s screen. Kelda has no online account, so there’s no email reset. '
      + 'The way back is a recent backup: clear Kelda from this browser (or reinstall the app), set it up again, '
      + 'then choose Restore a backup. Without a backup, clearing Kelda removes your figures, so don’t rush: '
      + 'a PIN often comes back to you later.';
  }
}

// ── After a correct PIN: straight to Home ────────────────────
// The "Welcome back" health screen is gone: backup and import reminders are on
// Home's Worth a look instead. Kept under its old name for existing callers.
function loginShowWelcome() {
  _lgEnter('dashboard');
}

// Enter the app, then optionally route/act once the shell is up.
function _lgEnter(page, after) {
  if (typeof unlock === 'function') unlock();
  try { if (typeof go === 'function') go(page || 'dashboard'); } catch(e) {}
  if (after) setTimeout(after, 400);
}

// Called by auth.js when the session times out, before the PIN screen is shown.
function loginNote(msg) { _lgNote = msg; }

// ── Physical keyboard support (0–9, Backspace, Escape) ────────
document.addEventListener('keydown', function(e) {
  var ls = document.getElementById('login-screen');
  if (!ls || ls.classList.contains('gone')) return;
  var pin = document.getElementById('kl-screen-pin');
  if (!pin || pin.style.display === 'none') return;
  if (e.key >= '0' && e.key <= '9') { e.preventDefault(); _lgKey(e.key); }
  else if (e.key === 'Backspace') { e.preventDefault(); _lgDel(); }
  else if (e.key === 'Escape' && _lgProfiles.length > 1) { e.preventDefault(); _lgBack(); }
});

// ── Wiring (delegated; static keypad in index.html) ───────────
document.addEventListener('DOMContentLoaded', function() {
  var keypad = document.getElementById('kl-keypad');
  if (keypad) keypad.addEventListener('click', function(e) {
    var btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    if (btn.dataset.k !== undefined) _lgKey(btn.dataset.k);
    else if (btn.id === 'kl-del') _lgDel();
  });
  var signin = document.getElementById('kl-signin');   if (signin) signin.addEventListener('click', _lgSignIn);
  var back = document.getElementById('kl-back');       if (back) back.addEventListener('click', _lgBack);
  var forgot = document.getElementById('kl-forgot');   if (forgot) forgot.addEventListener('click', _lgToggleForgot);
});

// ── Compatibility shims for existing callers ──────────────────
// (onboarding and boot reference these names.)
function selProfile(p) { loginInit(); }
function showPinScreen() { loginInit(); }
function applyLoginProfileVis() { if (!loggedIn && typeof loginInit === 'function') loginInit(); }
