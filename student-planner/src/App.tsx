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
  const isInitialLoad = useRef(true);

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    document.documentElement.dataset.mode = mode;
    localStorage.setItem('palette', palette);
    localStorage.setItem('mode', mode);
  }, [palette, mode]);

  // 1. Загрузка всех данных пользователя из PostgreSQL при входе
  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem('studyflow_token');
    if (!token) return;

    isInitialLoad.current = true;
    fetch(`${API_URL}/data`, { headers: getAuthHeaders() })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data) {
          setSubjects(data.subjects || []);
          setSchedule(data.schedule || []);
          setTasks(data.tasks || []);
          if (data.user) {
            setUser(data.user);
            localStorage.setItem('studyflow_user', JSON.stringify(data.user));
          }
        }
      })
      .catch(() => console.error('Ошибка связи с сервером'))
      .finally(() => {
        setTimeout(() => {
          isInitialLoad.current = false;
        }, 300);
      });
  }, [user?.email]);

  // 2. Автоматическое сохранение изменений в PostgreSQL
  useEffect(() => {
    if (!user || isInitialLoad.current) return;
    const token = localStorage.getItem('studyflow_token');
    if (!token) return;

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
    }, 500);

    return () => clearTimeout(timeout);
  }, [subjects, schedule, tasks, user?.group]);

  // 3. Автоматический учёт пройденных пар по таймеру
     // 3. Динамический пересчёт пройденных пар по всему архиву недель из БД
  useEffect(() => {
    if (!user?.group || subjects.length === 0) return;

    const recalculateFromArchive = async () => {
      try {
        const faculty = user.faculty || 'fmiit';
        const res = await fetch(`${API_URL}/vsu-groups?faculty=${faculty}`);
        if (!res.ok) return;

        const weeksData: Record<string, { label: string; groups: Record<string, ScheduleItem[]> }> = await res.json();
        const now = new Date();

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

        const allGroupLessons: ScheduleItem[] = [];
        Object.values(weeksData).forEach(week => {
          const lessons = week.groups?.[user.group] || [];
          allGroupLessons.push(...lessons);
        });

        setSubjects(prevSubjects => {
          let hasChanges = false;
                   const nextSubjects = prevSubjects.map(sub => {
            if (sub.totalLessons === 0 && sub.baseLessons === null) return sub;
            
            const baseCount = sub.baseLessons ?? sub.completedLessons;
            const baseTime = sub.baseUpdatedAt ? new Date(sub.baseUpdatedAt).getTime() : 0;
    

            let passedAfterBase = 0;
            allGroupLessons.forEach(lesson => {
              if (!lesson.date || lesson.isOneTime) return;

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

              if (lessonEndMs > baseTime && lessonEndMs <= now.getTime()) {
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
  }, [user?.group, user?.faculty, schedule]);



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
