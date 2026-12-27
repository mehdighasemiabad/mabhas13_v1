const APP_VERSION = '2.1.0';

// --- کلیدهای ذخیره‌سازی روی گوشی ---
const K = {
  results: 'm13_results',
  wrong: 'm13_wrong',
  marks: 'm13_marks',
  exam: 'm13_exam',
  quiz: 'm13_quiz',
  settings: 'm13_settings',
  version: 'm13_data_version'
};
const FONT_SIZES = { sm: '14px', md: '16px', lg: '18px', xl: '20px' };
const LEVEL_NAMES = {
  1: 'سطح یک',
  2: 'سطح دوم',
  3: 'سطح سه',
  4: 'سطح چهار (نمونه سوال‌های سال‌های قبل)',
  5: 'سطح پنج (آزمون جامع)'
};

let currentChapter = null;
let currentLevel = 1;
let historyStack = [];
let currentPage = 'home';
let activeQuestions = [];
let reviewWrongKeys = [];
let reviewMarkKeys = [];
let searchTimer = null;

// --- تنظیمات آزمون جامع (سطح پنج) ---
const EXAM_QUESTION_COUNT = 20;
const EXAM_DURATION_SECONDS = 40 * 60;
const EXAM_LEVELS = [1, 2, 3, 4];
let examTimer = null;
let examState = null;

// --- ابزارهای ذخیره‌سازی ---
function readStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}
function removeStore(key) {
  try { localStorage.removeItem(key); } catch (e) {}
}

// --- پیام کوتاه ---
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// --- تنظیمات (حالت تیره و اندازهٔ نوشته) ---
function loadSettings() {
  const s = readStore(K.settings, {});
  return { dark: !!s.dark, font: FONT_SIZES[s.font] ? s.font : 'md' };
}
function applySettings(s) {
  document.body.classList.toggle('dark', !!s.dark);
  document.documentElement.style.fontSize = FONT_SIZES[s.font] || FONT_SIZES.md;
}
function setSetting(patch) {
  const s = loadSettings();
  Object.assign(s, patch);
  writeStore(K.settings, s);
  applySettings(s);
  renderSettingsModal();
}
function openSettings() {
  renderSettingsModal();
  document.getElementById('settingsModal').classList.add('open');
}
function closeSettings() {
  document.getElementById('settingsModal').classList.remove('open');
}
function renderSettingsModal() {
  const s = loadSettings();
  const dt = document.getElementById('darkToggle');
  if (dt) dt.textContent = s.dark ? 'روشن' : 'خاموش';
  document.querySelectorAll('.font-btn').forEach(b => b.classList.toggle('active', b.dataset.font === s.font));
}
function toggleDark() {
  const s = loadSettings();
  setSetting({ dark: !s.dark });
}
function setFont(f) {
  if (FONT_SIZES[f]) setSetting({ font: f });
}

// --- سؤال‌های غلط و نشان‌شده ---
function qKey(chapterId, level, q) {
  return chapterId + '|' + level + '|' + q.q;
}
function markWrong(chapterId, level, q, isWrong) {
  if (!currentChapter || !q) return;
  const m = readStore(K.wrong, {});
  const key = qKey(chapterId, level, q);
  if (isWrong) {
    m[key] = { chapterId, chapterTitle: currentChapter.title, level, q };
  } else {
    delete m[key];
  }
  writeStore(K.wrong, m);
}
function toggleMarkBtn(btn, idx) {
  if (!currentChapter) return;
  const item = activeQuestions[idx];
  if (!item) return;
  const marks = readStore(K.marks, {});
  const key = qKey(currentChapter.id, item.level, item.q);
  if (marks[key]) {
    delete marks[key];
    btn.textContent = '☆ نشان‌کردن سؤال';
    btn.classList.remove('on');
    showToast('از نشان‌شده‌ها برداشته شد.');
  } else {
    marks[key] = { chapterId: currentChapter.id, chapterTitle: currentChapter.title, level: item.level, q: item.q };
    btn.textContent = '⭐ نشان‌شده';
    btn.classList.add('on');
    showToast('سؤال نشان شد.');
  }
  writeStore(K.marks, marks);
}
function chapterReviewCount(chapterId) {
  const wrongs = readStore(K.wrong, {});
  const marks = readStore(K.marks, {});
  let n = 0;
  Object.values(wrongs).forEach(v => { if (v.chapterId === chapterId) n++; });
  Object.values(marks).forEach(v => { if (v.chapterId === chapterId) n++; });
  return n;
}
function lastChapterResult(chapterId) {
  const results = readStore(K.results, []).filter(r => r.chapterId === chapterId);
  return results.length ? results[results.length - 1] : null;
}

// --- نتیجه‌ها ---
function recordResult(level, correct, total) {
  const results = readStore(K.results, []);
  results.push({
    ts: Date.now(),
    chapterId: currentChapter ? currentChapter.id : 0,
    title: currentChapter ? currentChapter.title : '',
    level,
    correct,
    total,
    pct: total ? Math.round((correct / total) * 100) : 0
  });
  writeStore(K.results, results.slice(-300));
}

