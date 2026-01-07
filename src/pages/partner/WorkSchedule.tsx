import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  Plus,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  MoreVertical,
  Copy,
  Trash2,
  X,
  Clock,
  User,
  Briefcase,
  Search,
  CopyPlus,
  ZoomIn,
  ZoomOut
} from 'lucide-react';

interface WorkScheduleProps {
  partnerId: string;
}

interface DayColumn {
  date: string;
  weekday: number;
  weekIndex: number;
  isWeekend: boolean;
  dayOfMonth: number;
  monthName: string;
}

interface Branch {
  id: string;
  name: string;
}

interface BranchSettings {
  id: string;
  branch_id: string;
  min_staff_per_day: number;
  display_order: number;
}

interface Position {
  id: string;
  name: string;
  is_visible: boolean;
}

interface Employee {
  id: string;
  first_name: string;
  last_name: string | null;
  position_id: string | null;
  branch_id: string | null;
  current_status: 'working' | 'on_vacation' | 'pending_dismissal' | 'fired';
  dismissal_date: string | null;
  is_active: boolean;
  photo_url: string | null;
  position?: Position;
}

interface Shift {
  id: string;
  partner_id: string;
  branch_id: string;
  staff_member_id: string;
  position_id: string;
  date: string;
  start_time: string;
  end_time: string;
  total_minutes: number;
}

interface ShiftConflict {
  branchName: string;
  startTime: string;
  endTime: string;
  freeFrom: string;
}

type ViewMode = 'week' | 'month';

function buildDaysRange(mode: ViewMode, anchorDate: Date): DayColumn[] {
  const days: DayColumn[] = [];
  const monthNames = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

  if (mode === 'week') {
    const d = new Date(anchorDate);
    d.setHours(0, 0, 0, 0);
    const day = d.getDay();
    const diff = day === 0 ? 1 : -(day - 1);
    const monday = new Date(d);
    monday.setDate(d.getDate() + diff);

    for (let i = 0; i < 7; i++) {
      const current = new Date(monday);
      current.setDate(monday.getDate() + i);
      const year = current.getFullYear();
      const month = String(current.getMonth() + 1).padStart(2, '0');
      const date = String(current.getDate()).padStart(2, '0');
      days.push({
        date: `${year}-${month}-${date}`,
        weekday: current.getDay(),
        weekIndex: 0,
        isWeekend: current.getDay() === 0 || current.getDay() === 6,
        dayOfMonth: current.getDate(),
        monthName: monthNames[current.getMonth()]
      });
    }
  } else {
    const year = anchorDate.getFullYear();
    const month = anchorDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    let weekIndex = 0;
    const current = new Date(firstDay);

    while (current <= lastDay) {
      const weekday = current.getDay();
      if (weekday === 1 && current.getDate() > 1) {
        weekIndex++;
      }

      const year = current.getFullYear();
      const month = String(current.getMonth() + 1).padStart(2, '0');
      const date = String(current.getDate()).padStart(2, '0');

      days.push({
        date: `${year}-${month}-${date}`,
        weekday,
        weekIndex,
        isWeekend: weekday === 0 || weekday === 6,
        dayOfMonth: current.getDate(),
        monthName: monthNames[current.getMonth()]
      });

      current.setDate(current.getDate() + 1);
    }
  }

  return days;
}

function getWeekdayShort(weekday: number): string {
  const names = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  return names[weekday];
}

