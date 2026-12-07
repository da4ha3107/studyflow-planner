import { useState, useEffect } from 'react';
import { Sun, Moon, LogOut, Check, Columns2, Settings } from 'lucide-react';
import type { UserProfile } from '../types';
import { PALETTES, type ActiveTab } from './Sidebar';
import { API_URL } from '../utils/api';

interface Props {
  activeTab: ActiveTab;
  palette: string;
  setPalette: (palette: string) => void;
  mode: string;
  setMode: (mode: string) => void;
  user: UserProfile;
  onUpdateUser: (updated: UserProfile) => void;
  onLogout: () => void;
}

const TAB_TITLES: Record<ActiveTab, string> = {
  dashboard: 'Главная',
  subjects: 'Предметы и лабы',
  schedule: 'Расписание',
  tasks: 'Мои задачи'
};

const VSU_FACULTIES_LIST = [
  { id: 'fmiit', name: 'ФМиИТ' },
  { id: 'ped', name: 'ПФ' },
  { id: 'jur', name: 'ЮФ' },
  { id: 'gum', name: 'ФГЗиК' },
  { id: 'spip', name: 'ФСПиП' },
  { id: 'hbgf', name: 'ФХБиГН' },
  { id: 'fkis', name: 'ФФКиС' },
  { id: 'hgf', name: 'ХГФ' }
];