// --- پیشرفت آزمون‌ها (ادامه از همان‌جا) ---
function saveExamProgress() {
  if (!examState || examState.finished || currentLevel !== 5 || !currentChapter) return;
  writeStore(K.exam, {
    chapterId: currentChapter.id,
    questions: examState.questions,
    answers: examState.answers,
    remaining: examState.remaining
  });
}
function saveQuizProgress() {
  if (!currentChapter || currentLevel === 5 || !window.quizState) return;
  if (window.quizState.answered >= window.quizState.total) return;
  writeStore(K.quiz, {
    chapterId: currentChapter.id,
    level: currentLevel,
    chosen: window.quizState.chosen
  });
}

// --- فصل‌ها ---
function renderChapters() {
  const list = document.getElementById('chapterList');
  list.innerHTML = '';
  chapters.forEach(ch => {
    const card = document.createElement('div');
    card.className = 'chapter-card';
    card.innerHTML = `<h4>${ch.title}</h4><p>${ch.summary}</p>`;
    card.onclick = () => openChapter(ch.id);
    list.appendChild(card);
  });
}

function openChapter(id) {
  currentChapter = chapters.find(c => c.id === id);
  renderStudy();
  showPage('study', true); // true = ثبت در تاریخچه
}

function renderStudy() {
  if (!currentChapter) return;
  const id = currentChapter.id;
  const box = document.getElementById('chapterContent');
  const savedExam = readStore(K.exam, null);
  const savedQuiz = readStore(K.quiz, null);
  const resumableExam = savedExam && savedExam.chapterId === id &&
    Array.isArray(savedExam.answers) && savedExam.questions &&
    savedExam.answers.length === savedExam.questions.length &&
    savedExam.answers.some(a => a === null) && (savedExam.remaining || 0) > 0;
  const quizLabel = (n, normalLabel, resumeLabel) => {
    const inProgress = savedQuiz && savedQuiz.chapterId === id && savedQuiz.level === n &&
      savedQuiz.chosen && Object.keys(savedQuiz.chosen).length > 0;
    return inProgress ? resumeLabel : normalLabel;
  };
  const lastRes = lastChapterResult(id);
  box.innerHTML = `
    <div class="content-box">
      <h2>${currentChapter.title}</h2>
      ${currentChapter.content}
      <div class="quiz-buttons">
        <button class="quiz-btn level1" onclick="startQuiz(1)">${quizLabel(1, '📝 شروع آزمون این فصل - سطح یک', '▶ ادامهٔ آزمون این فصل - سطح یک')}</button>
        <button class="quiz-btn level2" onclick="startQuiz(2)">${quizLabel(2, '📝 شروع آزمون این فصل - سطح دوم', '▶ ادامهٔ آزمون این فصل - سطح دوم')}</button>
        <button class="quiz-btn level3" onclick="startQuiz(3)">${quizLabel(3, '📝 شروع آزمون این فصل - سطح سه', '▶ ادامهٔ آزمون این فصل - سطح سه')}</button>
        <button class="quiz-btn level4" onclick="startQuiz(4)">${quizLabel(4, '📚 نمونه سوال‌های سال‌های قبل - سطح چهار', '▶ ادامهٔ آزمون این فصل - نمونه سوال‌های سال‌های قبل')}</button>
        <button class="quiz-btn level5" onclick="startQuiz(5)">🎯 آزمون جامع - سطح پنج (۲۰ سوال، ۴۰ دقیقه)</button>
        ${resumableExam ? `<button class="quiz-btn level5 resume" onclick="resumeExam()">▶ ادامهٔ آزمون جامع (زمان باقی‌مانده: ${formatTime(savedExam.remaining)})</button>` : ''}
        <button class="review-btn" onclick="openReview()">🧾 مرور غلط‌ها و سؤال‌های نشان‌شده (${toFa(chapterReviewCount(id))} مورد)</button>
        ${lastRes ? `<p class="chapter-progress">آخرین نتیجهٔ این فصل: ${LEVEL_NAMES[lastRes.level]} — ${toFa(lastRes.pct)}% — ${new Date(lastRes.ts).toLocaleDateString('fa-IR')}</p>` : ''}
      </div>
    </div>`;
}

function startQuiz(level, fresh) {
  stopExamTimer();
  currentLevel = level;
  if (level === 5) {
    if (fresh) {
      removeStore(K.exam);
      examState = null;
    }
    startExam();
  } else {
    examState = null;
    if (fresh) removeStore(K.quiz);
    renderQuiz();
  }
  showPage('quiz', true);
}

function resumeExam() {
  currentLevel = 5;
  startQuiz(5);
}

function getQuestions(level) {
  return currentChapter['questions_level' + level];
}

