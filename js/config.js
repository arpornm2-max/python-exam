/**
 * การตั้งค่าการเชื่อมต่อ Supabase และตั้งค่าระบบสอบ
 *
 * ขั้นตอนการเชื่อมต่อ Supabase:
 * 1. สร้างโปรเจกต์ฟรีที่ https://supabase.com
 * 2. ไปที่ SQL Editor แล้วรันโค้ดจากไฟล์ supabase/schema.sql
 * 3. ไปที่ Project Settings -> API คัดลอก Project URL และ anon public key มาวางด้านล่าง
 */
export const APP_CONFIG = {
  // ใส่ Project URL จาก Supabase เช่น "https://xxxxxxxxxxxx.supabase.co"
  SUPABASE_URL: 'https://opsorjzgkwunmzsavcjd.supabase.co',

  // ใส่ Publishable key / anon public key จาก Supabase (ปลอดภัยสำหรับใช้ร่วมกับ RLS และ RPC ใน schema.sql)
  SUPABASE_ANON_KEY: 'sb_publishable_2CCCCxt-uykQ_J02bJRg5Q_h9KISz6H',

  // ชื่อตารางใน Supabase
  TABLE_NAME: 'exam_submissions',

  // รหัสผ่านสำหรับเข้าหน้าครูผู้สอน (admin.html)
  // หากเปลี่ยนรหัสที่นี่ ให้เปลี่ยนใน supabase/schema.sql ให้ตรงกันด้วย
  ADMIN_PASSCODE: 'admin1234',

  // เวลาในการทำข้อสอบต่อข้อ (วินาที) — 2 นาที = 120 วินาที
  SECONDS_PER_QUESTION: 120,

  // ชื่อวิชา / หัวข้อข้อสอบ
  EXAM_TITLE: 'แบบทดสอบข้อเขียน วิชาภาษา Python',
  EXAM_SUBTITLE: 'ข้อสอบแบบเขียนตอบ 10 ข้อ (สุ่มสลับข้อ) | ข้อละ 1 คะแนน | เวลาข้อละ 2 นาที',
};

export function isSupabaseConfigured() {
  return Boolean(
    APP_CONFIG.SUPABASE_URL &&
    APP_CONFIG.SUPABASE_ANON_KEY &&
    APP_CONFIG.SUPABASE_URL.startsWith('https://')
  );
}
