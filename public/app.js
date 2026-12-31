// Default Workout Data (Logs, PRs, Swaps)
const DEFAULT_WORKOUT_DATA = {
  "logs": {
    "2026-12-28": {
      "dayId": "day1",
      "dayTitle": "روز ۱: بالاتنه قدرتی و ضخامت",
      "intensity": 4,
      "duration": 26,
      "volume": 5748,
      "setsCompleted": 24
    }
  },
  "prs": {
    "پرس بالاسینه دمبل": {
      "weight": 25,
      "reps": 8,
      "e1rm": 32,
      "date": "2026-12-28"
    },
    "زیربغل تی-بار دستگاه (سینه تکیه‌داده)": {
      "weight": 35,
      "reps": 10,
      "e1rm": 47,
      "date": "2026-12-28"
    },
    "لت سیم‌کش دست باز از جلو": {
      "weight": 35,
      "reps": 10,
      "e1rm": 47,
      "date": "2026-12-28"
    },
    "نشر جانب سیم‌کش تک‌دست": {
      "weight": 6,
      "reps": 12,
      "e1rm": 8,
      "date": "2026-12-28"
    },
    "پرس سینه هالتر تخت": {
      "weight": 55,
      "reps": 8,
      "e1rm": 70,
      "date": "2026-12-28"
    },
    "جلوبازو دمبل روی میز شیبدار ۴۵ درجه": {
      "weight": 10,
      "reps": 10,
      "e1rm": 13,
      "date": "2026-12-28"
    },
    "پشت بازو سیم‌کش طناب از بالای سر": {
      "weight": 30,
      "reps": 10,
      "e1rm": 40,
      "date": "2026-12-28"
    }
  },
  "swaps": {
    "d1_e1": 2,
    "d1_e3": 2
  }
};

function loadWorkoutData() {
  try {
    const saved = localStorage.getItem('1rm_workout_data');
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        logs: parsed.logs || {},
        prs: parsed.prs || {},
        swaps: parsed.swaps || {}
      };
    }
  } catch (e) {
    console.warn('Failed to parse saved workout data', e);
  }
  return JSON.parse(JSON.stringify(DEFAULT_WORKOUT_DATA));
}

function buildInitialHistory(workoutData) {
  const saved = localStorage.getItem('1rm_history');
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {}
  }
  // Seed history from PRs on first load
  let idx = 1;
  return Object.entries(workoutData.prs || {}).map(([exercise, pr]) => ({
    id: Date.now() - idx++ * 1000,
    date: pr.date || new Date().toISOString().slice(0, 10),
    isoDate: pr.date || new Date().toISOString().slice(0, 10),
    exercise,
    weight: pr.weight,
    reps: pr.reps,
    rpe: 10,
    unit: 'kg',
    oneRM: pr.e1rm
  }));
}

const initialWorkout = loadWorkoutData();

// State
const state = {
  unit: localStorage.getItem('1rm_unit') || 'kg',
  theme: localStorage.getItem('1rm_theme') || 'dark',
  workoutData: initialWorkout,
  history: buildInitialHistory(initialWorkout),
  current1RM: 70
};

const KG_TO_LB = 2.20462262;

// DOM Elements
const els = {
  unitToggle: document.getElementById('unitToggle'),
  themeToggle: document.getElementById('themeToggle'),
  exerciseSelect: document.getElementById('exerciseSelect'),
  customExercise: document.getElementById('customExercise'),
  weightInput: document.getElementById('weightInput'),
  repsInput: document.getElementById('repsInput'),
  rpeSelect: document.getElementById('rpeSelect'),
  rpeHint: document.getElementById('rpeHint'),
  formulaSelect: document.getElementById('formulaSelect'),
  repWarning: document.getElementById('repWarning'),
  saveRecordBtn: document.getElementById('saveRecordBtn'),
  main1RM: document.getElementById('main1RM'),
  activeFormulaTag: document.getElementById('activeFormulaTag'),
  heroSummary: document.getElementById('heroSummary'),
  formulasComparison: document.getElementById('formulasComparison'),
  zoneStrength: document.getElementById('zoneStrength'),
  zoneHypertrophy: document.getElementById('zoneHypertrophy'),
  zoneEndurance: document.getElementById('zoneEndurance'),
  logsContainer: document.getElementById('logsContainer'),
  prsBody: document.getElementById('prsBody'),
  exportJsonBtn: document.getElementById('exportJsonBtn'),
  importJsonInput: document.getElementById('importJsonInput'),
  percentagesBody: document.getElementById('percentagesBody'),
  targetPlateWeight: document.getElementById('targetPlateWeight'),
  barWeightSelect: document.getElementById('barWeightSelect'),
  barbellVisual: document.getElementById('barbellVisual'),
  platesBreakdown: document.getElementById('platesBreakdown'),
  historyFilter: document.getElementById('historyFilter'),
  historyBody: document.getElementById('historyBody'),
  exportCsvBtn: document.getElementById('exportCsvBtn'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),
  progressChart: document.getElementById('progressChart'),
  chartEmptyMsg: document.getElementById('chartEmptyMsg'),
  toast: document.getElementById('toast')
};

