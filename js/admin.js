/**
 * ระบบแดชบอร์ดครูผู้สอน: เข้าสู่ระบบ ดูคะแนน ตรวจคำตอบรายข้อ ลบรายการทดสอบ และส่งออก CSV
 */
import { isSupabaseConfigured } from './config.js';
import { QUESTIONS } from './questions.js';
import {
  getSavedTeacherPasscode,
  saveTeacherPasscode,
  clearTeacherPasscode,
  fetchAllSubmissions,
  deleteSubmission,
} from './supabase-client.js';

// DOM Elements
const adminDemoBanner = document.getElementById('admin-demo-banner');
const viewLogin = document.getElementById('view-login');
const viewDashboard = document.getElementById('view-dashboard');
const logoutBtn = document.getElementById('logout-btn');

const loginForm = document.getElementById('teacher-login-form');
const teacherPasswordInput = document.getElementById('teacher-password');
const togglePasswordBtn = document.getElementById('toggle-password-btn');
const loginSubmitBtn = document.getElementById('login-submit-btn');
const loginErrorBanner = document.getElementById('login-error-banner');
const loginErrorText = document.getElementById('login-error-text');

const kpiTotal = document.getElementById('kpi-total');
const kpiAvg = document.getElementById('kpi-avg');
const kpiMax = document.getElementById('kpi-max');
const kpiFlagged = document.getElementById('kpi-flagged');

const filterForm = document.getElementById('filter-form');
const searchQueryInput = document.getElementById('search-query');
const filterClassSelect = document.getElementById('filter-class');
const refreshBtn = document.getElementById('refresh-btn');
const exportCsvBtn = document.getElementById('export-csv-btn');
const dashboardStatus = document.getElementById('dashboard-status');
const tableCount = document.getElementById('table-count');
const submissionsTbody = document.getElementById('submissions-tbody');

const detailDialog = document.getElementById('detail-dialog');
const detailDialogTitle = document.getElementById('detail-dialog-title');
const detailMeta = document.getElementById('detail-meta');
const detailAnswersList = document.getElementById('detail-answers-list');

const deleteDialog = document.getElementById('delete-dialog');
const deleteDialogDesc = document.getElementById('delete-dialog-desc');

let allRows = [];
let pendingDeleteId = null;

// Light-dismiss fallback สำหรับเบราว์เซอร์ที่ยังไม่รองรับ <dialog closedby="any">
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dialog)) dialog.close();
    });
  }
}

// ============================================================================
// Utilities
// ============================================================================
function formatDateTimeThai(isoString) {
  if (!isoString) return '-';
  try {
    return new Intl.DateTimeFormat('th-TH', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(isoString));
  } catch {
    return isoString;
  }
}

function formatDuration(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')} นาที`;
}

function totalViolations(row) {
  return (
    (Number(row.tab_switch_count) || 0) +
    (Number(row.fullscreen_exit_count) || 0) +
    (Number(row.reload_count) || 0)
  );
}

function showStatusMessage(msg, type = 'info') {
  dashboardStatus.textContent = msg;
  dashboardStatus.className = `banner banner--${type}`;
  dashboardStatus.hidden = !msg;
}

// ============================================================================
// Dashboard Rendering
// ============================================================================
function populateClassFilter(rows) {
  const currentVal = filterClassSelect.value;
  const classes = [...new Set(rows.map((r) => (r.student_class || '').trim()).filter(Boolean))].sort();

  filterClassSelect.replaceChildren();
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = 'ทุกชั้นเรียน';
  filterClassSelect.appendChild(defaultOpt);

  for (const cls of classes) {
    const opt = document.createElement('option');
    opt.value = cls;
    opt.textContent = cls;
    filterClassSelect.appendChild(opt);
  }

  if (classes.includes(currentVal)) {
    filterClassSelect.value = currentVal;
  }
}

