process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

import * as cheerio from 'cheerio';
import * as XLSX from 'xlsx';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const VSU_FACULTIES = [
  { id: 'fmiit', name: 'ФМиИТ', url: 'https://www.vsu.by/universitet/fakultety/matematiki-i-it/raspisanie.html' },
  { id: 'ped', name: 'ПедФак', url: 'https://www.vsu.by/universitet/fakultety/pedagogicheskij-fakultet/raspisanie.html' },
  { id: 'jur', name: 'ЮрФак', url: 'https://www.vsu.by/universitet/fakultety/yuridicheskij/raspisanie.html' },
  { id: 'gum', name: 'ФГЗиК', url: 'https://www.vsu.by/universitet/fakultety/fakultet-gumanitarnogo-znaniya-i-kommunikacij/raspisanie.html' },
  { id: 'spip', name: 'ФСПиП', url: 'https://www.vsu.by/universitet/fakultety/sotsialnoj-pedagogiki-i-psikhologii/raspisanie.html' },
  { id: 'hbgf', name: 'ХБГФ', url: 'https://www.vsu.by/universitet/fakultety/biologicheskij/raspisanie.html' },
  { id: 'fkis', name: 'ФКиС', url: 'https://www.vsu.by/universitet/fakultety/fizicheskoj-kultury-i-sporta/raspisanie.html' },
  { id: 'hgf', name: 'ХГФ', url: 'https://www.vsu.by/universitet/fakultety/khudozhestvenno-graficheskij/raspisanie.html' },
  { id: 'foig', name: 'ФОИГ', url: 'https://www.vsu.by/universitet/fakultety/obucheniya-inostrannykh-grazhdan/raspisanie.html' }
];

function normalizeDay(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  if (lower.startsWith('понедельник')) return 'Пн';
  if (lower.startsWith('вторник')) return 'Вт';
  if (lower.startsWith('среда')) return 'Ср';
  if (lower.startsWith('четверг')) return 'Чт';
  if (lower.startsWith('пятница')) return 'Пт';
  if (lower.startsWith('суббота')) return 'Сб';
  if (lower.startsWith('воскресенье')) return 'Вс';
  return null;
}

// Приводим год '26' или '2026' к полному 4-значному виду '2026'
function normalizeYear(rawYear?: string): string {
  if (!rawYear) return String(new Date().getFullYear());
  return rawYear.length === 2 ? `20${rawYear}` : rawYear;
}

