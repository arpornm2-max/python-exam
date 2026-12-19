/**
 * คลังข้อสอบ 10 ข้อ และระบบตรวจคำตอบอัตโนมัติ
 */

export const QUESTIONS = [
  {
    id: 1,
    prompt: 'รับค่าเป็นจำนวนเต็มใช้คำสั่งใด',
    hint: 'พิมพ์คำสั่งภาษา Python',
    expectedLabel: 'int',
    points: 1,
    placeholder: 'พิมพ์คำตอบที่นี่...',
    grade(rawAnswer) {
      const cleaned = rawAnswer.trim().replace(/\s+/g, '');
      return cleaned === 'int' || cleaned === 'int()';
    },
  },
  {
    id: 2,
    prompt: 'รับค่าเป็นจำนวนทศนิยมใช้คำสั่งใด',
    hint: 'พิมพ์คำสั่งภาษา Python',
    expectedLabel: 'float',
    points: 1,
    placeholder: 'พิมพ์คำตอบที่นี่...',
    grade(rawAnswer) {
      const cleaned = rawAnswer.trim().replace(/\s+/g, '');
      return cleaned === 'float' || cleaned === 'float()';
    },
  },
  {
    id: 3,
    prompt: 'จงเขียนเครื่องหมาย บวก ลบ คูณ หาร ในภาษา Python',
    hint: 'เรียงตามลำดับ บวก ลบ คูณ หาร (คั่นด้วยเว้นวรรคได้)',
    expectedLabel: '+ - * /',
    points: 1,
    placeholder: 'เช่น + - ...',
    grade(rawAnswer) {
      // ยืดหยุ่นเรื่องเว้นวรรคและเครื่องหมายจุลภาค เช่น "+ - * /", "+,-,*,/", "+-*/"
      const normalized = rawAnswer.trim().replace(/[\s,]+/g, '');
      return normalized === '+-*/';
    },
  },
  {
    id: 4,
    prompt: 'การรับค่าใช้คำสั่งใด',
    hint: 'พิมพ์คำสั่งภาษา Python พร้อมวงเล็บ',
    expectedLabel: 'input()',
    points: 1,
    placeholder: 'พิมพ์คำตอบที่นี่...',
    grade(rawAnswer) {
      const cleaned = rawAnswer.trim().replace(/\s+/g, '');
      return cleaned === 'input()';
    },
  },
  {
    id: 5,
    prompt: 'การแสดงผลใช้คำสั่งใด',
    hint: 'พิมพ์คำสั่งภาษา Python พร้อมวงเล็บ',
    expectedLabel: 'print()',
    points: 1,
    placeholder: 'พิมพ์คำตอบที่นี่...',
    grade(rawAnswer) {
      const cleaned = rawAnswer.trim().replace(/\s+/g, '');
      return cleaned === 'print()';
    },
  },
  {
    id: 6,
    prompt: 'จากโค้ดด้านล่าง จะแสดงผลอย่างไร',
    hint: 'พิมพ์ข้อความผลลัพธ์ที่จะแสดงบนหน้าจอ',
    expectedLabel: 'สอบผ่าน',
    points: 1,
    placeholder: 'พิมพ์ผลลัพธ์ที่นี่...',
    codeSnippet: [
      'score = 80',
      'if score >= 50:',
      '    print("สอบผ่าน")',
    ],
    grade(rawAnswer) {
      const cleaned = rawAnswer.trim();
      return cleaned === 'สอบผ่าน';
    },
  },
  {
    id: 7,
    prompt: 'จงเขียนโค้ดตรงพื้นที่สีแดง',
    hint: 'ดูโครงสร้างโค้ดตัวอย่างด้านบน แล้วเติมโค้ดในช่องสีแดงให้สมบูรณ์',
    expectedLabel: 'num1 = int (หรือ num2 = int)',
    points: 1,
    placeholder: 'พิมพ์โค้ดสำหรับพื้นที่สีแดง...',
    coloredCodeBlock: {
      activeZone: 'red',
    },
    grade(rawAnswer) {
      // ยืดหยุ่นเรื่องเว้นวรรครอบเครื่องหมาย = และรองรับทั้งบรรทัดที่ 1 (num1 = int), บรรทัดที่ 2 (num2 = int) หรือตอบทั้งสองบรรทัด
      const normalized = rawAnswer
        .trim()
        .replace(/\s*=\s*/g, '=')
        .replace(/[\s,]+/g, ' ');
      return (
        normalized === 'num1=int' ||
        normalized === 'num2=int' ||
        normalized === 'num1=int num2=int'
      );
    },
  },
  {
    id: 8,
    prompt: 'จงเขียนโค้ดตรงพื้นที่สีเขียว',
    hint: 'ดูโครงสร้างโค้ดตัวอย่างด้านบน แล้วเติมโค้ดในช่องสีเขียวให้สมบูรณ์',
    expectedLabel: 'print',
    points: 1,
    placeholder: 'พิมพ์โค้ดสำหรับพื้นที่สีเขียว...',
    coloredCodeBlock: {
      activeZone: 'green',
    },
    grade(rawAnswer) {
      return rawAnswer.trim() === 'print';
    },
  },
  {
    id: 9,
    prompt: 'จงเขียนโค้ดตรงพื้นที่สีน้ำเงิน',
    hint: 'ดูโครงสร้างโค้ดตัวอย่างด้านบน แล้วเติมโค้ดในช่องสีน้ำเงินให้สมบูรณ์',
    expectedLabel: 'num1 + num2',
    points: 1,
    placeholder: 'พิมพ์โค้ดสำหรับพื้นที่สีน้ำเงิน...',
    coloredCodeBlock: {
      activeZone: 'blue',
    },
    grade(rawAnswer) {
      // ยืดหยุ่นเรื่องเว้นวรรครอบเครื่องหมาย + และรองรับสมบัติสลับที่ของการบวก
      const normalized = rawAnswer.trim().replace(/\s*\+\s*/g, '+').replace(/\s+/g, '');
      return normalized === 'num1+num2' || normalized === 'num2+num1';
    },
  },
  {
    id: 10,
    prompt: 'จงเขียนโค้ดแสดงชื่อ ชั้น เลขที่ของตัวเอง ใน 1 บรรทัด',
    hint: 'เขียนคำสั่งภาษา Python ใน 1 บรรทัดเดียว',
    expectedLabel: 'print("...") หรือ print(\'...\')',
    points: 1,
    placeholder: 'พิมพ์โค้ดแสดงชื่อ ชั้น เลขที่ของตัวเอง...',
    grade(rawAnswer) {
      const trimmed = rawAnswer.trim();
      if (!trimmed || trimmed.includes('\n') || trimmed.includes('\r')) {
        return false;
      }

      // ตรวจรูปแบบหลัก: print("...") หรือ print('...') โดยต้องมีข้อความด้านในและเครื่องหมายคำพูดจับคู่ถูกต้อง
      const singleStringMatch = trimmed.match(/^print\s*\(\s*(["'])([\s\S]*)\1\s*\)$/);
      if (singleStringMatch) {
        const quote = singleStringMatch[1];
        const inner = singleStringMatch[2].trim();
        // ตรวจสอบว่าไม่มีเครื่องหมายคำพูดชนิดเดียวกันที่ไม่ได้ escape ค้างอยู่ข้างในแบบผิดไวยากรณ์
        const hasUnescapedQuote = new RegExp(`(?<!\\\\)${quote}`).test(inner);
        return inner.length > 0 && !hasUnescapedQuote;
      }

      // รองรับกรณีเขียนหลายอาร์กิวเมนต์ใน print เช่น print("ชื่อ", "ม.1/1", "เลขที่ 5") หรือ print("ชื่อ", "ม.1/1", 5)
      const multiArgMatch = trimmed.match(/^print\s*\(([\s\S]+)\)$/);
      if (multiArgMatch) {
        const argsStr = multiArgMatch[1].trim();
        const parts = argsStr.split(',').map((part) => part.trim());
        if (parts.length < 2) return false;
        const validArg = (part) =>
          /^"[^"]+"$/.test(part) ||
          /^'[^']+'$/.test(part) ||
          /^\d+$/.test(part);
        const hasTextArg = parts.some((part) => /^["'][\s\S]*\S[\s\S]*["']$/.test(part));
        return hasTextArg && parts.every(validArg);
      }

      return false;
    },
  },
];

/**
 * ตรวจคำตอบทั้งหมด 10 ข้อ
 * @param {string[]} answersArray อาเรย์คำตอบ 10 ข้อ เรียงตามลำดับข้อ 1-10
 */
export function gradeExam(answersArray) {
  let totalScore = 0;
  const results = QUESTIONS.map((q, index) => {
    const answer = typeof answersArray[index] === 'string' ? answersArray[index] : '';
    const isCorrect = q.grade(answer);
    const earned = isCorrect ? q.points : 0;
    totalScore += earned;
    return {
      question_id: q.id,
      answer,
      is_correct: isCorrect,
      points: earned,
    };
  });

  return {
    score: totalScore,
    totalQuestions: QUESTIONS.length,
    results,
  };
}