function renderQuiz() {
  const qs = getQuestions(currentLevel);

  if (!qs || qs.length === 0) {
    document.getElementById('quizContent').innerHTML = `
      <div class="result-box">
        <h2>به زودی...</h2>
        <p>سوالات سطح ${toFa(currentLevel)} برای این فصل هنوز اضافه نشده است.</p>
        <button class="retry-btn" onclick="goBack()">↩ بازگشت به فصل</button>
      </div>`;
    return;
  }

  const saved = readStore(K.quiz, null);
  const resume = saved && saved.chapterId === currentChapter.id && saved.level === currentLevel && saved.chosen;
  const marks = readStore(K.marks, {});

  let html = `<h2 class="page-title">آزمون سطح ${toFa(currentLevel)}: ${currentChapter.title}</h2>`;
  html += `<p class="page-sub">${toFa(qs.length)} سوال - گزینه صحیح را انتخاب کنید${resume && Object.keys(saved.chosen).length ? ' (ادامهٔ آزمون قبلی)' : ''}</p>`;

  qs.forEach((q, qi) => {
    html += `<div class="question" id="q${qi}">`;
    html += `<div class="q-text">${toFa(qi + 1)}. ${q.q}</div>`;

    if (q.hint) {
      html += `<div class="hint-btn" onclick="toggleHint(${qi})">💡 مشاهده توضیحات (راهنما)</div>`;
      html += `<div class="hint-box" id="hint${qi}" style="display:none;">${q.hint}</div>`;
    }

    q.options.forEach((opt, oi) => {
      html += `<div class="option" data-q="${qi}" data-o="${oi}" onclick="answer(${qi},${oi})">${opt}</div>`;
    });
    if ((currentLevel === 3 || currentLevel === 4) && q.analysis) {
      const paras = q.analysis.split('\n').filter(p => p.trim()).map(p => `<p>${p}</p>`).join('');
      html += `<div class="analysis-btn disabled" id="anaBtn${qi}" onclick="toggleAnalysis(${qi})">🔍 تفسیر سوال</div>`;
      html += `<div class="analysis" id="ana${qi}" style="display:none;"><h4>پاسخ صحیح: ${q.options[q.answer]}</h4>${paras}</div>`;
    }
    html += `<div class="feedback" id="fb${qi}"></div>`;
    const marked = !!marks[qKey(currentChapter.id, currentLevel, q)];
    html += `<div class="q-tools"><span class="mark-btn${marked ? ' on' : ''}" onclick="toggleMarkBtn(this, ${qi})">${marked ? '⭐ نشان‌شده' : '☆ نشان‌کردن سؤال'}</span></div>`;
    html += `</div>`;
  });
  html += `<div id="resultArea"></div>`;
  document.getElementById('quizContent').innerHTML = html;
  activeQuestions = qs.map(q => ({ q, level: currentLevel }));
  window.quizState = { answered: 0, correct: 0, total: qs.length, chosen: {} };

  if (resume) {
    Object.keys(saved.chosen).map(Number).sort((a, b) => a - b).forEach(qi => {
      applyQuizAnswer(qi, saved.chosen[qi], true);
    });
  }
}

function toggleHint(qi) {
  const hintBox = document.getElementById('hint' + qi);
  hintBox.style.display = hintBox.style.display === 'none' ? 'block' : 'none';
}

function toggleAnalysis(qi) {
  const box = document.getElementById('ana' + qi);
  const btn = document.getElementById('anaBtn' + qi);
  const opening = box.style.display === 'none';
  box.style.display = opening ? 'block' : 'none';
  btn.innerHTML = opening ? '🔍 بستن تفسیر' : '🔍 تفسیر سوال';
}

function answer(qi, oi) {
  applyQuizAnswer(qi, oi, false);
}

function applyQuizAnswer(qi, oi, restore) {
  const qs = getQuestions(currentLevel);
  const q = qs[qi];
  const qBox = document.getElementById('q' + qi);
  if (!qBox || qBox.dataset.done) return;
  qBox.dataset.done = '1';
  const opts = qBox.querySelectorAll('.option');
  opts.forEach(o => o.classList.add('disabled'));
  const fb = document.getElementById('fb' + qi);
  const right = oi === q.answer;
  if (right) {
    opts[oi].classList.add('correct');
    fb.textContent = '✅ پاسخ صحیح!';
    fb.className = 'feedback ok';
    window.quizState.correct++;
  } else {
    opts[oi].classList.add('wrong');
    opts[q.answer].classList.add('correct');
    fb.textContent = `❌ پاسخ صحیح: ${q.options[q.answer]}`;
    fb.className = 'feedback bad';
  }
  markWrong(currentChapter.id, currentLevel, q, !right);
  const anaBtn = document.getElementById('anaBtn' + qi);
  if (anaBtn) anaBtn.classList.remove('disabled');
  window.quizState.chosen[qi] = oi;
  window.quizState.answered++;
  if (!restore) saveQuizProgress();
  if (window.quizState.answered === window.quizState.total) showResult();
}

function showResult() {
  removeStore(K.quiz);
  recordResult(currentLevel, window.quizState.correct, window.quizState.total);
  const { correct, total } = window.quizState;
  const pct = Math.round((correct / total) * 100);
  let msg = pct === 100 ? '🏆 عالی! کامل بلدی!' : pct >= 70 ? '👍 خوب بود، ادامه بده!' : '📚 نیاز به مرور بیشتر داری.';
  document.getElementById('resultArea').innerHTML = `
    <div class="result-box">
      <h2>نتیجه آزمون (سطح ${toFa(currentLevel)})</h2>
      <p>پاسخ صحیح: <b>${toFa(correct)}</b> از <b>${toFa(total)}</b></p>
      <div class="score">${toFa(pct)}%</div>
      <p style="margin-top:10px">${msg}</p>
      <button class="retry-btn print-btn" onclick="printResult()">🖨 پرینت / خروجی PDF</button>
      <button class="retry-btn" onclick="startQuiz(${currentLevel})">🔄 آزمون مجدد</button>
    </div>`;
  document.getElementById('resultArea').scrollIntoView({behavior:'smooth'});
}