function getFilteredRows() {
  const q = searchQueryInput.value.trim().toLowerCase();
  const selectedClass = filterClassSelect.value;

  return allRows.filter((row) => {
    if (selectedClass && (row.student_class || '').trim() !== selectedClass) {
      return false;
    }
    if (q) {
      const hay = `${row.student_name || ''} ${row.student_class || ''} ${row.student_number || ''}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });
}

function renderKPIs(rows) {
  const count = rows.length;
  const sum = rows.reduce((acc, r) => acc + (Number(r.score) || 0), 0);
  const max = rows.reduce((acc, r) => Math.max(acc, Number(r.score) || 0), 0);
  const flagged = rows.filter((r) => totalViolations(r) > 0).length;

  kpiTotal.textContent = String(count);
  kpiAvg.textContent = count > 0 ? (sum / count).toFixed(2) : '0.00';
  kpiMax.textContent = String(max);
  kpiFlagged.textContent = String(flagged);
}

function renderTable() {
  const rows = getFilteredRows();
  renderKPIs(rows);
  tableCount.textContent = String(rows.length);
  submissionsTbody.replaceChildren();

  if (rows.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 8;
    td.style.textAlign = 'center';
    td.style.padding = '2rem';
    td.style.color = 'var(--text-muted)';
    td.textContent = allRows.length === 0
      ? 'ยังไม่มีนักเรียนส่งข้อสอบ'
      : 'ไม่พบข้อมูลที่ตรงกับเงื่อนไขการค้นหา';
    tr.appendChild(td);
    submissionsTbody.appendChild(tr);
    return;
  }

  for (const row of rows) {
    const tr = document.createElement('tr');

    // Row Header: ชื่อ - นามสกุล
    const thName = document.createElement('th');
    thName.scope = 'row';
    thName.textContent = row.student_name || '-';

    const tdClass = document.createElement('td');
    tdClass.dataset.label = 'ชั้น';
    tdClass.textContent = row.student_class || '-';

    const tdNumber = document.createElement('td');
    tdNumber.dataset.label = 'เลขที่';
    tdNumber.textContent = row.student_number || '-';

    const tdScore = document.createElement('td');
    tdScore.dataset.label = 'คะแนน';
    const scoreBadge = document.createElement('span');
    const scoreNum = Number(row.score) || 0;
    scoreBadge.className = `badge ${scoreNum >= 5 ? 'badge--success' : 'badge--danger'}`;
    scoreBadge.textContent = `${scoreNum} / ${row.total_questions || 10}`;
    tdScore.appendChild(scoreBadge);

    const tdDuration = document.createElement('td');
    tdDuration.dataset.label = 'เวลาที่ใช้';
    tdDuration.textContent = formatDuration(row.duration_seconds);

    const tdViolations = document.createElement('td');
    tdViolations.dataset.label = 'แจ้งเตือนสลับจอ';
    const vCount = totalViolations(row);
    const vBadge = document.createElement('span');
    vBadge.className = `badge ${vCount > 0 ? 'badge--warning' : 'badge--neutral'}`;
    vBadge.textContent = vCount > 0 ? `⚠️ ${vCount} ครั้ง` : 'ปกติ';
    tdViolations.appendChild(vBadge);

    const tdTime = document.createElement('td');
    tdTime.dataset.label = 'เวลาส่ง';
    tdTime.textContent = formatDateTimeThai(row.submitted_at);

    const tdActions = document.createElement('td');
    tdActions.dataset.label = 'จัดการ';
    const actionWrap = document.createElement('div');
    actionWrap.style.display = 'flex';
    actionWrap.style.gap = '0.4rem';
    actionWrap.style.flexWrap = 'wrap';
    actionWrap.style.justifyContent = 'flex-end';

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'btn btn--primary btn--sm';
    viewBtn.textContent = 'ดูคำตอบ';
    viewBtn.addEventListener('click', () => openDetailModal(row));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn--secondary btn--sm';
    delBtn.textContent = 'ลบ';
    delBtn.addEventListener('click', () => openDeleteModal(row));

    actionWrap.append(viewBtn, delBtn);
    tdActions.appendChild(actionWrap);

    tr.append(thName, tdClass, tdNumber, tdScore, tdDuration, tdViolations, tdTime, tdActions);
    submissionsTbody.appendChild(tr);
  }
}

// ============================================================================
// Detail Modal (ดูคำตอบ 10 ข้อและ Log พฤติกรรมการสอบ)
// ============================================================================
function openDetailModal(row) {
  detailDialogTitle.textContent = `${row.student_name} (ชั้น ${row.student_class} เลขที่ ${row.student_number})`;

  const vCount = totalViolations(row);
  detailMeta.replaceChildren();
  const summaryP = document.createElement('p');
  summaryP.style.margin = '0';
  summaryP.textContent = `คะแนนรวม: ${row.score}/${row.total_questions || 10} คะแนน | เวลาที่ใช้: ${formatDuration(row.duration_seconds)} | ส่งเมื่อ: ${formatDateTimeThai(row.submitted_at)}`;
  detailMeta.appendChild(summaryP);

  if (vCount > 0) {
    const warnP = document.createElement('p');
    warnP.style.margin = '0.4rem 0 0';
    warnP.style.color = 'var(--danger)';
    warnP.style.fontWeight = '600';
    warnP.textContent = `ประวัติการออกจากหน้าจอ: สลับแท็บ ${row.tab_switch_count || 0} ครั้ง, ออกเต็มจอ ${row.fullscreen_exit_count || 0} ครั้ง, รีเฟรช ${row.reload_count || 0} ครั้ง`;
    detailMeta.appendChild(warnP);
  }

  detailAnswersList.replaceChildren();
  const answers = Array.isArray(row.answers) ? row.answers : [];
  const results = Array.isArray(row.question_results) ? row.question_results : [];

  QUESTIONS.forEach((q, idx) => {
    const res = results[idx];
    const studentAns = typeof answers[idx] === 'string' ? answers[idx] : (res?.answer || '');
    const isCorrect = res ? Boolean(res.is_correct) : q.grade(studentAns);

    const item = document.createElement('div');
    item.className = `answer-review-item ${isCorrect ? 'is-correct' : 'is-wrong'}`;

    const head = document.createElement('div');
    head.className = 'answer-review-head';

    const titleSpan = document.createElement('span');
    titleSpan.textContent = `ข้อ ${q.id}: ${q.prompt}`;

    const badge = document.createElement('span');
    badge.className = `badge ${isCorrect ? 'badge--success' : 'badge--danger'}`;
    badge.textContent = isCorrect ? 'ถูก (+1)' : 'ผิด (0)';

    head.append(titleSpan, badge);

    const ansBox = document.createElement('div');
    ansBox.className = 'answer-code-box';
    ansBox.textContent = studentAns ? studentAns : '(ไม่ได้ตอบ)';

    const keyHint = document.createElement('div');
    keyHint.style.fontSize = '0.82rem';
    keyHint.style.color = 'var(--text-muted)';
    keyHint.style.marginTop = '0.35rem';
    keyHint.textContent = `แนวคำตอบที่ถูกต้อง: ${q.expectedLabel}`;

    item.append(head, ansBox, keyHint);
    detailAnswersList.appendChild(item);
  });

  detailDialog.showModal();
}

// ============================================================================
// Delete Modal
// ============================================================================
function openDeleteModal(row) {
  pendingDeleteId = row.id;
  deleteDialogDesc.textContent = `ต้องการลบผลสอบของ "${row.student_name}" (ชั้น ${row.student_class} เลขที่ ${row.student_number}) ใช่หรือไม่?`;
  deleteDialog.returnValue = '';
  deleteDialog.showModal();
}

deleteDialog.addEventListener('close', async () => {
  const action = deleteDialog.returnValue;
  deleteDialog.returnValue = '';

  if (action === 'delete' && pendingDeleteId !== null) {
    try {
      await deleteSubmission(pendingDeleteId);
      allRows = allRows.filter((r) => String(r.id) !== String(pendingDeleteId));
      populateClassFilter(allRows);
      renderTable();
      showStatusMessage('ลบข้อมูลผลสอบเรียบร้อยแล้ว', 'success');
    } catch (err) {
      showStatusMessage(`ไม่สามารถลบข้อมูลได้: ${err.message}`, 'danger');
    }
  }
  pendingDeleteId = null;
});

// ============================================================================
// CSV Export (UTF-8 BOM สำหรับเปิดใน Microsoft Excel ภาษาไทยไม่เพี้ยน)
// ============================================================================
function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function exportFilteredCsv() {
  const rows = getFilteredRows();
  if (rows.length === 0) {
    showStatusMessage('ไม่มีข้อมูลสำหรับส่งออก CSV', 'warning');
    return;
  }

  const headers = [
    'เวลาส่ง',
    'ชื่อ-นามสกุล',
    'ชั้น',
    'เลขที่',
    'คะแนนรวม',
    'เวลาที่ใช้(วินาที)',
    'สลับหน้าจอ(ครั้ง)',
    'ออกเต็มจอ(ครั้ง)',
    'รีเฟรช(ครั้ง)',
    ...QUESTIONS.map((q) => `คำตอบข้อ_${q.id}`),
    ...QUESTIONS.map((q) => `คะแนนข้อ_${q.id}`),
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const answers = Array.isArray(row.answers) ? row.answers : [];
    const results = Array.isArray(row.question_results) ? row.question_results : [];

    const answerCells = QUESTIONS.map((_, idx) => answers[idx] ?? '');
    const pointCells = QUESTIONS.map((q, idx) => {
      if (results[idx] && typeof results[idx].points === 'number') {
        return results[idx].points;
      }
      return q.grade(answers[idx] || '') ? 1 : 0;
    });

    const record = [
      formatDateTimeThai(row.submitted_at),
      row.student_name,
      row.student_class,
      row.student_number,
      row.score,
      row.duration_seconds,
      row.tab_switch_count || 0,
      row.fullscreen_exit_count || 0,
      row.reload_count || 0,
      ...answerCells,
      ...pointCells,
    ];
    lines.push(record.map(escapeCsvCell).join(','));
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `python-exam-results-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// ============================================================================
// Auth & Data Loading
// ============================================================================
async function loadDashboardData() {
  refreshBtn.disabled = true;
  refreshBtn.textContent = 'กำลังโหลด...';
  showStatusMessage('');

  try {
    const { rows } = await fetchAllSubmissions();
    allRows = rows;
    populateClassFilter(allRows);
    renderTable();
  } catch (err) {
    showStatusMessage(`โหลดข้อมูลไม่สำเร็จ: ${err.message}`, 'danger');
  } finally {
    refreshBtn.disabled = false;
    refreshBtn.textContent = 'รีเฟรชข้อมูล';
  }
}

togglePasswordBtn.addEventListener('click', () => {
  const showing = teacherPasswordInput.type === 'text';
  teacherPasswordInput.type = showing ? 'password' : 'text';
  togglePasswordBtn.setAttribute('aria-pressed', String(!showing));
  togglePasswordBtn.textContent = showing ? 'แสดงรหัสผ่าน' : 'ซ่อนรหัสผ่าน';
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginErrorBanner.hidden = true;

  if (!loginForm.checkValidity()) {
    const firstInvalid = loginForm.querySelector(':invalid');
    if (firstInvalid) firstInvalid.focus();
    return;
  }

  loginSubmitBtn.disabled = true;
  loginSubmitBtn.textContent = 'กำลังตรวจสอบ...';

  try {
    const passcode = teacherPasswordInput.value.trim();
    const { rows } = await fetchAllSubmissions(passcode);
    saveTeacherPasscode(passcode);
    allRows = rows;
    populateClassFilter(allRows);
    renderTable();

    viewLogin.hidden = true;
    viewDashboard.hidden = false;
    logoutBtn.hidden = false;
  } catch (err) {
    loginErrorText.textContent = err.message || 'รหัสผ่านครูผู้สอนไม่ถูกต้อง';
    loginErrorBanner.hidden = false;
    teacherPasswordInput.select();
    teacherPasswordInput.focus();
  } finally {
    loginSubmitBtn.disabled = false;
    loginSubmitBtn.textContent = 'เข้าสู่ระบบ';
  }
});

logoutBtn.addEventListener('click', () => {
  clearTeacherPasscode();
  allRows = [];
  viewDashboard.hidden = true;
  logoutBtn.hidden = true;
  viewLogin.hidden = false;
  loginForm.reset();
  teacherPasswordInput.focus();
});

filterForm.addEventListener('submit', (e) => {
  e.preventDefault();
  renderTable();
});

searchQueryInput.addEventListener('input', renderTable);
filterClassSelect.addEventListener('change', renderTable);
refreshBtn.addEventListener('click', loadDashboardData);
exportCsvBtn.addEventListener('click', exportFilteredCsv);

async function initAdmin() {
  if (!isSupabaseConfigured()) {
    adminDemoBanner.hidden = false;
  }

  // ตรวจสอบว่าเข้าสู่ระบบไว้แล้วในแท็บนี้หรือไม่
  const savedPasscode = getSavedTeacherPasscode();
  if (savedPasscode) {
    try {
      const { rows } = await fetchAllSubmissions(savedPasscode);
      allRows = rows;
      populateClassFilter(allRows);
      renderTable();
      viewLogin.hidden = true;
      viewDashboard.hidden = false;
      logoutBtn.hidden = false;
      return;
    } catch {
      clearTeacherPasscode();
    }
  }

  viewLogin.hidden = false;
  viewDashboard.hidden = true;
  logoutBtn.hidden = true;
  teacherPasswordInput.focus();
}

initAdmin();