// Formulas
const FORMULAS = {
  epley: {
    name: 'اپلی (Epley)',
    calc: (w, r) => (r <= 1 ? w : w * (1 + r / 30))
  },
  brzycki: {
    name: 'برزیسکی (Brzycki)',
    calc: (w, r) => (r <= 1 ? w : w * (36 / Math.max(1, 37 - r)))
  },
  lombardi: {
    name: 'لومباردی (Lombardi)',
    calc: (w, r) => (r <= 1 ? w : w * Math.pow(r, 0.1))
  },
  mayhew: {
    name: 'میهیو (Mayhew)',
    calc: (w, r) => (r <= 1 ? w : (100 * w) / (52.2 + 41.9 * Math.exp(-0.055 * r)))
  },
  oconner: {
    name: "اوکانر (O'Conner)",
    calc: (w, r) => (r <= 1 ? w : w * (1 + 0.025 * r))
  }
};

const PERCENTAGE_ZONES = [
  { pct: 100, reps: '۱ تکرار', goal: 'حداکثر توان (1RM واقعی)' },
  { pct: 95, reps: '۲ تکرار', goal: 'قدرت بیشینه (Peak Strength)' },
  { pct: 90, reps: '۳–۴ تکرار', goal: 'افزایش قدرت عصبی-عضلانی' },
  { pct: 85, reps: '۵–۶ تکرار', goal: 'قدرت و حجم ترکیبی' },
  { pct: 80, reps: '۷–۸ تکرار', goal: 'عضله‌سازی سنگین (هایپرتروفی)' },
  { pct: 75, reps: '۹–۱۰ تکرار', goal: 'عضله‌سازی کلاسیک (هایپرتروفی)' },
  { pct: 70, reps: '۱۱–۱۲ تکرار', goal: 'عضله‌سازی و کنترل فرم' },
  { pct: 65, reps: '۱۳–۱۵ تکرار', goal: 'استقامت عضلانی و پمپ' },
  { pct: 60, reps: '۱۶–۲۰ تکرار', goal: 'استقامت عضلانی / ریکاوری فعال' },
  { pct: 50, reps: '۲۰+ تکرار', goal: 'گرم‌کردن یا تمرین سرعتی' }
];

function round1(num) {
  return Math.round(num * 10) / 10;
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => els.toast.classList.add('hidden'), 2600);
}

function saveWorkoutData() {
  localStorage.setItem('1rm_workout_data', JSON.stringify(state.workoutData));
}

function saveHistory() {
  localStorage.setItem('1rm_history', JSON.stringify(state.history));
}

function getExerciseName() {
  if (els.exerciseSelect.value === 'custom') {
    return els.customExercise.value.trim() || 'حرکت دلخواه';
  }
  return els.exerciseSelect.value;
}

function ensureExerciseInSelect(name) {
  const options = Array.from(els.exerciseSelect.options).map(o => o.value);
  if (!options.includes(name)) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    const customOpt = els.exerciseSelect.querySelector('option[value="custom"]');
    els.exerciseSelect.insertBefore(opt, customOpt);
  }
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  els.themeToggle.textContent = state.theme === 'dark' ? '☀️' : '🌙';
}

function updateUnitLabels() {
  document.querySelectorAll('.unit-label').forEach(el => {
    el.textContent = state.unit;
  });
  els.unitToggle.innerHTML = `واحد: <strong>${state.unit}</strong>`;
}