// --- آزمون جامع (سطح پنج) ---
function toFa(n) {
  return String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatTime(sec) {
  sec = Math.max(0, sec);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return toFa(String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'));
}

// انتخاب تصادفی و مساوی از سطح یک تا چهار (بدون سوال تکراری)
function buildExamQuestions() {
  const picked = [];
  const usedTexts = new Set();
  const levelsWithQuestions = EXAM_LEVELS.filter(level => {
    const qs = getQuestions(level);
    return qs && qs.length > 0;
  });
  if (levelsWithQuestions.length === 0) return [];

  const takeFromLevel = (level, count) => {
    const fresh = [];
    const seenInLevel = new Set();
    shuffle((getQuestions(level) || []).slice()).forEach(q => {
      if (usedTexts.has(q.q) || seenInLevel.has(q.q)) return;
      seenInLevel.add(q.q);
      fresh.push(q);
    });
    fresh.slice(0, count).forEach(q => {
      usedTexts.add(q.q);
      picked.push({ q, level });
    });
  };

  // سهم تقریباً مساوی برای هر سطح موجود (در فصل ۲: ۵ سوال از هر سطح)
  const base = Math.floor(EXAM_QUESTION_COUNT / levelsWithQuestions.length);
  const extra = EXAM_QUESTION_COUNT % levelsWithQuestions.length;
  shuffle(levelsWithQuestions.slice()).forEach((level, idx) => {
    takeFromLevel(level, base + (idx < extra ? 1 : 0));
  });

  // اگر فصل به اندازه کافی سوال یکتا نداشت، از سطح‌های موجود تکمیل می‌شود
  if (picked.length < EXAM_QUESTION_COUNT) {
    shuffle(levelsWithQuestions.slice()).forEach(level => {
      if (picked.length < EXAM_QUESTION_COUNT) {
        takeFromLevel(level, EXAM_QUESTION_COUNT - picked.length);
      }
    });
  }

  return shuffle(picked);
}

function startExam() {
  let pool = [];
  const saved = readStore(K.exam, null);
  const canRestore = saved && saved.chapterId === currentChapter.id &&
    Array.isArray(saved.questions) && saved.questions.length &&
    Array.isArray(saved.answers) && saved.answers.length === saved.questions.length;

  if (canRestore) {
    pool = saved.questions;
    examState = {
      questions: pool,
      answers: saved.answers,
      finished: false,
      remaining: Math.max(0, saved.remaining || 0)
    };
  } else {
    pool = buildExamQuestions();
    if (pool.length === 0) {
      document.getElementById('quizContent').innerHTML = `
        <div class="result-box">
          <h2>به زودی...</h2>
          <p>سوالات آزمون جامع برای این فصل هنوز اضافه نشده است.</p>
          <button class="retry-btn" onclick="goBack()">↩ بازگشت به فصل</button>
        </div>`;
      return;
    }
    examState = {
      questions: pool,
      answers: Array(pool.length).fill(null),
      finished: false,
      remaining: EXAM_DURATION_SECONDS
    };
  }
  renderExam();
  saveExamProgress();
  startExamTimer();
}

function renderExam() {
  const marks = readStore(K.marks, {});
  let html = `<h2 class="page-title">🎯 آزمون جامع (سطح پنج): ${currentChapter.title}</h2>`;
  html += `
    <div class="exam-bar">
      <div class="exam-actions">
        <span id="examTimer" class="exam-timer">⏱ ۴۰:۰۰</span>
        <button class="exam-finish-btn" onclick="finishExam(false)">پایان آزمون و مشاهده نتیجه</button>
      </div>
      <span id="examProgress" class="exam-progress">پاسخ‌داده: ۰ از ۲۰</span>
    </div>`;
  html += `<p class="page-sub">${toFa(examState.questions.length)} سوال تصادفی از سطح‌های یک تا چهار - هر سوال یک پاسخ درست دارد. زمان آزمون ۴۰ دقیقه است.</p>`;

  examState.questions.forEach((item, qi) => {
    const q = item.q;
    html += `<div class="question" id="q${qi}">`;
    html += `<div class="q-text">${toFa(qi + 1)}. ${q.q} <span class="q-level">سطح ${toFa(item.level)}</span></div>`;
    q.options.forEach((opt, oi) => {
      const chosen = examState.answers[qi] === oi;
      html += `<div class="option${chosen ? ' selected' : ''}" data-q="${qi}" data-o="${oi}" onclick="examAnswer(${qi},${oi})">${opt}</div>`;
    });
    const marked = !!marks[qKey(currentChapter.id, item.level, q)];
    html += `<div class="q-tools"><span class="mark-btn${marked ? ' on' : ''}" onclick="toggleMarkBtn(this, ${qi})">${marked ? '⭐ نشان‌شده' : '☆ نشان‌کردن سؤال'}</span></div>`;
    html += `</div>`;
  });
  html += `<div id="resultArea"></div>`;
  document.getElementById('quizContent').innerHTML = html;
  activeQuestions = examState.questions;
  updateExamBar();
}

function startExamTimer() {
  stopExamTimer();
  examTimer = setInterval(() => {
    if (!examState || examState.finished) return;
    examState.remaining--;
    updateExamBar();
    if (examState.remaining <= 0) { finishExam(true); return; }
    if (examState.remaining % 5 === 0) saveExamProgress();
  }, 1000);
  updateExamBar();
}

function stopExamTimer() {
  if (examTimer) {
    clearInterval(examTimer);
    examTimer = null;
  }
}

function updateExamBar() {
  if (!examState) return;
  const timerEl = document.getElementById('examTimer');
  if (timerEl) {
    timerEl.textContent = '⏱ ' + formatTime(examState.remaining);
    timerEl.classList.toggle('low', examState.remaining <= 300);
  }
  const progressEl = document.getElementById('examProgress');
  if (progressEl) {
    const done = examState.answers.filter(a => a !== null).length;
    progressEl.textContent = 'پاسخ‌داده: ' + toFa(done) + ' از ' + toFa(examState.questions.length);
  }
}

function examAnswer(qi, oi) {
  if (!examState || examState.finished) return;
  if (examState.answers[qi] !== null) return;
  examState.answers[qi] = oi;
  const qBox = document.getElementById('q' + qi);
  const opts = qBox.querySelectorAll('.option');
  opts.forEach(o => o.classList.remove('selected'));
  opts[oi].classList.add('selected');
  updateExamBar();
  saveExamProgress();
  if (examState.answers.every(a => a !== null)) finishExam(false);
}

function finishExam(auto) {
  if (!examState || examState.finished) return;
  examState.finished = true;
  stopExamTimer();
  removeStore(K.exam);

  const total = examState.questions.length;
  let correct = 0;
  let answered = 0;

  examState.questions.forEach((item, qi) => {
    const q = item.q;
    const chosen = examState.answers[qi];
    if (chosen !== null) answered++;
    const qBox = document.getElementById('q' + qi);
    if (!qBox) return;
    const opts = qBox.querySelectorAll('.option');
    opts.forEach(o => o.classList.add('disabled'));
    opts[q.answer].classList.add('correct');
    if (chosen === q.answer) correct++;
    else if (chosen !== null) opts[chosen].classList.add('wrong');
    markWrong(currentChapter.id, item.level, q, chosen !== null && chosen !== q.answer);
  });

  recordResult(5, correct, total);

  const unanswered = total - answered;
  const wrong = answered - correct;
  const pct = Math.round((correct / total) * 100);
  const usedSeconds = EXAM_DURATION_SECONDS - Math.max(0, examState.remaining);
  const msg = pct === 100 ? '🏆 عالی! کامل بلدی!' : pct >= 70 ? '👍 خوب بود، ادامه بده!' : pct >= 50 ? '📖 نیاز به مرور بیشتر داری.' : '📚 باید فصل را دوباره مطالعه کنی.';

  document.getElementById('resultArea').innerHTML = `
    <div class="result-box">
      <h2>نتیجه آزمون جامع (سطح پنج)</h2>
      ${auto ? '<p class="exam-note">⏰ زمان آزمون به پایان رسید.</p>' : ''}
      <p>پاسخ صحیح: <b>${toFa(correct)}</b> از <b>${toFa(total)}</b></p>
      <div class="score">${toFa(pct)}%</div>
      <p style="margin-top:10px">نادرست: ${toFa(wrong)} | بی‌پاسخ: ${toFa(unanswered)} | زمان مصرف‌شده: ${formatTime(usedSeconds)}</p>
      <p style="margin-top:10px">${msg}</p>
      <button class="retry-btn print-btn" onclick="printResult()">🖨 پرینت / خروجی PDF</button>
      <button class="retry-btn" onclick="startQuiz(5, true)">🔄 آزمون مجدد (سوال‌های تصادفی جدید)</button>
      <button class="retry-btn" style="background:#0e7a4b" onclick="goBack()">↩ بازگشت به فصل</button>
    </div>`;
  document.getElementById('resultArea').scrollIntoView({behavior:'smooth'});
}

// --- پرینت / خروجی PDF از نتیجه ---
function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function endPrint() {
  document.body.classList.remove('printing');
}
function printResult() {
  if (!currentChapter) return;
  let rows = [], correct = 0, total = 0, used = null;
  if (currentLevel === 5) {
    if (!examState || !examState.finished) return;
    total = examState.questions.length;
    rows = examState.questions.map((it, qi) => ({ q: it.q, level: it.level, chosen: examState.answers[qi] }));
    correct = rows.filter(r => r.chosen === r.q.answer).length;
    used = EXAM_DURATION_SECONDS - Math.max(0, examState.remaining);
  } else {
    if (!window.quizState || window.quizState.answered < window.quizState.total) return;
    const qs = getQuestions(currentLevel) || [];
    total = qs.length;
    rows = qs.map((q, qi) => ({ q, level: null, chosen: window.quizState.chosen[qi] }));
    correct = window.quizState.correct;
  }
  const pct = total ? Math.round((correct / total) * 100) : 0;
  const dateStr = new Date().toLocaleDateString('fa-IR');
  const timeStr = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });

  let html = `<h1>کارنامه آزمون — راهنمای مبحث ۱۳</h1>`;
  html += `<div class="print-meta">`;
  html += `<p><b>فصل:</b> ${escHtml(currentChapter.title)}</p>`;
  html += `<p><b>${escHtml(LEVEL_NAMES[currentLevel] || '')}</b></p>`;
  html += `<p><b>تاریخ:</b> ${dateStr} — ساعت ${timeStr}${used !== null ? ' — زمان مصرف‌شده: ' + formatTime(used) : ''}</p>`;
  html += `</div>`;
  html += `<p class="print-score">پاسخ صحیح: ${toFa(correct)} از ${toFa(total)} — ${toFa(pct)}%</p>`;
  rows.forEach((r, i) => {
    const chosenTxt = r.chosen === null || r.chosen === undefined ? 'بی‌پاسخ' : r.q.options[r.chosen];
    const ok = r.chosen === r.q.answer;
    html += `<div class="print-q">`;
    html += `<div class="pq-text">${toFa(i + 1)}. ${escHtml(r.q.q)}${r.level ? ' (سطح ' + toFa(r.level) + ')' : ''}</div>`;
    html += `<p class="${ok ? 'pq-ok' : 'pq-bad'}">پاسخ شما: ${escHtml(chosenTxt)} ${ok ? '✅' : '❌'}</p>`;
    html += `<p class="pq-ok">پاسخ صحیح: ${escHtml(r.q.options[r.q.answer])}</p>`;
    html += `</div>`;
  });
  document.getElementById('printArea').innerHTML = html;
  document.body.classList.add('printing');
  window.removeEventListener('afterprint', endPrint);
  window.addEventListener('afterprint', endPrint);
  window.print();
  setTimeout(endPrint, 1500);
}

