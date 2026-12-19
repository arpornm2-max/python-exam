-- ============================================================================
-- ระบบสอบข้อเขียนภาษา Python (10 ข้อ) — Supabase Database Schema, RLS & RPC
-- วิธีใช้: คัดลอกโค้ดทั้งหมดไปวางใน Supabase -> SQL Editor -> กด Run
-- ============================================================================

create table if not exists public.exam_submissions (
  id bigint generated always as identity primary key,
  student_name text not null check (char_length(trim(student_name)) > 0),
  student_class text not null check (char_length(trim(student_class)) > 0),
  student_number text not null check (char_length(trim(student_number)) > 0),
  answers jsonb not null default '[]'::jsonb,
  question_results jsonb not null default '[]'::jsonb,
  score integer not null check (score >= 0 and score <= 10),
  total_questions integer not null default 10,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  tab_switch_count integer not null default 0 check (tab_switch_count >= 0),
  fullscreen_exit_count integer not null default 0 check (fullscreen_exit_count >= 0),
  reload_count integer not null default 0 check (reload_count >= 0),
  violation_logs jsonb not null default '[]'::jsonb,
  submitted_at timestamptz not null default now()
);

-- ดัชนีสำหรับค้นหาและเรียงลำดับในหน้าผู้ดูแล (ครู)
create index if not exists idx_exam_submissions_submitted_at
  on public.exam_submissions (submitted_at desc);

create index if not exists idx_exam_submissions_class_number
  on public.exam_submissions (student_class, student_number);

-- เปิดใช้งาน Row Level Security (RLS) เพื่อความปลอดภัย
-- นักเรียน (anon) สามารถส่งผลสอบ (INSERT) ได้เท่านั้น ไม่สามารถอ่านหรือลบข้อมูลโดยตรงได้
alter table public.exam_submissions enable row level security;

drop policy if exists "Students can insert their own exam submission" on public.exam_submissions;
drop policy if exists "Teachers can view all exam submissions" on public.exam_submissions;
drop policy if exists "Teachers can delete exam submissions" on public.exam_submissions;

-- กำหนดสิทธิ์ระดับตารางให้นักเรียน (anon) เพิ่มข้อมูลได้อย่างเดียว (ห้าม SELECT/DELETE ตรง)
grant usage on schema public to anon, authenticated;
grant insert on table public.exam_submissions to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

create policy "Students can insert their own exam submission"
  on public.exam_submissions
  for insert
  to anon, authenticated
  with check (
    score >= 0
    and score <= 10
    and char_length(trim(student_name)) > 0
    and char_length(trim(student_class)) > 0
    and char_length(trim(student_number)) > 0
  );

-- ============================================================================
-- ฟังก์ชันสำหรับครูผู้สอน (ตรวจสอบรหัสผ่านฝั่งฐานข้อมูลก่อนคืนข้อมูล/ลบข้อมูล)
-- รหัสผ่านเริ่มต้น: admin1234
-- ============================================================================

create or replace function public.get_exam_submissions(admin_passcode text)
returns setof public.exam_submissions
language plpgsql
security definer
set search_path = public
as $$
begin
  if admin_passcode is distinct from 'admin1234' then
    raise exception 'รหัสผ่านครูผู้สอนไม่ถูกต้อง';
  end if;

  return query
    select *
    from public.exam_submissions
    order by submitted_at desc;
end;
$$;

create or replace function public.delete_exam_submission(admin_passcode text, target_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if admin_passcode is distinct from 'admin1234' then
    raise exception 'รหัสผ่านครูผู้สอนไม่ถูกต้อง';
  end if;

  delete from public.exam_submissions
  where id = target_id;
end;
$$;

revoke all on function public.get_exam_submissions(text) from public;
revoke all on function public.delete_exam_submission(text, bigint) from public;
grant execute on function public.get_exam_submissions(text) to anon, authenticated;
grant execute on function public.delete_exam_submission(text, bigint) to anon, authenticated;
