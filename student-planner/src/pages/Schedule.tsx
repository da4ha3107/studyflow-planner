import { useState, useEffect } from 'react';
import {
  FileSpreadsheet, Plus, Trash2, Edit2,
  MapPin, BookOpen, ChevronLeft, ChevronRight
} from 'lucide-react';
import type { Subject, ScheduleItem, DayOfWeek, UserProfile } from '../types';
import { API_URL, getAuthHeaders } from '../utils/api';



interface Props {
  subjects: Subject[];
  setSubjects: React.Dispatch<React.SetStateAction<Subject[]>>;
  schedule: ScheduleItem[];
  setSchedule: React.Dispatch<React.SetStateAction<ScheduleItem[]>>;
  user: UserProfile;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

interface WeekData {
  label: string;
  groups: Record<string, ScheduleItem[]>;
}

const DAYS: DayOfWeek[] = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function Schedule({ subjects, setSubjects, schedule, setSchedule, user, setUser }: Props) {
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('Пн');
  const [entryType, setEntryType] = useState<'subject' | 'onetime'>('subject');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(subjects[0]?.id || '');
  const [customTitle, setCustomTitle] = useState('');
  const [time, setTime] = useState('08:00');
  const [room, setRoom] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  const [endTime, setEndTime] = useState('09:30');
  const [notes, setNotes] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');


  const [weeksDb, setWeeksDb] = useState<Record<string, WeekData>>({});
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>('');
  const [selectedGroup, setSelectedGroup] = useState<string>(user.group || '');
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [loadingSetup, setLoadingSetup] = useState(false);


    useEffect(() => {
    const faculty = user.faculty || 'fmiit';
    fetch(`${API_URL}/vsu-groups?faculty=${faculty}`)
      .then(res => (res.ok ? res.json() : {}))
      .then((data: Record<string, WeekData>) => {
        setWeeksDb(data);
        const keys = Object.keys(data).sort();
        if (keys.length > 0) {
          const latest = keys[keys.length - 1];
          setSelectedWeekKey(latest);
          if (user.group) applyScheduleFromWeek(user.group, latest, data);
        } else {
          setSelectedWeekKey('');
        }
      })
      .catch(() => console.error('Не удалось загрузить расписание с сервера'));
  }, [user.faculty]);


    // Реагируем на смену группы/подгруппы в настройках профиля (Header)
  useEffect(() => {
    if (!selectedWeekKey || !weeksDb[selectedWeekKey]) return;
    if (user.group !== selectedGroup) {
      applyScheduleFromWeek(user.group || '', selectedWeekKey, weeksDb);
    }
  }, [user.group, selectedWeekKey]);


  const weekKeys = Object.keys(weeksDb).sort();
  const currentWeekIndex = weekKeys.indexOf(selectedWeekKey);
  const currentWeekData = selectedWeekKey ? weeksDb[selectedWeekKey] : undefined;
  const vsuDatabase = currentWeekData?.groups || {};

  const allGroupKeys = Object.keys(vsuDatabase);
  const getBaseGroupName = (fullCode: string) => fullCode.replace(/[_-]\d+$/, '').trim();
  const baseGroups = Array.from(new Set(allGroupKeys.map(getBaseGroupName)));

  const activeBaseGroup = selectedGroup ? getBaseGroupName(selectedGroup) : '';
  const subgroupsForActive = activeBaseGroup
    ? allGroupKeys.filter(k => getBaseGroupName(k) === activeBaseGroup).sort()
    : [];


        
  const dayItems = schedule
    .filter(item => item.day === selectedDay)
    .sort((a, b) => a.time.localeCompare(b.time));
  const getLessonTimeInfo = (startTime: string, day: DayOfWeek) => {
    const [h, m] = startTime.split(':').map(Number);
    const startTotal = h * 60 + m;
    const endTotal = startTotal + 85;
    const endH = String(Math.floor(endTotal / 60) % 24).padStart(2, '0');
    const endM = String(endTotal % 60).padStart(2, '0');

    const now = new Date();
    const daysMap: DayOfWeek[] = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    const isToday = daysMap[now.getDay()] === day;
    const nowTotal = now.getHours() * 60 + now.getMinutes();

    let status: 'finished' | 'active' | 'upcoming' = 'upcoming';
    if (isToday) {
      if (nowTotal >= endTotal) status = 'finished';
      else if (nowTotal >= startTotal) status = 'active';
    }

    return { range: `${startTime} – ${endH}:${endM}`, status };
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();

    if (entryType === 'subject') {
      const sub = subjects.find(s => s.id === selectedSubjectId) || subjects[0];
      if (!sub) return;

      const newItem: ScheduleItem = {
        id: Date.now().toString(),
        day: selectedDay,
        time,
        title: sub.name,
        room: room.trim() || 'Ауд. не указана',
        subjectId: sub.id,
        isOneTime: false
      };
      setSchedule([...schedule, newItem]);
        } else {
      if (!customTitle.trim()) return;
      const newItem: ScheduleItem = {
        id: Date.now().toString(),
        day: selectedDay,
        time,
        endTime: endTime || undefined,
        title: customTitle.trim(),
        notes: notes.trim() || undefined,
        isOneTime: true
      };
      setSchedule([...schedule, newItem]);
      setCustomTitle('');
      setNotes('');
    }

    setRoom('');
    setShowAddForm(false);
  };

  const handleDelete = (id: string) => {
    setSchedule(schedule.filter(item => item.id !== id));
  };

  const applyScheduleFromWeek = (groupCode: string, weekKeyToUse: string, sourceDb = weeksDb) => {
    setSelectedGroup(groupCode);
    setUser({ ...user, group: groupCode });

    if (!groupCode || !weekKeyToUse || !sourceDb[weekKeyToUse]) {
      setSchedule([]);
      return;
    }

    const groupLessons = sourceDb[weekKeyToUse].groups[groupCode] || [];
    const detectType = (rawTitle: string): Subject['lessonType'] => {
      const lower = rawTitle.toLowerCase();
      if (
        lower.includes('физическая культура') ||
        lower.includes('физкультура') ||
        lower.includes('кураторский') ||
        lower.includes('конференция')
      ) {
        return 'Другое';
      }
      if (/\(лек/i.test(rawTitle)) return 'Лекция';
      if (/\(лаб/i.test(rawTitle)) return 'Лабораторная';
      if (/\(пз|\(сем/i.test(rawTitle)) return 'Практика / Семинар';
      return 'Другое';
    };

    const updatedSubjects = [...subjects];
    const clonedLessons = groupLessons.map(item => {
      const detectedType = detectType(item.title);
      const cleanName = item.title.replace(/\s*\((Лек|Лаб|ПЗ|Лек \(off\))\)\s*$/i, '').trim();

      let matched = updatedSubjects.find(
        s => s.name.toLowerCase() === cleanName.toLowerCase() && (s.lessonType || 'Другое') === detectedType
      );

      if (!matched) {
        matched = {
          id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          lessonType: detectedType,
          totalLessons: 0,
          completedLessons: 0,
          totalLabs: 0,
          completedLabs: 0
        };
        updatedSubjects.push(matched);
      }

      return { ...item, subjectId: matched.id };
    });

    setSubjects(updatedSubjects);
    setSchedule(clonedLessons);
  };
  

  const handleSwitchWeek = (dir: -1 | 1) => {
    const nextIdx = currentWeekIndex + dir;
    if (nextIdx < 0 || nextIdx >= weekKeys.length) return;
    const nextKey = weekKeys[nextIdx];
    setSelectedWeekKey(nextKey);
    if (selectedGroup) {
      applyScheduleFromWeek(selectedGroup, nextKey);
    }
  };

  const secondDayItems =
  user.isMultiSchedule && user.secondGroup && currentWeekData?.groups[user.secondGroup]
    ? currentWeekData.groups[user.secondGroup]
        .filter(item => item.day === selectedDay)
        .sort((a, b) => a.time.localeCompare(b.time))
    : [];


  return (
    <div>
      <section
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '16px'
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '24px' }}>Расписание</h1>
          <small style={{ color: 'var(--muted)' }}>Учебная неделя и личные планы</small>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Переключатель недель со стрелками */}
          {weekKeys.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: '9px',
                padding: '3px 6px'
              }}
            >
              <button
                type="button"
                disabled={currentWeekIndex <= 0}
                onClick={() => handleSwitchWeek(-1)}
                style={{
                  border: 0,
                  background: 'transparent',
                  color: currentWeekIndex <= 0 ? 'var(--muted)' : 'var(--text)',
                  display: 'grid',
                  placeItems: 'center',
                  padding: '4px',
                  opacity: currentWeekIndex <= 0 ? 0.4 : 1
                }}
                title="Предыдущая неделя"
              >
                <ChevronLeft size={16} />
              </button>

              <span style={{ fontSize: '12px', fontWeight: 600, padding: '0 4px', whiteSpace: 'nowrap' }}>
                {currentWeekData?.label}
              </span>

              <button
                type="button"
                disabled={currentWeekIndex >= weekKeys.length - 1}
                onClick={() => handleSwitchWeek(1)}
                style={{
                  border: 0,
                  background: 'transparent',
                  color: currentWeekIndex >= weekKeys.length - 1 ? 'var(--muted)' : 'var(--text)',
                  display: 'grid',
                  placeItems: 'center',
                  padding: '4px',
                  opacity: currentWeekIndex >= weekKeys.length - 1 ? 0.4 : 1
                }}
                title="Следующая неделя"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          {!user.group && baseGroups.length > 0 && (
            <>
              <select
                value={activeBaseGroup}
                onChange={e => {
                  const chosenBase = e.target.value;
                  if (!chosenBase) {
                    applyScheduleFromWeek('', selectedWeekKey);
                    return;
                  }
                  const subs = allGroupKeys.filter(k => getBaseGroupName(k) === chosenBase).sort();
                  applyScheduleFromWeek(subs[0] || chosenBase, selectedWeekKey);
                }}
                style={{
                  padding: '8px 12px',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--text)',
                  font: 'inherit',
                  fontSize: '13px',
                  fontWeight: 600
                }}
              >
                <option value="">Без группы (личный)</option>
                {baseGroups.map(base => (
                  <option key={base} value={base}>
                    Группа {base}
                  </option>
                ))}
              </select>

              {subgroupsForActive.length > 1 && (
                <div
                  style={{
                    display: 'flex',
                    background: 'var(--soft-bg)',
                    padding: '3px',
                    borderRadius: '9px',
                    border: '1px solid var(--border)'
                  }}
                >
                  {subgroupsForActive.map((subCode, idx) => {
                    const isSubSelected = selectedGroup === subCode;
                    const suffixMatch = subCode.match(/[_-](\d+)$/);
                    const label = suffixMatch ? `${suffixMatch[1]} подгр.` : `${idx + 1} подгр.`;
                    return (
                      <button
                        key={subCode}
                        type="button"
                        onClick={() => applyScheduleFromWeek(subCode, selectedWeekKey)}
                        style={{
                          border: 0,
                          padding: '5px 10px',
                          borderRadius: '7px',
                          fontSize: '12px',
                          fontWeight: 600,
                          background: isSubSelected ? 'var(--accent)' : 'transparent',
                          color: isSubSelected ? '#fff' : 'var(--text)'
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {user.role === 'ADMIN' && (
            <button
              type="button"
              className="add-button"
              style={{ padding: '8px 12px', fontSize: '12px' }}
              onClick={async () => {
                setImportStatus('Синхронизация с сайтом ВГУ...');
                try {
                  const res = await fetch(`${API_URL}/vsu-sync-now`, {
                    method: 'POST',
                    headers: getAuthHeaders(),
                    body: JSON.stringify({ faculty: user.faculty || 'fmiit' })
                  });
                  if (res.ok) {
                    const fresh = await fetch(`${API_URL}/vsu-groups?faculty=${user.faculty || 'fmiit'}`).then(r => r.json());

                    setWeeksDb(fresh);
                    const keys = Object.keys(fresh).sort();
                    if (keys.length > 0) {
                      const latest = keys[keys.length - 1];
                      setSelectedWeekKey(latest);
                      if (user.group) applyScheduleFromWeek(user.group, latest, fresh);
                    }
                    setImportStatus('Расписание обновлено с сайта ВГУ!');
                  } else {
                    setImportStatus('Не удалось скачать расписание с ВГУ');
                  }
                } catch {
                  setImportStatus('Ошибка соединения с сервером');
                }
                setTimeout(() => setImportStatus(''), 4000);
              }}
            >
              <FileSpreadsheet size={15} />
              <span>Подгрузить с ВГУ</span>
            </button>
          )}


        </div>
      </section>
      {importStatus && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: '9px',
            background: 'var(--accent-soft)',
            color: 'var(--accent-dark)',
            fontSize: '12px',
            marginBottom: '14px',
            fontWeight: 500
          }}
        >
          {importStatus}
        </div>
      )}


            {!user.group && (
        <div
          className="panel"
          style={{
            padding: '20px',
            marginBottom: '16px',
            textAlign: 'center',
            background: 'var(--accent-soft)',
            borderColor: 'var(--accent)'
          }}
        >
          <p style={{ margin: '0 0 10px', fontSize: '14px', color: 'var(--text)' }}>
            Чтобы увидеть пары вашей группы,{' '}
            <button
              type="button"
              onClick={() => setSetupModalOpen(true)}
              style={{
                border: 0,
                background: 'transparent',
                color: 'var(--accent-dark)',
                fontWeight: 700,
                textDecoration: 'underline',
                cursor: 'pointer',
                fontSize: '14px',
                padding: 0
              }}
            >
              выберите факультет и группу
            </button>
            .
          </p>

          {setupModalOpen && (
            <div
              style={{
                maxWidth: '380px',
                margin: '14px auto 0',
                padding: '16px',
                borderRadius: '12px',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}
            >
              <strong style={{ fontSize: '14px' }}>Настройка вашего расписания</strong>

              <div className="input-group">
                <label>1. Выберите факультет</label>
                <select
                  value={user.faculty || 'fmiit'}
                  onChange={async e => {
                    const nextFac = e.target.value;
                    const updated = { ...user, faculty: nextFac, group: '' };
                    setUser(updated);
                    localStorage.setItem('studyflow_user', JSON.stringify(updated));
                    setLoadingSetup(true);
                    try {
                      let fresh = await fetch(`${API_URL}/vsu-groups?faculty=${nextFac}`).then(r => r.json());
                      if (Object.keys(fresh).length === 0) {
                        await fetch(`${API_URL}/vsu-sync-now`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ faculty: nextFac })
                        });
                        fresh = await fetch(`${API_URL}/vsu-groups?faculty=${nextFac}`).then(r => r.json());
                      }
                      setWeeksDb(fresh);
                      const keys = Object.keys(fresh).sort();
                      if (keys.length > 0) setSelectedWeekKey(keys[keys.length - 1]);
                    } finally {
                      setLoadingSetup(false);
                    }
                  }}
                  style={{
                    padding: '9px 11px',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--soft-bg)',
                    color: 'var(--text)',
                    fontSize: '13px'
                  }}
                >
                  <option value="fmiit">ФМиИТ</option>
                  <option value="ped">ПедФак</option>
                  <option value="jur">ЮрФак</option>
                  <option value="gum">ФГЗиК</option>
                  <option value="spip">ФСПиП</option>
                  <option value="hbgf">ФХБиГН</option>
                  <option value="fkis">ФФКиС</option>
                  <option value="hgf">ХГФ</option>
                  <option value="foig">ФОИГ</option>
                </select>
              </div>

              {loadingSetup ? (
                <small style={{ color: 'var(--accent-dark)' }}>Загружаем список групп с сайта ВГУ...</small>
              ) : (
                <div className="input-group">
                  <label>2. Выберите группу и подгруппу</label>
                  <select
                    value=""
                    onChange={e => {
                      const chosen = e.target.value;
                      if (!chosen) return;
                      const updated = { ...user, faculty: user.faculty || 'fmiit', group: chosen };
                      setUser(updated);
                      localStorage.setItem('studyflow_user', JSON.stringify(updated));
                      applyScheduleFromWeek(chosen, selectedWeekKey, weeksDb);
                      setSetupModalOpen(false);
                    }}
                    style={{
                      padding: '9px 11px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--soft-bg)',
                      color: 'var(--text)',
                      fontSize: '13px'
                    }}
                  >
                    <option value="">— Выберите вашу группу —</option>
                    {allGroupKeys.sort().map(code => (
                      <option key={code} value={code}>
                        Группа {code}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>
      )}


      <div style={{ display: 'flex', gap: '6px', marginBottom: '16px', overflowX: 'auto', paddingBottom: '4px' }}>
        {DAYS.map(day => {
          const count = schedule.filter(i => i.day === day).length;
          const isSelected = selectedDay === day;
          return (
            <button
              key={day}
              onClick={() => setSelectedDay(day)}
              style={{
                padding: '8px 14px',
                borderRadius: '9px',
                border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border)'}`,
                background: isSelected ? 'var(--accent)' : 'var(--surface)',
                color: isSelected ? '#fff' : 'var(--text)',
                fontWeight: 600,
                fontSize: '13px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                flexShrink: 0
              }}
            >
              <span>{day}</span>
              {count > 0 && (
                <span
                  style={{
                    fontSize: '11px',
                    padding: '0 6px',
                    borderRadius: '99px',
                    background: isSelected ? 'rgba(255,255,255,0.25)' : 'var(--soft-bg)',
                    color: isSelected ? '#fff' : 'var(--muted)'
                  }}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

       {(() => {
        // Собираем все события дня (основные + второй группы), чтобы определить границы шкалы
        const allVisibleEvents = [...dayItems, ...secondDayItems];

        const timeToMin = (t: string) => {
          const [h, m] = t.split(':').map(Number);
          return (isNaN(h) ? 8 : h) * 60 + (isNaN(m) ? 0 : m);
        };

        const minToTime = (total: number) => {
          const h = String(Math.floor(total / 60) % 24).padStart(2, '0');
          const m = String(total % 60).padStart(2, '0');
          return `${h}:${m}`;
        };

        const PX_PER_MIN = 1.65;// Масштаб ленты: 85 мин (пара) = ~123px
         const TOP_PAD = 12; 
        
                const getEventEndMin = (ev: ScheduleItem) => {
          const start = timeToMin(ev.time);
          if (ev.endTime) {
            const parsedEnd = timeToMin(ev.endTime);
            return parsedEnd > start ? parsedEnd : start + 60;
          }
          return start + 85;
        };

        const startMinutes =
          allVisibleEvents.length > 0
            ? Math.min(...allVisibleEvents.map(e => timeToMin(e.time)))
            : 8 * 60;
        const endMinutes =
          allVisibleEvents.length > 0
            ? Math.max(...allVisibleEvents.map(e => getEventEndMin(e)))
            : 16 * 60;

        const totalTimelineHeight = Math.max(150, (endMinutes - startMinutes) * PX_PER_MIN + TOP_PAD + 16);

        const rawTicks = new Set<number>();
        allVisibleEvents.forEach(ev => {
          rawTicks.add(timeToMin(ev.time));
          rawTicks.add(getEventEndMin(ev));
        });
        const visibleTicks = Array.from(rawTicks).sort((a, b) => a - b);



        const isMulti = Boolean(user.isMultiSchedule && user.secondGroup);

        return (
          <section className="panel" style={{ padding: '18px' }}>
            {/* Общая шапка над временной лентой */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMulti ? '64px 1fr 1fr' : '64px 1fr',
                gap: '12px',
                alignItems: 'center',
                marginBottom: '16px',
                paddingBottom: '12px',
                borderBottom: '1px solid var(--border)'
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--muted)', textAlign: 'center' }}>
                ВРЕМЯ
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div>
                  <h2 style={{ fontSize: '17px', margin: 0 }}>
                    {user.group ? `Группа ${user.group}` : 'Мой план'}
                  </h2>
                  <small style={{ color: 'var(--muted)', fontSize: '12px' }}>
                    {dayItems.length > 0 ? `Занятий: ${dayItems.length}` : 'Свободный день'}
                  </small>
                </div>

                <button
                  type="button"
                  className="add-button"
                  style={{ padding: '7px 12px', fontSize: '12px', whiteSpace: 'nowrap' }}
                  onClick={() => setShowAddForm(!showAddForm)}
                >
                  <Plus size={14} />
                  {showAddForm ? 'Скрыть' : 'Добавить'}
                </button>
              </div>

              {isMulti && (
                <div>
                  <h2 style={{ fontSize: '17px', margin: 0 }}>Группа {user.secondGroup}</h2>
                  <small style={{ color: 'var(--muted)', fontSize: '12px' }}>
                    {secondDayItems.length > 0 ? `Занятий: ${secondDayItems.length}` : 'Свободный день'}
                  </small>
                </div>
              )}
            </div>

            {showAddForm && (
              <form
                onSubmit={handleAddItem}
                style={{
                  background: 'var(--soft-bg)',
                  padding: '14px',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  marginBottom: '18px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                  <strong style={{ fontSize: '13px' }}>Новое событие на {selectedDay}</strong>
                  <div style={{ display: 'flex', gap: '4px', background: 'var(--surface)', padding: '3px', borderRadius: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setEntryType('subject')}
                      style={{
                        border: 0,
                        padding: '5px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        background: entryType === 'subject' ? 'var(--accent-soft)' : 'transparent',
                        color: entryType === 'subject' ? 'var(--accent-dark)' : 'var(--text)',
                        fontWeight: 600
                      }}
                    >
                      Предмет
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryType('onetime')}
                      style={{
                        border: 0,
                        padding: '5px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        background: entryType === 'onetime' ? 'var(--accent-soft)' : 'transparent',
                        color: entryType === 'onetime' ? 'var(--accent-dark)' : 'var(--text)',
                        fontWeight: 600
                      }}
                    >
                      Личный план
                    </button>
                  </div>
                </div>

                <div className="form-grid" style={{ marginBottom: '12px' }}>
                  <div className="input-group">
                    <label>Время</label>
                    <input type="time" value={time} onChange={e => setTime(e.target.value)} required />
                  </div>

                  {entryType === 'subject' ? (
                    <>
                      <div className="input-group">
                        <label>Предмет</label>
                        <select
                          value={selectedSubjectId}
                          onChange={e => setSelectedSubjectId(e.target.value)}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '9px',
                            border: '1px solid var(--border)',
                            background: 'var(--surface)',
                            color: 'var(--text)',
                            font: 'inherit'
                          }}
                        >
                          {subjects.map(sub => (
                            <option key={sub.id} value={sub.id}>
                              {sub.name} ({sub.lessonType || 'Другое'})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="input-group">
                        <label>Аудитория</label>
                        <input
                          type="text"
                          placeholder="Например: 302"
                          value={room}
                          onChange={e => setRoom(e.target.value)}
                        />
                      </div>
                    </>
                  ) : (
                                    <>
                  <div className="input-group">
                    <label>Окончание</label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={e => setEndTime(e.target.value)}
                      required
                    />
                  </div>

                  <div className="input-group">
                    <label>Название</label>
                    <input
                      type="text"
                      placeholder="Например: Зал или встреча"
                      value={customTitle}
                      onChange={e => setCustomTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div className="input-group" style={{ gridColumn: '1 / -1' }}>
                    <label>Заметка</label>
                    <input
                      type="text"
                      placeholder="Например: Взять форму..."
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                    />
                  </div>
                </>
                  )}
                </div>

                <button type="submit" className="add-button" style={{ width: '100%', justifyContent: 'center' }}>
                  Сохранить на {selectedDay}
                </button>
              </form>
            )}
            {allVisibleEvents.length === 0 ? (
              <div style={{ padding: '28px', textAlign: 'center', color: 'var(--muted)', fontSize: '13px' }}>
                На {selectedDay} занятий и планов пока нет. Нажмите «Добавить» сверху, чтобы запланировать событие.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isMulti ? '64px minmax(240px, 1fr) minmax(240px, 1fr)' : '64px 1fr',
                    gap: '12px',
                    minWidth: isMulti ? '560px' : 'auto'
                  }}
                >
                  {/* 1. Вертикальная шкала времени слева */}
                  <div
                    style={{
                      position: 'relative',
                      height: `${totalTimelineHeight}px`,
                      borderRight: '2px solid var(--border)'
                    }}
                  >
                    {visibleTicks.map(tick => {
                      const topPx = (tick - startMinutes) * PX_PER_MIN + TOP_PAD;
                      return (
                        <div
                          key={tick}
                          style={{
                            position: 'absolute',
                            top: `${topPx}px`,
                            right: '8px',
                            transform: 'translateY(-50%)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '11px',
                            fontWeight: 600,
                            color: 'var(--muted)'
                          }}
                        >
                          <span>{minToTime(tick)}</span>
                          <span
                            style={{
                              width: '7px',
                              height: '2px',
                              background: 'var(--accent)',
                              marginRight: '-11px'
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>

                  {/* 2. Колонка основной группы */}
                  <div style={{ position: 'relative', height: `${totalTimelineHeight}px` }}>
                    {visibleTicks.map(tick => (
                      <div
                        key={tick}
                        style={{
                          position: 'absolute',
                          top: `${(tick - startMinutes) * PX_PER_MIN}px`,
                          left: 0,
                          right: 0,
                          borderTop: '1px dashed var(--border)',
                          opacity: 0.6
                        }}
                      />
                    ))}

                    {dayItems.map(item => {
                      const itemStart = timeToMin(item.time);
                      const itemEnd = getEventEndMin(item);
                      const topPx = (itemStart - startMinutes) * PX_PER_MIN + TOP_PAD;
                      const heightPx = Math.max(64, (itemEnd - itemStart) * PX_PER_MIN - 4);
                      const linkedSubject = subjects.find(s => s.id === item.subjectId);
                      const timeInfo = getLessonTimeInfo(item.time, item.day);
                      const rangeText = item.endTime ? `${item.time} – ${item.endTime}` : timeInfo.range;
                      const isEditingThisNote = editingNoteId === item.id;


                      return (
                        <div
                          key={item.id}
                          style={{
                            position: 'absolute',
                            top: `${topPx}px`,
                            left: 0,
                            right: 0,
                            height: `${heightPx}px`,
                            padding: '10px 12px',
                            borderRadius: '11px',
                            background: item.isOneTime ? 'var(--accent-soft)' : 'var(--soft-bg)',
                            border: `1px solid ${item.isOneTime ? 'var(--accent)' : 'var(--border)'}`,
                            borderLeft: '4px solid var(--accent)',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            overflow: 'hidden'
                          }}
                        >
                                               <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                              <strong
                                style={{
                                  fontSize: '13px',
                                  lineHeight: 1.25,
                                  textAlign: 'left',
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  overflow: 'hidden'
                                }}
                              >
                                {item.title}
                              </strong>

                              <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className="mini-btn"
                                  onClick={() => {
                                    setEditingNoteId(item.id);
                                    setEditingNoteText(item.notes || '');
                                  }}
                                  title="Добавить или изменить заметку"
                                  style={{ width: '26px', height: '26px' }}
                                >
                                  <Edit2 size={12} />
                                </button>

                                <button
                                  type="button"
                                  className="mini-btn"
                                  onClick={() => handleDelete(item.id)}
                                  title="Удалить"
                                  style={{ width: '26px', height: '26px' }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>

                            {isEditingThisNote ? (
                              <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                                <input
                                  type="text"
                                  value={editingNoteText}
                                  onChange={e => setEditingNoteText(e.target.value)}
                                  placeholder="Текст заметки..."
                                  autoFocus
                                  style={{
                                    flex: 1,
                                    padding: '5px 8px',
                                    borderRadius: '7px',
                                    border: '1px solid var(--accent)',
                                    background: 'var(--surface)',
                                    color: 'var(--text)',
                                    fontSize: '12px'
                                  }}
                                />
                                <button
                                  type="button"
                                  className="add-button"
                                  style={{ padding: '4px 10px', fontSize: '11px' }}
                                  onClick={() => {
                                    setSchedule(
                                      schedule.map(ev =>
                                        ev.id === item.id
                                          ? { ...ev, notes: editingNoteText.trim() || undefined }
                                          : ev
                                      )
                                    );
                                    setEditingNoteId(null);
                                  }}
                                >
                                  Ок
                                </button>
                              </div>
                            ) : (
                              item.notes && (
                                <p
                                  style={{
                                    margin: '5px 0 0',
                                    fontSize: '12px',
                                    color: 'var(--text)',
                                    textAlign: 'left',
                                    opacity: 0.85,
                                    lineHeight: 1.35,
                                    overflow: 'hidden',
                                    display: '-webkit-box',
                                    WebkitLineClamp: 3,
                                    WebkitBoxOrient: 'vertical'
                                  }}
                                >
                                  {item.notes}
                                </p>
                              )
                            )}
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px', color: 'var(--muted)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 600, color: 'var(--accent-dark)' }}>{rangeText}</span>
                              {item.room && (
                                <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                                  <MapPin size={11} /> {item.room}
                                </span>
                              )}
                            </div>

                               {linkedSubject && (() => {
                              const hasLessonsData =
                                linkedSubject.totalLessons > 0 || linkedSubject.baseLessons !== null;

                              if (!hasLessonsData) {
                                return (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--muted)' }}>
                                    <BookOpen size={11} /> Занятие <b>—/—</b>
                                    {(linkedSubject.lessonType === 'Лабораторная' || linkedSubject.lessonType === 'Практика / Семинар') && (
                                      <> · Лаб: <b>{linkedSubject.totalLabs > 0 ? `${linkedSubject.completedLabs}/${linkedSubject.totalLabs}` : '—/—'}</b></>
                                    )}
                                  </div>
                                );
                              }

                              const nowMs = Date.now();
                              const getLessonEndMs = (ev: ScheduleItem) => {
                                if (!ev.date) return 0;
                                const [y, m, d] = ev.date.split('-').map(Number);
                                const [hh, mm] = ev.time.split(':').map(Number);
                                return new Date(y, m - 1, d, hh, mm + 85).getTime();
                              };

                              const thisEndMs = getLessonEndMs(item);
                              const isFutureLesson = thisEndMs > nowMs;

                              const upcomingOrder = isFutureLesson
                                ? schedule.filter(
                                    ev =>
                                      ev.subjectId === linkedSubject.id &&
                                      !ev.isOneTime &&
                                      getLessonEndMs(ev) > nowMs &&
                                      getLessonEndMs(ev) <= thisEndMs
                                  ).length
                                : 0;

                              const displayNum = isFutureLesson
                                ? linkedSubject.completedLessons + upcomingOrder
                                : linkedSubject.completedLessons;

                              return (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text)' }}>
                                  <BookOpen size={11} /> {isFutureLesson ? 'Будет' : 'Прошло'}{' '}
                                  <b>{displayNum}/{linkedSubject.totalLessons || '—'}</b>
                                  {(linkedSubject.lessonType === 'Лабораторная' || linkedSubject.lessonType === 'Практика / Семинар') && (
                                    <> · Лаб: <b>{linkedSubject.totalLabs > 0 ? `${linkedSubject.completedLabs}/${linkedSubject.totalLabs}` : '—/—'}</b></>
                                  )}
                                </div>
                              );
                            })()}

                          </div>
                        </div>
                      );
                    })}
                  </div>

                                    {/* 3. Колонка второй группы (в режиме мульти-расписания) */}
                  {isMulti && (
                    <div style={{ position: 'relative', height: `${totalTimelineHeight}px` }}>
                      {visibleTicks.map(tick => (
                        <div
                          key={tick}
                          style={{
                            position: 'absolute',
                            top: `${(tick - startMinutes) * PX_PER_MIN}px`,
                            left: 0,
                            right: 0,
                            borderTop: '1px dashed var(--border)',
                            opacity: 0.6
                          }}
                        />
                      ))}

                                           {secondDayItems.map(item => {
                        const itemStart = timeToMin(item.time);
                        const topPx = (itemStart - startMinutes) * PX_PER_MIN + TOP_PAD;
                        const heightPx = 85 * PX_PER_MIN - 4;
                        const timeInfo = getLessonTimeInfo(item.time, item.day);

                        return (
                          <div
                            key={item.id}
                            style={{
                              position: 'absolute',
                              top: `${topPx}px`,
                              left: 0,
                              right: 0,
                              height: `${heightPx}px`,
                              padding: '10px 12px',
                              borderRadius: '11px',
                              background: 'var(--soft-bg)',
                              border: '1px solid var(--border)',
                              borderLeft: '4px solid var(--muted)',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              overflow: 'hidden'
                            }}
                          >
                            <strong
                              style={{
                                fontSize: '13px',
                                lineHeight: 1.25,
                                textAlign: 'left',
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden'
                              }}
                            >
                              {item.title}
                            </strong>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px', color: 'var(--muted)', textAlign: 'left' }}>
                              <span style={{ fontWeight: 600, color: 'var(--text)', textAlign: 'left' }}>{timeInfo.range}</span>
                              {item.room && (
                                <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                                  <MapPin size={11} /> {item.room}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}

                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        );
      })()}
    </div>
  );
}