function calculate() {
  const weight = parseFloat(els.weightInput.value) || 0;
  const reps = parseInt(els.repsInput.value, 10) || 1;
  const rpe = parseFloat(els.rpeSelect.value) || 10;
  const rir = Math.max(0, 10 - rpe);
  const effectiveReps = reps + rir;

  els.rpeHint.textContent = `تکرار ذخیره: ${rir}`;
  els.repWarning.classList.toggle('hidden', effectiveReps <= 12);

  if (weight <= 0) {
    els.main1RM.textContent = '0';
    return;
  }

  const results = {};
  let sum = 0;
  const keys = Object.keys(FORMULAS);
  keys.forEach(k => {
    const val = FORMULAS[k].calc(weight, effectiveReps);
    results[k] = val;
    sum += val;
  });
  results.average = sum / keys.length;

  const selectedKey = els.formulaSelect.value;
  const mainVal = round1(results[selectedKey]);
  state.current1RM = mainVal;

  els.main1RM.textContent = mainVal;
  els.activeFormulaTag.textContent =
    selectedKey === 'average' ? 'میانگین علمی' : FORMULAS[selectedKey].name;

  els.heroSummary.textContent =
    `بر اساس ${weight} ${state.unit} × ${reps} تکرار (RPE ${rpe}${rir > 0 ? ` — معادل ${effectiveReps} تکرار تا ناتوانی` : ''})`;

  els.formulasComparison.innerHTML = keys
    .map(k => {
      const active = selectedKey === k ? 'active' : '';
      return `
        <div class="formula-chip ${active}">
          <span>${FORMULAS[k].name.split(' ')[0]}</span>
          <strong>${round1(results[k])} ${state.unit}</strong>
        </div>
      `;
    })
    .join('');

  els.zoneStrength.textContent = `${round1(mainVal * 0.9)} ${state.unit}`;
  els.zoneHypertrophy.textContent = `${round1(mainVal * 0.75)} ${state.unit}`;
  els.zoneEndurance.textContent = `${round1(mainVal * 0.6)} ${state.unit}`;

  renderPercentagesTable(mainVal);

  els.targetPlateWeight.value = Math.round(mainVal / 2.5) * 2.5;
  renderPlates();
}

// Render Logs & PRs
function renderWorkoutData() {
  const logs = Object.entries(state.workoutData.logs || {}).sort((a, b) => b[0].localeCompare(a[0]));
  if (!logs.length) {
    els.logsContainer.innerHTML = `<p class="muted">هنوز جلسه تمرینی ثبت نشده است.</p>`;
  } else {
    els.logsContainer.innerHTML = logs
      .map(
        ([date, log]) => `
        <div class="log-card">
          <div class="log-card-top">
            <span class="log-title">${log.dayTitle || log.dayId}</span>
            <span class="badge">${date}</span>
          </div>
          <div class="log-stats">
            <div class="log-stat">
              <span>حجم کل</span>
              <strong>${Number(log.volume || 0).toLocaleString('fa-IR')} kg</strong>
            </div>
            <div class="log-stat">
              <span>ست‌ها</span>
              <strong>${log.setsCompleted || 0}</strong>
            </div>
            <div class="log-stat">
              <span>مدت</span>
              <strong>${log.duration || 0} دقیقه</strong>
            </div>
            <div class="log-stat">
              <span>شدت</span>
              <strong>${log.intensity || 0} / ۵</strong>
            </div>
          </div>
        </div>
      `
      )
      .join('');
  }

  const prs = Object.entries(state.workoutData.prs || {});
  prs.forEach(([ex]) => ensureExerciseInSelect(ex));

  if (!prs.length) {
    els.prsBody.innerHTML = `<tr><td colspan="5" class="center-text muted">هنوز رکوردی ثبت نشده است.</td></tr>`;
  } else {
    els.prsBody.innerHTML = prs
      .map(
        ([exercise, pr]) => `
        <tr>
          <td><strong>${exercise}</strong></td>
          <td>${pr.weight} kg × ${pr.reps}</td>
          <td><span class="pr-badge">${pr.e1rm} kg</span></td>
          <td>${pr.date || '—'}</td>
          <td>
            <button class="btn-mini load-pr-btn" data-ex="${exercise}" data-w="${pr.weight}" data-r="${pr.reps}">
              ⚡ بارگذاری
            </button>
          </td>
        </tr>
      `
      )
      .join('');

    els.prsBody.querySelectorAll('.load-pr-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const ex = btn.dataset.ex;
        ensureExerciseInSelect(ex);
        els.exerciseSelect.value = ex;
        els.customExercise.classList.add('hidden');
        if (state.unit !== 'kg') {
          state.unit = 'kg';
          localStorage.setItem('1rm_unit', 'kg');
          updateUnitLabels();
        }
        els.weightInput.value = btn.dataset.w;
        els.repsInput.value = btn.dataset.r;
        els.rpeSelect.value = '10';
        calculate();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        showToast(`اطلاعات «${ex}» در ماشین‌حساب بارگذاری شد.`);
      });
    });
  }
}

