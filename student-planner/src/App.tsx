import { useEffect, useState, useRef } from 'react';
import './App.css';
import type { Subject, UserProfile, Task, ScheduleItem } from './types';
import { Sidebar, type ActiveTab } from './components/Sidebar';
import { Header } from './components/Header';
import { TaskCard } from './components/TaskCard';
import { Auth } from './pages/Auth';
import { Dashboard } from './pages/Dashboard';
import { Subjects } from './pages/Subjects';
import { Schedule } from './pages/Schedule';
import { API_URL, getAuthHeaders } from './utils/api';


function App() {
  const [palette, setPalette] = useState(() => localStorage.getItem('palette') || 'lavender');
  const [mode, setMode] = useState(() => localStorage.getItem('mode') || 'light');
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');

  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('studyflow_user');
    return saved ? JSON.parse(saved) : null;
  });

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    document.documentElement.dataset.mode = mode;
    localStorage.setItem('palette', palette);
    localStorage.setItem('mode', mode);
  }, [palette, mode]);

    const hasLoadedFromServer = useRef(false);

  // 1. Мгновенно подгружаем локальный кэш + ждём пробуждения сервера Render
  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem('studyflow_token');
    if (!token) return;

    hasLoadedFromServer.current = false;

    // Сразу показываем сохранённую копию из браузера, пока сервер просыпается
    const cacheKey = `studyflow_cache_${user.email}`;
    const cachedRaw = localStorage.getItem(cacheKey);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw);
        if (parsed.subjects) setSubjects(parsed.subjects);
        if (parsed.schedule) setSchedule(parsed.schedule);
        if (parsed.tasks) setTasks(parsed.tasks);
      } catch {}
    }

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout>;

    const fetchServerData = async () => {
      try {
        const res = await fetch(`${API_URL}/data`, { headers: getAuthHeaders() });
        if (!res.ok) throw new Error('Server sleeping');

        const data = await res.json();
        if (cancelled) return;

        if (data) {
          // Если в облаке пусто, а в локальном кэше есть данные (например, после сброса БД) — не затираем их пустотой!
          const serverHasData =
            (data.subjects && data.subjects.length > 0) ||
            (data.tasks && data.tasks.length > 0) ||
            (data.schedule && data.schedule.length > 0);

          if (serverHasData || !cachedRaw) {
            setSubjects(data.subjects || []);
            setSchedule(data.schedule || []);
            setTasks(data.tasks || []);
          }

          if (data.user) {
            const mergedUser = {
              ...data.user,
              faculty: data.user.faculty || user.faculty,
              secondGroup: data.user.secondGroup || user.secondGroup,
              isMultiSchedule: data.user.isMultiSchedule ?? user.isMultiSchedule
            };
            setUser(mergedUser);
            localStorage.setItem('studyflow_user', JSON.stringify(mergedUser));
          }
        }

        // Разрешаем сохранение только ПОСЛЕ успешного ответа сервера
        setTimeout(() => {
          if (!cancelled) hasLoadedFromServer.current = true;
        }, 400);
      } catch {
        // Сервер на Render ещё просыпается — пробуем снова через 5 секунд
        if (!cancelled) {
          retryTimer = setTimeout(fetchServerData, 5000);
        }
      }
    };

    fetchServerData();
    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
    };
  }, [user?.email]);

  // 2. Сохранение в PostgreSQL и локальный кэш (только после успешной загрузки и при реальных изменениях)
  useEffect(() => {
    if (!user || !hasLoadedFromServer.current) return;
    const token = localStorage.getItem('studyflow_token');
    if (!token) return;

    // Обновляем локальный кэш браузера
    const cacheKey = `studyflow_cache_${user.email}`;
    localStorage.setItem(cacheKey, JSON.stringify({ subjects, schedule, tasks }));

    const timeout = setTimeout(() => {
      fetch(`${API_URL}/sync`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          group: user.group,
          subjects,
          schedule,
          tasks
        })
      }).catch(() => console.error('Не удалось сохранить данные в БД'));
    }, 600);

    return () => clearTimeout(timeout);
  }, [subjects, schedule, tasks, user?.group]);


       // 3. Динамический пересчёт пройденных пар строго от ручной точки отсчёта
  useEffect(() => {
    if (!user?.group || subjects.length === 0) return;

    const recalculateFromArchive = async () => {
      try {
        const faculty = user.faculty || 'fmiit';
        const res = await fetch(`${API_URL}/vsu-groups?faculty=${faculty}`);
        if (!res.ok) return;

        const weeksData: Record<string, { label: string; groups: Record<string, ScheduleItem[]> }> = await res.json();
        const nowMs = Date.now();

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

        // Собираем уникальные пары группы по ключу (дата + время), чтобы исключить дубли
        const uniqueLessonsMap = new Map<string, ScheduleItem>();
        Object.values(weeksData).forEach(week => {
          const lessons = week.groups?.[user.group] || [];
          lessons.forEach(l => {
            if (l.date && !l.isOneTime) {
              uniqueLessonsMap.set(`${l.date}_${l.time}`, l);
            }
          });
        });
        const allGroupLessons = Array.from(uniqueLessonsMap.values());

        setSubjects(prevSubjects => {
          let hasChanges = false;

          const nextSubjects = prevSubjects.map(sub => {
            // Если пользователь не задал общее число пар — не трогаем предмет
            if (sub.totalLessons <= 0 && sub.baseLessons == null) return sub;

            // Если точка отсчёта ещё не зафиксирована — просто запоминаем текущее число как точку старта и выходим!
            if (!sub.baseUpdatedAt || sub.baseLessons == null) {
              hasChanges = true;
              return {
                ...sub,
                baseLessons: sub.completedLessons,
                baseUpdatedAt: new Date().toISOString()
              };
            }

            const baseCount = sub.baseLessons;
            const baseTime = new Date(sub.baseUpdatedAt).getTime();

            let passedAfterBase = 0;
            allGroupLessons.forEach(lesson => {
              if (!lesson.date) return;

              const lessonType = detectType(lesson.title);
              const cleanName = lesson.title.replace(/\s*\((Лек|Лаб|ПЗ|Лек \(off\))\)\s*$/i, '').trim();

              if (
                cleanName.toLowerCase() !== sub.name.toLowerCase() ||
                lessonType !== (sub.lessonType || 'Другое')
              ) {
                return;
              }

              const [y, m, d] = lesson.date.split('-').map(Number);
              const [hh, mm] = lesson.time.split(':').map(Number);
              if (!y || !m || !d || isNaN(hh) || isNaN(mm)) return;

              const lessonEndMs = new Date(y, m - 1, d, hh, mm + 85).getTime();

              // Считаем ТОЛЬКО те пары, которые закончились ПОСЛЕ момента ручного ввода и ДО текущей минуты
              if (lessonEndMs > baseTime && lessonEndMs <= nowMs) {
                passedAfterBase++;
              }
            });

            const computedCompleted =
              sub.totalLessons > 0
                ? Math.min(sub.totalLessons, baseCount + passedAfterBase)
                : baseCount + passedAfterBase;

            if (computedCompleted !== sub.completedLessons) {
              hasChanges = true;
              return { ...sub, completedLessons: computedCompleted };
            }
            return sub;
          });

          return hasChanges ? nextSubjects : prevSubjects;
        });
      } catch {
        // Игнорируем ошибку сети
      }
    };

    recalculateFromArchive();
    const timer = setInterval(recalculateFromArchive, 60000);
    return () => clearInterval(timer);
  }, [user?.group, user?.faculty]);



  const handleLogin = (profile: UserProfile) => {
    setUser(profile);
    localStorage.setItem('studyflow_user', JSON.stringify(profile));
  };

  const handleLogout = () => {
    setUser(null);
    setSubjects([]);
    setSchedule([]);
    setTasks([]);
    localStorage.removeItem('studyflow_user');
    localStorage.removeItem('studyflow_token');
  };

  if (!user) {
    return <Auth onLogin={handleLogin} />;
  }

  return (
    <div className="app">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        palette={palette}
        setPalette={setPalette}
        mode={mode}
        setMode={setMode}
        user={user}
        onLogout={handleLogout}
      />

      <main className="main">
        <Header
          activeTab={activeTab}
          palette={palette}
          setPalette={setPalette}
          mode={mode}
          setMode={setMode}
          user={user}
          onLogout={handleLogout}

          onUpdateUser={updated => {
  setUser(updated);
  localStorage.setItem('studyflow_user', JSON.stringify(updated));
}}
        />
        
        <div className="content">
          {activeTab === 'dashboard' && (
            <Dashboard
              user={user}
              subjects={subjects}
              tasks={tasks}
              schedule={schedule}
              setActiveTab={setActiveTab}
            />
          )}

          {activeTab === 'subjects' && (
            <Subjects subjects={subjects} setSubjects={setSubjects} />
          )}

          {(activeTab === 'tasks' || activeTab === 'dashboard') && (
            <TaskCard
              tasks={tasks}
              setTasks={setTasks}
              subjects={subjects}
              setSubjects={setSubjects}
              schedule={schedule}
            />
          )}

          {activeTab === 'schedule' && (
            <Schedule
              subjects={subjects}
              setSubjects={setSubjects}
              schedule={schedule}
              setSchedule={setSchedule}
              user={user}
              setUser={setUser}
            />
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
