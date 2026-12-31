// =========================================================================
// FITGIT PRO v3 — CORE APPLICATION LOGIC
// =========================================================================

const STORAGE_KEY = 'fitGitPro_v3';

let state = {
  scheduleMode: 4,
  activeDayId: 'day1',
  activeTab: 'workout',
  swaps: JSON.parse(JSON.stringify(DEFAULT_BACKUP.swaps)),
  todaySets: {},
  notes: {},
  warmupDone: {},
  logs: JSON.parse(JSON.stringify(DEFAULT_BACKUP.logs)),
  prs: JSON.parse(JSON.stringify(DEFAULT_BACKUP.prs)),
  demoActive: false,
  savedRealLogs: null
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      state = { ...state, ...parsed };
      // Ensure Adib's real backup log & PRs exist if empty
      if (!Object.keys(state.logs || {}).length) state.logs = JSON.parse(JSON.stringify(DEFAULT_BACKUP.logs));
      if (!Object.keys(state.prs || {}).length) state.prs = JSON.parse(JSON.stringify(DEFAULT_BACKUP.prs));
    }
  } catch (e) {}

  // If opened from a portable offline HTML file, safely merge its embedded snapshot without wiping local edits
  try {
    const emb = document.getElementById('fitgit-embedded-data');
    if (emb && emb.textContent.trim()) {
      const embeddedData = JSON.parse(emb.textContent);
      smartMergeData(embeddedData, { silent: true });
      saveState();
    }
  } catch (e) {}
}

// =========================================================================
// OFFLINE PORTABLE HTML, SMART MERGE SYNC & PWA INSTALL
// =========================================================================
let deferredInstallPrompt = null;

function buildBackupPayload() {
  return {
    app: 'fitgit-pro',
    version: 4,
    exportedAt: new Date().toISOString(),
    scheduleMode: state.scheduleMode,
    activeDayId: state.activeDayId,
    logs: state.logs || {},
    prs: state.prs || {},
    swaps: state.swaps || {},
    notes: state.notes || {},
    todaySets: state.todaySets || {},
    warmupDone: state.warmupDone || {}
  };
}

function estimate1RM(weight, reps) {
  const w = Number(weight) || 0;
  const r = Math.max(1, Number(reps) || 1);
  return r === 1 ? Math.round(w) : Math.round(w * (1 + r / 30));
}

function smartMergeData(incoming, opts = {}) {
  const stats = { addedLogs: 0, updatedLogs: 0, addedPrs: 0, updatedPrs: 0, addedNotes: 0 };
  if (!incoming || typeof incoming !== 'object') return stats;

  if (!state.logs || typeof state.logs !== 'object') state.logs = {};
  if (!state.prs || typeof state.prs !== 'object') state.prs = {};
  if (!state.swaps || typeof state.swaps !== 'object') state.swaps = {};
  if (!state.notes || typeof state.notes !== 'object') state.notes = {};
  if (!state.todaySets || typeof state.todaySets !== 'object') state.todaySets = {};
  if (!state.warmupDone || typeof state.warmupDone !== 'object') state.warmupDone = {};

  // Merge workout logs non-destructively
  if (incoming.logs && typeof incoming.logs === 'object') {
    Object.entries(incoming.logs).forEach(([iso, entry]) => {
      if (!entry || typeof entry !== 'object') return;
      const cur = state.logs[iso];
      if (!cur) {
        state.logs[iso] = entry;
        stats.addedLogs++;
      } else {
        const curVol = Number(cur.volume) || 0;
        const incVol = Number(entry.volume) || 0;
        const curSets = Number(cur.setsCompleted) || 0;
        const incSets = Number(entry.setsCompleted) || 0;
        if (incVol > curVol || (incVol === curVol && incSets > curSets)) {
          state.logs[iso] = { ...cur, ...entry };
          stats.updatedLogs++;
        }
      }
    });
  }

  // Merge PRs: always keep the highest estimated 1RM per exercise
  if (incoming.prs && typeof incoming.prs === 'object') {
    Object.entries(incoming.prs).forEach(([exKey, pr]) => {
      if (!pr || typeof pr !== 'object') return;
      const cur = state.prs[exKey];
      const inc1rm = Number(pr.e1rm) || estimate1RM(pr.weight, pr.reps);
      if (!cur) {
        state.prs[exKey] = { ...pr, e1rm: inc1rm };
        stats.addedPrs++;
      } else {
        const cur1rm = Number(cur.e1rm) || estimate1RM(cur.weight, cur.reps);
        if (inc1rm > cur1rm) {
          state.prs[exKey] = { ...cur, ...pr, e1rm: inc1rm };
          stats.updatedPrs++;
        }
      }
    });
  }

  // Merge swaps (only fill missing keys)
  if (incoming.swaps && typeof incoming.swaps === 'object') {
    Object.entries(incoming.swaps).forEach(([k, v]) => {
      if (v && !state.swaps[k]) state.swaps[k] = v;
    });
  }

  // Merge notes (keep existing non-empty notes; add missing ones)
  if (incoming.notes && typeof incoming.notes === 'object') {
    Object.entries(incoming.notes).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim() && !(state.notes[k] && String(state.notes[k]).trim())) {
        state.notes[k] = v;
        stats.addedNotes++;
      }
    });
  }

  // Merge todaySets (only fill missing exercise entries)
  if (incoming.todaySets && typeof incoming.todaySets === 'object') {
    Object.entries(incoming.todaySets).forEach(([k, v]) => {
      if (v && !state.todaySets[k]) state.todaySets[k] = v;
    });
  }

  // Merge warmup flags
  if (incoming.warmupDone && typeof incoming.warmupDone === 'object') {
    Object.entries(incoming.warmupDone).forEach(([k, v]) => {
      if (v) state.warmupDone[k] = true;
    });
  }

  if (!opts.silent) {
    saveState();
  }
  return stats;
}

