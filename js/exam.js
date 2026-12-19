/**
 * ระบบควบคุมการทำข้อสอบ 10 ข้อ (2 นาที/ข้อ + ล็อกหน้าจอ + บันทึกผลลง Supabase)
 */
import { APP_CONFIG, isSupabaseConfigured } from './config.js';
import { QUESTIONS, gradeExam } from './questions.js';
import { submitExamRecord } from './supabase-client.js';

const SESSION_STORAGE_KEY = 'python_exam_active_session_v1';

// DOM Elements
const siteHeader = document.getElementById('site-header');
const siteFooter = document.getElementById('site-footer');
const examTopbar = document.getElementById('exam-topbar');
const demoModeBanner = document.getElementById('demo-mode-banner');
const topbarStudentInfo = document.getElementById('topbar-student-info');
const timerBox = document.getElementById('timer-box');
const timerDisplay = document.getElementById('timer-display');
const timerProgressBar = document.getElementById('timer-progress-bar');

const viewIntro = document.getElementById('view-intro');
const viewExam = document.getElementById('view-exam');
const viewResult = document.getElementById('view-result');

const studentForm = document.getElementById('student-form');
const studentNameInput = document.getElementById('student-name');
const studentClassInput = document.getElementById('student-class');
const studentNumberInput = document.getElementById('student-number');

const progressText = document.getElementById('progress-text');
const examProgressBar = document.getElementById('exam-progress-bar');
const stepDotsEl = document.getElementById('step-dots');
const questionNumberBadge = document.getElementById('question-number-badge');
const questionHeading = document.getElementById('question-heading');
const questionCodeContainer = document.getElementById('question-code-container');
const answerForm = document.getElementById('answer-form');
const answerHint = document.getElementById('answer-hint');
const answerInput = document.getElementById('answer-input');
const nextQuestionBtn = document.getElementById('next-question-btn');

const resultScore = document.getElementById('result-score');
const resultMetaGrid = document.getElementById('result-meta-grid');
const exitFullscreenBtn = document.getElementById('exit-fullscreen-btn');
const newStudentBtn = document.getElementById('new-student-btn');

const lockWarningDialog = document.getElementById('lock-warning-dialog');
const lockWarningMessage = document.getElementById('lock-warning-message');
const violationCounterText = document.getElementById('violation-counter-text');
const resumeFullscreenBtn = document.getElementById('resume-fullscreen-btn');

const answerError = document.getElementById('answer-error');
const submitErrorDialog = document.getElementById('submit-error-dialog');
const submitErrorDetail = document.getElementById('submit-error-detail');
const retrySubmitBtn = document.getElementById('retry-submit-btn');
const srAnnouncer = document.getElementById('sr-announcer');

// State
let examState = null;
let timerInterval = null;
let isSubmitting = false;
let pendingPayload = null;
let lastViolationAt = 0;

// ============================================================================
// Form Accessibility & Deferred Validation (Modern Web Guidance)
// ============================================================================
function setupFormValidationAria(rootForm) {
  const supportsUserInvalid = CSS.supports('selector(:user-invalid)');
  const dirtyMap = new WeakMap();
  const announcedSet = new WeakSet();
  let announceTimer;

  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const announceFieldError = (el) => {
    const errorEl = document.getElementById(el.dataset.error);
    if (!errorEl) return;
    clearTimeout(announceTimer);
    srAnnouncer.textContent = '';
    announceTimer = setTimeout(() => {
      srAnnouncer.textContent = errorEl.textContent.trim();
    }, 350);
  };

  const syncField = (el, announce = false) => {
    if (!el.matches?.('input, select, textarea')) return;
    const invalid = supportsUserInvalid
      ? el.matches(':user-invalid')
      : el.classList.contains('user-invalid-fallback');

    if (invalid) {
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      if (announce && !announcedSet.has(el)) {
        announceFieldError(el);
        announcedSet.add(el);
      }
    } else {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      announcedSet.delete(el);
    }
  };

  rootForm.querySelectorAll('input, select, textarea').forEach((el) => {
    el.setAttribute('aria-invalid', 'false');
  });

  const updateFallback = (el) => {
    if (supportsUserInvalid) return;
    const isValid = el.validity.valid;
    el.classList.toggle('user-invalid-fallback', !isValid);
    el.classList.toggle('user-valid-fallback', isValid);
  };

  rootForm.addEventListener('blur', (e) => {
    const el = e.target;
    if (!el.checkValidity) return;
    const st = dirtyMap.get(el) || { interacted: false, blurred: false };
    st.blurred = true;
    dirtyMap.set(el, st);
    if (st.interacted) updateFallback(el);
    syncField(el, true);
  }, true);

  rootForm.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.checkValidity) return;
    const st = dirtyMap.get(el) || { interacted: false, blurred: false };
    st.interacted = true;
    dirtyMap.set(el, st);
    if (st.blurred) updateFallback(el);
    syncField(el, false);
  });

  rootForm.addEventListener('invalid', (e) => {
    const el = e.target;
    dirtyMap.set(el, { interacted: true, blurred: true });
    updateFallback(el);
    announcedSet.add(el);
    syncField(el, false);
  }, true);
}