function renderPercentagesTable(oneRM) {
  els.percentagesBody.innerHTML = PERCENTAGE_ZONES.map(z => {
    const w = round1((oneRM * z.pct) / 100);
    return `
      <tr class="clickable-row" data-weight="${w}" title="مشاهده چیدمان صفحات برای این وزنه">
        <td><span class="pct-badge">${z.pct}%</span></td>
        <td><strong>${w} ${state.unit}</strong></td>
        <td>${z.reps}</td>
        <td>${z.goal}</td>
      </tr>
    `;
  }).join('');

  els.percentagesBody.querySelectorAll('.clickable-row').forEach(row => {
    row.addEventListener('click', () => {
      const w = parseFloat(row.dataset.weight);
      els.targetPlateWeight.value = w;
      switchTab('plates');
      renderPlates();
    });
  });
}

const PLATE_SPECS_KG = [
  { w: 25, color: '#ef4444', h: 92, width: 22 },
  { w: 20, color: '#3b82f6', h: 88, width: 20 },
  { w: 15, color: '#eab308', h: 78, width: 18 },
  { w: 10, color: '#22c55e', h: 68, width: 16 },
  { w: 5, color: '#64748b', h: 56, width: 14 },
  { w: 2.5, color: '#1e293b', h: 46, width: 12 },
  { w: 1.25, color: '#94a3b8', h: 38, width: 10 }
];

const PLATE_SPECS_LB = [
  { w: 45, color: '#3b82f6', h: 90, width: 22 },
  { w: 35, color: '#eab308', h: 80, width: 19 },
  { w: 25, color: '#22c55e', h: 72, width: 17 },
  { w: 10, color: '#64748b', h: 58, width: 14 },
  { w: 5, color: '#1e293b', h: 46, width: 12 },
  { w: 2.5, color: '#94a3b8', h: 38, width: 10 }
];

function renderPlates() {
  const target = parseFloat(els.targetPlateWeight.value) || 0;
  let barWeight = parseFloat(els.barWeightSelect.value) || 20;
  if (state.unit === 'lb') {
    barWeight = barWeight === 20 ? 45 : barWeight === 15 ? 35 : 20;
  }

  const specs = state.unit === 'kg' ? PLATE_SPECS_KG : PLATE_SPECS_LB;

  if (target <= barWeight) {
    els.barbellVisual.innerHTML = `<div class="bar-shaft" style="width:220px"></div>`;
    els.platesBreakdown.innerHTML = `وزنه هدف کمتر یا مساوی وزن میله (${barWeight} ${state.unit}) است؛ نیازی به اضافه کردن صفحه نیست.`;
    return;
  }

  let perSide = (target - barWeight) / 2;
  const chosen = [];

  specs.forEach(p => {
    while (perSide >= p.w - 0.001) {
      chosen.push(p);
      perSide -= p.w;
    }
  });

  const actualTotal = barWeight + chosen.reduce((acc, p) => acc + p.w * 2, 0);
  const leftHtml = [...chosen]
    .reverse()
    .map(p => `<div class="plate" style="background:${p.color};height:${p.h}px;width:${p.width}px">${p.w}</div>`)
    .join('');
  const rightHtml = chosen
    .map(p => `<div class="plate" style="background:${p.color};height:${p.h}px;width:${p.width}px">${p.w}</div>`)
    .join('');

  els.barbellVisual.innerHTML = `
    <div class="bar-sleeve">${leftHtml}<div class="bar-collar"></div></div>
    <div class="bar-shaft"></div>
    <div class="bar-sleeve"><div class="bar-collar"></div>${rightHtml}</div>
  `;

  const counts = {};
  chosen.forEach(p => (counts[p.w] = (counts[p.w] || 0) + 1));
  const summaryParts = Object.entries(counts).map(([w, c]) => `${c}×${w}`);

  els.platesBreakdown.innerHTML = `
    <strong>چیدمان هر طرف هالتر:</strong> ${summaryParts.length ? summaryParts.join(' + ') : '—'} ${state.unit}
    <br/>
    <span class="muted">مجموع واقعی روی هالتر: ${round1(actualTotal)} ${state.unit} (شامل میله ${barWeight} ${state.unit})</span>
  `;
}