function extractPayloadFromText(text) {
  const trimmed = String(text || '').trim();
  const scriptMatch = trimmed.match(/<script[^>]*id=["']fitgit-embedded-data["'][^>]*>([\s\S]*?)<\/script>/i);
  if (scriptMatch && scriptMatch[1]) {
    return JSON.parse(scriptMatch[1].trim());
  }
  return JSON.parse(trimmed);
}

function downloadJsonBackup() {
  const blob = new Blob([JSON.stringify(buildBackupPayload(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fitgit-pro-adib-${getTodayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('فایل بکاپ JSON دانلود شد 📥');
}

function handleSyncFileUpload(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const parsed = extractPayloadFromText(ev.target.result);
      const s = smartMergeData(parsed);
      renderWorkoutView();
      renderHeatmapView();
      if (state.activeTab === 'reports') renderReportsView();
      updateSyncModalStats();
      const totalChanges = s.addedLogs + s.updatedLogs + s.addedPrs + s.updatedPrs + s.addedNotes;
      if (totalChanges === 0) {
        showToast('فایل بررسی شد؛ همه اطلاعات قبلاً به‌روز بودند ✓');
      } else {
        const parts = [];
        if (s.addedLogs) parts.push(`+${s.addedLogs} جلسه جدید`);
        if (s.updatedLogs) parts.push(`${s.updatedLogs} جلسه ارتقایافته`);
        if (s.addedPrs) parts.push(`+${s.addedPrs} رکورد جدید`);
        if (s.updatedPrs) parts.push(`${s.updatedPrs} PR بهتر`);
        showToast(`ادغام هوشمند انجام شد: ${parts.join('، ')} ✓`);
      }
    } catch (err) {
      showToast('فایل معتبر نبود! لطفاً فایل JSON یا HTML آفلاین فیت‌گیت را انتخاب کنید.');
    }
  };
  reader.readAsText(file);
}

async function exportOfflineHtml() {
  showToast('در حال ساخت فایل آفلاین HTML...');
  try {
    const safeJson = JSON.stringify(buildBackupPayload()).replace(/<\/script/gi, '<\\/script');
    let htmlText = '';
    let cssText = '';
    let dataJs = '';
    let appJs = '';

    const canFetch = location.protocol === 'http:' || location.protocol === 'https:';
    if (canFetch) {
      const [hRes, cRes, dRes, aRes] = await Promise.all([
        fetch('./index.html', { cache: 'no-store' }),
        fetch('./css/styles.css', { cache: 'no-store' }),
        fetch('./js/data.js', { cache: 'no-store' }),
        fetch('./js/app.js', { cache: 'no-store' })
      ]);
      htmlText = await hRes.text();
      cssText = await cRes.text();
      dataJs = await dRes.text();
      appJs = await aRes.text();
    } else {
      // Fallback when exporting again from inside an already-offline HTML file!
      htmlText = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
    }

    // Remove any previously embedded data tag before adding the fresh one
    htmlText = htmlText.replace(/<script[^>]*id=["']fitgit-embedded-data["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');
    htmlText = htmlText.replace(/<div[^>]*id=["']offline-portable-banner["'][^>]*>[\s\S]*?<\/div>\s*/gi, '');

    if (canFetch) {
      const originBase = location.href.replace(/\/[^/]*(\?.*)?(#.*)?$/, '/');
      htmlText = htmlText.replace(/<link rel="stylesheet" href="css\/styles\.css"\s*\/?>/i, `<style>\n${cssText}\n</style>`);
      htmlText = htmlText.replace(/<script src="js\/data\.js"><\/script>/i, `<script>\n${dataJs.replace(/<\/script/gi, '<\\/script')}\n</script>`);
      htmlText = htmlText.replace(/<script src="js\/app\.js"><\/script>/i, `<script id="fitgit-embedded-data" type="application/json">${safeJson}</script>\n<script>\n${appJs.replace(/<\/script/gi, '<\\/script')}\n</script>`);
      htmlText = htmlText.replace(/src="assets\//g, `src="${originBase}assets/`);
      htmlText = htmlText.replace(/href="\/1rm\/"/g, `href="${originBase}1rm/"`);
    } else {
      htmlText = htmlText.replace(/<\/body>/i, `<script id="fitgit-embedded-data" type="application/json">${safeJson}</script>\n</body>`);
    }

    const bannerHtml = `<div id="offline-portable-banner" class="offline-portable-bar"><span>📦 نسخه آفلاین پرتابل • خروجی گرفته شده در ${formatPersianDate(getTodayISO())} — تغییرات در مرورگر ذخیره می‌شوند.</span><button type="button" onclick="if(typeof downloadJsonBackup==='function') downloadJsonBackup();">خروجی JSON برای آپلود</button></div>\n`;
    htmlText = htmlText.replace(/<body([^>]*)>/i, `<body$1>\n${bannerHtml}`);

    const blob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fitgit-pro-offline-${getTodayISO()}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('فایل آفلاین HTML با تمام دیتای فعلی دانلود شد! 🚀');
  } catch (err) {
    showToast('ساخت فایل آفلاین انجام نشد؛ از خروجی JSON استفاده کنید.');
  }
}

function updateSyncModalStats() {
  const logsEl = document.getElementById('sync-stat-logs');
  const prsEl = document.getElementById('sync-stat-prs');
  const notesEl = document.getElementById('sync-stat-notes');
  if (logsEl) logsEl.textContent = Object.keys(state.logs || {}).length;
  if (prsEl) prsEl.textContent = Object.keys(state.prs || {}).length;
  if (notesEl) notesEl.textContent = Object.values(state.notes || {}).filter(v => String(v || '').trim()).length;
}

function updateNetworkStatus() {
  const online = navigator.onLine !== false;
  const dot = document.getElementById('net-status-dot');
  const badge = document.getElementById('sync-net-badge');
  if (dot) {
    dot.classList.toggle('online', online);
    dot.classList.toggle('offline', !online);
  }
  if (badge) {
    if (online) {
      badge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1.5';
      badge.innerHTML = '<span class="net-dot online"></span>آنلاین • آماده کش آفلاین';
    } else {
      badge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1.5';
      badge.innerHTML = '<span class="net-dot offline"></span>حالت آفلاین • ذخیره محلی فعال';
    }
  }
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

function getTodayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatPersianDate(isoStr) {
  try {
    return new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(isoStr + 'T12:00:00'));
  } catch (e) { return isoStr; }
}

function showToast(msg) {
  const box = document.getElementById('toast-box');
  document.getElementById('toast-msg').textContent = msg;
  box.classList.remove('translate-y-20', 'opacity-0');
  box.classList.add('translate-y-0', 'opacity-100');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    box.classList.add('translate-y-20', 'opacity-0');
    box.classList.remove('translate-y-0', 'opacity-100');
  }, 2800);
}

// =========================================================================
// TIMERS & REALISTIC GIF PLAYER ENGINE
// =========================================================================
let sessionSeconds = 0, sessionInterval = null;
let restSeconds = 0, restInterval = null;

let gifInterval = null, gifPaused = false, gifSpeedMs = 1350, gifShowingB = false, gifCompareMode = false;

function startGifLoop() {
  if (gifInterval) clearInterval(gifInterval);
  if (gifPaused || gifCompareMode) return;
  gifInterval = setInterval(() => {
    gifShowingB = !gifShowingB;
    const imgA = document.getElementById('gif-img-a');
    const imgB = document.getElementById('gif-img-b');
    const pill = document.getElementById('gif-phase-pill');
    if (gifShowingB) {
      imgA.classList.replace('gif-frame-visible', 'gif-frame-hidden');
      imgB.classList.replace('gif-frame-hidden', 'gif-frame-visible');
      pill.textContent = 'فاز ۲: اوج انقباض (Concentric)';
      pill.className = 'absolute bottom-3 right-3 px-3 py-1 rounded-full bg-emerald-600/95 text-white text-[11px] font-extrabold backdrop-blur-md shadow-md';
    } else {
      imgB.classList.replace('gif-frame-visible', 'gif-frame-hidden');
      imgA.classList.replace('gif-frame-hidden', 'gif-frame-visible');
      pill.textContent = 'فاز ۱: شروع و کشش (Eccentric)';
      pill.className = 'absolute bottom-3 right-3 px-3 py-1 rounded-full bg-slate-900/85 text-white text-[11px] font-extrabold backdrop-blur-md shadow-md';
    }
  }, gifSpeedMs);
}

function stopGifLoop() {
  if (gifInterval) { clearInterval(gifInterval); gifInterval = null; }
}

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.35);
  } catch (e) {}
}

function formatMMSS(sec) {
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

function toggleSessionTimer() {
  const icon = document.getElementById('session-play-icon');
  if (sessionInterval) {
    clearInterval(sessionInterval); sessionInterval = null;
    icon.setAttribute('data-lucide', 'play');
  } else {
    sessionInterval = setInterval(() => {
      sessionSeconds++;
      document.getElementById('session-timer-display').textContent = formatMMSS(sessionSeconds);
    }, 1000);
    icon.setAttribute('data-lucide', 'pause');
  }
  lucide.createIcons();
}

function startRestTimer(seconds) {
  if (restInterval) clearInterval(restInterval);
  restSeconds = seconds;
  document.getElementById('rest-timer-display').textContent = formatMMSS(restSeconds);
  restInterval = setInterval(() => {
    restSeconds--;
    if (restSeconds <= 0) {
      clearInterval(restInterval); restInterval = null; restSeconds = 0;
      document.getElementById('rest-timer-display').textContent = '00:00';
      playBeep();
      showToast('زمان استراحت تموم شد! بزن بریم ست بعدی 💪');
    } else {
      document.getElementById('rest-timer-display').textContent = formatMMSS(restSeconds);
    }
  }, 1000);
}

// =========================================================================
// 1RM & BARBELL PLATE CALCULATOR
// =========================================================================
function updateCalculator() {
  const w = Math.max(0, Number(document.getElementById('calc-weight').value) || 0);
  const r = Math.max(1, Number(document.getElementById('calc-reps').value) || 1);
  const bar = Number(document.getElementById('calc-bar').value) || 20;

  const e1rm = r === 1 ? Math.round(w) : Math.round(w * (1 + r / 30));
  document.getElementById('calc-1rm-val').textContent = `${e1rm} kg`;
  document.getElementById('calc-plate-target').textContent = w;

  const zones = [
    { pct: 90, label: 'قدرتی (۳-۴)' },
    { pct: 80, label: 'هایپرتروفی (۷-۸)' },
    { pct: 75, label: 'حجم (۱۰)' },
    { pct: 65, label: 'استقامت (۱۵)' }
  ];
  document.getElementById('calc-zones').innerHTML = zones.map(z => `
    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
      <div class="text-[10px] font-bold text-slate-400">${z.pct}%</div>
      <div class="text-sm font-black font-mono text-slate-900 mt-0.5">${Math.round((e1rm * z.pct) / 100)} kg</div>
      <div class="text-[9px] text-emerald-700 font-bold mt-0.5">${z.label}</div>
    </div>
  `).join('');

  // Plates per side
  const vis = document.getElementById('calc-plates-visual');
  const txt = document.getElementById('calc-plates-text');
  if (w <= bar) {
    vis.innerHTML = `<span class="text-xs font-bold text-slate-400">فقط خود میله (${bar} kg) بدون صفحه</span>`;
    txt.textContent = '';
    return;
  }

  let perSide = (w - bar) / 2;
  const available = [
    { kg: 20, cls: 'h-14 w-7 bg-blue-600 text-white' },
    { kg: 15, cls: 'h-12 w-7 bg-amber-500 text-white' },
    { kg: 10, cls: 'h-11 w-6 bg-emerald-600 text-white' },
    { kg: 5,  cls: 'h-10 w-6 bg-slate-800 text-white' },
    { kg: 2.5, cls: 'h-9 w-6 bg-rose-500 text-white' },
    { kg: 1.25, cls: 'h-8 w-6 bg-slate-400 text-white' }
  ];
  const chosen = [];
  for (const p of available) {
    while (perSide >= p.kg - 0.01) {
      chosen.push(p);
      perSide -= p.kg;
    }
  }
  if (!chosen.length) {
    vis.innerHTML = `<span class="text-xs text-slate-400">وزنه کمتر از کوچک‌ترین صفحه است</span>`;
    txt.textContent = '';
    return;
  }
  vis.innerHTML = chosen.map(p => `
    <div class="${p.cls} rounded-md flex items-center justify-center text-[10px] font-black font-mono shadow-sm">${p.kg}</div>
  `).join('');
  txt.textContent = `هر طرف هالتر: ${chosen.map(p => p.kg + 'kg').join(' + ')} (میله ${bar}kg)`;
}

// =========================================================================
// WORKOUT TAB RENDERING (PROGRESSIVE OVERLOAD HINTS + ADD/REMOVE SET + NOTES)
// =========================================================================
function getVisibleDays() {
  return state.scheduleMode === 3 ? WORKOUT_DAYS.slice(0, 3) : WORKOUT_DAYS;
}

function getActiveExerciseOption(ex) {
  return ex.options[state.swaps[ex.id] || 0] || ex.options[0];
}

function ensureExerciseSets(ex) {
  if (!state.todaySets[ex.id] || !state.todaySets[ex.id].length) {
    const defaultReps = parseInt(ex.reps) || 10;
    state.todaySets[ex.id] = Array.from({ length: ex.sets }, () => ({ weight: '', reps: defaultReps, done: false }));
  }
  return state.todaySets[ex.id];
}

function renderMiniGitHubStrip() {
  const strip = document.getElementById('mini-gh-strip');
  if (!strip) return;
  const today = new Date();
  let html = '';
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const log = state.logs[iso];
    const lvl = log ? Math.min(4, Math.max(1, log.intensity || 3)) : 0;
    html += `<span class="w-3 h-3 rounded-sm gh-lvl-${lvl} ${i === 0 ? 'ring-1 ring-sky-500' : ''}" title="${formatPersianDate(iso)}"></span>`;
  }
  strip.innerHTML = html;
}

function renderDaySelector() {
  const container = document.getElementById('day-selector');
  const days = getVisibleDays();
  if (!days.some(d => d.id === state.activeDayId)) state.activeDayId = days[0].id;

  container.className = state.scheduleMode === 3
    ? 'grid grid-cols-1 sm:grid-cols-3 gap-3.5'
    : 'grid grid-cols-2 md:grid-cols-4 gap-3.5';

  container.innerHTML = days.map(day => {
    const isActive = day.id === state.activeDayId;
    const totalSets = day.exercises.reduce((a, e) => a + (state.todaySets[e.id]?.length || e.sets), 0);
    const doneSets = day.exercises.reduce((a, e) => a + (state.todaySets[e.id] || []).filter(s => s.done).length, 0);
    const pct = totalSets ? Math.round((doneSets / totalSets) * 100) : 0;

    return `
      <button data-day-select="${day.id}" class="text-right rounded-3xl overflow-hidden soft-card soft-card-hover cursor-pointer transition ${
        isActive ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-[#f4f6f9]' : 'opacity-90 hover:opacity-100'
      }">
        <div class="relative h-24 sm:h-28 w-full overflow-hidden">
          <img src="${day.image}" alt="${day.title}" class="w-full h-full object-cover" />
          <div class="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-slate-900/20 to-transparent"></div>
          <div class="absolute top-2.5 right-2.5">
            <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${isActive ? 'bg-emerald-500 text-white' : 'bg-white/95 text-slate-900'}">${day.shortTitle}</span>
          </div>
          <span class="absolute top-2.5 left-2.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900/65 text-white backdrop-blur-sm">${day.duration} دقیقه</span>
          <div class="absolute bottom-2 right-3 left-3 text-white">
            <div class="text-xs sm:text-sm font-black truncate">${day.title}</div>
          </div>
        </div>
        <div class="p-3 bg-white">
          <div class="text-[11px] text-slate-500 truncate">${day.subtitle}</div>
          <div class="flex items-center gap-2 mt-2">
            <div class="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div class="h-full bg-emerald-500 rounded-full transition-all duration-300" style="width:${pct}%"></div>
            </div>
            <span class="text-[10px] font-bold text-emerald-700">${pct}%</span>
          </div>
        </div>
      </button>
    `;
  }).join('');

  container.querySelectorAll('[data-day-select]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeDayId = btn.dataset.daySelect;
      saveState();
      renderWorkoutView();
    });
  });
}

function updateProgressUI() {
  const day = WORKOUT_DAYS.find(d => d.id === state.activeDayId);
  const totalSets = day.exercises.reduce((a, e) => a + (state.todaySets[e.id]?.length || e.sets), 0);
  const doneSets = day.exercises.reduce((a, e) => a + (state.todaySets[e.id] || []).filter(s => s.done).length, 0);
  document.getElementById('active-day-progress').textContent = (totalSets ? Math.round((doneSets / totalSets) * 100) : 0) + '%';
}

function renderWorkoutView() {
  renderDaySelector();
  renderMiniGitHubStrip();
  const day = WORKOUT_DAYS.find(d => d.id === state.activeDayId);
  document.getElementById('warmup-text').textContent = day.warmup;

  const warmupBtn = document.getElementById('btn-warmup-done');
  const isWarmupDone = !!state.warmupDone[day.id];
  warmupBtn.className = isWarmupDone
    ? 'shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border border-emerald-300 bg-emerald-50 text-emerald-700 transition flex items-center gap-1.5 cursor-pointer'
    : 'shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 transition flex items-center gap-1.5 cursor-pointer';
  warmupBtn.innerHTML = `<i data-lucide="check" class="w-4 h-4"></i><span>${isWarmupDone ? 'گرم شد ✓' : 'گرم کردم'}</span>`;

  const list = document.getElementById('exercises-list');
  list.innerHTML = day.exercises.map((ex, idx) => {
    const activeOpt = getActiveExerciseOption(ex);
    const sets = ensureExerciseSets(ex);
    const allDone = sets.every(s => s.done);
    const frames = REAL_FRAMES[activeOpt.anim] || REAL_FRAMES.press;
    const exVolume = sets.reduce((sum, s) => sum + (s.done ? (Number(s.weight) || 0) * (Number(s.reps) || 0) : 0), 0);
    const pr = state.prs[activeOpt.name];
    const nextWeight = pr ? (pr.weight >= 20 ? pr.weight + 2.5 : pr.weight + 1) : null;
    const noteVal = state.notes[ex.id] || '';

    return `
      <div class="soft-card rounded-3xl p-4 sm:p-5 transition ${allDone ? 'border-emerald-300 bg-emerald-50/25' : ''}">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 pb-4 border-b border-slate-100">
          <div class="flex items-center gap-3.5">
            <button data-open-guide="${ex.id}" class="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-slate-50 border border-slate-200 shrink-0 group cursor-pointer shadow-sm" title="مشاهده گیف واقعی حرکت">
              <img src="${frames.b}" alt="${activeOpt.name}" class="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
              <div class="absolute inset-0 bg-slate-900/15 group-hover:bg-slate-900/30 transition flex items-end justify-center pb-1">
                <span class="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-emerald-500 text-white shadow flex items-center gap-0.5">
                  <i data-lucide="play" class="w-2.5 h-2.5 fill-current"></i>
                  GIF
                </span>
              </div>
            </button>

            <div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="w-5 h-5 rounded-md ${allDone ? 'bg-emerald-500 text-white' : 'bg-slate-900 text-white'} font-black text-[11px] inline-flex items-center justify-center">${idx + 1}</span>
                <h4 class="text-sm sm:text-base font-extrabold text-slate-900">${activeOpt.name}</h4>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">${activeOpt.equip}</span>
                ${(state.swaps[ex.id] || 0) > 0 ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">جایگزین‌شده</span>' : ''}
              </div>
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 mt-1.5">
                <span class="text-emerald-700 font-bold">${ex.muscle}</span>
                <span>• ${sets.length} ست × ${ex.reps} تکرار</span>
                <span>• استراحت: ${ex.rest} ثانیه</span>
                <span>• ${ex.rir}</span>
                ${exVolume > 0 ? `<span class="text-slate-800 font-extrabold bg-emerald-100/70 px-2 py-0.5 rounded-full">${exVolume.toLocaleString('fa-IR')} kg</span>` : ''}
              </div>
              ${pr ? `
                <div class="inline-flex flex-wrap items-center gap-1.5 mt-2 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[11px]">
                  <i data-lucide="trending-up" class="w-3.5 h-3.5 text-emerald-600"></i>
                  <span class="text-slate-600">رکورد قبلی: <strong class="text-slate-900 font-mono">${pr.weight}kg × ${pr.reps}</strong></span>
                  <span class="text-emerald-700 font-extrabold">• هدف اضافه بار: ${nextWeight}kg یا ${pr.reps + 1} تکرار</span>
                </div>
              ` : ''}
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <button data-open-guide="${ex.id}" class="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer">
              <i data-lucide="play-circle" class="w-4 h-4"></i>
              <span>گیف واقعی</span>
            </button>
            <button data-open-swap="${ex.id}" class="px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer">
              <i data-lucide="repeat" class="w-4 h-4"></i>
              <span>جایگزین (${ex.options.length - 1})</span>
            </button>
          </div>
        </div>

        <div class="mt-3.5 space-y-2">
          <div class="grid grid-cols-12 gap-2 text-[11px] text-slate-400 px-2 font-bold items-center">
            <div class="col-span-2">ست</div>
            <div class="col-span-4">وزنه (kg)</div>
            <div class="col-span-4">تکرار</div>
            <div class="col-span-2 text-center">انجام</div>
          </div>
          ${sets.map((s, sIdx) => `
            <div class="grid grid-cols-12 gap-2 items-center px-2.5 py-1.5 rounded-2xl transition ${s.done ? 'bg-emerald-50 border border-emerald-200' : 'bg-slate-50 border border-slate-200/60'}">
              <div class="col-span-2 flex items-center gap-1">
                <span class="text-xs font-extrabold text-slate-700">ست ${sIdx + 1}</span>
                ${sIdx > 0 ? `<button data-copy-prev="${ex.id}" data-sidx="${sIdx}" class="text-[10px] text-slate-400 hover:text-emerald-600 transition cursor-pointer" title="کپی از ست قبل"><i data-lucide="copy" class="w-3 h-3"></i></button>` : ''}
              </div>
              <div class="col-span-4">
                <input type="number" step="0.5" min="0" placeholder="${pr ? 'قبلی: ' + pr.weight : 'مثلاً 40'}" value="${s.weight}" data-set-input="weight" data-ex="${ex.id}" data-sidx="${sIdx}"
                  class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-mono font-bold focus:outline-none focus:border-emerald-500" />
              </div>
              <div class="col-span-4">
                <input type="number" min="1" max="100" value="${s.reps}" data-set-input="reps" data-ex="${ex.id}" data-sidx="${sIdx}"
                  class="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-mono font-bold focus:outline-none focus:border-emerald-500" />
              </div>
              <div class="col-span-2 flex justify-center">
                <button data-set-toggle="${ex.id}" data-sidx="${sIdx}" data-rest="${ex.rest}"
                  class="w-9 h-9 rounded-xl flex items-center justify-center transition cursor-pointer ${
                    s.done ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30' : 'bg-white border border-slate-200 text-slate-400 hover:border-emerald-400 hover:text-emerald-600'
                  }">
                  <i data-lucide="check" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          `).join('')}

          <!-- Extra Set & Personal Note Footer -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div class="flex items-center gap-1.5">
              <button data-add-set="${ex.id}" class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 transition cursor-pointer">+ ست جدید</button>
              ${sets.length > 1 ? `<button data-rem-set="${ex.id}" class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition cursor-pointer">- حذف ست</button>` : ''}
            </div>
            <input type="text" placeholder="یادداشت (مثلاً: صندلی شماره ۴)..." value="${noteVal}" data-ex-note="${ex.id}"
              class="flex-1 min-w-[160px] max-w-xs bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1 text-[11px] text-slate-700 focus:outline-none focus:border-emerald-400" />
          </div>
        </div>
      </div>
    `;
  }).join('');

  list.querySelectorAll('[data-open-guide]').forEach(btn => btn.addEventListener('click', () => openGuideModal(btn.dataset.openGuide)));
  list.querySelectorAll('[data-open-swap]').forEach(btn => btn.addEventListener('click', () => openSwapModal(btn.dataset.openSwap)));
  list.querySelectorAll('[data-add-set]').forEach(btn => {
    btn.addEventListener('click', () => {
      const arr = state.todaySets[btn.dataset.addSet];
      const last = arr[arr.length - 1] || { weight: '', reps: 10 };
      arr.push({ weight: last.weight, reps: last.reps, done: false });
      saveState(); renderWorkoutView();
    });
  });
  list.querySelectorAll('[data-rem-set]').forEach(btn => {
    btn.addEventListener('click', () => {
      const arr = state.todaySets[btn.dataset.remSet];
      if (arr.length > 1) { arr.pop(); saveState(); renderWorkoutView(); }
    });
  });
  list.querySelectorAll('[data-ex-note]').forEach(inp => {
    inp.addEventListener('input', () => { state.notes[inp.dataset.exNote] = inp.value; saveState(); });
  });
  list.querySelectorAll('[data-copy-prev]').forEach(btn => {
    btn.addEventListener('click', () => {
      const exId = btn.dataset.copyPrev, sIdx = Number(btn.dataset.sidx);
      const prev = state.todaySets[exId][sIdx - 1];
      if (prev) { state.todaySets[exId][sIdx].weight = prev.weight; state.todaySets[exId][sIdx].reps = prev.reps; saveState(); renderWorkoutView(); }
    });
  });
  list.querySelectorAll('[data-set-input]').forEach(inp => {
    inp.addEventListener('input', () => { state.todaySets[inp.dataset.ex][Number(inp.dataset.sidx)][inp.dataset.setInput] = inp.value; saveState(); });
  });
  list.querySelectorAll('[data-set-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const exId = btn.dataset.setToggle, sIdx = Number(btn.dataset.sidx), restSec = Number(btn.dataset.rest) || 90;
      const setObj = state.todaySets[exId][sIdx];
      setObj.done = !setObj.done;

      if (setObj.done && Number(setObj.weight) > 0) {
        const exObj = day.exercises.find(e => e.id === exId);
        const optName = getActiveExerciseOption(exObj).name;
        const w = Number(setObj.weight), r = Number(setObj.reps) || 1;
        const e1rm = Math.round(w * (1 + r / 30));
        const existing = state.prs[optName];
        if (!existing || e1rm > existing.e1rm) {
          state.prs[optName] = { weight: w, reps: r, e1rm, date: getTodayISO() };
          showToast(`رکورد شخصی جدید در ${optName}! 🏆 (${w}kg × ${r})`);
        }
      }
      if (setObj.done) startRestTimer(restSec);
      saveState(); renderWorkoutView();
    });
  });

  updateProgressUI();
  lucide.createIcons();
}

// =========================================================================
// MODALS
// =========================================================================
function findExerciseById(exId) {
  for (const d of WORKOUT_DAYS) {
    const f = d.exercises.find(e => e.id === exId);
    if (f) return f;
  }
  return null;
}

function openGuideModal(exId) {
  const ex = findExerciseById(exId);
  if (!ex) return;
  const opt = getActiveExerciseOption(ex);
  const frames = REAL_FRAMES[opt.anim] || REAL_FRAMES.press;

  document.getElementById('guide-muscle-badge').textContent = `${ex.muscle} • ${opt.equip}`;
  document.getElementById('guide-title').textContent = opt.name;
  document.getElementById('guide-en-title').textContent = opt.en;
  document.getElementById('guide-tempo-badge').textContent = `Tempo: ${ex.tempo} | ${ex.rir}`;

  document.getElementById('gif-img-a').src = frames.a;
  document.getElementById('gif-img-b').src = frames.b;
  document.getElementById('cmp-img-a').src = frames.a;
  document.getElementById('cmp-img-b').src = frames.b;

  gifPaused = false; gifSpeedMs = 1350; gifShowingB = false; gifCompareMode = false;
  document.getElementById('gif-animated-view').classList.remove('hidden');
  document.getElementById('gif-compare-view').classList.add('hidden');
  document.getElementById('gif-img-a').className = 'gif-frame gif-frame-visible absolute inset-0 w-full h-full object-contain p-1';
  document.getElementById('gif-img-b').className = 'gif-frame gif-frame-hidden absolute inset-0 w-full h-full object-contain p-1';
  document.getElementById('gif-phase-pill').textContent = 'فاز ۱: شروع و کشش (Eccentric)';
  document.getElementById('anim-toggle-text').textContent = 'توقف';
  document.getElementById('btn-anim-speed').textContent = 'سرعت: عادی (1x)';
  document.getElementById('btn-anim-compare').textContent = 'مقایسه کنار هم';

  document.getElementById('guide-youtube-link').href = `https://www.youtube.com/results?search_query=${encodeURIComponent(opt.en + ' proper form short')}`;
  document.getElementById('guide-cues-list').innerHTML = opt.cues.map(c => `<li>${c}</li>`).join('');
  document.getElementById('guide-mistakes-list').innerHTML = opt.mistakes.map(m => `<li>${m}</li>`).join('');

  const modal = document.getElementById('modal-guide');
  modal.classList.remove('hidden'); modal.classList.add('flex');
  startGifLoop();
  lucide.createIcons();
}

function openSwapModal(exId) {
  const ex = findExerciseById(exId);
  if (!ex) return;
  const currentIdx = state.swaps[exId] || 0;

  document.getElementById('swap-title').textContent = `جایگزین برای: ${ex.options[0].name}`;
  const container = document.getElementById('swap-options-list');
  container.innerHTML = ex.options.map((opt, idx) => {
    const selected = idx === currentIdx;
    const frames = REAL_FRAMES[opt.anim] || REAL_FRAMES.press;
    return `
      <button data-pick-swap="${idx}" class="w-full text-right p-3.5 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-3 ${
        selected ? 'bg-sky-50 border-sky-400' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
      }">
        <div class="flex items-center gap-3">
          <img src="${frames.b}" alt="${opt.name}" class="w-12 h-12 rounded-xl object-cover bg-white border border-slate-200 shrink-0" />
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-extrabold text-slate-900">${opt.name}</span>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-sky-700">${opt.equip}</span>
            </div>
            <div class="text-[11px] text-slate-500 mt-1">${opt.cues[0]}</div>
          </div>
        </div>
        <div class="shrink-0">
          ${selected ? '<span class="text-xs font-black text-sky-700">فعال ✓</span>' : '<span class="text-xs font-bold text-slate-400">انتخاب</span>'}
        </div>
      </button>
    `;
  }).join('');

  container.querySelectorAll('[data-pick-swap]').forEach(btn => {
    btn.addEventListener('click', () => {
      const picked = Number(btn.dataset.pickSwap);
      state.swaps[exId] = picked;
      saveState(); closeModal('modal-swap'); renderWorkoutView();
      showToast(`حرکت به «${ex.options[picked].name}» تغییر کرد 🔄`);
    });
  });

  const modal = document.getElementById('modal-swap');
  modal.classList.remove('hidden'); modal.classList.add('flex');
  lucide.createIcons();
}

function closeModal(id) {
  if (id === 'modal-guide') stopGifLoop();
  const m = document.getElementById(id);
  m.classList.add('hidden'); m.classList.remove('flex');
}

// =========================================================================
// GITHUB HEATMAP & FINISH SUMMARY
// =========================================================================
let selectedDateForModal = null;

function finishTodayWorkout() {
  const day = WORKOUT_DAYS.find(d => d.id === state.activeDayId);
  let volume = 0, setsCompleted = 0;
  day.exercises.forEach(ex => {
    (state.todaySets[ex.id] || []).forEach(s => {
      if (s.done) {
        setsCompleted++;
        volume += (Number(s.weight) || 20) * (Number(s.reps) || 10);
      }
    });
  });

  const totalDaySets = day.exercises.reduce((a, e) => a + (state.todaySets[e.id]?.length || e.sets), 0);
  const ratio = setsCompleted / totalDaySets;
  const intensity = setsCompleted === 0 ? 3 : (ratio >= 0.85 ? 4 : ratio >= 0.55 ? 3 : ratio >= 0.3 ? 2 : 1);
  const duration = sessionSeconds > 180 ? Math.round(sessionSeconds / 60) : day.duration;
  const today = getTodayISO();
  const finalVol = Math.round(volume) || 4400;
  const finalSets = setsCompleted || totalDaySets;

  state.logs[today] = {
    dayId: day.id,
    dayTitle: `${day.shortTitle}: ${day.title}`,
    intensity, duration, volume: finalVol, setsCompleted: finalSets
  };

  saveState();
  renderMiniGitHubStrip();
  renderHeatmapView();
  renderReportsView();

  // Show Celebratory Summary Modal
  document.getElementById('summary-day-title').textContent = `${day.shortTitle}: ${day.title}`;
  document.getElementById('sum-vol').textContent = finalVol.toLocaleString('fa-IR');
  document.getElementById('sum-sets').textContent = finalSets.toLocaleString('fa-IR');
  document.getElementById('sum-dur').textContent = duration.toLocaleString('fa-IR');
  const sm = document.getElementById('modal-summary');
  sm.classList.remove('hidden'); sm.classList.add('flex');

  if (typeof confetti === 'function') {
    confetti({ particleCount: 95, spread: 72, origin: { y: 0.65 }, colors: ['#10b981', '#0ea5e9', '#f59e0b', '#30a14e'] });
  }
}

function openDateLogModal(isoDate) {
  selectedDateForModal = isoDate;
  document.getElementById('date-log-label').textContent = `${formatPersianDate(isoDate)} (${isoDate})`;
  const existing = state.logs[isoDate];
  document.getElementById('date-log-day').value = existing?.dayId || state.activeDayId;
  document.getElementById('date-log-intensity').value = String(existing?.intensity || 4);
  document.getElementById('date-log-duration').value = existing?.duration || 75;
  const m = document.getElementById('modal-date-log');
  m.classList.remove('hidden'); m.classList.add('flex');
}

function renderHeatmapView() {
  const grid = document.getElementById('gh-grid');
  const monthsRow = document.getElementById('gh-months-row');
  const today = new Date();
  const totalDays = 364;
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - totalDays + 1);

  const cellsHTML = [], monthNames = [];
  let lastMonth = -1;

  for (let i = 0; i < totalDays; i++) {
    const d = new Date(startDate);
    d.setDate(startDate.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const log = state.logs[iso];
    const lvl = log ? Math.min(4, Math.max(1, log.intensity || 3)) : 0;
    const isToday = iso === getTodayISO();

    if (i % 28 === 0) {
      const mLabel = new Intl.DateTimeFormat('fa-IR', { month: 'short' }).format(d);
      if (mLabel !== lastMonth) { monthNames.push(mLabel); lastMonth = mLabel; }
    }
    cellsHTML.push(`<div data-gh-date="${iso}" class="gh-cell gh-lvl-${lvl} ${isToday ? 'ring-2 ring-sky-500' : ''}" title="${formatPersianDate(iso)}"></div>`);
  }

  monthsRow.innerHTML = monthNames.map(m => `<span>${m}</span>`).join('');
  grid.innerHTML = cellsHTML.join('');

  const hoverInfo = document.getElementById('gh-hover-info');
  grid.querySelectorAll('[data-gh-date]').forEach(cell => {
    cell.addEventListener('mouseenter', () => {
      const iso = cell.dataset.ghDate;
      const log = state.logs[iso];
      hoverInfo.innerHTML = log
        ? `<span class="text-emerald-700 font-extrabold">${formatPersianDate(iso)}</span> — ${log.dayTitle} • ${log.duration} دقیقه • حجم: ${Number(log.volume || 0).toLocaleString('fa-IR')} kg`
        : `<span class="text-slate-700">${formatPersianDate(iso)}</span> — روز استراحت (برای ثبت تمرین کلیک کن)`;
    });
    cell.addEventListener('click', () => openDateLogModal(cell.dataset.ghDate));
  });

  const entries = Object.entries(state.logs);
  document.getElementById('gh-stat-total').textContent = entries.length.toLocaleString('fa-IR');
  const curYM = getTodayISO().slice(0, 7);
  document.getElementById('gh-stat-month').textContent = entries.filter(([k]) => k.startsWith(curYM)).length.toLocaleString('fa-IR');

  const monthCounts = {};
  entries.forEach(([k]) => { const ym = k.slice(0, 7); monthCounts[ym] = (monthCounts[ym] || 0) + 1; });
  const bestMonth = Object.values(monthCounts).length ? Math.max(...Object.values(monthCounts)) : 0;
  document.getElementById('gh-stat-best').textContent = bestMonth.toLocaleString('fa-IR');

  let streakWeeks = 0;
  for (let w = 0; w < 52; w++) {
    let foundInWeek = false;
    for (let d = 0; d < 7; d++) {
      const dt = new Date(today);
      dt.setDate(today.getDate() - (w * 7 + d));
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      if (state.logs[iso]) { foundInWeek = true; break; }
    }
    if (foundInWeek) streakWeeks++;
    else if (w > 0) break;
  }
  document.getElementById('gh-stat-streak').textContent = `${streakWeeks.toLocaleString('fa-IR')} هفته`;
  document.getElementById('demo-btn-label').textContent = state.demoActive ? 'پاکسازی داده نمونه' : 'نمایش داده نمونه';

  const historyEl = document.getElementById('history-list');
  const sorted = entries.sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);
  if (!sorted.length) {
    historyEl.innerHTML = `<div class="text-xs text-slate-500 py-6 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">هنوز جلسه‌ای ثبت نشده. روی «ثبت سریع امروز» بزن یا مربع‌های تقویم را کلیک کن!</div>`;
  } else {
    historyEl.innerHTML = sorted.map(([iso, log]) => `
      <div class="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
        <div class="flex items-center gap-3">
          <span class="w-3.5 h-3.5 rounded-sm gh-lvl-${log.intensity || 3}"></span>
          <div>
            <div class="text-xs sm:text-sm font-extrabold text-slate-900">${log.dayTitle}</div>
            <div class="text-[11px] text-slate-500">${formatPersianDate(iso)} • ${log.duration} دقیقه</div>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <span class="text-xs font-mono text-emerald-700 font-extrabold">${Number(log.volume || 0).toLocaleString('fa-IR')} kg</span>
          <button data-edit-hist="${iso}" class="text-[11px] font-bold text-slate-500 hover:text-slate-900 transition cursor-pointer">ویرایش</button>
        </div>
      </div>
    `).join('');
    historyEl.querySelectorAll('[data-edit-hist]').forEach(btn => btn.addEventListener('click', () => openDateLogModal(btn.dataset.editHist)));
  }
}

function toggleDemoData() {
  if (!state.demoActive) {
    state.savedRealLogs = JSON.parse(JSON.stringify(state.logs));
    const today = new Date();
    for (let i = 1; i <= 110; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      if ([6, 1, 3, 5].includes(d.getDay()) && (i % 7 !== 0)) {
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (!state.logs[iso]) {
          const dayObj = WORKOUT_DAYS[i % WORKOUT_DAYS.length];
          state.logs[iso] = {
            dayId: dayObj.id,
            dayTitle: `${dayObj.shortTitle}: ${dayObj.title}`,
            intensity: (i % 3 === 0) ? 4 : (i % 2 === 0 ? 3 : 2),
            duration: 70 + (i % 12),
            volume: Math.round(5200 + ((110 - i) * 28) + (i % 5) * 220),
            setsCompleted: 22 + (i % 3)
          };
        }
      }
    }
    state.demoActive = true;
    showToast('داده‌های نمونه ۳.۵ ماهه فعال شد ✨');
  } else {
    state.logs = state.savedRealLogs || JSON.parse(JSON.stringify(DEFAULT_BACKUP.logs));
    state.savedRealLogs = null;
    state.demoActive = false;
    showToast('داده‌های نمونه پاک شد و اطلاعات واقعی برگشت.');
  }
  saveState(); renderMiniGitHubStrip(); renderHeatmapView(); renderReportsView();
}

// =========================================================================
// REPORTS & ANALYTICS (CHART.JS)
// =========================================================================
let muscleChartInst = null, volumeChartInst = null;

function renderReportsView() {
  const entries = Object.entries(state.logs).sort((a, b) => a[0].localeCompare(b[0]));
  const totalVol = entries.reduce((sum, [, l]) => sum + (Number(l.volume) || 0), 0);
  const totalSets = entries.reduce((sum, [, l]) => sum + (Number(l.setsCompleted) || 0), 0);
  const avgTime = entries.length ? Math.round(entries.reduce((s, [, l]) => s + (Number(l.duration) || 75), 0) / entries.length) : 75;
  const prKeys = Object.keys(state.prs);

  document.getElementById('rep-total-volume').textContent = `${totalVol.toLocaleString('fa-IR')} kg`;
  document.getElementById('rep-total-sets').textContent = totalSets.toLocaleString('fa-IR');
  document.getElementById('rep-avg-time').textContent = `${avgTime.toLocaleString('fa-IR')} دقیقه`;
  document.getElementById('rep-pr-count').textContent = prKeys.length.toLocaleString('fa-IR');

  const prBody = document.getElementById('pr-table-body');
  if (!prKeys.length) {
    prBody.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-xs text-slate-500">هنوز رکوردی ثبت نشده.</td></tr>`;
  } else {
    prBody.innerHTML = prKeys.map(name => {
      const p = state.prs[name];
      return `
        <tr class="hover:bg-slate-50">
          <td class="py-2.5 px-3 font-extrabold text-slate-900">${name}</td>
          <td class="py-2.5 px-3 font-mono text-emerald-700 font-extrabold">${p.weight} kg</td>
          <td class="py-2.5 px-3 font-mono text-slate-600">${p.reps}</td>
          <td class="py-2.5 px-3 font-mono text-amber-600 font-extrabold">${p.e1rm} kg</td>
          <td class="py-2.5 px-3 text-slate-500">${formatPersianDate(p.date)}</td>
        </tr>
      `;
    }).join('');
  }

  const muscleCounts = { 'پا': 0, 'پشت': 0, 'سینه': 0, 'سرشانه': 0, 'بازو': 0, 'شکم': 0 };
  getVisibleDays().forEach(d => d.exercises.forEach(ex => { if (muscleCounts[ex.muscleGroup] !== undefined) muscleCounts[ex.muscleGroup] += ex.sets; }));

  const ctx1 = document.getElementById('muscleChart').getContext('2d');
  if (muscleChartInst) muscleChartInst.destroy();
  muscleChartInst = new Chart(ctx1, {
    type: 'doughnut',
    data: {
      labels: Object.keys(muscleCounts),
      datasets: [{ data: Object.values(muscleCounts), backgroundColor: ['#10b981', '#0ea5e9', '#6366f1', '#f59e0b', '#ec4899', '#94a3b8'], borderColor: '#ffffff', borderWidth: 3 }]
    },
    options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'bottom', labels: { color: '#334155', font: { family: 'Vazirmatn', size: 12, weight: '600' }, padding: 14 } } } }
  });

  const recent = entries.slice(-10);
  const volLabels = recent.length ? recent.map(([iso]) => formatPersianDate(iso)) : ['جلسه ۱'];
  const volData = recent.length ? recent.map(([, l]) => l.volume || 0) : [0];

  const ctx2 = document.getElementById('volumeChart').getContext('2d');
  if (volumeChartInst) volumeChartInst.destroy();
  volumeChartInst = new Chart(ctx2, {
    type: 'line',
    data: {
      labels: volLabels,
      datasets: [{ label: 'حجم جلسه (kg)', data: volData, borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.14)', borderWidth: 3, fill: true, tension: 0.35, pointBackgroundColor: '#059669', pointRadius: 5 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      scales: {
        x: { ticks: { color: '#64748b', font: { family: 'Vazirmatn', size: 10 } }, grid: { color: '#f1f5f9' } },
        y: { beginAtZero: true, ticks: { color: '#64748b', font: { family: 'Vazirmatn', size: 10 } }, grid: { color: '#f1f5f9' } }
      },
      plugins: { legend: { display: false } }
    }
  });
}

// =========================================================================
// NAVIGATION & INIT
// =========================================================================
function switchTab(tabName) {
  state.activeTab = tabName;
  ['workout', 'heatmap', 'reports'].forEach(t => document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tabName));
  document.querySelectorAll('[data-tab]').forEach(btn => {
    const isAct = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isAct);
    btn.classList.toggle('text-slate-600', !isAct);
  });
  if (tabName === 'heatmap') renderHeatmapView();
  if (tabName === 'reports') renderReportsView();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  lucide.createIcons();
}

function updateScheduleButtons() {
  const b3 = document.getElementById('mode-3day');
  const b4 = document.getElementById('mode-4day');
  if (state.scheduleMode === 3) {
    b3.className = 'px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-emerald-700 shadow-sm transition cursor-pointer';
    b4.className = 'px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-900 transition cursor-pointer';
  } else {
    b4.className = 'px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-emerald-700 shadow-sm transition cursor-pointer';
    b3.className = 'px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-900 transition cursor-pointer';
  }
}

window.addEventListener('DOMContentLoaded', () => {
  loadState();
  updateScheduleButtons();
  renderWorkoutView();
  renderHeatmapView();
  updateCalculator();

  // Register Service Worker when hosted over HTTPS
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  document.querySelectorAll('[data-tab]').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  document.getElementById('btn-mini-gh-jump').addEventListener('click', () => switchTab('heatmap'));

  // Network status & PWA install prompt
  updateNetworkStatus();
  window.addEventListener('online', () => { updateNetworkStatus(); showToast('اتصال اینترنت برقرار شد 🌐'); });
  window.addEventListener('offline', () => { updateNetworkStatus(); showToast('حالت آفلاین فعال است — تغییرات محلی ذخیره می‌شوند 📴'); });

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const hint = document.getElementById('pwa-install-hint');
    if (hint) hint.textContent = 'مرورگر آماده نصب است! دکمه زیر را بزن تا فیت‌گیت پرو روی صفحه اصلی نصب شود.';
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const txt = document.getElementById('btn-install-pwa-text');
    if (txt) txt.textContent = 'اپلیکیشن نصب شده است ✓';
    showToast('فیت‌گیت پرو با موفقیت نصب شد! 🎉');
  });

  // Sync / Offline modal
  const openSyncBtn = document.getElementById('btn-open-sync');
  if (openSyncBtn) {
    openSyncBtn.addEventListener('click', () => {
      updateSyncModalStats();
      updateNetworkStatus();
      const m = document.getElementById('modal-sync');
      m.classList.remove('hidden'); m.classList.add('flex');
      lucide.createIcons();
    });
  }
  const closeSyncBtn = document.getElementById('btn-close-sync');
  if (closeSyncBtn) closeSyncBtn.addEventListener('click', () => closeModal('modal-sync'));

  ['btn-export-offline-html', 'btn-export-offline-html-rep'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', exportOfflineHtml);
  });

  const exportJsonModalBtn = document.getElementById('btn-export-json-modal');
  if (exportJsonModalBtn) exportJsonModalBtn.addEventListener('click', downloadJsonBackup);

  const syncUploadInput = document.getElementById('input-sync-upload');
  if (syncUploadInput) {
    syncUploadInput.addEventListener('change', e => {
      handleSyncFileUpload(e.target.files[0]);
      e.target.value = '';
    });
  }

  const installBtn = document.getElementById('btn-install-pwa');
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') deferredInstallPrompt = null;
      } else {
        showToast('در Chrome گوشی: منو (⋮) ← Install app | در iPhone Safari: Share ← Add to Home Screen');
      }
    });
  }

  // 1RM Calculator modal
  document.getElementById('btn-open-calc').addEventListener('click', () => {
    updateCalculator();
    const m = document.getElementById('modal-calc');
    m.classList.remove('hidden'); m.classList.add('flex');
    lucide.createIcons();
  });
  document.getElementById('btn-close-calc').addEventListener('click', () => closeModal('modal-calc'));
  ['calc-weight', 'calc-reps', 'calc-bar'].forEach(id => {
    document.getElementById(id).addEventListener('input', updateCalculator);
    document.getElementById(id).addEventListener('change', updateCalculator);
  });

  document.getElementById('mode-3day').addEventListener('click', () => {
    state.scheduleMode = 3; saveState(); updateScheduleButtons(); renderWorkoutView();
    if (state.activeTab === 'reports') renderReportsView();
    showToast('الگوی ۳ روزه فعال شد');
  });
  document.getElementById('mode-4day').addEventListener('click', () => {
    state.scheduleMode = 4; saveState(); updateScheduleButtons(); renderWorkoutView();
    if (state.activeTab === 'reports') renderReportsView();
    showToast('الگوی ۴ روزه پیشرفته فعال شد 💪');
  });

  document.getElementById('btn-session-toggle').addEventListener('click', toggleSessionTimer);
  document.getElementById('btn-session-reset').addEventListener('click', () => {
    if (sessionInterval) { clearInterval(sessionInterval); sessionInterval = null; }
    sessionSeconds = 0;
    document.getElementById('session-timer-display').textContent = '00:00';
    document.getElementById('session-play-icon').setAttribute('data-lucide', 'play');
    lucide.createIcons();
  });
  document.querySelectorAll('.rest-preset').forEach(btn => btn.addEventListener('click', () => startRestTimer(Number(btn.dataset.rest))));
  document.getElementById('btn-rest-stop').addEventListener('click', () => {
    if (restInterval) { clearInterval(restInterval); restInterval = null; }
    restSeconds = 0;
    document.getElementById('rest-timer-display').textContent = '00:00';
  });

  document.getElementById('btn-warmup-done').addEventListener('click', () => {
    state.warmupDone[state.activeDayId] = !state.warmupDone[state.activeDayId];
    saveState(); renderWorkoutView();
  });

  document.getElementById('btn-finish-workout').addEventListener('click', finishTodayWorkout);
  document.getElementById('btn-log-today-quick').addEventListener('click', finishTodayWorkout);
  document.getElementById('btn-toggle-demo').addEventListener('click', toggleDemoData);

  document.getElementById('btn-close-guide').addEventListener('click', () => closeModal('modal-guide'));
  document.getElementById('btn-close-swap').addEventListener('click', () => closeModal('modal-swap'));
  document.getElementById('btn-close-date-log').addEventListener('click', () => closeModal('modal-date-log'));
  document.getElementById('btn-close-summary').addEventListener('click', () => { closeModal('modal-summary'); switchTab('heatmap'); });

  ['modal-guide', 'modal-swap', 'modal-date-log', 'modal-calc', 'modal-summary', 'modal-sync'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', e => { if (e.target.id === id) closeModal(id); });
  });

  // GIF controls
  document.getElementById('btn-anim-toggle').addEventListener('click', () => {
    gifPaused = !gifPaused;
    document.getElementById('anim-toggle-text').textContent = gifPaused ? 'پخش' : 'توقف';
    if (gifPaused) stopGifLoop(); else startGifLoop();
  });
  document.getElementById('btn-anim-speed').addEventListener('click', () => {
    if (gifSpeedMs === 1350) { gifSpeedMs = 2400; document.getElementById('btn-anim-speed').textContent = 'سرعت: آهسته (0.5x)'; }
    else if (gifSpeedMs === 2400) { gifSpeedMs = 850; document.getElementById('btn-anim-speed').textContent = 'سرعت: سریع (1.5x)'; }
    else { gifSpeedMs = 1350; document.getElementById('btn-anim-speed').textContent = 'سرعت: عادی (1x)'; }
    startGifLoop();
  });
  document.getElementById('btn-anim-compare').addEventListener('click', () => {
    gifCompareMode = !gifCompareMode;
    document.getElementById('gif-animated-view').classList.toggle('hidden', gifCompareMode);
    document.getElementById('gif-compare-view').classList.toggle('hidden', !gifCompareMode);
    document.getElementById('btn-anim-compare').textContent = gifCompareMode ? 'بازگشت به گیف' : 'مقایسه کنار هم';
    if (gifCompareMode) stopGifLoop(); else startGifLoop();
  });

  document.getElementById('btn-save-date-log').addEventListener('click', () => {
    if (!selectedDateForModal) return;
    const dayId = document.getElementById('date-log-day').value;
    const dayObj = WORKOUT_DAYS.find(d => d.id === dayId) || WORKOUT_DAYS[0];
    const intensity = Number(document.getElementById('date-log-intensity').value) || 4;
    const duration = Number(document.getElementById('date-log-duration').value) || 75;
    state.logs[selectedDateForModal] = {
      dayId, dayTitle: `${dayObj.shortTitle}: ${dayObj.title}`, intensity, duration,
      volume: state.logs[selectedDateForModal]?.volume || (intensity * 1650),
      setsCompleted: state.logs[selectedDateForModal]?.setsCompleted || 24
    };
    saveState(); closeModal('modal-date-log'); renderMiniGitHubStrip(); renderHeatmapView();
    if (state.activeTab === 'reports') renderReportsView();
    showToast('تاریخ در تقویم گیت‌هابی ثبت شد ✓');
  });

  document.getElementById('btn-delete-date-log').addEventListener('click', () => {
    if (!selectedDateForModal) return;
    delete state.logs[selectedDateForModal];
    saveState(); closeModal('modal-date-log'); renderMiniGitHubStrip(); renderHeatmapView();
    if (state.activeTab === 'reports') renderReportsView();
    showToast('رکورد این روز حذف شد.');
  });

  document.getElementById('btn-export-json').addEventListener('click', downloadJsonBackup);

  document.getElementById('input-import-json').addEventListener('change', e => {
    handleSyncFileUpload(e.target.files[0]);
    e.target.value = '';
  });

  lucide.createIcons();
});