// ============================================================================
// Session Persistence (ป้องกันการรีเฟรชเพื่อรีเซ็ตข้อสอบ)
// ============================================================================
function saveSession() {
  if (!examState) return;
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(examState));
  } catch {
    // ละเว้นกรณี storage ใช้งานไม่ได้
  }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ละเว้น
  }
}

// ============================================================================
// Fullscreen & Strict Exam Lock System
// ============================================================================
function isInFullscreen() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

async function enterFullscreen() {
  const docEl = document.documentElement;
  try {
    if (docEl.requestFullscreen) {
      await docEl.requestFullscreen();
    } else if (docEl.webkitRequestFullscreen) {
      await docEl.webkitRequestFullscreen();
    }
  } catch {
    // บางเบราว์เซอร์มือถือ (เช่น iOS Safari) ไม่รองรับ Fullscreen API
  }
}

async function exitFullscreenSafe() {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      await document.webkitExitFullscreen();
    }
  } catch {
    // ละเว้น
  }
}

function recordViolation(type, message) {
  if (!examState || !examState.active) return;

  // ป้องกันการนับซ้ำติดกันภายใน 1.2 วินาทีจาก blur + visibilitychange พร้อมกัน
  const now = Date.now();
  if (now - lastViolationAt < 1200 && type === 'tab_switch') {
    return;
  }
  lastViolationAt = now;

  if (type === 'fullscreen_exit') {
    examState.fullscreen_exit_count += 1;
  } else if (type === 'tab_switch') {
    examState.tab_switch_count += 1;
  } else if (type === 'reload') {
    examState.reload_count += 1;
  }

  examState.violation_logs.push({
    type,
    question: examState.currentIndex + 1,
    at: new Date().toISOString(),
  });
  saveSession();

  const totalViolations =
    examState.fullscreen_exit_count +
    examState.tab_switch_count +
    examState.reload_count;

  lockWarningMessage.textContent = message;
  violationCounterText.textContent = `${totalViolations} ครั้ง`;

  if (!lockWarningDialog.open) {
    lockWarningDialog.showModal();
  }
}

function handleBeforeUnload(e) {
  if (!examState || !examState.active) return;
  e.preventDefault();
  e.returnValue = 'คุณยังทำข้อสอบไม่ครบ 10 ข้อ ไม่สามารถปิดหน้าจอได้';
  return e.returnValue;
}

function handleContextMenu(e) {
  if (!examState || !examState.active) return;
  e.preventDefault();
}