// --- مرور غلط‌ها و نشان‌شده‌ها ---
function openReview(chapterId) {
  if (chapterId) {
    const ch = chapters.find(c => c.id === chapterId);
    if (ch) currentChapter = ch;
  }
  if (!currentChapter) {
    showToast('اول یک فصل را باز کنید.');
    return;
  }
  renderReview();
  showPage('review', true);
}

function renderReview() {
  const cid = currentChapter.id;
  const wrongs = readStore(K.wrong, {});
  const marks = readStore(K.marks, {});
  reviewWrongKeys = Object.keys(wrongs).filter(k => wrongs[k].chapterId === cid);
  reviewMarkKeys = Object.keys(marks).filter(k => marks[k].chapterId === cid);

  const itemHtml = (entry, type, idx) => {
    const q = entry.q;
    let s = `<div class="review-item">`;
    s += `<div class="review-head"><span class="q-level">سطح ${toFa(entry.level)}</span>`;
    s += `<span class="tag ${type === 'wrong' ? 'tag-wrong' : 'tag-mark'}">${type === 'wrong' ? 'پاسخ غلط' : 'نشان‌شده'}</span>`;
    s += `<button class="mini-btn" onclick="removeReviewItem('${type}', ${idx})">حذف</button></div>`;
    s += `<div class="q-text">${q.q}</div>`;
    (q.options || []).forEach((opt, oi) => {
      s += `<div class="option disabled ${oi === q.answer ? 'correct' : ''}">${opt}</div>`;
    });
    if (q.analysis) {
      const paras = q.analysis.split('\n').filter(p => p.trim()).map(p => `<p>${p}</p>`).join('');
      s += `<div class="analysis" style="display:block"><h4>پاسخ صحیح: ${q.options[q.answer]}</h4>${paras}</div>`;
    }
    s += `</div>`;
    return s;
  };

  let html = `<h2 class="page-title">🧾 مرور غلط‌ها و سؤال‌های نشان‌شده</h2>`;
  html += `<p class="page-sub">${currentChapter.title}</p>`;
  html += `<h3 class="review-sec">❌ غلط‌ها (${toFa(reviewWrongKeys.length)})</h3>`;
  html += reviewWrongKeys.length
    ? reviewWrongKeys.map((k, i) => itemHtml(wrongs[k], 'wrong', i)).join('')
    : `<p class="empty-note">غلطی ثبت نشده است.</p>`;
  html += `<h3 class="review-sec">⭐ نشان‌شده‌ها (${toFa(reviewMarkKeys.length)})</h3>`;
  html += reviewMarkKeys.length
    ? reviewMarkKeys.map((k, i) => itemHtml(marks[k], 'mark', i)).join('')
    : `<p class="empty-note">سؤالی نشان نشده است.</p>`;
  document.getElementById('reviewContent').innerHTML = html;
}

