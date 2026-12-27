let currentChapter = null;
let currentLevel = 1;
let historyStack = []; // صفحه‌های قبلی

// --- تنظیمات آزمون جامع (سطح پنج) ---
const EXAM_QUESTION_COUNT = 20;
const EXAM_DURATION_SECONDS = 40 * 60;
const EXAM_LEVELS = [1, 2, 3, 4];
let examTimer = null;
let examState = null;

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
  const box = document.getElementById('chapterContent');
  box.innerHTML = `
    <div class="content-box">
      <h2>${currentChapter.title}</h2>
      ${currentChapter.content}
      <div class="quiz-buttons">
        <button class="quiz-btn level1" onclick="startQuiz(1)">📝 شروع آزمون این فصل - سطح یک</button>
        <button class="quiz-btn level2" onclick="startQuiz(2)">📝 شروع آزمون این فصل - سطح دوم</button>
        <button class="quiz-btn level3" onclick="startQuiz(3)">📝 شروع آزمون این فصل - سطح سه</button>
        <button class="quiz-btn level4" onclick="startQuiz(4)">📚 نمونه سوال‌های سال‌های قبل - سطح چهار</button>
        <button class="quiz-btn level5" onclick="startQuiz(5)">🎯 آزمون جامع - سطح پنج (۲۰ سوال، ۴۰ دقیقه)</button>
      </div>
    </div>`;
  showPage('study', true); // true = ثبت در تاریخچه
}

function startQuiz(level) {
  stopExamTimer();
  currentLevel = level;
  if (level === 5) {
    startExam();
  } else {
    examState = null;
    renderQuiz();
  }
  showPage('quiz', true);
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
        <p>سوالات سطح ${currentLevel} برای این فصل هنوز اضافه نشده است.</p>
        <button class="retry-btn" onclick="goBack()">↩ بازگشت به فصل</button>
      </div>`;
    return;
  }

  let html = `<h2 style="color:#1a4b8c;margin-bottom:15px;">آزمون سطح ${currentLevel}: ${currentChapter.title}</h2>`;
  html += `<p style="margin-bottom:15px;color:#666">${qs.length} سوال - گزینه صحیح را انتخاب کنید</p>`;
  
  qs.forEach((q, qi) => {
    html += `<div class="question" id="q${qi}">`;
    html += `<div class="q-text">${qi+1}. ${q.q}</div>`;
    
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
    html += `<div class="feedback" id="fb${qi}"></div></div>`;
  });
  html += `<div id="resultArea"></div>`;
  document.getElementById('quizContent').innerHTML = html;
  window.quizState = { answered: 0, correct: 0, total: qs.length };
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
  const qs = getQuestions(currentLevel);
  const q = qs[qi];
  const qBox = document.getElementById('q' + qi);
  if (qBox.dataset.done) return;
  qBox.dataset.done = '1';
  const opts = qBox.querySelectorAll('.option');
  opts.forEach(o => o.classList.add('disabled'));
  if (oi === q.answer) {
    opts[oi].classList.add('correct');
    document.getElementById('fb' + qi).innerHTML = '✅ پاسخ صحیح!';
    document.getElementById('fb' + qi).style.color = '#0e7a4b';
    window.quizState.correct++;
  } else {
    opts[oi].classList.add('wrong');
    opts[q.answer].classList.add('correct');
    document.getElementById('fb' + qi).innerHTML = `❌ پاسخ صحیح: ${q.options[q.answer]}`;
    document.getElementById('fb' + qi).style.color = '#c0392b';
  }
  const anaBtn = document.getElementById('anaBtn' + qi);
  if (anaBtn) anaBtn.classList.remove('disabled');
  window.quizState.answered++;
  if (window.quizState.answered === window.quizState.total) showResult();
}

function showResult() {
  const { correct, total } = window.quizState;
  const pct = Math.round((correct / total) * 100);
  let msg = pct === 100 ? '🏆 عالی! کامل بلدی!' : pct >= 70 ? '👍 خوب بود، ادامه بده!' : '📚 نیاز به مرور بیشتر داری.';
  document.getElementById('resultArea').innerHTML = `
    <div class="result-box">
      <h2>نتیجه آزمون (سطح ${currentLevel})</h2>
      <p>پاسخ صحیح: <b>${correct}</b> از <b>${total}</b></p>
      <div class="score">${pct}%</div>
      <p style="margin-top:10px">${msg}</p>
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
  const pool = buildExamQuestions();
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
  renderExam();
  startExamTimer();
}

function renderExam() {
  let html = `<h2 style="color:#1a4b8c;margin-bottom:12px;">🎯 آزمون جامع (سطح پنج): ${currentChapter.title}</h2>`;
  html += `
    <div class="exam-bar">
      <span id="examTimer" class="exam-timer">⏱ ۴۰:۰۰</span>
      <span id="examProgress" class="exam-progress">پاسخ‌داده: ۰ از ۲۰</span>
      <button class="exam-finish-btn" onclick="finishExam(false)">پایان آزمون و مشاهده نتیجه</button>
    </div>`;
  html += `<p style="margin-bottom:15px;color:#666">${toFa(examState.questions.length)} سوال تصادفی از سطح‌های یک تا چهار - هر سوال یک پاسخ درست دارد. زمان آزمون ۴۰ دقیقه است.</p>`;

  examState.questions.forEach((item, qi) => {
    const q = item.q;
    html += `<div class="question" id="q${qi}">`;
    html += `<div class="q-text">${toFa(qi + 1)}. ${q.q} <span class="q-level">سطح ${toFa(item.level)}</span></div>`;
    q.options.forEach((opt, oi) => {
      html += `<div class="option" data-q="${qi}" data-o="${oi}" onclick="examAnswer(${qi},${oi})">${opt}</div>`;
    });
    html += `</div>`;
  });
  html += `<div id="resultArea"></div>`;
  document.getElementById('quizContent').innerHTML = html;
  updateExamBar();
}

function startExamTimer() {
  stopExamTimer();
  examTimer = setInterval(() => {
    if (!examState || examState.finished) return;
    examState.remaining--;
    updateExamBar();
    if (examState.remaining <= 0) finishExam(true);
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
  if (examState.answers.every(a => a !== null)) finishExam(false);
}

function finishExam(auto) {
  if (!examState || examState.finished) return;
  examState.finished = true;
  stopExamTimer();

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
  });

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
      <button class="retry-btn" onclick="startQuiz(5)">🔄 آزمون مجدد (سوال‌های تصادفی جدید)</button>
      <button class="retry-btn" style="background:#0e7a4b" onclick="goBack()">↩ بازگشت به فصل</button>
    </div>`;
  document.getElementById('resultArea').scrollIntoView({behavior:'smooth'});
}

// --- مدیریت صفحات و تاریخچه ---
let currentPage = 'home';

function showPage(id, pushToHistory = false) {
  if (pushToHistory && currentPage !== id) {
    historyStack.push(currentPage);
  }
  if (id !== 'quiz') {
    stopExamTimer();
    if (examState) examState.finished = true;
  }
  currentPage = id;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

function goHome() { 
  stopExamTimer();
  if (examState) examState.finished = true;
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
    stopExamTimer();
    if (examState) examState.finished = true;
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(prev).classList.add('active');
    window.scrollTo(0, 0);
  } else {
    goHome();
  }
}

renderChapters();
showPage('home');