export function Header({
  activeTab,
  palette,
  setPalette,
  mode,
  setMode,
  user,
  onUpdateUser,
  onLogout
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [allGroupKeys, setAllGroupKeys] = useState<string[]>([]);
  const [loadingFaculty, setLoadingFaculty] = useState(false);
  const currentPalette = PALETTES.find(item => item.id === palette) || PALETTES[0];

  // Загружаем список доступных групп из последней недели в базе
    useEffect(() => {
    if (!menuOpen) return;
    const currentFaculty = user.faculty || 'fmiit';

    const loadFacultyGroups = async () => {
      setLoadingFaculty(true);
      try {
        let weeksData = await fetch(`${API_URL}/vsu-groups?faculty=${currentFaculty}`).then(r => (r.ok ? r.json() : {}));
        let keys = Object.keys(weeksData).sort();

        // Если для этого факультета ещё нет расписания в базе — просим сервер скачать с vsu.by
        if (keys.length === 0) {
          await fetch(`${API_URL}/vsu-sync-now`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ faculty: currentFaculty })
          });
          weeksData = await fetch(`${API_URL}/vsu-groups?faculty=${currentFaculty}`).then(r => (r.ok ? r.json() : {}));
          keys = Object.keys(weeksData).sort();
        }

        if (keys.length > 0) {
          const latestWeek = (weeksData as Record<string, { groups?: Record<string, unknown> }>)[keys[keys.length - 1]];
          setAllGroupKeys(Object.keys(latestWeek?.groups || {}).sort());
        } else {
          setAllGroupKeys([]);
        }
      } catch {
        setAllGroupKeys([]);
      } finally {
        setLoadingFaculty(false);
      }
    };

    loadFacultyGroups();
  }, [menuOpen, user.faculty]);


  const getBaseGroupName = (fullCode: string) => fullCode.replace(/[_-]\d+$/, '').trim();
  const baseGroups = Array.from(new Set(allGroupKeys.map(getBaseGroupName)));

  const activeBase = user.group ? getBaseGroupName(user.group) : '';
  const subgroupsForMain = activeBase
    ? allGroupKeys.filter(k => getBaseGroupName(k) === activeBase)
    : [];

  return (
    <header className="topbar" style={{ position: 'relative' }}>
      <div>
        <span className="breadcrumb">Мой кабинет / {TAB_TITLES[activeTab]}</span>
      </div>

      <div className="top-actions">
        <span className="theme-name">{currentPalette.name}</span>

        <button
          type="button"
          className="icon-button"
          onClick={() => setMode(mode === 'light' ? 'dark' : 'light')}
          title="Сменить тему"
        >
          {mode === 'light' ? <Moon size={19} /> : <Sun size={19} />}
        </button>

        <button
          type="button"
          className="avatar"
          onClick={() => setMenuOpen(!menuOpen)}
          style={{ border: 'none', cursor: 'pointer' }}
          title="Настройки профиля"
        >
          {user.name?.[0]?.toUpperCase() || 'С'}
        </button>
      </div>
      {menuOpen && (
        <div className="profile-popover" style={{ width: '300px', maxHeight: '85vh', overflowY: 'auto' }}>
          <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: '12px', marginBottom: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '15px' }}>{user.name}</strong>
              <span className="subject-badge" style={{ fontSize: '10px' }}>
                {user.role === 'ADMIN' ? 'Администратор' : 'Студент'}
              </span>
            </div>
            <small style={{ color: 'var(--muted)', display: 'block', marginTop: '2px' }}>
              {user.email}
            </small>
          </div>

          {/* Настройки факультета, группы и мульти-расписания */}
          <div style={{ marginBottom: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Settings size={13} /> НАСТРОЙКИ РАСПИСАНИЯ
            </span>

            <div className="input-group">
              <label style={{ fontSize: '11px' }}>Факультет</label>
                            <select
                value={user.faculty || 'fmiit'}
                onChange={e =>
                  onUpdateUser({
                    ...user,
                    faculty: e.target.value,
                    group: '',
                    secondGroup: '',
                    isMultiSchedule: false
                  })
                }
                style={{
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--soft-bg)',
                  color: 'var(--text)',
                  fontSize: '12px'
                }}
              >
                {VSU_FACULTIES_LIST.map(f => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              {loadingFaculty && (
                <small style={{ color: 'var(--accent-dark)', fontSize: '11px' }}>
                  Загружаем группы факультета с vsu.by...
                </small>
              )}
            </div>

            <div className="input-group">
              <label style={{ fontSize: '11px' }}>Основная группа</label>
              <select
                value={activeBase}
                onChange={e => {
                  const chosenBase = e.target.value;
                  if (!chosenBase) {
                    onUpdateUser({ ...user, group: '', isMultiSchedule: false });
                    return;
                  }
                  const subs = allGroupKeys.filter(k => getBaseGroupName(k) === chosenBase);
                  onUpdateUser({ ...user, group: subs[0] || chosenBase });
                }}
                style={{
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--soft-bg)',
                  color: 'var(--text)',
                  fontSize: '12px'
                }}
              >
                <option value="">Без группы (личный планер)</option>
                {baseGroups.map(base => (
                  <option key={base} value={base}>
                    Группа {base}
                  </option>
                ))}
              </select>
            </div>

            {subgroupsForMain.length > 1 && (
              <div style={{ display: 'flex', gap: '6px' }}>
                {subgroupsForMain.map((subCode, idx) => {
                  const isSelected = user.group === subCode;
                  const match = subCode.match(/[_-](\d+)$/);
                  const label = match ? `${match[1]} подгруппа` : `${idx + 1} подгруппа`;
                  return (
                    <button
                      key={subCode}
                      type="button"
                      onClick={() => onUpdateUser({ ...user, group: subCode })}
                      style={{
                        flex: 1,
                        padding: '6px 8px',
                        borderRadius: '8px',
                        border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border)'}`,
                        background: isSelected ? 'var(--accent)' : 'var(--soft-bg)',
                        color: isSelected ? '#fff' : 'var(--text)',
                        fontSize: '11px',
                        fontWeight: 600
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Переключатель мульти-расписания (2 группы рядом) */}
            {allGroupKeys.length > 1 && (
              <div
                style={{
                  padding: '10px',
                  borderRadius: '9px',
                  background: 'var(--soft-bg)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Columns2 size={14} /> Мульти-расписание (2 группы)
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(user.isMultiSchedule)}
                    onChange={e =>
                      onUpdateUser({
                        ...user,
                        isMultiSchedule: e.target.checked,
                        secondGroup: e.target.checked ? (user.secondGroup || '') : ''
                      })
                    }
                    style={{ accentColor: 'var(--accent)', width: '16px', height: '16px' }}
                  />
                </label>

                {user.isMultiSchedule && (
                  <select
                    value={user.secondGroup || ''}
                    onChange={e => onUpdateUser({ ...user, secondGroup: e.target.value })}
                    style={{
                      padding: '7px 9px',
                      borderRadius: '7px',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--text)',
                      fontSize: '12px'
                    }}
                  >
                    <option value="">— Выберите вторую группу —</option>
                    {allGroupKeys
                      .filter(code => code !== user.group)
                      .map(code => (
                        <option key={code} value={code}>
                          Группа {code}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            )}
          </div>

          <div style={{ marginBottom: '14px' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: '8px' }}>
              ЦВЕТОВАЯ ПАЛИТРА
            </span>
            <div className="palette-list">
              {PALETTES.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={`palette-button ${palette === item.id ? 'selected' : ''}`}
                  onClick={() => setPalette(item.id)}
                >
                  <span className="palette-dot" style={{ background: item.color }} />
                  <span>{item.name}</span>
                  {palette === item.id && <Check size={13} style={{ marginLeft: 'auto' }} />}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onLogout();
            }}
            style={{
              width: '100%',
              padding: '10px',
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: 'var(--soft-bg)',
              color: '#DC2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: 600
            }}
          >
            <LogOut size={16} />
            Выйти из аккаунта
          </button>
        </div>
      )}
    </header>
  );
}