function removeReviewItem(type, idx) {
  const key = type === 'wrong' ? reviewWrongKeys[idx] : reviewMarkKeys[idx];
  if (!key) return;
  const storeKey = type === 'wrong' ? K.wrong : K.marks;
  const store = readStore(storeKey, {});
  delete store[key];
  writeStore(storeKey, store);
  renderReview();
}

// --- گزارش پیشرفت روزانه و هفتگی ---
function dateKey(d) {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
function openReport() {
  renderReport();
  showPage('report', true);
}
function renderReport() {
  const results = readStore(K.results, []);
  const now = new Date();
  const todayKey = dateKey(now);
  const dayMap = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    dayMap[dateKey(d)] = { date: d, tests: 0, total: 0, correct: 0 };
  }
  const week = { tests: 0, total: 0, correct: 0 };
  const today = { tests: 0, total: 0, correct: 0 };
  const all = { tests: results.length, total: 0, correct: 0 };

  results.forEach(r => {
    all.total += r.total || 0;
    all.correct += r.correct || 0;
    const k = dateKey(new Date(r.ts));
    if (k === todayKey) { today.tests++; today.total += r.total || 0; today.correct += r.correct || 0; }
    if (dayMap[k]) {
      dayMap[k].tests++; dayMap[k].total += r.total || 0; dayMap[k].correct += r.correct || 0;
      week.tests++; week.total += r.total || 0; week.correct += r.correct || 0;
    }
  });

  const pct = s => s.total ? Math.round(s.correct / s.total * 100) : 0;
  const statCard = (title, s) => `<div class="stat-card"><h4>${title}</h4><div class="stat-big">${toFa(pct(s))}%</div><p>${toFa(s.tests)} آزمون | ${toFa(s.total)} سؤال | ${toFa(s.correct)} درست</p></div>`;

  let html = `<h2 class="page-title">📊 گزارش پیشرفت</h2>`;
  html += `<div class="report-cards">${statCard('امروز', today)}${statCard('۷ روز گذشته', week)}${statCard('همهٔ آزمون‌ها', all)}</div>`;

  const days = Object.values(dayMap);
  const maxTotal = Math.max(1, ...days.map(d => d.total));
  html += `<div class="report-box"><h3>فعالیت روزهای گذشته</h3>`;
  days.forEach(d => {
    const w = Math.round(d.total / maxTotal * 100);
    const name = d.date.toLocaleDateString('fa-IR', { weekday: 'long' });
    const label = d.date.toLocaleDateString('fa-IR');
    html += `<div class="day-row"><span class="day-name">${name} ${label}</span><div class="day-bar-wrap"><div class="day-bar" style="width:${w}%"></div></div><span class="day-val">${d.total ? toFa(d.tests) + ' آزمون — ' + toFa(pct(d)) + '%' : '—'}</span></div>`;
  });
  html += `</div>`;

  // غلط‌ها و نشان‌شده‌ها به تفکیک فصل
  const wrongs = readStore(K.wrong, {});
  const marks = readStore(K.marks, {});
  const wc = {}, mc = {};
  Object.values(wrongs).forEach(v => { wc[v.chapterId] = (wc[v.chapterId] || 0) + 1; });
  Object.values(marks).forEach(v => { mc[v.chapterId] = (mc[v.chapterId] || 0) + 1; });
  const chapterIds = Object.keys(Object.assign({}, wc, mc));
  html += `<div class="report-box"><h3>غلط‌ها و نشان‌شده‌ها</h3>`;
  if (!chapterIds.length) {
    html += `<p class="empty-note">هنوز غلط یا سؤال نشان‌شده‌ای ندارید.</p>`;
  } else {
    chapterIds.forEach(id => {
      const ch = chapters.find(c => c.id === Number(id));
      if (!ch) return;
      html += `<div class="chapter-review-row"><span>${ch.title}</span><button class="mini-btn" onclick="openReview(${ch.id})">مرور (${toFa((wc[ch.id] || 0) + (mc[ch.id] || 0))} مورد)</button></div>`;
    });
  }
  html += `</div>`;

  // نتیجه‌های اخیر
  html += `<div class="report-box"><h3>نتیجه‌های اخیر</h3>`;
  const recent = results.slice(-20).reverse();
  if (!recent.length) {
    html += `<p class="empty-note">هنوز آزمونی نداده‌اید.</p>`;
  } else {
    recent.forEach(r => {
      const d = new Date(r.ts);
      html += `<div class="result-row"><span class="rr-title">${d.toLocaleDateString('fa-IR')} ${d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })} — ${LEVEL_NAMES[r.level] || ''} — ${r.title || ''}</span><span class="rr-score">${toFa(r.correct)} از ${toFa(r.total)} (${toFa(r.pct)}%)</span></div>`;
    });
  }
  html += `</div>`;
  document.getElementById('reportContent').innerHTML = html;
}