function handleKeydownLock(e) {
  if (!examState || !examState.active) return;

  const key = e.key.toLowerCase();
  const isMod = e.ctrlKey || e.metaKey;

  // บล็อกปุ่มรีเฟรช (F5, Ctrl/Cmd+R), DevTools (F12, Ctrl/Cmd+Shift+I/J/C), View Source (Ctrl/Cmd+U), Close Tab (Ctrl/Cmd+W)
  const blockedShortcut =
    e.key === 'F5' ||
    e.key === 'F12' ||
    (isMod && (key === 'r' || key === 'u' || key === 'w' || key === 'p' || key === 's')) ||
    (isMod && e.shiftKey && (key === 'i' || key === 'j' || key === 'c'));

  if (blockedShortcut) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function handleFullscreenChange() {
  if (!examState || !examState.active) {
    exitFullscreenBtn.hidden = !isInFullscreen();
    return;
  }

  if (!isInFullscreen()) {
    recordViolation(
      'fullscreen_exit',
      'คุณได้ออกจากโหมดเต็มจอระหว่างทำข้อสอบ ระบบไม่อนุญาตให้ออกจากหน้าจอสอบจนกว่าจะทำครบ 10 ข้อ'
    );
  }
}

function handleVisibilityChange() {
  if (!examState || !examState.active) return;
  if (document.hidden) {
    recordViolation(
      'tab_switch',
      'ตรวจพบการสลับแท็บหรือพับหน้าจอระหว่างทำข้อสอบ กรุณาอยู่ในหน้าจอสอบจนกว่าจะทำครบ 10 ข้อ'
    );
  }
}

function handleWindowBlur() {
  if (!examState || !examState.active) return;
  // แยกกรณีโฟกัสอยู่ในหน้าแต่เปิด dialog vs สลับไปโปรแกรมอื่น
  setTimeout(() => {
    if (examState && examState.active && !document.hasFocus()) {
      recordViolation(
        'tab_switch',
        'ตรวจพบการสลับไปใช้งานหน้าต่างหรือโปรแกรมอื่นระหว่างทำข้อสอบ กรุณากลับมาทำข้อสอบต่อทันที'
      );
    }
  }, 150);
}

function handlePopState() {
  if (!examState || !examState.active) return;
  // ดัน history state กลับเพื่อกันกดปุ่ม Back ออกจากการสอบ
  history.pushState({ examLocked: true }, '', window.location.href);
}

function activateExamLocks() {
  document.body.classList.add('exam-locked');
  siteHeader.hidden = true;
  siteFooter.hidden = true;
  demoModeBanner.hidden = true;
  examTopbar.hidden = false;

  history.pushState({ examLocked: true }, '', window.location.href);

  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener('popstate', handlePopState);
  window.addEventListener('keydown', handleKeydownLock, true);
  window.addEventListener('blur', handleWindowBlur);
  document.addEventListener('contextmenu', handleContextMenu);
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
  document.addEventListener('visibilitychange', handleVisibilityChange);
}

function releaseExamLocks() {
  document.body.classList.remove('exam-locked');
  siteHeader.hidden = false;
  siteFooter.hidden = false;
  examTopbar.hidden = true;

  if (!isSupabaseConfigured()) {
    demoModeBanner.hidden = false;
  }

  window.removeEventListener('beforeunload', handleBeforeUnload);
  window.removeEventListener('popstate', handlePopState);
  window.removeEventListener('keydown', handleKeydownLock, true);
  window.removeEventListener('blur', handleWindowBlur);
  document.removeEventListener('contextmenu', handleContextMenu);
  document.removeEventListener('fullscreenchange', handleFullscreenChange);
  document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
  document.removeEventListener('visibilitychange', handleVisibilityChange);

  if (lockWarningDialog.open) {
    lockWarningDialog.close();
  }
}

// ป้องกันการกด Esc ปิด lockWarningDialog (สำรองกรณีเบราว์เซอร์ไม่รองรับ closedby="none")
lockWarningDialog.addEventListener('cancel', (e) => {
  e.preventDefault();
});

submitErrorDialog.addEventListener('cancel', (e) => {
  e.preventDefault();
});

resumeFullscreenBtn.addEventListener('click', async () => {
  await enterFullscreen();
  lockWarningDialog.close();
  answerInput.focus();
});

// ============================================================================
// Render Python Code Blocks (Q6 & Colored Zones Q7-Q9)
// ============================================================================
function renderQuestionCode(question) {
  questionCodeContainer.replaceChildren();

  if (question.codeSnippet) {
    const html = `
      <div class="code-window" aria-label="โค้ดตัวอย่างภาษา Python">
        <div class="code-window-bar">
          <div class="code-dots" aria-hidden="true"><span></span><span></span><span></span></div>
          <span>python_exam.py</span>
        </div>
        <div class="code-body">
          <div class="code-line"><span class="code-ln">1</span><span>score = <span class="tok-num">80</span></span></div>
          <div class="code-line"><span class="code-ln">2</span><span><span class="tok-kw">if</span> score &gt;= <span class="tok-num">50</span>:</span></div>
          <div class="code-line"><span class="code-ln">3</span><span>    <span class="tok-fn">print</span>(<span class="tok-str">"สอบผ่าน"</span>)</span></div>
        </div>
      </div>
    `;
    questionCodeContainer.innerHTML = html;
    questionCodeContainer.hidden = false;
    return;
  }

  if (question.coloredCodeBlock) {
    const active = question.coloredCodeBlock.activeZone;
    const redClass = `code-zone code-zone--red${active === 'red' ? ' is-active' : ''}`;
    const blueClass = `code-zone code-zone--blue${active === 'blue' ? ' is-active' : ''}`;
    const greenClass = `code-zone code-zone--green${active === 'green' ? ' is-active' : ''}`;

    const activeLabelMap = {
      red: 'กำลังตอบช่อง: พื้นที่สีแดง (บรรทัดที่ 1 และ 2)',
      green: 'กำลังตอบช่อง: พื้นที่สีเขียว (บรรทัดที่ 3)',
      blue: 'กำลังตอบช่อง: พื้นที่สีน้ำเงิน (บรรทัดที่ 3)',
    };

    const html = `
      <div class="code-window" aria-label="โค้ดโปรแกรมบวกเลข 2 จำนวนที่มีพื้นที่สีแดง สีเขียว และสีน้ำเงิน">
        <div class="code-window-bar">
          <div class="code-dots" aria-hidden="true"><span></span><span></span><span></span></div>
          <span>add_numbers.py — โปรแกรมบวกเลข 2 จำนวน</span>
        </div>
        <div class="code-body">
          <div class="code-line"><span class="code-ln">1</span><span><span class="${redClass}">${active === 'red' ? '👉 ' : ''}พื้นที่สีแดง</span>(<span class="tok-fn">input</span>(<span class="tok-str">"ใส่ตัวเลขที่ 1 : "</span>))</span></div>
          <div class="code-line"><span class="code-ln">2</span><span><span class="${redClass}">${active === 'red' ? '👉 ' : ''}พื้นที่สีแดง</span>(<span class="tok-fn">input</span>(<span class="tok-str">"ใส่ตัวเลขที่ 2 : "</span>))</span></div>
          <div class="code-line"><span class="code-ln">3</span><span><span class="${greenClass}">${active === 'green' ? '👉 ' : ''}พื้นที่สีเขียว</span>(<span class="tok-str">"ผลรวมคือ :"</span>, <span class="${blueClass}">${active === 'blue' ? '👉 ' : ''}พื้นที่สีน้ำเงิน</span>)</span></div>
        </div>
        <div class="code-legend">
          <strong>${activeLabelMap[active]}</strong>
        </div>
      </div>
    `;
    questionCodeContainer.innerHTML = html;
    questionCodeContainer.hidden = false;
    return;
  }

  questionCodeContainer.hidden = true;
}

// ============================================================================
// Question Rendering & Per-Question 2-Minute Timer
// ============================================================================
function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDurationThai(totalSeconds) {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} วินาที`;
  return `${mins} นาที ${secs} วินาที`;
}

function renderStepDots(currentIndex) {
  stepDotsEl.replaceChildren();
  for (let i = 0; i < QUESTIONS.length; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'step-dot';
    dot.textContent = String(i + 1);
    if (i < currentIndex) {
      dot.classList.add('is-done');
      dot.setAttribute('aria-label', `ข้อที่ ${i + 1} ทำแล้ว`);
    } else if (i === currentIndex) {
      dot.classList.add('is-current');
      dot.setAttribute('aria-current', 'step');
      dot.setAttribute('aria-label', `ข้อที่ ${i + 1} กำลังทำ`);
    } else {
      dot.setAttribute('aria-label', `ข้อที่ ${i + 1} ยังไม่ได้ทำ`);
    }
    stepDotsEl.appendChild(dot);
  }
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateTimerUI() {
  if (!examState || !examState.active) return;

  const now = Date.now();
  const remainingMs = examState.questionDeadline - now;
  const remainingSec = remainingMs / 1000;
  const totalSec = APP_CONFIG.SECONDS_PER_QUESTION;
  const ratio = Math.max(0, Math.min(1, remainingSec / totalSec));

  timerDisplay.textContent = formatClock(remainingSec);
  timerProgressBar.style.width = `${ratio * 100}%`;

  timerBox.classList.remove('is-warning', 'is-danger');
  timerProgressBar.classList.remove('is-warning', 'is-danger');

  if (remainingSec <= 15) {
    timerBox.classList.add('is-danger');
    timerProgressBar.classList.add('is-danger');
  } else if (remainingSec <= 40) {
    timerBox.classList.add('is-warning');
    timerProgressBar.classList.add('is-warning');
  }

  if (remainingMs <= 0) {
    // หมดเวลาข้อนี้ -> บันทึกคำตอบปัจจุบันและข้ามไปข้อถัดไปอัตโนมัติ
    stopTimer();
    commitCurrentAnswerAndAdvance(true);
  }
}

function clearAnswerValidationState() {
  answerInput.classList.remove('user-invalid-fallback', 'user-valid-fallback');
  answerInput.setAttribute('aria-invalid', 'false');
  answerInput.setAttribute('aria-describedby', 'answer-hint');
}

function showAnswerRequiredError() {
  answerInput.classList.add('user-invalid-fallback');
  answerInput.classList.remove('user-valid-fallback');
  answerInput.setAttribute('aria-invalid', 'true');
  answerInput.setAttribute('aria-describedby', 'answer-hint answer-error');
  srAnnouncer.textContent = answerError.textContent.trim();
  answerInput.focus();
}

function getCurrentQuestionIndex() {
  if (Array.isArray(examState.questionOrder) && examState.questionOrder.length === QUESTIONS.length) {
    return examState.questionOrder[examState.currentIndex];
  }
  return examState.currentIndex;
}

function renderCurrentQuestion() {
  const stepIndex = examState.currentIndex;
  const questionIndex = getCurrentQuestionIndex();
  const question = QUESTIONS[questionIndex];

  // รีเซ็ตสถานะ validation ของฟอร์มทุกครั้งที่ขึ้นข้อใหม่
  answerForm.reset();
  clearAnswerValidationState();

  progressText.textContent = `ข้อที่ ${stepIndex + 1} จาก ${QUESTIONS.length}`;
  examProgressBar.value = stepIndex + 1;
  renderStepDots(stepIndex);

  questionNumberBadge.textContent = `ข้อที่ ${stepIndex + 1}`;
  questionHeading.textContent = `${stepIndex + 1}. ${question.prompt}`;
  answerHint.textContent = question.hint;
  answerInput.placeholder = question.placeholder;
  answerInput.value = examState.draftAnswer || '';
  answerInput.enterKeyHint = stepIndex === QUESTIONS.length - 1 ? 'done' : 'next';

  nextQuestionBtn.textContent =
    stepIndex === QUESTIONS.length - 1
      ? 'ส่งข้อสอบ (ข้อสุดท้าย)'
      : 'บันทึกและไปข้อถัดไป →';

  renderQuestionCode(question);

  // ย้ายโฟกัสไปยังช่องคำตอบเพื่อให้พิมพ์ได้ทันที
  requestAnimationFrame(() => {
    answerInput.focus();
  });

  // เริ่มนับเวลาถอยหลัง 2 นาทีสำหรับข้อนี้
  stopTimer();
  updateTimerUI();
  timerInterval = setInterval(updateTimerUI, 250);
}

// บันทึก draft ขณะพิมพ์ (กันข้อมูลหายหากเครื่องดับ/รีเฟรช) และเคลียร์ข้อความ error ทันทีเมื่อเริ่มพิมพ์
answerInput.addEventListener('input', () => {
  if (!examState || !examState.active) return;
  examState.draftAnswer = answerInput.value;
  if (answerInput.value.trim() !== '') {
    clearAnswerValidationState();
  }
  saveSession();
});

// ตรวจ IME ก่อนรับ Enter (Modern Web Guidance: ime-safe-enter-submit)
answerInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.isComposing) {
    e.preventDefault();
  }
});

async function commitCurrentAnswerAndAdvance(isTimeout = false) {
  if (!examState || !examState.active || isSubmitting) return;

  const currentAnswer = answerInput.value.trim();

  // บังคับต้องพิมพ์คำตอบทุกข้อ (ไม่อนุญาตให้กดข้ามข้อว่าง ยกเว้นหมดเวลา 2 นาที)
  if (!isTimeout && currentAnswer === '') {
    answerInput.value = '';
    showAnswerRequiredError();
    return;
  }

  finalizeQuestionStep(currentAnswer);
}

function finalizeQuestionStep(answerText) {
  stopTimer();
  const questionIndex = getCurrentQuestionIndex();
  examState.answers[questionIndex] = answerText;
  examState.draftAnswer = '';

  const isLast = examState.currentIndex >= QUESTIONS.length - 1;
  if (isLast) {
    finishAndSubmitExam();
    return;
  }

  examState.currentIndex += 1;
  examState.questionDeadline = Date.now() + APP_CONFIG.SECONDS_PER_QUESTION * 1000;
  saveSession();
  renderCurrentQuestion();
}

answerForm.addEventListener('submit', (e) => {
  e.preventDefault();
  commitCurrentAnswerAndAdvance(false);
});

// ============================================================================
// Exam Completion & Supabase Submission
// ============================================================================
async function finishAndSubmitExam() {
  if (isSubmitting) return;
  isSubmitting = true;
  nextQuestionBtn.disabled = true;
  nextQuestionBtn.textContent = 'กำลังตรวจและบันทึกผลสอบ...';

  const durationSeconds = Math.max(
    1,
    Math.round((Date.now() - examState.startedAt) / 1000)
  );
  const graded = gradeExam(examState.answers);

  pendingPayload = {
    student_name: examState.student_name,
    student_class: examState.student_class,
    student_number: examState.student_number,
    answers: examState.answers,
    question_results: graded.results,
    score: graded.score,
    total_questions: graded.totalQuestions,
    duration_seconds: durationSeconds,
    tab_switch_count: examState.tab_switch_count,
    fullscreen_exit_count: examState.fullscreen_exit_count,
    reload_count: examState.reload_count,
    violation_logs: examState.violation_logs,
  };

  await attemptSubmitPayload();
}

async function attemptSubmitPayload() {
  if (!pendingPayload) return;
  retrySubmitBtn.disabled = true;
  retrySubmitBtn.textContent = 'กำลังส่งข้อมูล...';

  try {
    await submitExamRecord(pendingPayload);

    if (submitErrorDialog.open) {
      submitErrorDialog.close();
    }

    // ปลดล็อกหน้าจอและล้าง session ทันทีหลังส่งสำเร็จ
    examState.active = false;
    stopTimer();
    clearSession();
    releaseExamLocks();
    showResultScreen(pendingPayload);
    pendingPayload = null;
  } catch (err) {
    submitErrorDetail.textContent =
      `เกิดข้อผิดพลาดในการบันทึกผลสอบ: ${err.message || 'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้'} กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง`;
    if (!submitErrorDialog.open) {
      submitErrorDialog.showModal();
    }
  } finally {
    isSubmitting = false;
    nextQuestionBtn.disabled = false;
    retrySubmitBtn.disabled = false;
    retrySubmitBtn.textContent = 'ลองส่งผลสอบอีกครั้ง';
  }
}

retrySubmitBtn.addEventListener('click', () => {
  attemptSubmitPayload();
});

function showResultScreen(payload) {
  viewIntro.hidden = true;
  viewExam.hidden = true;
  viewResult.hidden = false;

  resultScore.textContent = String(payload.score);
  resultMetaGrid.replaceChildren();

  const metaItems = [
    { label: 'ชื่อ - นามสกุล', value: payload.student_name },
    { label: 'ชั้นเรียน', value: payload.student_class },
    { label: 'เลขที่', value: payload.student_number },
    { label: 'เวลาที่ใช้ทั้งหมด', value: formatDurationThai(payload.duration_seconds) },
  ];

  for (const item of metaItems) {
    const box = document.createElement('div');
    box.className = 'result-meta-item';
    const labelEl = document.createElement('div');
    labelEl.className = 'result-meta-label';
    labelEl.textContent = item.label;
    const valEl = document.createElement('div');
    valEl.className = 'result-meta-val';
    valEl.textContent = item.value;
    box.append(labelEl, valEl);
    resultMetaGrid.appendChild(box);
  }

  exitFullscreenBtn.hidden = !isInFullscreen();
  srAnnouncer.textContent = `ส่งข้อสอบเรียบร้อยแล้ว คุณได้ ${payload.score} เต็ม 10 คะแนน`;
}

exitFullscreenBtn.addEventListener('click', async () => {
  await exitFullscreenSafe();
  exitFullscreenBtn.hidden = true;
});

newStudentBtn.addEventListener('click', async () => {
  await exitFullscreenSafe();
  studentForm.reset();
  studentForm.querySelectorAll('input').forEach((el) => {
    el.classList.remove('user-invalid-fallback', 'user-valid-fallback');
    el.setAttribute('aria-invalid', 'false');
  });
  viewResult.hidden = true;
  viewExam.hidden = true;
  viewIntro.hidden = false;
  examState = null;
  studentNameInput.focus();
});

// ============================================================================
// Start Exam Flow & Resume Interruption
// ============================================================================
function shuffleQuestionOrder() {
  const order = QUESTIONS.map((_, idx) => idx);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

async function startNewExam(name, studentClass, studentNumber) {
  examState = {
    active: true,
    student_name: name,
    student_class: studentClass,
    student_number: studentNumber,
    currentIndex: 0,
    questionOrder: shuffleQuestionOrder(),
    answers: Array(QUESTIONS.length).fill(''),
    draftAnswer: '',
    startedAt: Date.now(),
    questionDeadline: Date.now() + APP_CONFIG.SECONDS_PER_QUESTION * 1000,
    tab_switch_count: 0,
    fullscreen_exit_count: 0,
    reload_count: 0,
    violation_logs: [],
  };

  saveSession();
  topbarStudentInfo.textContent = `${name} | ชั้น ${studentClass} | เลขที่ ${studentNumber}`;

  viewIntro.hidden = true;
  viewResult.hidden = true;
  viewExam.hidden = false;

  await enterFullscreen();
  activateExamLocks();
  renderCurrentQuestion();
}

studentForm.addEventListener('submit', (e) => {
  e.preventDefault();

  // ตรวจสอบความถูกต้องของฟอร์มด้วย Constraint Validation API
  if (!studentForm.checkValidity()) {
    const firstInvalid = studentForm.querySelector(':invalid');
    if (firstInvalid) {
      firstInvalid.focus();
    }
    return;
  }

  const name = studentNameInput.value.trim();
  const room = studentClassInput.value.trim();
  const studentClass = room.startsWith('ม.6') ? room : `ม.6/${room}`;
  const studentNumber = studentNumberInput.value.trim();

  startNewExam(name, studentClass, studentNumber);
});

// ============================================================================
// Initialization
// ============================================================================
function init() {
  document.getElementById('header-exam-title').textContent = APP_CONFIG.EXAM_TITLE;
  document.getElementById('header-exam-subtitle').textContent = APP_CONFIG.EXAM_SUBTITLE;

  setupFormValidationAria(studentForm);

  if (!isSupabaseConfigured()) {
    demoModeBanner.hidden = false;
  }

  // หากนักเรียนเผลอหรือจงใจรีเฟรชหน้าเว็บกลางคัน ให้กู้คืนข้อสอบต่อทันทีและบันทึกสถิติ reload
  const saved = loadSession();
  if (saved && saved.active) {
    if (!Array.isArray(saved.questionOrder) || saved.questionOrder.length !== QUESTIONS.length) {
      saved.questionOrder = QUESTIONS.map((_, idx) => idx);
    }
    examState = saved;
    topbarStudentInfo.textContent = `${examState.student_name} | ชั้น ${examState.student_class} | เลขที่ ${examState.student_number}`;
    viewIntro.hidden = true;
    viewResult.hidden = true;
    viewExam.hidden = false;

    activateExamLocks();
    renderCurrentQuestion();

    recordViolation(
      'reload',
      'ตรวจพบการรีเฟรชหรือเปิดหน้าจอสอบใหม่ระหว่างทำข้อสอบ ระบบได้ดึงข้อสอบเดิมกลับมาทำต่อโดยอัตโนมัติ'
    );
  }
}

init();