function addRecord() {
  const weight = parseFloat(els.weightInput.value) || 0;
  const reps = parseInt(els.repsInput.value, 10) || 1;
  const rpe = parseFloat(els.rpeSelect.value) || 10;
  if (weight <= 0) return;

  const exercise = getExerciseName();
  const todayIso = new Date().toISOString().slice(0, 10);

  const record = {
    id: Date.now(),
    date: todayIso,
    isoDate: todayIso,
    exercise,
    weight,
    reps,
    rpe,
    unit: state.unit,
    oneRM: state.current1RM
  };

  state.history.unshift(record);
  saveHistory();

  // Auto-update PR if higher (normalized to kg)
  const weightKg = state.unit === 'kg' ? weight : round1(weight / KG_TO_LB);
  const e1rmKg = state.unit === 'kg' ? Math.round(state.current1RM) : Math.round(state.current1RM / KG_TO_LB);
  const existingPr = state.workoutData.prs[exercise];
  let prUpdated = false;
  if (!existingPr || e1rmKg > existingPr.e1rm) {
    state.workoutData.prs[exercise] = {
      weight: weightKg,
      reps,
      e1rm: e1rmKg,
      date: todayIso
    };
    saveWorkoutData();
    prUpdated = true;
  }

  renderWorkoutData();
  renderHistory();
  showToast(prUpdated ? '🏆 رکورد جدید (PR) ثبت و در تاریخچه ذخیره شد!' : 'رکورد با موفقیت در تاریخچه ثبت شد!');
}

function deleteRecord(id) {
  state.history = state.history.filter(item => item.id !== id);
  saveHistory();
  renderHistory();
}

function renderHistory() {
  const currentFilter = els.historyFilter.value;
  const exercises = [...new Set(state.history.map(h => h.exercise))];
  els.historyFilter.innerHTML =
    `<option value="all">همه حرکات</option>` +
    exercises.map(ex => `<option value="${ex}">${ex}</option>`).join('');
  if (exercises.includes(currentFilter)) {
    els.historyFilter.value = currentFilter;
  }

  const filter = els.historyFilter.value;
  const filtered = filter === 'all' ? state.history : state.history.filter(h => h.exercise === filter);

  if (!filtered.length) {
    els.historyBody.innerHTML = `<tr><td colspan="5" class="center-text muted">هنوز رکوردی ثبت نشده است.</td></tr>`;
  } else {
    els.historyBody.innerHTML = filtered
      .map(
        h => `
      <tr>
        <td>${h.date}</td>
        <td><strong>${h.exercise}</strong></td>
        <td>${h.weight} ${h.unit} × ${h.reps} (RPE ${h.rpe})</td>
        <td><span class="pct-badge">${h.oneRM} ${h.unit}</span></td>
        <td><button class="del-btn" data-id="${h.id}" title="حذف">✖</button></td>
      </tr>
    `
      )
      .join('');

    els.historyBody.querySelectorAll('.del-btn').forEach(btn => {
      btn.addEventListener('click', () => deleteRecord(Number(btn.dataset.id)));
    });
  }

  drawChart(filtered);
}