export function parseExcelBuffer(buffer: Buffer, fallbackTitle = '') {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows: string[][] = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });

  let weekKey = '';
  let weekLabel = '';
  let weekStartDate: Date | null = null;

  // Ищем диапазон дат сначала в первых 15 строках Excel, а если там нет — в тексте ссылки
  const candidateTexts = [
    ...rows.slice(0, 15).map(r => r.join(' ')),
    fallbackTitle
  ];

  for (const text of candidateTexts) {
    const dateMatch = text.match(/(\d{1,2})\.(\d{2})\.?(\d{2,4})?\s*[-–—]\s*(\d{1,2})\.(\d{2})\.?(\d{2,4})?/);
    if (dateMatch) {
      const [, d1Raw, m1, y1Raw, d2Raw, m2, y2Raw] = dateMatch;
      const d1 = d1Raw.padStart(2, '0');
      const d2 = d2Raw.padStart(2, '0');
      const y2 = normalizeYear(y2Raw);
      const y1 = y1Raw ? normalizeYear(y1Raw) : y2;
      weekKey = `${y1}-${m1}-${d1}`;
      weekLabel = `${d1}.${m1} – ${d2}.${m2}`;
      weekStartDate = new Date(Number(y1), Number(m1) - 1, Number(d1));
      break;
    }
  }

  let groupRowIndex = -1;
  const groupColumns: { code: string; colIndex: number }[] = [];

  for (let r = 0; r < Math.min(25, rows.length); r++) {
    const row = rows[r];
    const foundInRow: { code: string; colIndex: number }[] = [];

    row.forEach((cell, cIdx) => {
      const val = String(cell || '').trim();
      if (/^\d{2}[А-Яа-яЁёA-Za-z]+\d+[дз]([_-]\d+)?$/.test(val)) {
        foundInRow.push({ code: val, colIndex: cIdx });
      }
    });

    if (foundInRow.length >= 2) {
      const hasSubgroups = foundInRow.some(item => /[_-]\d+$/.test(item.code));
      if (hasSubgroups || groupRowIndex === -1) {
        groupRowIndex = r;
        groupColumns.length = 0;
        groupColumns.push(...foundInRow);
        if (hasSubgroups) break;
      }
    }
  }

  const groupsMap: Record<string, any[]> = {};
  const dayOffsets: Record<string, number> = {
    'Пн': 0, 'Вт': 1, 'Ср': 2, 'Чт': 3, 'Пт': 4, 'Сб': 5, 'Вс': 6
  };

  groupColumns.forEach(target => {
    const col = target.colIndex;
    const lessons: any[] = [];
    let currentDay: string | null = null;

    for (let r = groupRowIndex + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const detectedDay = normalizeDay(String(row[0] || ''));
      if (detectedDay) currentDay = detectedDay;

      const lessonNum = String(row[2] || '').trim();
      if (!currentDay || !/^[1-8]$/.test(lessonNum)) continue;

      const nextRow1 = rows[r + 1] || [];
      const nextRow2 = rows[r + 2] || [];

      const rawTime = String(nextRow1[2] || '').trim();
      const timeMatch = rawTime.match(/(\d{2}:\d{2})/);
      const startTime = timeMatch ? timeMatch[1] : `0${7 + Number(lessonNum)}:00`;

      let title = String(row[col] || '').trim();
      let teacher = String(nextRow1[col] || '').trim();
      let room = String(nextRow2[col] || '').trim();

            if (!title && /[_-]2$/.test(target.code) && col > 0) {
        const leftTitle = String(row[col - 1] || '').trim();
        // Общими для обеих подгрупп бывают только лекции, ПЗ или кураторские (но не Лаб!)
        if (leftTitle && !/\(лаб/i.test(leftTitle)) {
          title = leftTitle;
          if (!teacher) teacher = String(nextRow1[col - 1] || '').trim();
          if (!room) room = String(nextRow2[col - 1] || '').trim();
        }
      }


      if (!title) continue;

      let exactDateStr: string | undefined = undefined;
      if (weekStartDate) {
        const d = new Date(weekStartDate);
        d.setDate(d.getDate() + dayOffsets[currentDay]);
        exactDateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }

      lessons.push({
        id: `vsu-${weekKey}-${target.code}-${currentDay}-${lessonNum}`,
        day: currentDay,
        time: startTime,
        title,
        room: [room, teacher].filter(Boolean).join(' · ') || 'Ауд. не указана',
        isOneTime: false,
        date: exactDateStr,
        weekKey
      });
    }

    groupsMap[target.code] = lessons;
  });

  return { weekKey, weekLabel, groupsMap };
}
export async function syncVsuFromWebsite(facultyId = 'fmiit'): Promise<{ updatedWeeks: string[] }> {
  const updatedWeeks: string[] = [];
  const targets = facultyId === 'all'
    ? VSU_FACULTIES
    : VSU_FACULTIES.filter(f => f.id === facultyId);

  const browserHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  };

  for (const faculty of targets) {
    try {
      console.log(`[VSU Sync] Проверяем страницу: ${faculty.url}`);
      const pageRes = await fetch(faculty.url, { headers: browserHeaders });
      if (!pageRes.ok) {
        console.log(`[VSU Sync] Страница недоступна: ${pageRes.status}`);
        continue;
      }

      const html = await pageRes.text();
      const $ = cheerio.load(html);

      const excelLinks: { url: string; title: string }[] = [];
      $('a').each((_, el) => {
        const href = $(el).attr('href') || '';
        const rawText = $(el).text().trim();
        const text = rawText.toLowerCase();

        if (
          /\.(xlsx|xls)(\?.*)?$/i.test(href) &&
          !text.includes('экзамен') &&
          !text.includes('заочн') &&
          !text.includes('зачет') &&
          !text.includes('сесси')
        ) {
          const fullUrl = href.startsWith('http') ? href : new URL(href, 'https://vsu.by').toString();
          if (!excelLinks.some(item => item.url === fullUrl)) {
            excelLinks.push({ url: fullUrl, title: rawText });
          }
        }
      });

      console.log(`[VSU Sync] Найдено файлов на ${faculty.name}: ${excelLinks.length}`);

      for (const link of excelLinks) {
        const fileRes = await fetch(link.url, { headers: browserHeaders });
        if (!fileRes.ok) continue;

        const arrayBuf = await fileRes.arrayBuffer();
        const parsed = parseExcelBuffer(Buffer.from(arrayBuf), link.title);

        const entries = Object.entries(parsed.groupsMap);
        const totalLessonsCount = entries.reduce((sum, [, lessons]) => sum + lessons.length, 0);
        console.log(`[VSU Sync] ${link.title} -> weekKey=${parsed.weekKey}, групп=${entries.length}, пар=${totalLessonsCount}`);

        if (!parsed.weekKey || entries.length === 0 || totalLessonsCount < 3) continue;

        // Используем upsert, чтобы несколько файлов одной недели (1, 2, 3, 4 курсы) объединялись, не затирая друг друга!
        for (const [groupCode, lessons] of entries) {
          await prisma.vsuGroupSchedule.upsert({
            where: {
              facultyId_weekKey_groupCode: {
                facultyId: faculty.id,
                weekKey: parsed.weekKey,
                groupCode
              }
            },
            update: {
              weekLabel: parsed.weekLabel,
              lessons
            },
            create: {
              facultyId: faculty.id,
              weekKey: parsed.weekKey,
              weekLabel: parsed.weekLabel,
              groupCode,
              lessons
            }
          });
        }

        if (!updatedWeeks.includes(parsed.weekLabel)) {
          updatedWeeks.push(parsed.weekLabel);
        }
      }
    } catch (err) {
      console.error(`[VSU Sync] Ошибка на факультете ${faculty.name}:`, err);
    }
  }

  return { updatedWeeks };
}
