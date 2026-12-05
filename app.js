let currentChapter = null;
let currentLevel = 1;
let history = [];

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
      </div>
    </div>`;
  showPage('study');
  history.push('home');
}

function startQuiz(level) {
  currentLevel = level;
  renderQuiz();
  showPage('quiz');
  history.push('study');
}

function renderQuiz() {
  const qs = currentLevel === 1 ? currentChapter.questions_level1 : currentChapter.questions_level2;
  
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
    
    // Add Hint Button if exists
    if (q.hint) {
      html += `<div class="hint-btn" onclick="toggleHint(${qi})">💡 مشاهده توضیحات (راهنما)</div>`;
      html += `<div class="hint-box" id="hint${qi}" style="display:none;">${q.hint}</div>`;
    }

    q.options.forEach((opt, oi) => {
      html += `<div class="option" data-q="${qi}" data-o="${oi}" onclick="answer(${qi},${oi})">${opt}</div>`;
    });
    html += `<div class="feedback" id="fb${qi}"></div></div>`;
  });
  html += `<div id="resultArea"></div>`;
  document.getElementById('quizContent').innerHTML = html;
  window.quizState = { answered: 0, correct: 0, total: qs.length };
}

function toggleHint(qi) {
  const hintBox = document.getElementById('hint' + qi);
  if (hintBox.style.display === 'none') {
    hintBox.style.display = 'block';
  } else {
    hintBox.style.display = 'none';
  }
}

function answer(qi, oi) {
  const qs = currentLevel === 1 ? currentChapter.questions_level1 : currentChapter.questions_level2;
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

function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

function goHome() { 
  showPage('home'); 
  history = []; 
}

function goBack() {
  history.pop();
  const prev = history[history.length - 1] || 'home';
  if (prev === 'study') showPage('study'); 
  else if (prev === 'quiz') showPage('quiz');
  else showPage('home');
}

renderChapters();
showPage('home');
