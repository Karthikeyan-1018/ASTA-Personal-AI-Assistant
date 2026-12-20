import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
} from 'react-native';
import { useTheme } from '../../theme/themeContext';
import { useTasks } from '../../hooks/useTasksContext';
import { useNavigation } from '../../navigation/NavigationContext';
import { TaskCard } from '../../components/tasks/TaskCard';
import { getMonthDays, getWeekDays, formatDateWithWeekday, formatLocalDate, parseLocalDate } from '../../utils/dateUtils';
import { Icon } from '../../components/common/Icon';
import { CalendarSyncControls } from '../../components/CalendarSyncControls';
import { CalendarEvent, getCalendarEvents } from '../../database/localPlanner';

type CalendarViewMode = 'month' | 'week';

export const CalendarScreen: React.FC = () => {
  const { colors, borderRadius, spacing } = useTheme();
  const { tasks, toggleTask } = useTasks();
  const { openModal } = useNavigation();

  const today = new Date();
  const todayStr = formatLocalDate(today);

  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonthIndex, setCurrentMonthIndex] = useState(today.getMonth()); // 0-11
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [eventError, setEventError] = useState('');
  const refreshEvents = useCallback(async () => {
    try { setEvents(await getCalendarEvents()); setEventError(''); }
    catch { setEventError('Could not load imported events.'); }
  }, []);
  useEffect(() => { void refreshEvents(); }, [refreshEvents]);
  const selectedEvents = events.filter((event) =>
    formatLocalDate(new Date(event.start_at)) <= selectedDate &&
    formatLocalDate(new Date(Date.parse(event.end_at) - 1)) >= selectedDate);

  // Month navigation
  const prevMonth = () => {
    if (currentMonthIndex === 0) {
      setCurrentMonthIndex(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonthIndex((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (currentMonthIndex === 11) {
      setCurrentMonthIndex(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonthIndex((m) => m + 1);
    }
  };

  const monthName = new Date(currentYear, currentMonthIndex, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  // Calculate task indicators: map date -> count
  const taskCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (t.due_date) {
        map.set(t.due_date, (map.get(t.due_date) || 0) + 1);
      }
      if (t.scheduled_start) {
        const date = formatLocalDate(new Date(t.scheduled_start));
        if (date !== t.due_date) map.set(date, (map.get(date) || 0) + 1);
      }
    }
    for (const event of events) {
      const date = formatLocalDate(new Date(event.start_at));
      map.set(date, (map.get(date) || 0) + 1);
    }
    return map;
  }, [tasks, events]);

  const monthDays = useMemo(
    () => getMonthDays(currentYear, currentMonthIndex),
    [currentYear, currentMonthIndex]
  );
  const weekDays = useMemo(() => getWeekDays(parseLocalDate(selectedDate)), [selectedDate]);
  const weekOverview = useMemo(() => Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(today);
    date.setDate(today.getDate() + offset);
    const dateStr = formatLocalDate(date);
    const openTaskCount = tasks.filter((task) =>
      task.due_date === dateStr && !task.is_completed && task.status !== 'cancelled'
    ).length;
    return {
      dateStr,
      weekday: date.toLocaleDateString('en-US', { weekday: 'short' }),
      day: date.getDate(),
      openTaskCount,
    };
  }), [tasks, todayStr]);

  // Tasks for the selected date
  const selectedDayTasks = useMemo(() => {
    return tasks.filter((t) => t.due_date === selectedDate ||
      (t.scheduled_start && formatLocalDate(new Date(t.scheduled_start)) === selectedDate));
  }, [tasks, selectedDate]);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.content, { paddingBottom: 150 }]}
      showsVerticalScrollIndicator={false}
    >
      {/* Header and View Mode Toggle */}
      <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingTop: spacing.md }]}>
        <View>
          <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Calendar</Text>
          <Text style={[styles.monthLabel, { color: colors.textSecondary }]}>{monthName}</Text>
        </View>

        <View style={styles.rightControls}>
          {/* Mode Switcher */}
          <View style={[styles.toggleWrap, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.sm }]}>
            <Pressable
              onPress={() => setViewMode('month')}
              style={[
                styles.toggleBtn,
                { backgroundColor: viewMode === 'month' ? colors.accent : 'transparent', borderRadius: borderRadius.xs },
              ]}
            >
              <Text style={[styles.toggleText, { color: viewMode === 'month' ? '#FFFFFF' : colors.textSecondary }]}>
                Month
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setViewMode('week')}
              style={[
                styles.toggleBtn,
                { backgroundColor: viewMode === 'week' ? colors.accent : 'transparent', borderRadius: borderRadius.xs },
              ]}
            >
              <Text style={[styles.toggleText, { color: viewMode === 'week' ? '#FFFFFF' : colors.textSecondary }]}>
                Week
              </Text>
            </Pressable>
          </View>

          {/* Month Steppers */}
          <View style={styles.navArrows}>
            <Pressable
              onPress={prevMonth}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              style={[styles.arrowBtn, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.xs }]}
            >
              <Text style={[styles.arrowText, { color: colors.textPrimary }]}>‹</Text>
            </Pressable>
            <Pressable
              onPress={nextMonth}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              style={[styles.arrowBtn, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.xs }]}
            >
              <Text style={[styles.arrowText, { color: colors.textPrimary }]}>›</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Calendar Grid / Strip */}
      <View
        style={[
          styles.calendarCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.cardBorder,
            borderRadius: borderRadius.lg,
            marginHorizontal: spacing.lg,
          },
        ]}
      >
        {/* Days of week header */}
        <View style={styles.weekHeader}>
          {['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => (
            <Text key={d} style={[styles.weekDayHeader, { color: colors.textMuted }]}>
              {d}
            </Text>
          ))}
        </View>

        {viewMode === 'month' ? (
          <View style={styles.monthGrid}>
            {monthDays.map((item, idx) => {
              const isSelected = item.dateStr === selectedDate;
              const isToday = item.dateStr === todayStr;
              const taskCount = taskCountByDate.get(item.dateStr) || 0;

              return (
                <Pressable
                  key={`${item.dateStr}-${idx}`}
                  onPress={() => setSelectedDate(item.dateStr)}
                  style={[
                    styles.dayCell,
                    {
                      backgroundColor: isSelected
                        ? colors.accent
                        : isToday
                        ? colors.surfaceSubtle
                        : 'transparent',
                      borderRadius: borderRadius.sm,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNumber,
                      {
                        color: isSelected
                          ? '#FFFFFF'
                          : item.isCurrentMonth
                          ? colors.textPrimary
                          : colors.textMuted,
                        fontWeight: isToday || isSelected ? '800' : '500',
                      },
                    ]}
                  >
                    {item.day}
                  </Text>

                  {/* Task indicator dot */}
                  {taskCount > 0 ? (
                    <View
                      style={[
                        styles.taskDot,
                        {
                          backgroundColor: isSelected ? '#FFFFFF' : colors.accentLight,
                        },
                      ]}
                    />
                  ) : (
                    <View style={styles.emptyDot} />
                  )}
                </Pressable>
              );
            })}
          </View>
        ) : (
          /* Week Strip View */
          <View style={styles.weekStrip}>
            {weekDays.map((item) => {
              const isSelected = item.dateStr === selectedDate;
              const taskCount = taskCountByDate.get(item.dateStr) || 0;

              return (
                <Pressable
                  key={item.dateStr}
                  onPress={() => setSelectedDate(item.dateStr)}
                  style={[
                    styles.weekCell,
                    {
                      backgroundColor: isSelected ? colors.accent : colors.surfaceSubtle,
                      borderRadius: borderRadius.md,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.weekCellDayName,
                      { color: isSelected ? '#FFFFFF' : colors.textMuted },
                    ]}
                  >
                    {item.dayName}
                  </Text>
                  <Text
                    style={[
                      styles.weekCellDayNum,
                      { color: isSelected ? '#FFFFFF' : colors.textPrimary },
                    ]}
                  >
                    {item.dayNumber}
                  </Text>
                  {taskCount > 0 ? (
                    <View
                      style={[
                        styles.weekTaskDot,
                        { backgroundColor: isSelected ? '#FFFFFF' : colors.accentLight },
                      ]}
                    />
                  ) : (
                    <View style={styles.emptyDot} />
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {viewMode === 'month' ? (
        <View style={[styles.weekOverviewCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.lg, marginHorizontal: spacing.lg }]}>
          <Text style={[styles.weekOverviewTitle, { color: colors.textSecondary }]}>NEXT 7 DAYS</Text>
          <View style={styles.weekOverviewRow}>
            {weekOverview.map((day) => {
              const isSelected = selectedDate === day.dateStr;
              return (
                <Pressable
                  key={day.dateStr}
                  accessibilityRole="button"
                  accessibilityLabel={`${day.weekday}, ${day.day}: ${day.openTaskCount} open tasks`}
                  onPress={() => setSelectedDate(day.dateStr)}
                  style={[styles.weekOverviewDay, { backgroundColor: isSelected ? colors.accent : 'transparent', borderRadius: borderRadius.sm }]}
                >
                  <Text style={[styles.weekOverviewWeekday, { color: isSelected ? '#FFFFFF' : colors.textMuted }]}>{day.weekday}</Text>
                  <Text style={[styles.weekOverviewNumber, { color: isSelected ? '#FFFFFF' : colors.textPrimary }]}>{day.day}</Text>
                  {day.openTaskCount > 0 ? (
                    <Text style={[styles.weekOverviewCount, { color: isSelected ? '#FFFFFF' : colors.accentLight }]}>
                      {day.openTaskCount}
                    </Text>
                  ) : <View style={styles.weekOverviewCountSpacer} />}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <CalendarSyncControls onChanged={refreshEvents} />
      {!!eventError && <Text style={{ color: colors.warning, paddingHorizontal: spacing.lg }}>{eventError}</Text>}
      {/* Selected Day Header & Add Task CTA */}
      <View style={[styles.agendaHeaderRow, { paddingHorizontal: spacing.lg }]}>
        <View>
          <Text style={[styles.agendaTitle, { color: colors.textPrimary }]}>
            Agenda · {formatDateWithWeekday(selectedDate)}
          </Text>
          <Text style={[styles.agendaSubtitle, { color: colors.textSecondary }]}>
            {selectedDayTasks.length + selectedEvents.length} items scheduled
          </Text>
        </View>

        <Pressable
          onPress={() => openModal({ type: 'create_task', initialDate: selectedDate })}
          style={[
            styles.addForDateBtn,
            { backgroundColor: colors.accent, borderRadius: borderRadius.sm },
          ]}
        >
          <Text style={styles.addForDateText}>＋ Add for this day</Text>
        </Pressable>
      </View>

      {/* Selected Day Task List */}
      <View style={{ paddingHorizontal: spacing.lg }}>
        {selectedDayTasks.length === 0 && selectedEvents.length === 0 ? (
          <View
            style={[
              styles.emptyDayCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: borderRadius.lg,
              },
            ]}
          >
            <Text style={styles.emptyDayIcon}>◷</Text>
            <Text style={[styles.emptyDayTitle, { color: colors.textPrimary }]}>Nothing scheduled</Text>
            <Text style={[styles.emptyDaySub, { color: colors.textMuted }]}>
              You have no deadlines due on {formatDateWithWeekday(selectedDate)}.
            </Text>
          </View>
        ) : (
          selectedDayTasks.map((task) => (
            <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />
          ))
        )}
        {selectedEvents.map((event) => <Pressable key={event.id}
          onPress={() => Alert.alert(event.title, new Date(event.start_at).toLocaleString() + ' – ' +
            new Date(event.end_at).toLocaleString() + '\n' + (event.calendar_name || 'Device calendar'))}
          style={{ padding: 14, marginBottom: 8, borderWidth: 1, borderColor: colors.cardBorder,
            backgroundColor: colors.surface, borderRadius: borderRadius.md }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{event.title}</Text>
          <Text style={{ color: colors.textSecondary }}>{new Date(event.start_at).toLocaleString()} · {event.calendar_name}</Text>
        </Pressable>)}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingTop: 4,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  screenTitle: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  monthLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toggleWrap: {
    flexDirection: 'row',
    padding: 3,
  },
  toggleBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  toggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  navArrows: {
    flexDirection: 'row',
    gap: 4,
  },
  arrowBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  calendarCard: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 20,
  },
  weekOverviewCard: {
    borderWidth: 1,
    padding: 12,
    marginBottom: 18,
  },
  weekOverviewTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
  },
  weekOverviewRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  weekOverviewDay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  weekOverviewWeekday: {
    fontSize: 9,
    fontWeight: '700',
  },
  weekOverviewNumber: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 3,
  },
  weekOverviewCount: {
    fontSize: 9,
    fontWeight: '800',
    marginTop: 2,
  },
  weekOverviewCountSpacer: {
    height: 13,
    marginTop: 2,
  },
  weekHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginBottom: 8,
  },
  weekDayHeader: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    flex: 1,
    textAlign: 'center',
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  dayCell: {
    width: '14.2857%',
    flexBasis: '14.2857%',
    maxWidth: '14.2857%',
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
  },
  dayNumber: {
    fontSize: 13,
  },
  taskDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 2,
  },
  emptyDot: {
    width: 4,
    height: 4,
    marginTop: 2,
  },
  weekStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  weekCell: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
  },
  weekCellDayName: {
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 2,
  },
  weekCellDayNum: {
    fontSize: 14,
    fontWeight: '800',
  },
  weekTaskDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 4,
  },
  agendaHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  agendaTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  agendaSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  addForDateBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  addForDateText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  emptyDayCard: {
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  emptyDayIcon: {
    fontSize: 24,
    color: '#6366F1',
    marginBottom: 6,
  },
  emptyDayTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptyDaySub: {
    fontSize: 12,
    marginTop: 3,
  },
});
