
export type LessonType =
  | 'Лекция'
  | 'Лабораторная'
  | 'Практика / Семинар'
  | 'Кураторский час'
  | 'Конференция'
  | 'Другое';


export interface Subject {
  id: string;
  name: string;
  lessonType?: LessonType;
  totalLessons: number;
  completedLessons: number;
  totalLabs: number;
  completedLabs: number;
  completedLabItems?: number[];
  baseLessons?: number;
  baseUpdatedAt?: string;
}



export interface Task {
  id: string;
  title: string;
  subject: string;
  subjectId?: string;    // Если привязано к предмету — дедлайн считается по расписанию
  dueDate?: string;      // Если личный план — точная дата YYYY-MM-DD
  done: boolean;
}


export interface UserProfile {
  id?: string;
  name: string;
  email: string;
  group: string;
  faculty?: string;
  secondGroup?: string;     // Вторая группа/подгруппа для мульти-расписания
  isMultiSchedule?: boolean; // Включён ли режим разделения экрана на 2 группы
  role?: 'ADMIN' | 'STUDENT';
}


export type DayOfWeek = 'Пн' | 'Вт' | 'Ср' | 'Чт' | 'Пт' | 'Сб' | 'Вс';

export interface ScheduleItem {
  id: string;
  day: DayOfWeek;
  time: string;
  endTime?: string;   // Время окончания (для личных планов)
  title: string;
  room?: string;
  notes?: string;     // Заметки к событию
  subjectId?: string;
  isOneTime?: boolean;
  date?: string;
  weekKey?: string;
}
