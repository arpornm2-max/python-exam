/**
 * ตัวจัดการการเชื่อมต่อ Supabase (รองรับโหมดทดสอบในเครื่องอัตโนมัติหากยังไม่ได้ใส่คีย์)
 */
import { APP_CONFIG, isSupabaseConfigured } from './config.js';

const LOCAL_SUBMISSIONS_KEY = 'python_exam_local_submissions_v1';
const TEACHER_PASSCODE_SESSION_KEY = 'python_exam_teacher_passcode_v1';
let supabaseClient = null;

async function getClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (supabaseClient) {
    return supabaseClient;
  }

  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  supabaseClient = createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_ANON_KEY);
  return supabaseClient;
}

function readLocalSubmissions() {
  try {
    const raw = localStorage.getItem(LOCAL_SUBMISSIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocalSubmissions(list) {
  try {
    localStorage.setItem(LOCAL_SUBMISSIONS_KEY, JSON.stringify(list));
  } catch {
    // ละเว้นกรณี storage เต็ม
  }
}

export function getSavedTeacherPasscode() {
  try {
    return sessionStorage.getItem(TEACHER_PASSCODE_SESSION_KEY) || '';
  } catch {
    return '';
  }
}

export function saveTeacherPasscode(passcode) {
  try {
    sessionStorage.setItem(TEACHER_PASSCODE_SESSION_KEY, passcode);
  } catch {
    // ละเว้น
  }
}

export function clearTeacherPasscode() {
  try {
    sessionStorage.removeItem(TEACHER_PASSCODE_SESSION_KEY);
  } catch {
    // ละเว้น
  }
}

/**
 * บันทึกผลสอบนักเรียน (บันทึกลง Supabase หรือ Local Demo หากยังไม่ได้ตั้งค่า)
 */
export async function submitExamRecord(payload) {
  const record = {
    student_name: payload.student_name.trim(),
    student_class: payload.student_class.trim(),
    student_number: payload.student_number.trim(),
    answers: payload.answers,
    question_results: payload.question_results,
    score: payload.score,
    total_questions: payload.total_questions,
    duration_seconds: payload.duration_seconds,
    tab_switch_count: payload.tab_switch_count,
    fullscreen_exit_count: payload.fullscreen_exit_count,
    reload_count: payload.reload_count,
    violation_logs: payload.violation_logs,
  };

  if (!isSupabaseConfigured()) {
    const localList = readLocalSubmissions();
    const localRecord = {
      id: Date.now(),
      ...record,
      submitted_at: new Date().toISOString(),
    };
    localList.unshift(localRecord);
    writeLocalSubmissions(localList);
    return { ok: true, mode: 'local', data: localRecord };
  }

  const client = await getClient();
  const { error } = await client
    .from(APP_CONFIG.TABLE_NAME)
    .insert([record]);

  if (error) {
    throw new Error(error.message || 'ไม่สามารถบันทึกผลสอบไปยัง Supabase ได้');
  }

  return { ok: true, mode: 'supabase' };
}

/**
 * ตรวจสอบรหัสผ่านครูผู้สอนและดึงผลสอบทั้งหมด
 */
export async function fetchAllSubmissions(passcode) {
  const activeCode = (passcode ?? getSavedTeacherPasscode()).trim();

  if (!isSupabaseConfigured()) {
    if (activeCode !== APP_CONFIG.ADMIN_PASSCODE) {
      throw new Error('รหัสผ่านครูผู้สอนไม่ถูกต้อง');
    }
    return { mode: 'local', rows: readLocalSubmissions() };
  }

  const client = await getClient();
  const { data, error } = await client.rpc('get_exam_submissions', {
    admin_passcode: activeCode,
  });

  if (error) {
    throw new Error(error.message || 'รหัสผ่านไม่ถูกต้องหรือไม่สามารถดึงข้อมูลผลสอบได้');
  }

  return { mode: 'supabase', rows: data || [] };
}

/**
 * ลบผลสอบรายบุคคล (ตรวจสอบรหัสผ่านครูผู้สอน)
 */
export async function deleteSubmission(id, passcode) {
  const activeCode = (passcode ?? getSavedTeacherPasscode()).trim();

  if (!isSupabaseConfigured()) {
    if (activeCode !== APP_CONFIG.ADMIN_PASSCODE) {
      throw new Error('รหัสผ่านครูผู้สอนไม่ถูกต้อง');
    }
    const filtered = readLocalSubmissions().filter((item) => String(item.id) !== String(id));
    writeLocalSubmissions(filtered);
    return;
  }

  const client = await getClient();
  const { error } = await client.rpc('delete_exam_submission', {
    admin_passcode: activeCode,
    target_id: id,
  });

  if (error) {
    throw new Error(error.message || 'ไม่สามารถลบข้อมูลได้');
  }
}