// --- جست‌وجو در متن فصل‌ها ---
const plainCache = {};
function getChapterPlain(ch) {
  if (plainCache[ch.id] === undefined) {
    plainCache[ch.id] = (ch.title + ' — ' + ch.summary + ' — ' + String(ch.content).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')).replace(/\s+/g, ' ');
  }
  return plainCache[ch.id];
}
function normChars(s) {
  const map = [];
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === 'ي' || c === 'ى') { out += 'ی'; map.push(i); }
    else if (c === 'ك') { out += 'ک'; map.push(i); }
    else if (c === '\u200c' || /[\u064B-\u0652\u0640]/.test(c)) { /* حذف نیم‌فاصله و اعراب */ }
    else { out += c.toLowerCase(); map.push(i); }
  }
  return { text: out, map };
}
function normQuery(q) {
  let out = '';
  for (const c of q) {
    if (c === 'ي' || c === 'ى') out += 'ی';
    else if (c === 'ك') out += 'ک';
    else if (c === '\u200c' || /[\u064B-\u0652\u0640]/.test(c)) { /* حذف */ }
    else out += c.toLowerCase();
  }
  return out.trim();
}
function onSearchInput() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(doSearch, 180);
}
function doSearch() {
  const input = document.getElementById('searchInput');
  const box = document.getElementById('searchResults');
  if (!input || !box) return;
  const query = normQuery(input.value || '');
  if (query.length < 2) { box.innerHTML = ''; return; }

  const hits = [];
  chapters.forEach(ch => {
    const plain = getChapterPlain(ch);
    const n = normChars(plain);
    let from = 0, count = 0;
    while (count < 3) {
      const idx = n.text.indexOf(query, from);
      if (idx < 0) break;
      const s = n.map[idx];
      const e = n.map[idx + query.length - 1] + 1;
      const before = plain.slice(Math.max(0, s - 70), s);
      const match = plain.slice(s, e);
      const after = plain.slice(e, Math.min(plain.length, e + 110));
      hits.push({
        id: ch.id,
        title: ch.title,
        html: (s > 70 ? '… ' : '') + escHtml(before) + '<mark>' + escHtml(match) + '</mark>' + escHtml(after) + (e + 110 < plain.length ? ' …' : '')
      });
      from = idx + query.length;
      count++;
    }
  });

  if (!hits.length) { box.innerHTML = '<p class="empty-note">موردی پیدا نشد.</p>'; return; }
  let html = `<p class="search-count">${toFa(hits.length)} مورد پیدا شد</p>`;
  hits.slice(0, 24).forEach(h => {
    html += `<div class="search-item" onclick="openChapter(${h.id})"><h4>${h.title}</h4><p>${h.html}</p></div>`;
  });
  if (hits.length > 24) html += `<p class="empty-note">فقط ۲۴ مورد اول نشان داده شد. عبارت دقیق‌تری بنویسید.</p>`;
  box.innerHTML = html;
}

