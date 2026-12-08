import { useState } from 'react';
import { CheckSquare, Plus, Trash2, Pencil, Check } from 'lucide-react';
import type { Subject, Task, ScheduleItem } from '../types';
import { getTaskDeadlineInfo } from '../utils/taskDeadline';

interface Props {
  tasks: Task[];
  setTasks: React.Dispatch<React.SetStateAction<Task[]>>;
  subjects: Subject[];
  setSubjects: React.Dispatch<React.SetStateAction<Subject[]>>;
  schedule: ScheduleItem[];
}

export function TaskCard({ tasks, setTasks, subjects, setSubjects, schedule }: Props) {
  const [taskMode, setTaskMode] = useState<'subject' | 'personal'>('subject');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskSubjectId, setNewTaskSubjectId] = useState('');
  const [newTaskDate, setNewTaskDate] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);


  const toggleTask = (id: string) => {
    const target = tasks.find(t => t.id === id);
    if (!target) return;

    const nextDone = !target.done;
    setTasks(tasks.map(t => (t.id === id ? { ...t, done: nextDone } : t)));

    if (target.subjectId) {
      setSubjects(prev =>
        prev.map(sub => {
          if (sub.id !== target.subjectId) return sub;
          const delta = nextDone ? 1 : -1;
          const nextLabs = Math.max(0, sub.completedLabs + delta);
          return {
            ...sub,
            completedLabs: sub.totalLabs > 0 ? Math.min(sub.totalLabs, nextLabs) : nextLabs
          };
        })
      );
    }
  };

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;

    if (taskMode === 'subject') {
      const chosenSub = subjects.find(s => s.id === newTaskSubjectId) || subjects[0];
      if (!chosenSub) return;

      setTasks([
        ...tasks,
        {
          id: Date.now().toString(),
          title: newTaskTitle.trim(),
          subject: `${chosenSub.name} (${chosenSub.lessonType || 'Занятие'})`,
          subjectId: chosenSub.id,
          done: false
        }
      ]);
    } else {
      setTasks([
        ...tasks,
        {
          id: Date.now().toString(),
          title: newTaskTitle.trim(),
          subject: 'Личный план',
          dueDate: newTaskDate || undefined,
          done: false
        }
      ]);
    }

    setNewTaskTitle('');
    setNewTaskDate('');
  };

    const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const startEditTask = (task: Task, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingTaskId(task.id);
    setEditTitle(task.title);
  };

  const saveEditTask = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!editTitle.trim()) return;
    setTasks(tasks.map(t => (t.id === id ? { ...t, title: editTitle.trim() } : t)));
    setEditingTaskId(null);
  };


  const deleteTask = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setTasks(tasks.filter(t => t.id !== id));
  };

  return (
    <section className="panel tasks-panel">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          marginBottom: isFormOpen ? '16px' : '0'
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '18px' }}>Личные планы и дедлайны</h2>
          <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--muted)' }}>
            {tasks.length > 0 ? `Активных задач: ${tasks.length}` : 'Список задач пуст'}
          </p>
        </div>

        <button
          type="button"
          className="add-button"
          onClick={() => setIsFormOpen(!isFormOpen)}
          style={{ padding: '8px 14px', fontSize: '13px', whiteSpace: 'nowrap' }}
        >
          {isFormOpen ? 'Скрыть' : '+ Добавить'}
        </button>
      </div>

      {isFormOpen && (
        <div
          style={{
            background: 'var(--soft-bg)',
            padding: '14px',
            borderRadius: '12px',
            border: '1px solid var(--border)',
            marginBottom: '18px'
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              gap: '6px',
              background: 'var(--surface)',
              padding: '4px',
              borderRadius: '9px',
              marginBottom: '12px'
            }}
          >
            <button
              type="button"
              onClick={() => setTaskMode('subject')}
              style={{
                border: 0,
                padding: '6px 12px',
                borderRadius: '7px',
                fontSize: '12px',
                background: taskMode === 'subject' ? 'var(--accent-soft)' : 'transparent',
                color: taskMode === 'subject' ? 'var(--accent-dark)' : 'var(--text)',
                fontWeight: taskMode === 'subject' ? 600 : 400
              }}
            >
              По предмету
            </button>
            <button
              type="button"
              onClick={() => setTaskMode('personal')}
              style={{
                border: 0,
                padding: '6px 12px',
                borderRadius: '7px',
                fontSize: '12px',
                background: taskMode === 'personal' ? 'var(--accent-soft)' : 'transparent',
                color: taskMode === 'personal' ? 'var(--accent-dark)' : 'var(--text)',
                fontWeight: taskMode === 'personal' ? 600 : 400
              }}
            >
              Личный план
            </button>
          </div>

          <form
            onSubmit={e => {
              addTask(e);
              setIsFormOpen(false);
            }}
            style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}
          >
            <input
              type="text"
              placeholder={taskMode === 'subject' ? 'Например: Сдать лабу №6' : 'Например: Дописать реферат'}
              value={newTaskTitle}
              onChange={e => setNewTaskTitle(e.target.value)}
              style={{
                flex: 2,
                minWidth: '200px',
                padding: '10px 12px',
                borderRadius: '9px',
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text)'
              }}
            />

            {taskMode === 'subject' ? (
              <select
                value={newTaskSubjectId || subjects[0]?.id || ''}
                onChange={e => setNewTaskSubjectId(e.target.value)}
                style={{
                  flex: 1.5,
                  minWidth: '180px',
                  padding: '10px 12px',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--text)',
                  font: 'inherit'
                }}
              >
                {subjects.length === 0 && <option value="">Сначала загрузи предметы</option>}
                {subjects.map(sub => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.lessonType || 'Занятие'})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="date"
                value={newTaskDate}
                onChange={e => setNewTaskDate(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: '150px',
                  padding: '10px 12px',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--text)',
                  font: 'inherit'
                }}
              />
            )}

            <button type="submit" className="add-button">
              <Plus size={17} />
              Добавить
            </button>
          </form>
        </div>
      )}

      <div className="tasks-list">
        {tasks.map(task => {
          const deadlineInfo = getTaskDeadlineInfo(task, schedule);
          return (
            <div
              className="task-row"
              key={task.id}
              onClick={() => {
                if (editingTaskId !== task.id) toggleTask(task.id);
              }}
              style={{ cursor: 'pointer', opacity: task.done ? 0.5 : 1 }}
            >
              <div className="task-icon">
                <CheckSquare size={19} />
              </div>

              <div className="task-info">
                {editingTaskId === task.id ? (
                  <input
                    type="text"
                    value={editTitle}
                    onClick={e => e.stopPropagation()}
                    onChange={e => setEditTitle(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '6px 8px',
                      borderRadius: '7px',
                      border: '1px solid var(--accent)',
                      background: 'var(--surface)',
                      color: 'var(--text)',
                      font: 'inherit'
                    }}
                  />
                ) : (
                  <strong style={{ textDecoration: task.done ? 'line-through' : 'none' }}>
                    {task.title}
                  </strong>
                )}
                <small>{task.subject}</small>
              </div>

              <span className={`deadline ${deadlineInfo.isUrgent ? 'urgent' : 'normal'}`}>
                {deadlineInfo.text}
              </span>

              {editingTaskId === task.id ? (
                <button
                  type="button"
                  className="mini-btn"
                  onClick={e => saveEditTask(task.id, e)}
                  title="Сохранить"
                  style={{ background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' }}
                >
                  <Check size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  className="mini-btn"
                  onClick={e => startEditTask(task, e)}
                  title="Редактировать задачу"
                >
                  <Pencil size={14} />
                </button>
              )}

              <button
                type="button"
                className="mini-btn"
                onClick={e => deleteTask(task.id, e)}
                title="Удалить задачу"
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