function drawChart(records) {
  const canvas = els.progressChart;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.parentElement.clientWidth - 32;
  const height = 210;

  if (records.length < 2) {
    canvas.classList.add('hidden');
    els.chartEmptyMsg.classList.remove('hidden');
    return;
  }

  canvas.classList.remove('hidden');
  els.chartEmptyMsg.classList.add('hidden');

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.scale(dpr, dpr);

  const data = [...records].reverse();
  const vals = data.map(d => d.oneRM);
  const minVal = Math.min(...vals) * 0.92;
  const maxVal = Math.max(...vals) * 1.06;
  const range = Math.max(1, maxVal - minVal);

  const pad = { top: 24, right: 20, bottom: 32, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  ctx.clearRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (plotH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();

    const labelVal = round1(maxVal - (range / 4) * i);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px Vazirmatn, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(labelVal, pad.left - 8, y + 4);
  }

  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  data.forEach((d, idx) => {
    const x = pad.left + (plotW / (data.length - 1)) * idx;
    const y = pad.top + plotH - ((d.oneRM - minVal) / range) * plotH;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  data.forEach((d, idx) => {
    const x = pad.left + (plotW / (data.length - 1)) * idx;
    const y = pad.top + plotH - ((d.oneRM - minVal) / range) * plotH;
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function exportCSV() {
  if (!state.history.length) {
    showToast('تاریخچه‌ای برای خروجی گرفتن وجود ندارد.');
    return;
  }
  const header = ['تاریخ', 'حرکت', 'وزنه', 'واحد', 'تکرار', 'RPE', '1RM تخمینی'];
  const rows = state.history.map(h => [h.date, h.exercise, h.weight, h.unit, h.reps, h.rpe, h.oneRM]);
  const csv = '\uFEFF' + [header, ...rows].map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '1rm-history.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function exportJSON() {
  const dataStr = JSON.stringify(state.workoutData, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'workout-data.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('فایل JSON پشتیبان ذخیره شد.');
}

function importJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const parsed = JSON.parse(e.target.result);
      state.workoutData = {
        logs: { ...(state.workoutData.logs || {}), ...(parsed.logs || {}) },
        prs: { ...(state.workoutData.prs || {}), ...(parsed.prs || {}) },
        swaps: { ...(state.workoutData.swaps || {}), ...(parsed.swaps || {}) }
      };
      saveWorkoutData();
      renderWorkoutData();
      showToast('داده‌های JSON با موفقیت وارد شدند!');
    } catch (err) {
      showToast('خطا: فرمت فایل JSON معتبر نیست.');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tabName}`));
  if (tabName === 'history') renderHistory();
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

[els.weightInput, els.repsInput, els.rpeSelect, els.formulaSelect].forEach(el => {
  el.addEventListener('input', calculate);
  el.addEventListener('change', calculate);
});

els.exerciseSelect.addEventListener('change', () => {
  els.customExercise.classList.toggle('hidden', els.exerciseSelect.value !== 'custom');
});

els.targetPlateWeight.addEventListener('input', renderPlates);
els.barWeightSelect.addEventListener('change', renderPlates);
els.saveRecordBtn.addEventListener('click', addRecord);
els.historyFilter.addEventListener('change', renderHistory);
els.exportCsvBtn.addEventListener('click', exportCSV);
els.exportJsonBtn.addEventListener('click', exportJSON);
els.importJsonInput.addEventListener('change', importJSON);

els.clearHistoryBtn.addEventListener('click', () => {
  if (!state.history.length) return;
  if (confirm('آیا از پاک کردن کل تاریخچه مطمئن هستید؟')) {
    state.history = [];
    saveHistory();
    renderHistory();
    showToast('تاریخچه پاک شد.');
  }
});

els.unitToggle.addEventListener('click', () => {
  const currentW = parseFloat(els.weightInput.value) || 0;
  if (state.unit === 'kg') {
    state.unit = 'lb';
    els.weightInput.value = round1(currentW * KG_TO_LB);
  } else {
    state.unit = 'kg';
    els.weightInput.value = round1(currentW / KG_TO_LB);
  }
  localStorage.setItem('1rm_unit', state.unit);
  updateUnitLabels();
  calculate();
});

els.themeToggle.addEventListener('click', () => {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('1rm_theme', state.theme);
  applyTheme();
});

window.addEventListener('resize', () => {
  if (document.getElementById('tab-history').classList.contains('active')) {
    renderHistory();
  }
});

// Init
applyTheme();
updateUnitLabels();
renderWorkoutData();
calculate();
renderHistory();