// --- پشتیبان‌گیری و بازیابی ---
function downloadBackup() {
  const backup = {
    app: 'mabhas13',
    version: APP_VERSION,
    savedAt: new Date().toISOString(),
    data: {
      results: readStore(K.results, []),
      wrong: readStore(K.wrong, {}),
      marks: readStore(K.marks, {}),
      exam: readStore(K.exam, null),
      quiz: readStore(K.quiz, null),
      settings: readStore(K.settings, {})
    }
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'mabhas13-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('فایل پشتیبان ساخته شد.');
}
function restoreBackup(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const obj = JSON.parse(reader.result);
      const d = obj && obj.data;
      if (!d || typeof d !== 'object') throw new Error('bad');
      if (!confirm('اطلاعات فعلی با فایل پشتیبان جایگزین شود؟')) { input.value = ''; return; }
      writeStore(K.results, Array.isArray(d.results) ? d.results : []);
      writeStore(K.wrong, d.wrong && typeof d.wrong === 'object' ? d.wrong : {});
      writeStore(K.marks, d.marks && typeof d.marks === 'object' ? d.marks : {});
      if (d.exam) writeStore(K.exam, d.exam); else removeStore(K.exam);
      if (d.quiz) writeStore(K.quiz, d.quiz); else removeStore(K.quiz);
      writeStore(K.settings, d.settings && typeof d.settings === 'object' ? d.settings : {});
      applySettings(loadSettings());
      showToast('اطلاعات بازیابی شد. برنامه دوباره بارگذاری می‌شود...');
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      showToast('فایل پشتیبان درست نیست.');
    }
    input.value = '';
  };
  reader.readAsText(file);
}

// --- به‌روزرسانی خودکار محتوا ---
function checkForUpdate(manual) {
  if (manual) showToast('در حال بررسی به‌روزرسانی...');
  if (!/^https?:$/.test(location.protocol)) {
    if (manual) showToast('بررسی به‌روزرسانی فقط روی نسخهٔ آنلاین کار می‌کند.');
    return;
  }
  fetch('version.json?t=' + Date.now(), { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null)
    .then(j => {
      if (!j || !j.version) {
        if (manual) showToast('اطلاعات نسخه پیدا نشد.');
        return;
      }
      if (j.version !== APP_VERSION) {
        let tried = null;
        try { tried = sessionStorage.getItem('m13_update_tried'); } catch (e) {}
        if (manual || tried !== j.version) {
          try { sessionStorage.setItem('m13_update_tried', j.version); } catch (e) {}
          try { localStorage.setItem(K.version, j.version); } catch (e) {}
          showToast('نسخهٔ جدید ' + toFa(j.version) + ' پیدا شد. برنامه به‌روز می‌شود...');
          setTimeout(() => location.reload(), 700);
        }
      } else {
        try { localStorage.setItem(K.version, APP_VERSION); } catch (e) {}
        if (manual) showToast('برنامه به‌روز است (نسخهٔ ' + toFa(APP_VERSION) + ').');
      }
    })
    .catch(() => { if (manual) showToast('اتصال به اینترنت برقرار نیست.'); });
}

// --- مدیریت صفحات و تاریخچه ---
function showPage(id, pushToHistory = false) {
  if (pushToHistory && currentPage !== id) {
    historyStack.push(currentPage);
  }
  if (id !== 'quiz') {
    saveExamProgress();
    stopExamTimer();
  }
  currentPage = id;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

function goHome() {
  saveExamProgress();
  stopExamTimer();
  historyStack = [];
  currentPage = 'home';
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('home').classList.add('active');
  window.scrollTo(0, 0);
}

function goBack() {
  if (historyStack.length > 0) {
    const prev = historyStack.pop();
    currentPage = prev;
    saveExamProgress();
    stopExamTimer();
    if (prev === 'study') renderStudy();
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(prev).classList.add('active');
    window.scrollTo(0, 0);
  } else {
    goHome();
  }
}

renderChapters();
applySettings(loadSettings());
showPage('home');
checkForUpdate(false);