function formatPeriodLabel(mode: ViewMode, anchorDate: Date): string {
  if (mode === 'week') {
    const days = buildDaysRange('week', anchorDate);
    const first = days[0];
    const last = days[days.length - 1];
    const formatDate = (dateStr: string) => {
      const [year, month, day] = dateStr.split('-').map(Number);
      return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}`;
    };
    const [year] = last.date.split('-').map(Number);
    return `${formatDate(first.date)}-${formatDate(last.date)}.${year}`;
  } else {
    const monthNames = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
      'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    return `${monthNames[anchorDate.getMonth()]} ${anchorDate.getFullYear()}`;
  }
}

function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function formatMinutesToHours(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0 && mins === 0) return '0ч';
  if (mins === 0) return `${hours}ч`;
  return `${hours}ч ${mins}м`;
}

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

function getWeekEnd(date: Date): Date {
  const start = getWeekStart(date);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return end;
}

function isSameWeek(date1: Date, date2: Date): boolean {
  const week1Start = getWeekStart(date1);
  const week2Start = getWeekStart(date2);
  return week1Start.getTime() === week2Start.getTime();
}

export default function WorkSchedule({ partnerId }: WorkScheduleProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [showCalendar, setShowCalendar] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchSettings, setBranchSettings] = useState<BranchSettings[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [collapsedBranches, setCollapsedBranches] = useState<Set<string>>(new Set());
  const [branchMenuOpen, setBranchMenuOpen] = useState<string | null>(null);
  const [showConfirmClear, setShowConfirmClear] = useState<string | null>(null);
  const [draggedBranchId, setDraggedBranchId] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [activeCellPopup, setActiveCellPopup] = useState<{
    employeeId: string;
    branchId: string;
    positionId: string;
    date: string;
    shift?: Shift;
    rect: DOMRect;
  } | null>(null);
  const [employeeSelector, setEmployeeSelector] = useState<{
    branchId: string;
    callback: (employeeId: string, positionId: string) => void;
  } | null>(null);
  const [branchEmployees, setBranchEmployees] = useState<Record<string, { employeeId: string; positionId: string }[]>>({});
  const [currentPeriodId, setCurrentPeriodId] = useState<string | null>(null);
  const branchScrollRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const calendarButtonRef = useRef<HTMLButtonElement>(null);

  const daysRange = useMemo(() => buildDaysRange(viewMode, anchorDate), [viewMode, anchorDate]);

  const dateRangeStart = daysRange[0]?.date;
  const dateRangeEnd = daysRange[daysRange.length - 1]?.date;

  useEffect(() => {
    loadInitialData();
  }, [partnerId]);

  useEffect(() => {
    if (dateRangeStart && dateRangeEnd) {
      ensurePeriodExists();
      loadShifts();
    }
  }, [partnerId, dateRangeStart, dateRangeEnd, viewMode]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (branchMenuOpen) {
        const target = event.target as HTMLElement;
        if (!target.closest('.branch-menu-button') && !target.closest('.branch-menu-dropdown')) {
          setBranchMenuOpen(null);
        }
      }
    };

    if (branchMenuOpen) {
      setTimeout(() => {
        document.addEventListener('mousedown', handleClickOutside);
      }, 100);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [branchMenuOpen]);

  const ensurePeriodExists = async () => {
    if (!dateRangeStart || !dateRangeEnd) return;

    try {
      const { data: existingPeriod } = await supabase
        .from('schedule_periods')
        .select('id')
        .eq('partner_id', partnerId)
        .eq('type', viewMode)
        .eq('date_start', dateRangeStart)
        .eq('date_end', dateRangeEnd)
        .maybeSingle();

      if (existingPeriod) {
        setCurrentPeriodId(existingPeriod.id);
        return;
      }

      const periodName = formatPeriodLabel(viewMode, anchorDate);
      const { data: newPeriod, error } = await supabase
        .from('schedule_periods')
        .insert({
          partner_id: partnerId,
          type: viewMode,
          date_start: dateRangeStart,
          date_end: dateRangeEnd,
          name: periodName
        })
        .select('id')
        .single();

      if (error) throw error;
      if (newPeriod) {
        setCurrentPeriodId(newPeriod.id);
      }
    } catch (error) {
      console.error('Error ensuring period exists:', error);
    }
  };

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [branchesRes, settingsRes, positionsRes, employeesRes] = await Promise.all([
        supabase
          .from('branches')
          .select('id, name')
          .eq('partner_id', partnerId)
          .eq('status', 'active')
          .order('name'),
        supabase
          .from('branch_schedule_settings')
          .select('*')
          .eq('partner_id', partnerId),
        supabase
          .from('positions')
          .select('id, name, is_visible')
          .eq('partner_id', partnerId)
          .eq('is_visible', true)
          .order('name'),
        supabase
          .from('employees')
          .select('id, first_name, last_name, position_id, branch_id, current_status, dismissal_date, is_active, photo_url, position:positions(id, name, is_visible)')
          .eq('partner_id', partnerId)
          .eq('is_active', true)
          .in('current_status', ['working', 'on_vacation', 'pending_dismissal'])
          .order('first_name')
      ]);

      if (branchesRes.data) setBranches(branchesRes.data);
      if (settingsRes.data) setBranchSettings(settingsRes.data);
      if (positionsRes.data) setPositions(positionsRes.data);
      if (employeesRes.data) setEmployees(employeesRes.data as Employee[]);
    } catch (error) {
      console.error('Error loading initial data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadShifts = async () => {
    if (!dateRangeStart || !dateRangeEnd) return;

    try {
      const { data, error } = await supabase
        .from('schedule_shifts')
        .select('id, partner_id, branch_id, staff_member_id, position_id, date, start_time, end_time, total_minutes')
        .eq('partner_id', partnerId)
        .gte('date', dateRangeStart)
        .lte('date', dateRangeEnd);

      if (error) throw error;
      setShifts(data || []);

      const empByBranch: Record<string, { employeeId: string; positionId: string }[]> = {};
      (data || []).forEach(shift => {
        if (!empByBranch[shift.branch_id]) {
          empByBranch[shift.branch_id] = [];
        }
        const exists = empByBranch[shift.branch_id].some(e => e.employeeId === shift.staff_member_id);
        if (!exists) {
          empByBranch[shift.branch_id].push({
            employeeId: shift.staff_member_id,
            positionId: shift.position_id
          });
        }
      });
      setBranchEmployees(empByBranch);
    } catch (error) {
      console.error('Error loading shifts:', error);
    }
  };

  const navigatePeriod = (direction: 'prev' | 'next') => {
    const newDate = new Date(anchorDate);
    if (viewMode === 'week') {
      newDate.setDate(newDate.getDate() + (direction === 'prev' ? -7 : 7));
    } else {
      newDate.setMonth(newDate.getMonth() + (direction === 'prev' ? -1 : 1));
    }
    setAnchorDate(newDate);
  };

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
  };

  const handleDateSelect = (date: Date) => {
    setAnchorDate(date);
    setShowCalendar(false);
  };

  const getOrderedBranches = useMemo(() => {
    return [...branches].sort((a, b) => {
      const settingA = branchSettings.find(s => s.branch_id === a.id);
      const settingB = branchSettings.find(s => s.branch_id === b.id);
      const orderA = settingA?.display_order ?? 999;
      const orderB = settingB?.display_order ?? 999;
      return orderA - orderB;
    });
  }, [branches, branchSettings]);

  const getBranchEmployeeRows = useCallback((branchId: string) => {
    return branchEmployees[branchId] || [];
  }, [branchEmployees]);

  const getShiftForCell = useCallback((employeeId: string, branchId: string, date: string) => {
    return shifts.find(s =>
      s.staff_member_id === employeeId &&
      s.branch_id === branchId &&
      s.date === date
    );
  }, [shifts]);

  const getEmployeeShiftsOnDate = useCallback((employeeId: string, date: string, excludeBranchId?: string) => {
    return shifts.filter(s =>
      s.staff_member_id === employeeId &&
      s.date === date &&
      (excludeBranchId ? s.branch_id !== excludeBranchId : true)
    );
  }, [shifts]);

  const checkShiftConflict = useCallback((employeeId: string, date: string, startTime: string, endTime: string, excludeBranchId: string): ShiftConflict | null => {
    const otherShifts = getEmployeeShiftsOnDate(employeeId, date, excludeBranchId);
    if (otherShifts.length === 0) return null;

    const newStart = timeToMinutes(startTime);
    const newEnd = timeToMinutes(endTime);

    for (const shift of otherShifts) {
      const existingStart = timeToMinutes(shift.start_time.slice(0, 5));
      const existingEnd = timeToMinutes(shift.end_time.slice(0, 5));

      const hasOverlap = !(newEnd <= existingStart || newStart >= existingEnd);

      if (hasOverlap) {
        const branch = branches.find(b => b.id === shift.branch_id);
        return {
          branchName: branch?.name || 'Другой филиал',
          startTime: shift.start_time.slice(0, 5),
          endTime: shift.end_time.slice(0, 5),
          freeFrom: shift.end_time.slice(0, 5)
        };
      }
    }

    return null;
  }, [getEmployeeShiftsOnDate, branches]);

  const calculateEmployeeTotalMinutes = useCallback((employeeId: string, branchId: string) => {
    return shifts
      .filter(s => s.staff_member_id === employeeId && s.branch_id === branchId)
      .reduce((sum, s) => sum + s.total_minutes, 0);
  }, [shifts]);

  const calculateBranchDayMinutes = useCallback((branchId: string, date: string) => {
    return shifts
      .filter(s => s.branch_id === branchId && s.date === date)
      .reduce((sum, s) => sum + s.total_minutes, 0);
  }, [shifts]);

  const calculateBranchTotalMinutes = useCallback((branchId: string) => {
    return shifts
      .filter(s => s.branch_id === branchId)
      .reduce((sum, s) => sum + s.total_minutes, 0);
  }, [shifts]);

  const checkBranchProblems = useCallback((branchId: string) => {
    const setting = branchSettings.find(s => s.branch_id === branchId);
    const minStaff = setting?.min_staff_per_day || 1;
    const problemDays: string[] = [];

    for (const day of daysRange) {
      const dayShiftsCount = shifts.filter(
        s => s.branch_id === branchId && s.date === day.date
      ).length;

      if (dayShiftsCount < minStaff) {
        problemDays.push(day.date);
      }
    }

    return problemDays;
  }, [daysRange, branchSettings, shifts]);

  const getAvailableEmployees = useCallback((forDate?: string) => {
    const today = new Date().toISOString().split('T')[0];
    const checkDate = forDate || today;

    return employees.filter(emp => {
      if (emp.current_status === 'fired') return false;
      if (!emp.is_active) return false;
      if (emp.dismissal_date && checkDate >= emp.dismissal_date) return false;
      if (emp.position_id) {
        const position = positions.find(p => p.id === emp.position_id);
        if (position && !position.is_visible) return false;
      }
      return true;
    });
  }, [employees, positions]);

  const isEmployeeInBranch = useCallback((branchId: string, employeeId: string) => {
    return (branchEmployees[branchId] || []).some(e => e.employeeId === employeeId);
  }, [branchEmployees]);

  const addEmployeeToBranch = useCallback((branchId: string, employeeId: string, positionId: string) => {
    setBranchEmployees(prev => {
      const current = prev[branchId] || [];
      if (current.some(e => e.employeeId === employeeId)) return prev;
      return {
        ...prev,
        [branchId]: [...current, { employeeId, positionId }]
      };
    });
  }, []);

  const removeEmployeeFromBranch = useCallback(async (branchId: string, employeeId: string) => {
    try {
      await supabase
        .from('schedule_shifts')
        .delete()
        .eq('partner_id', partnerId)
        .eq('branch_id', branchId)
        .eq('staff_member_id', employeeId)
        .gte('date', dateRangeStart)
        .lte('date', dateRangeEnd);

      setBranchEmployees(prev => ({
        ...prev,
        [branchId]: (prev[branchId] || []).filter(e => e.employeeId !== employeeId)
      }));

      setShifts(prev => prev.filter(s =>
        !(s.branch_id === branchId && s.staff_member_id === employeeId)
      ));
    } catch (error) {
      console.error('Error removing employee:', error);
    }
  }, [partnerId, dateRangeStart, dateRangeEnd]);

  const saveShift = async (
    employeeId: string,
    branchId: string,
    positionId: string,
    date: string,
    startTime: string,
    endTime: string
  ) => {
    if (!currentPeriodId) {
      alert('Ошибка: период графика не инициализирован. Попробуйте перезагрузить страницу.');
      return false;
    }

    const employee = employees.find(e => e.id === employeeId);
    if (employee?.dismissal_date && date >= employee.dismissal_date) {
      alert('Невозможно назначить смену: сотрудник уволен или будет уволен на эту дату');
      return false;
    }

    const conflict = checkShiftConflict(employeeId, date, startTime, endTime, branchId);
    if (conflict) {
      alert(`Конфликт смен!\n\nСотрудник уже работает в "${conflict.branchName}"\nс ${conflict.startTime} до ${conflict.endTime}.\n\nСвободен с ${conflict.freeFrom}`);
      return false;
    }

    const startMinutes = timeToMinutes(startTime);
    const endMinutes = timeToMinutes(endTime);
    const totalMinutes = endMinutes >= startMinutes
      ? endMinutes - startMinutes
      : (24 * 60 - startMinutes) + endMinutes;

    const existingShift = getShiftForCell(employeeId, branchId, date);

    try {
      if (existingShift) {
        const { error } = await supabase
          .from('schedule_shifts')
          .update({
            start_time: startTime,
            end_time: endTime,
            total_minutes: totalMinutes
          })
          .eq('id', existingShift.id);

        if (error) throw error;

        setShifts(prev => prev.map(s =>
          s.id === existingShift.id
            ? { ...s, start_time: startTime, end_time: endTime, total_minutes: totalMinutes }
            : s
        ));
      } else {
        const { data, error } = await supabase
          .from('schedule_shifts')
          .insert({
            partner_id: partnerId,
            period_id: currentPeriodId,
            branch_id: branchId,
            staff_member_id: employeeId,
            position_id: positionId,
            date,
            start_time: startTime,
            end_time: endTime,
            total_minutes: totalMinutes
          })
          .select()
          .single();

        if (error) throw error;

        if (data) {
          setShifts(prev => [...prev, data]);

          const empInBranch = isEmployeeInBranch(branchId, employeeId);
          if (!empInBranch) {
            addEmployeeToBranch(branchId, employeeId, positionId);
          }
        }
      }

      await loadShifts();
      return true;
    } catch (error) {
      console.error('Error saving shift:', error);
      alert('Ошибка при сохранении смены. Попробуйте ещё раз.');
      return false;
    }
  };

  const clearShift = async (employeeId: string, branchId: string, date: string) => {
    const existingShift = getShiftForCell(employeeId, branchId, date);
    if (!existingShift) return;

    try {
      const { error } = await supabase
        .from('schedule_shifts')
        .delete()
        .eq('id', existingShift.id);

      if (error) throw error;

      setShifts(prev => prev.filter(s => s.id !== existingShift.id));

      await loadShifts();
    } catch (error) {
      console.error('Error clearing shift:', error);
    }
  };

  const copyFromPreviousPeriod = async (branchId: string) => {
    console.log('copyFromPreviousPeriod called for branch:', branchId);
    setBranchMenuOpen(null);

    if (!currentPeriodId) {
      alert('Ошибка: период графика не инициализирован. Попробуйте перезагрузить страницу.');
      return;
    }

    let prevStart: Date;
    let prevEnd: Date;

    if (viewMode === 'week') {
      prevStart = new Date(anchorDate);
      prevStart.setDate(prevStart.getDate() - 7);
      const prevDays = buildDaysRange('week', prevStart);
      prevEnd = new Date(prevDays[prevDays.length - 1].date);
    } else {
      prevStart = new Date(anchorDate.getFullYear(), anchorDate.getMonth() - 1, 1);
      prevEnd = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 0);
    }

    try {
      const { data: prevShifts } = await supabase
        .from('schedule_shifts')
        .select('*')
        .eq('partner_id', partnerId)
        .eq('branch_id', branchId)
        .gte('date', prevStart.toISOString().split('T')[0])
        .lte('date', prevEnd.toISOString().split('T')[0]);

      if (!prevShifts || prevShifts.length === 0) {
        alert('В предыдущем периоде нет данных для этого филиала');
        return;
      }

      const dayOffset = viewMode === 'week' ? 7 : 0;
      const newShifts = [];

      for (const shift of prevShifts) {
        let newDate: string;
        if (viewMode === 'week') {
          const oldDate = new Date(shift.date);
          oldDate.setDate(oldDate.getDate() + dayOffset);
          newDate = oldDate.toISOString().split('T')[0];
        } else {
          const oldDate = new Date(shift.date);
          const newMonth = anchorDate.getMonth();
          const newYear = anchorDate.getFullYear();
          const maxDay = new Date(newYear, newMonth + 1, 0).getDate();
          const day = Math.min(oldDate.getDate(), maxDay);
          newDate = new Date(newYear, newMonth, day).toISOString().split('T')[0];
        }

        if (newDate >= dateRangeStart && newDate <= dateRangeEnd) {
          const existing = shifts.find(s =>
            s.branch_id === branchId &&
            s.staff_member_id === shift.staff_member_id &&
            s.date === newDate
          );

          if (!existing) {
            newShifts.push({
              partner_id: partnerId,
              period_id: currentPeriodId,
              branch_id: branchId,
              staff_member_id: shift.staff_member_id,
              position_id: shift.position_id,
              date: newDate,
              start_time: shift.start_time,
              end_time: shift.end_time,
              total_minutes: shift.total_minutes
            });
          }
        }
      }

      if (newShifts.length > 0) {
        const { error } = await supabase
          .from('schedule_shifts')
          .insert(newShifts);

        if (error) throw error;

        await loadShifts();

        const periodName = viewMode === 'week' ? 'недели' : 'месяца';
        const uniqueEmployees = new Set(newShifts.map(s => s.staff_member_id)).size;
        alert(`Успешно скопировано ${newShifts.length} смен для ${uniqueEmployees} сотрудников из предыдущего ${periodName}`);
      } else {
        alert('Все смены из предыдущего периода уже существуют в текущем периоде');
      }
    } catch (error) {
      console.error('Error copying from previous period:', error);
      alert('Ошибка при копировании');
    }
  };

  const clearBranchSchedule = async (branchId: string) => {
    try {
      await supabase
        .from('schedule_shifts')
        .delete()
        .eq('partner_id', partnerId)
        .eq('branch_id', branchId)
        .gte('date', dateRangeStart)
        .lte('date', dateRangeEnd);

      setShifts(prev => prev.filter(s => s.branch_id !== branchId));
      setBranchEmployees(prev => ({ ...prev, [branchId]: [] }));
      setShowConfirmClear(null);
      setBranchMenuOpen(null);
    } catch (error) {
      console.error('Error clearing schedule:', error);
    }
  };

  const toggleBranchCollapse = (branchId: string) => {
    setCollapsedBranches(prev => {
      const next = new Set(prev);
      if (next.has(branchId)) {
        next.delete(branchId);
      } else {
        next.add(branchId);
      }
      return next;
    });
  };

  const handleDragStart = (branchId: string) => {
    setDraggedBranchId(branchId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (targetBranchId: string) => {
    if (!draggedBranchId || draggedBranchId === targetBranchId) {
      setDraggedBranchId(null);
      return;
    }

    const orderedIds = getOrderedBranches.map(b => b.id);
    const dragIndex = orderedIds.indexOf(draggedBranchId);
    const dropIndex = orderedIds.indexOf(targetBranchId);

    orderedIds.splice(dragIndex, 1);
    orderedIds.splice(dropIndex, 0, draggedBranchId);

    const updates = orderedIds.map((id, index) => ({
      partner_id: partnerId,
      branch_id: id,
      display_order: index,
      min_staff_per_day: branchSettings.find(s => s.branch_id === id)?.min_staff_per_day || 1
    }));

    try {
      for (const update of updates) {
        await supabase
          .from('branch_schedule_settings')
          .upsert(update, { onConflict: 'partner_id,branch_id' });
      }

      setBranchSettings(prev => {
        const newSettings = [...prev];
        for (const update of updates) {
          const idx = newSettings.findIndex(s => s.branch_id === update.branch_id);
          if (idx >= 0) {
            newSettings[idx] = { ...newSettings[idx], display_order: update.display_order };
          } else {
            newSettings.push({
              id: crypto.randomUUID(),
              branch_id: update.branch_id,
              min_staff_per_day: update.min_staff_per_day,
              display_order: update.display_order
            });
          }
        }
        return newSettings;
      });
    } catch (error) {
      console.error('Error updating branch order:', error);
    }

    setDraggedBranchId(null);
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>, sourceBranchId: string) => {
    const scrollLeft = e.currentTarget.scrollLeft;
    branchScrollRefs.current.forEach((ref, branchId) => {
      if (branchId !== sourceBranchId && ref) {
        ref.scrollLeft = scrollLeft;
      }
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Загрузка...</div>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="bg-white/80 backdrop-blur-xl rounded-2xl shadow-lg border border-gray-200/50 p-3 md:p-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 md:gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => handleViewModeChange('week')}
              className={`px-3 md:px-4 py-2 rounded-xl font-medium transition-all text-sm md:text-base ${
                viewMode === 'week'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-lg'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Неделя
            </button>
            <button
              onClick={() => handleViewModeChange('month')}
              className={`px-3 md:px-4 py-2 rounded-xl font-medium transition-all text-sm md:text-base ${
                viewMode === 'month'
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-lg'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Месяц
            </button>

            <div className="flex items-center gap-1 ml-2 border-l border-gray-300 pl-2">
              <button
                onClick={() => setScale(prev => Math.max(0.4, prev - 0.1))}
                disabled={scale <= 0.4}
                className={`p-2 rounded-xl transition-colors ${
                  scale <= 0.4
                    ? 'text-gray-300 cursor-not-allowed'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
                title="Уменьшить масштаб"
              >
                <ZoomOut className="w-5 h-5" />
              </button>
              <span className="text-xs font-medium text-gray-600 min-w-[3rem] text-center">
                {Math.round(scale * 100)}%
              </span>
              <button
                onClick={() => setScale(prev => Math.min(1.5, prev + 0.1))}
                disabled={scale >= 1.5}
                className={`p-2 rounded-xl transition-colors ${
                  scale >= 1.5
                    ? 'text-gray-300 cursor-not-allowed'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
                title="Увеличить масштаб"
              >
                <ZoomIn className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 justify-center md:justify-end">
            <button
              onClick={() => navigatePeriod('prev')}
              className="p-2 hover:bg-gray-100 rounded-xl transition-colors"
            >
              <ChevronLeft className="w-5 h-5 text-gray-600" />
            </button>

            <div className="relative flex-1 md:flex-none">
              <button
                ref={calendarButtonRef}
                onClick={() => setShowCalendar(!showCalendar)}
                className="flex items-center gap-2 px-3 md:px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors w-full md:min-w-[220px] justify-between text-sm md:text-base"
              >
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-gray-500" />
                  <span className="font-medium text-gray-800">
                    {formatPeriodLabel(viewMode, anchorDate)}
                  </span>
                </div>
                <ChevronDown className="w-4 h-4 text-gray-500" />
              </button>

              {showCalendar && (
                <CalendarPicker
                  anchorDate={anchorDate}
                  viewMode={viewMode}
                  onSelect={handleDateSelect}
                  onClose={() => setShowCalendar(false)}
                  buttonRef={calendarButtonRef}
                />
              )}
            </div>

            <button
              onClick={() => navigatePeriod('next')}
              className="p-2 hover:bg-gray-100 rounded-xl transition-colors"
            >
              <ChevronRight className="w-5 h-5 text-gray-600" />
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {getOrderedBranches.map(branch => {
          const problems = checkBranchProblems(branch.id);
          const hasProblems = problems.length > 0;
          const isCollapsed = collapsedBranches.has(branch.id);
          const employeeRows = getBranchEmployeeRows(branch.id);
          const totalMinutes = calculateBranchTotalMinutes(branch.id);

          return (
            <div
              key={branch.id}
              draggable
              onDragStart={() => handleDragStart(branch.id)}
              onDragOver={handleDragOver}
              onDrop={() => handleDrop(branch.id)}
              className={`bg-white/80 backdrop-blur-xl rounded-2xl shadow-lg border transition-all ${
                hasProblems ? 'border-amber-300' : 'border-gray-200/50'
              } ${draggedBranchId === branch.id ? 'opacity-50' : ''}`}
            >
              <div className={`flex flex-col md:flex-row items-start md:items-center justify-between px-3 md:px-4 py-2 md:py-3 border-b ${
                hasProblems ? 'border-amber-200 bg-amber-50/50' : 'border-gray-100'
              }`}>
                <div className="flex items-center gap-2 md:gap-3 flex-wrap w-full md:w-auto">
                  <div className="cursor-grab p-1 hover:bg-gray-100 rounded hidden md:block">
                    <GripVertical className="w-5 h-5 text-gray-400" />
                  </div>
                  <h3 className="font-semibold text-gray-900 text-sm md:text-base">{branch.name}</h3>
                  {hasProblems ? (
                    <div className="flex items-center gap-1 px-2 py-0.5 md:py-1 bg-amber-100 text-amber-700 rounded-lg text-xs font-medium">
                      <AlertTriangle className="w-3 md:w-3.5 h-3 md:h-3.5" />
                      <span className="hidden md:inline">Требует внимания ({problems.length} дн.)</span>
                      <span className="md:hidden">{problems.length} дн.</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 px-2 py-0.5 md:py-1 bg-green-100 text-green-700 rounded-lg text-xs font-medium">
                      <Check className="w-3 md:w-3.5 h-3 md:h-3.5" />
                      <span>OK</span>
                    </div>
                  )}
                  <div className="flex items-center gap-1 px-2 py-0.5 md:py-1 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium">
                    <Clock className="w-3 md:w-3.5 h-3 md:h-3.5" />
                    <span className="hidden sm:inline">Итого: {formatMinutesToHours(totalMinutes)}</span>
                    <span className="sm:hidden">{formatMinutesToHours(totalMinutes)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 mt-2 md:mt-0">
                  <div className="relative">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        const newValue = branchMenuOpen === branch.id ? null : branch.id;
                        console.log('Branch menu toggled:', branch.id, 'New value:', newValue);
                        setBranchMenuOpen(newValue);
                      }}
                      className="branch-menu-button p-2 hover:bg-gray-100 rounded-xl transition-colors"
                    >
                      <MoreVertical className="w-5 h-5 text-gray-500" />
                    </button>

                    {branchMenuOpen === branch.id && (
                      <div
                        className="branch-menu-dropdown absolute right-0 top-full mt-1 w-56 bg-white rounded-xl shadow-xl border border-gray-200 z-[100]"
                        style={{ pointerEvents: 'auto' }}
                      >
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            console.log('Copy button mousedown for branch:', branch.id);
                          }}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            console.log('Copy button clicked for branch:', branch.id);
                            copyFromPreviousPeriod(branch.id);
                          }}
                          className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-gray-50 text-gray-700 transition-colors rounded-t-xl cursor-pointer"
                          style={{ pointerEvents: 'auto' }}
                        >
                          <Copy className="w-4 h-4" />
                          <span>Копировать из предыдущего</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setShowConfirmClear(branch.id);
                          }}
                          className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-red-50 text-red-600 transition-colors rounded-b-xl cursor-pointer"
                          style={{ pointerEvents: 'auto' }}
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Очистить график</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => toggleBranchCollapse(branch.id)}
                    className="p-2 hover:bg-gray-100 rounded-xl transition-colors"
                  >
                    {isCollapsed ? (
                      <ChevronDown className="w-5 h-5 text-gray-500" />
                    ) : (
                      <ChevronUp className="w-5 h-5 text-gray-500" />
                    )}
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="p-3 md:p-4">
                  <ScheduleTable
                    branchId={branch.id}
                    daysRange={daysRange}
                    viewMode={viewMode}
                    employeeRows={employeeRows}
                    employees={employees}
                    problemDays={problems}
                    shifts={shifts}
                    scale={scale}
                    onCellClick={(employeeId, positionId, date, rect, shift) => {
                      setActiveCellPopup({ employeeId, branchId: branch.id, positionId, date, shift, rect });
                    }}
                    onRemoveEmployee={(employeeId) => removeEmployeeFromBranch(branch.id, employeeId)}
                    calculateEmployeeTotalMinutes={(empId) => calculateEmployeeTotalMinutes(empId, branch.id)}
                    calculateBranchDayMinutes={(date) => calculateBranchDayMinutes(branch.id, date)}
                    getShiftForCell={(empId, date) => getShiftForCell(empId, branch.id, date)}
                    scrollRef={(ref) => {
                      if (ref) branchScrollRefs.current.set(branch.id, ref);
                    }}
                    onScroll={(e) => handleScroll(e, branch.id)}
                  />

                  <button
                    onClick={() => setEmployeeSelector({
                      branchId: branch.id,
                      callback: (employeeId, positionId) => {
                        addEmployeeToBranch(branch.id, employeeId, positionId);
                        setEmployeeSelector(null);
                      }
                    })}
                    className="mt-3 md:mt-4 flex items-center justify-center md:justify-start gap-2 px-3 md:px-4 py-2 text-blue-600 hover:bg-blue-50 rounded-xl transition-colors font-medium text-sm md:text-base w-full md:w-auto"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Добавить сотрудника</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showConfirmClear && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Подтверждение</h3>
            <p className="text-gray-600 mb-6">
              Вы уверены, что хотите очистить график для этого филиала за текущий период?
              Это действие нельзя отменить.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowConfirmClear(null)}
                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-xl transition-colors font-medium"
              >
                Отмена
              </button>
              <button
                onClick={() => clearBranchSchedule(showConfirmClear)}
                className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 rounded-xl transition-colors font-medium"
              >
                Очистить
              </button>
            </div>
          </div>
        </div>
      )}

      {activeCellPopup && (
        <ShiftCellPopup
          employeeId={activeCellPopup.employeeId}
          branchId={activeCellPopup.branchId}
          date={activeCellPopup.date}
          shift={activeCellPopup.shift}
          rect={activeCellPopup.rect}
          employees={employees}
          checkConflict={(startTime, endTime) =>
            checkShiftConflict(activeCellPopup.employeeId, activeCellPopup.date, startTime, endTime, activeCellPopup.branchId)
          }
          onSave={async (startTime, endTime) => {
            const success = await saveShift(
              activeCellPopup.employeeId,
              activeCellPopup.branchId,
              activeCellPopup.positionId,
              activeCellPopup.date,
              startTime,
              endTime
            );
            if (success) setActiveCellPopup(null);
          }}
          onClear={() => {
            clearShift(activeCellPopup.employeeId, activeCellPopup.branchId, activeCellPopup.date);
            setActiveCellPopup(null);
          }}
          onClose={() => setActiveCellPopup(null)}
          onDuplicateToNextDay={async (startTime, endTime) => {
            const currentDate = new Date(activeCellPopup.date);
            const nextDate = new Date(currentDate);
            nextDate.setDate(currentDate.getDate() + 1);
            const nextDateStr = nextDate.toISOString().split('T')[0];

            const success = await saveShift(
              activeCellPopup.employeeId,
              activeCellPopup.branchId,
              activeCellPopup.positionId,
              activeCellPopup.date,
              startTime,
              endTime
            );

            if (success) {
              const nextDaySuccess = await saveShift(
                activeCellPopup.employeeId,
                activeCellPopup.branchId,
                activeCellPopup.positionId,
                nextDateStr,
                startTime,
                endTime
              );

              if (nextDaySuccess) {
                setActiveCellPopup(null);
              }
            }
          }}
        />
      )}

      {employeeSelector && (
        <EmployeeSelectorModal
          employees={getAvailableEmployees()}
          positions={positions}
          isEmployeeInBranch={(empId) => isEmployeeInBranch(employeeSelector.branchId, empId)}
          onSelect={employeeSelector.callback}
          onClose={() => setEmployeeSelector(null)}
        />
      )}

      {branchMenuOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setBranchMenuOpen(null)} />
      )}
    </div>
  );
}

interface CalendarPickerProps {
  anchorDate: Date;
  viewMode: ViewMode;
  onSelect: (date: Date) => void;
  onClose: () => void;
  buttonRef: React.RefObject<HTMLButtonElement>;
}

function CalendarPicker({ anchorDate, viewMode, onSelect, onClose, buttonRef }: CalendarPickerProps) {
  const [displayMonth, setDisplayMonth] = useState(() => new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1));
  const [hoveredDate, setHoveredDate] = useState<Date | null>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node) &&
          buttonRef.current && !buttonRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose, buttonRef]);

  const monthNames = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

  const daysInMonth = new Date(displayMonth.getFullYear(), displayMonth.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = new Date(displayMonth.getFullYear(), displayMonth.getMonth(), 1).getDay();
  const startOffset = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;

  const days: (number | null)[] = [];
  for (let i = 0; i < startOffset; i++) {
    days.push(null);
  }
  for (let i = 1; i <= daysInMonth; i++) {
    days.push(i);
  }

  const handleDayClick = (day: number) => {
    const selected = new Date(displayMonth.getFullYear(), displayMonth.getMonth(), day);
    onSelect(selected);
  };

  const handleMonthClick = () => {
    const selected = new Date(displayMonth.getFullYear(), displayMonth.getMonth(), 1);
    onSelect(selected);
  };

  const navigateMonth = (delta: number) => {
    setDisplayMonth(new Date(displayMonth.getFullYear(), displayMonth.getMonth() + delta, 1));
  };

  const buttonRect = buttonRef.current?.getBoundingClientRect();
  const style: React.CSSProperties = {
    position: 'fixed',
    top: (buttonRect?.bottom || 0) + 8,
    left: buttonRect?.left || 0,
    zIndex: 9999
  };

  const isInSelectedWeek = (day: number): boolean => {
    if (!day) return false;
    const date = new Date(displayMonth.getFullYear(), displayMonth.getMonth(), day);
    return isSameWeek(date, anchorDate);
  };

  const isInHoveredWeek = (day: number): boolean => {
    if (!day || !hoveredDate) return false;
    const date = new Date(displayMonth.getFullYear(), displayMonth.getMonth(), day);
    return isSameWeek(date, hoveredDate);
  };

  const isWeekStart = (day: number): boolean => {
    if (!day) return false;
    const date = new Date(displayMonth.getFullYear(), displayMonth.getMonth(), day);
    return date.getDay() === 1;
  };

  return createPortal(
    <div ref={popupRef} style={style} className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-80 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-600 to-cyan-600 text-white">
        <button onClick={() => navigateMonth(-1)} className="p-1 hover:bg-white/20 rounded-lg">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          onClick={handleMonthClick}
          className="font-semibold hover:bg-white/20 px-3 py-1 rounded-lg transition-colors"
        >
          {monthNames[displayMonth.getMonth()]} {displayMonth.getFullYear()}
        </button>
        <button onClick={() => navigateMonth(1)} className="p-1 hover:bg-white/20 rounded-lg">
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {viewMode === 'week' && (
        <div className="p-4">
          <div className="grid grid-cols-7 gap-1 mb-2">
            {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(d => (
              <div key={d} className="text-center text-xs font-medium text-gray-500 py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((day, idx) => {
              if (day === null) {
                return <div key={idx} className="w-9 h-9" />;
              }

              const isSelected = isInSelectedWeek(day);
              const isHovered = isInHoveredWeek(day);
              const isMonday = isWeekStart(day);
              const isToday = day === new Date().getDate() &&
                displayMonth.getMonth() === new Date().getMonth() &&
                displayMonth.getFullYear() === new Date().getFullYear();

              return (
                <button
                  key={idx}
                  onClick={() => handleDayClick(day)}
                  onMouseEnter={() => setHoveredDate(new Date(displayMonth.getFullYear(), displayMonth.getMonth(), day))}
                  onMouseLeave={() => setHoveredDate(null)}
                  className={`w-9 h-9 rounded-lg text-sm font-medium transition-all relative ${
                    isSelected
                      ? 'bg-blue-600 text-white'
                      : isHovered
                        ? 'bg-blue-100 text-blue-700'
                        : isToday
                          ? 'bg-blue-50 text-blue-600 ring-1 ring-blue-400'
                          : 'hover:bg-gray-100 text-gray-700'
                  } ${isMonday ? 'ring-1 ring-gray-300' : ''}`}
                >
                  {day}
                  {isMonday && (
                    <div className="absolute -left-1 top-1/2 -translate-y-1/2 w-0.5 h-6 bg-blue-400 rounded" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-3 text-xs text-gray-500 text-center">
            Наведите на день для выделения недели
          </div>
        </div>
      )}

      {viewMode === 'month' && (
        <div className="p-4 grid grid-cols-3 gap-2">
          {monthNames.map((month, idx) => {
            const isSelected = idx === anchorDate.getMonth() &&
              displayMonth.getFullYear() === anchorDate.getFullYear();
            return (
              <button
                key={month}
                onClick={() => {
                  const selected = new Date(displayMonth.getFullYear(), idx, 1);
                  onSelect(selected);
                }}
                className={`px-3 py-2 rounded-xl text-sm font-medium transition-all ${
                  isSelected
                    ? 'bg-blue-600 text-white'
                    : 'hover:bg-gray-100 text-gray-700'
                }`}
              >
                {month.slice(0, 3)}
              </button>
            );
          })}
        </div>
      )}
    </div>,
    document.body
  );
}

interface ScheduleTableProps {
  branchId: string;
  daysRange: DayColumn[];
  viewMode: ViewMode;
  employeeRows: { employeeId: string; positionId: string }[];
  employees: Employee[];
  problemDays: string[];
  shifts: Shift[];
  scale: number;
  onCellClick: (employeeId: string, positionId: string, date: string, rect: DOMRect, shift?: Shift) => void;
  onRemoveEmployee: (employeeId: string) => void;
  calculateEmployeeTotalMinutes: (employeeId: string) => number;
  calculateBranchDayMinutes: (date: string) => number;
  getShiftForCell: (employeeId: string, date: string) => Shift | undefined;
  scrollRef: (ref: HTMLDivElement | null) => void;
  onScroll: (e: React.UIEvent<HTMLDivElement>) => void;
}

function ScheduleTable({
  daysRange,
  viewMode,
  employeeRows,
  employees,
  problemDays,
  scale,
  onCellClick,
  onRemoveEmployee,
  calculateEmployeeTotalMinutes,
  calculateBranchDayMinutes,
  getShiftForCell,
  scrollRef,
  onScroll
}: ScheduleTableProps) {
  const getEmployeeName = (empId: string) => {
    const emp = employees.find(e => e.id === empId);
    if (!emp) return 'Неизвестный';
    return `${emp.first_name}${emp.last_name ? ' ' + emp.last_name : ''}`;
  };

  const getEmployeePosition = (empId: string) => {
    const emp = employees.find(e => e.id === empId);
    return emp?.position?.name || '';
  };

  const cellHeight = Math.max(20, Math.round(40 * scale));
  const avatarSize = Math.max(20, Math.round(40 * scale));
  const minColWidth = Math.max(35, Math.round(70 * scale));
  const nameColWidth = Math.max(100, Math.round(200 * scale));
  const cellPadding = Math.max(2, Math.round(8 * scale));
  const gapSize = Math.max(4, Math.round(8 * scale));

  return (
    <div className="relative">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="overflow-x-auto"
        style={{
          overflowX: 'scroll',
          scrollbarWidth: 'thin',
          scrollbarColor: '#CBD5E1 #F1F5F9'
        }}
      >
        <div className="inline-block min-w-full">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th
                  className="sticky left-0 z-20 bg-gray-50 text-left font-semibold text-gray-500 uppercase border-b border-r border-gray-200"
                  style={{
                    minWidth: `${nameColWidth}px`,
                    fontSize: `${Math.max(7, 12 * scale)}px`,
                    padding: `${cellPadding}px`
                  }}
                >
                  Сотрудник
                </th>
                {daysRange.map((day, idx) => {
                  const hasProblem = problemDays.includes(day.date);
                  const isNewWeek = viewMode === 'month' && idx > 0 && daysRange[idx - 1].weekIndex !== day.weekIndex;
                  const isMonday = day.weekday === 1;

                  return (
                    <th
                      key={day.date}
                      className={`text-center font-semibold border-b border-gray-200 ${
                        hasProblem
                          ? 'bg-amber-50 text-amber-700'
                          : day.isWeekend
                            ? 'bg-gray-100 text-gray-600'
                            : 'bg-gray-50 text-gray-500'
                      } ${isNewWeek ? 'border-l-4 border-l-blue-400' : ''} ${isMonday && viewMode === 'month' ? 'ring-1 ring-blue-200' : ''}`}
                      style={{
                        minWidth: `${minColWidth}px`,
                        fontSize: `${Math.max(6, 11 * scale)}px`,
                        padding: `${cellPadding}px`
                      }}
                    >
                      <div className="capitalize">{getWeekdayShort(day.weekday)}</div>
                      <div className="font-bold mt-0.5" style={{ fontSize: `${Math.max(7, 14 * scale)}px` }}>{day.dayOfMonth}</div>
                      {viewMode === 'month' && isMonday && (
                        <div className="text-blue-600 mt-0.5 font-bold" style={{ fontSize: `${Math.max(5, 9 * scale)}px` }}>Нед. {day.weekIndex + 1}</div>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {employeeRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={daysRange.length + 1}
                    className="p-8 text-center text-gray-400"
                  >
                    Добавьте сотрудников в график
                  </td>
                </tr>
              ) : (
                employeeRows.map(({ employeeId, positionId }) => {
                  const totalMinutes = calculateEmployeeTotalMinutes(employeeId);
                  const emp = employees.find(e => e.id === employeeId);
                  const isPendingDismissal = emp?.current_status === 'pending_dismissal';

                  return (
                    <tr key={employeeId} className="group hover:bg-gray-50/50">
                      <td
                        className="sticky left-0 z-10 bg-white group-hover:bg-gray-50 border-b border-r border-gray-200"
                        style={{ padding: `${cellPadding}px` }}
                      >
                        <div className="flex items-center" style={{ gap: `${gapSize}px` }}>
                          {emp?.photo_url ? (
                            <img
                              src={emp.photo_url}
                              alt={getEmployeeName(employeeId)}
                              className="rounded-full object-cover flex-shrink-0 border-2 border-gray-200"
                              style={{ width: `${avatarSize}px`, height: `${avatarSize}px` }}
                            />
                          ) : (
                            <div
                              className={`rounded-full flex items-center justify-center flex-shrink-0 ${
                                isPendingDismissal
                                  ? 'bg-gradient-to-br from-amber-500 to-orange-500'
                                  : 'bg-gradient-to-br from-blue-500 to-cyan-500'
                              }`}
                              style={{ width: `${avatarSize}px`, height: `${avatarSize}px` }}
                            >
                              <User className="text-white" style={{ width: `${Math.max(10, Math.round(20 * scale))}px`, height: `${Math.max(10, Math.round(20 * scale))}px` }} />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-gray-900" style={{ fontSize: `${Math.max(9, 14 * scale)}px` }}>
                              <div className="md:truncate">
                                <span className="hidden md:inline">{getEmployeeName(employeeId)}</span>
                                <span className="md:hidden block leading-tight">{emp?.first_name}</span>
                                {emp?.last_name && (
                                  <span className="md:hidden block leading-tight">{emp.last_name}</span>
                                )}
                              </div>
                            </div>
                            <div className="text-gray-500 truncate" style={{ fontSize: `${Math.max(8, 12 * scale)}px` }}>
                              {getEmployeePosition(employeeId)}
                            </div>
                            {isPendingDismissal && emp?.dismissal_date && (
                              <div className="text-amber-600" style={{ fontSize: `${Math.max(8, 12 * scale)}px` }}>
                                До {new Date(emp.dismissal_date).toLocaleDateString('ru-RU')}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col items-end flex-shrink-0" style={{ gap: `${Math.max(2, Math.round(4 * scale))}px` }}>
                            <div className="font-semibold text-blue-700 whitespace-nowrap" style={{ fontSize: `${Math.max(7, 14 * scale)}px` }}>
                              {formatMinutesToHours(totalMinutes)}
                            </div>
                            <button
                              onClick={() => onRemoveEmployee(employeeId)}
                              className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                            >
                              <Trash2 style={{ width: `${Math.max(8, Math.round(16 * scale))}px`, height: `${Math.max(8, Math.round(16 * scale))}px` }} />
                            </button>
                          </div>
                        </div>
                      </td>

                      {daysRange.map((day, idx) => {
                        const shift = getShiftForCell(employeeId, day.date);
                        const hasProblem = problemDays.includes(day.date);
                        const isNewWeek = viewMode === 'month' && idx > 0 && daysRange[idx - 1].weekIndex !== day.weekIndex;
                        const isUnavailable = emp?.dismissal_date && day.date >= emp.dismissal_date;

                        return (
                          <td
                            key={day.date}
                            className={`border-b border-gray-200 ${
                              hasProblem
                                ? 'bg-amber-50/30'
                                : day.isWeekend
                                  ? 'bg-gray-50/50'
                                  : ''
                            } ${isNewWeek ? 'border-l-4 border-l-blue-400' : ''}`}
                            style={{ padding: `${Math.max(2, Math.round(4 * scale))}px` }}
                          >
                            <button
                              onClick={(e) => {
                                if (!isUnavailable) {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  onCellClick(employeeId, positionId, day.date, rect, shift);
                                }
                              }}
                              disabled={isUnavailable}
                              className={`w-full rounded-lg border-2 border-dashed transition-all flex flex-col items-center justify-center ${
                                isUnavailable
                                  ? 'border-gray-200 bg-gray-100 cursor-not-allowed opacity-50'
                                  : shift
                                    ? 'border-blue-300 bg-blue-50 hover:bg-blue-100 cursor-pointer'
                                    : 'border-gray-300 hover:border-blue-400 hover:bg-blue-50 cursor-pointer'
                              }`}
                              style={{ height: `${cellHeight}px` }}
                            >
                              {shift && (
                                <>
                                  <div className="font-medium text-blue-800" style={{ fontSize: `${Math.max(6, 12 * scale)}px` }}>
                                    {shift.start_time.slice(0, 5)}
                                  </div>
                                  <div className="text-blue-600" style={{ fontSize: `${Math.max(5, 10 * scale)}px` }}>
                                    {shift.end_time.slice(0, 5)}
                                  </div>
                                </>
                              )}
                              {!shift && !isUnavailable && (
                                <Plus className="text-gray-400" style={{ width: `${Math.max(8, Math.round(16 * scale))}px`, height: `${Math.max(8, Math.round(16 * scale))}px` }} />
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface ShiftCellPopupProps {
  employeeId: string;
  branchId: string;
  date: string;
  shift?: Shift;
  rect: DOMRect;
  employees: Employee[];
  checkConflict: (startTime: string, endTime: string) => ShiftConflict | null;
  onSave: (startTime: string, endTime: string) => void;
  onClear: () => void;
  onClose: () => void;
  onDuplicateToNextDay: (startTime: string, endTime: string) => void;
}

function ShiftCellPopup({
  employeeId,
  date,
  shift,
  rect,
  employees,
  checkConflict,
  onSave,
  onClear,
  onClose,
  onDuplicateToNextDay
}: ShiftCellPopupProps) {
  const [startTime, setStartTime] = useState(shift?.start_time?.slice(0, 5) || '09:00');
  const [endTime, setEndTime] = useState(shift?.end_time?.slice(0, 5) || '18:00');
  const [conflict, setConflict] = useState<ShiftConflict | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);

  const startMinutes = timeToMinutes(startTime);
  const endMinutes = timeToMinutes(endTime);
  const totalMinutes = endMinutes >= startMinutes
    ? endMinutes - startMinutes
    : (24 * 60 - startMinutes) + endMinutes;

  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  const emp = employees.find(e => e.id === employeeId);
  const employeeName = emp ? `${emp.first_name}${emp.last_name ? ' ' + emp.last_name : ''}` : '';

  const dateObj = new Date(date);
  const formattedDate = dateObj.toLocaleDateString('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  useEffect(() => {
    const c = checkConflict(startTime, endTime);
    setConflict(c);
  }, [startTime, endTime, checkConflict]);

  const handleSave = async () => {
    if (conflict || isSaving) return;

    setIsSaving(true);
    try {
      await onSave(startTime, endTime);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (conflict || isSaving) return;

    setIsSaving(true);
    try {
      await onDuplicateToNextDay(startTime, endTime);
    } finally {
      setIsSaving(false);
    }
  };

  const isMobile = window.innerWidth < 768;

  const popupStyle: React.CSSProperties = isMobile ? {} : (() => {
    const popupWidth = 288;
    const popupHeight = 450;
    const padding = 16;

    let top = rect.bottom + 8;
    let left = rect.left;

    if (left + popupWidth > window.innerWidth - padding) {
      left = window.innerWidth - popupWidth - padding;
    }

    if (left < padding) {
      left = padding;
    }

    if (top + popupHeight > window.innerHeight - padding) {
      top = rect.top - popupHeight - 8;
      if (top < padding) {
        top = Math.max(padding, window.innerHeight - popupHeight - padding);
      }
    }

    if (top < padding) {
      top = padding;
    }

    return {
      position: 'fixed',
      top,
      left,
      zIndex: 100
    };
  })();

  if (isMobile) {
    return (
      <>
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100]" onClick={onClose} />
        <div className="fixed inset-0 flex items-center justify-center z-[101] p-4">
          <div ref={popupRef} className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-full max-w-sm overflow-hidden">
            <div className="px-4 py-3 bg-gradient-to-r from-blue-600 to-cyan-600 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium">{employeeName}</div>
                  <div className="text-xs opacity-80 capitalize">{formattedDate}</div>
                </div>
                <button onClick={onClose} className="p-1 hover:bg-white/20 rounded-lg transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4">
              <button
                onClick={() => {
                  const input = document.getElementById('shift-start-time') as HTMLInputElement;
                  input?.showPicker?.();
                  input?.focus();
                }}
                className="w-full p-3 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200 transition-colors text-left"
              >
                <div className="text-xs text-gray-500 mb-1">Начало смены</div>
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-blue-600" />
                  <input
                    id="shift-start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="text-xl font-bold text-gray-900 bg-transparent border-none outline-none w-full cursor-pointer"
                  />
                </div>
              </button>

              <button
                onClick={() => {
                  const input = document.getElementById('shift-end-time') as HTMLInputElement;
                  input?.showPicker?.();
                  input?.focus();
                }}
                className="w-full p-3 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200 transition-colors text-left"
              >
                <div className="text-xs text-gray-500 mb-1">Конец смены</div>
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-blue-600" />
                  <input
                    id="shift-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="text-xl font-bold text-gray-900 bg-transparent border-none outline-none w-full cursor-pointer"
                  />
                </div>
              </button>

              <div className="flex items-center justify-center gap-2 py-3 bg-blue-50 rounded-xl">
                <span className="text-sm text-gray-600">Итого:</span>
                <span className="text-xl font-bold text-blue-700">
                  {hours}ч {mins > 0 ? `${mins}м` : ''}
                </span>
              </div>

              {conflict && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm">
                  <div className="flex items-center gap-2 text-amber-700 font-medium mb-1">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Конфликт смен</span>
                  </div>
                  <div className="text-amber-600 text-xs">
                    Сотрудник работает в "{conflict.branchName}"
                    с {conflict.startTime} до {conflict.endTime}.
                    Свободен с {conflict.freeFrom}
                  </div>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  onClick={handleSave}
                  disabled={!!conflict || isSaving}
                  className={`flex-1 py-3 rounded-xl font-medium transition-all text-base ${
                    conflict || isSaving
                      ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                      : 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white hover:from-blue-700 hover:to-cyan-700'
                  }`}
                >
                  {isSaving ? 'Сохранение...' : 'Сохранить'}
                </button>
                {shift && (
                  <button
                    onClick={onClear}
                    disabled={isSaving}
                    className="p-3 text-red-600 hover:bg-red-50 rounded-xl transition-colors disabled:opacity-50"
                    title="Очистить"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
              </div>

              <button
                onClick={handleDuplicate}
                disabled={!!conflict || isSaving}
                className={`w-full py-3 rounded-xl font-medium transition-all flex items-center justify-center gap-2 text-base ${
                  conflict || isSaving
                    ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                    : 'bg-gradient-to-r from-emerald-500 to-green-500 text-white hover:from-emerald-600 hover:to-green-600'
                }`}
              >
                <CopyPlus className="w-4 h-4" />
                <span>Дублировать на следующий день</span>
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <div ref={popupRef} style={popupStyle} className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-72 overflow-hidden">
      <div className="px-4 py-3 bg-gradient-to-r from-blue-600 to-cyan-600 text-white">
        <div className="text-sm font-medium">{employeeName}</div>
        <div className="text-xs opacity-80 capitalize">{formattedDate}</div>
      </div>

      <div className="p-4 space-y-4">
        <button
          onClick={() => {
            const input = document.getElementById('shift-start-time') as HTMLInputElement;
            input?.showPicker?.();
            input?.focus();
          }}
          className="w-full p-3 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200 transition-colors text-left"
        >
          <div className="text-xs text-gray-500 mb-1">Начало смены</div>
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-600" />
            <input
              id="shift-start-time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="text-xl font-bold text-gray-900 bg-transparent border-none outline-none w-full cursor-pointer"
            />
          </div>
        </button>

        <button
          onClick={() => {
            const input = document.getElementById('shift-end-time') as HTMLInputElement;
            input?.showPicker?.();
            input?.focus();
          }}
          className="w-full p-3 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200 transition-colors text-left"
        >
          <div className="text-xs text-gray-500 mb-1">Конец смены</div>
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-600" />
            <input
              id="shift-end-time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="text-xl font-bold text-gray-900 bg-transparent border-none outline-none w-full cursor-pointer"
            />
          </div>
        </button>

        <div className="flex items-center justify-center gap-2 py-2 bg-blue-50 rounded-xl">
          <span className="text-sm text-gray-600">Итого:</span>
          <span className="text-lg font-bold text-blue-700">
            {hours}ч {mins > 0 ? `${mins}м` : ''}
          </span>
        </div>

        {conflict && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-sm">
            <div className="flex items-center gap-2 text-amber-700 font-medium mb-1">
              <AlertTriangle className="w-4 h-4" />
              <span>Конфликт смен</span>
            </div>
            <div className="text-amber-600 text-xs">
              Сотрудник работает в "{conflict.branchName}"
              с {conflict.startTime} до {conflict.endTime}.
              Свободен с {conflict.freeFrom}
            </div>
          </div>
        )}

        <div className="flex gap-2">
          <button
            onClick={handleSave}
            disabled={!!conflict || isSaving}
            className={`flex-1 py-2.5 rounded-xl font-medium transition-all ${
              conflict || isSaving
                ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                : 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white hover:from-blue-700 hover:to-cyan-700'
            }`}
          >
            {isSaving ? 'Сохранение...' : 'Сохранить'}
          </button>
          {shift && (
            <button
              onClick={onClear}
              disabled={isSaving}
              className="p-2.5 text-red-600 hover:bg-red-50 rounded-xl transition-colors disabled:opacity-50"
              title="Очистить"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
        </div>

        <button
          onClick={handleDuplicate}
          disabled={!!conflict || isSaving}
          className={`w-full py-2.5 rounded-xl font-medium transition-all flex items-center justify-center gap-2 ${
            conflict || isSaving
              ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
              : 'bg-gradient-to-r from-emerald-500 to-green-500 text-white hover:from-emerald-600 hover:to-green-600'
          }`}
        >
          <CopyPlus className="w-4 h-4" />
          <span>Дублировать на следующий день</span>
        </button>
      </div>
    </div>
  );
}

interface EmployeeSelectorModalProps {
  employees: Employee[];
  positions: Position[];
  isEmployeeInBranch: (employeeId: string) => boolean;
  onSelect: (employeeId: string, positionId: string) => void;
  onClose: () => void;
}

function EmployeeSelectorModal({
  employees,
  positions,
  isEmployeeInBranch,
  onSelect,
  onClose
}: EmployeeSelectorModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedPositions, setExpandedPositions] = useState<Set<string>>(new Set(positions.map(p => p.id)));

  const getEmployeeName = (emp: Employee) => {
    return `${emp.first_name}${emp.last_name ? ' ' + emp.last_name : ''}`;
  };

  const employeesByPosition = useMemo(() => {
    const grouped: Record<string, Employee[]> = {};
    positions.forEach(pos => {
      grouped[pos.id] = employees.filter(e => e.position_id === pos.id);
    });
    return grouped;
  }, [positions, employees]);

  const togglePosition = (posId: string) => {
    setExpandedPositions(prev => {
      const next = new Set(prev);
      if (next.has(posId)) {
        next.delete(posId);
      } else {
        next.add(posId);
      }
      return next;
    });
  };

  const filteredPositions = positions.filter(pos => {
    const emps = employeesByPosition[pos.id] || [];
    if (searchQuery) {
      return emps.some(e => getEmployeeName(e).toLowerCase().includes(searchQuery.toLowerCase()));
    }
    return emps.length > 0;
  });

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-bold text-gray-900">Выберите сотрудника</h3>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <div className="p-4 border-b border-gray-200">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск сотрудника..."
              className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filteredPositions.map(pos => {
            const emps = employeesByPosition[pos.id] || [];
            const filteredEmps = searchQuery
              ? emps.filter(e => getEmployeeName(e).toLowerCase().includes(searchQuery.toLowerCase()))
              : emps;

            if (filteredEmps.length === 0) return null;

            const isExpanded = expandedPositions.has(pos.id);

            return (
              <div key={pos.id} className="border border-gray-200 rounded-xl overflow-hidden">
                <button
                  onClick={() => togglePosition(pos.id)}
                  className="w-full flex items-center justify-between px-4 py-3 text-left bg-gray-50 hover:bg-gray-100 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Briefcase className="w-4 h-4 text-gray-500" />
                    <span className="font-medium text-gray-700">{pos.name}</span>
                    <span className="text-xs text-gray-400">({filteredEmps.length})</span>
                  </div>
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-gray-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-gray-400" />
                  )}
                </button>

                {isExpanded && (
                  <div className="border-t border-gray-200">
                    {filteredEmps.map(emp => {
                      const isInBranch = isEmployeeInBranch(emp.id);
                      const empName = getEmployeeName(emp);
                      const isPendingDismissal = emp.current_status === 'pending_dismissal';

                      return (
                        <button
                          key={emp.id}
                          onClick={() => !isInBranch && onSelect(emp.id, pos.id)}
                          disabled={isInBranch}
                          className={`w-full flex items-center justify-between px-4 py-3 text-left transition-colors ${
                            isInBranch
                              ? 'bg-gray-50 cursor-not-allowed'
                              : 'hover:bg-blue-50'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            {emp.photo_url ? (
                              <img
                                src={emp.photo_url}
                                alt={empName}
                                className={`w-10 h-10 rounded-full object-cover flex-shrink-0 border-2 ${
                                  isInBranch ? 'border-gray-300 opacity-50' : 'border-gray-200'
                                }`}
                              />
                            ) : (
                              <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                isInBranch
                                  ? 'bg-gray-200'
                                  : isPendingDismissal
                                    ? 'bg-gradient-to-br from-amber-500 to-orange-500'
                                    : 'bg-gradient-to-br from-blue-500 to-cyan-500'
                              }`}>
                                <User className={`w-5 h-5 ${isInBranch ? 'text-gray-400' : 'text-white'}`} />
                              </div>
                            )}
                            <div>
                              <div className={`font-medium ${isInBranch ? 'text-gray-400' : 'text-gray-900'}`}>
                                {empName}
                              </div>
                              {isPendingDismissal && emp.dismissal_date && (
                                <div className="text-xs text-amber-600">
                                  Увольнение: {new Date(emp.dismissal_date).toLocaleDateString('ru-RU')}
                                </div>
                              )}
                              {isInBranch && (
                                <div className="text-xs text-amber-600 flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  Уже в графике
                                </div>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
