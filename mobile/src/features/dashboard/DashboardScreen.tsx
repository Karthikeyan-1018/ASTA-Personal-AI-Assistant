import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
  NativeModules,
  Platform,
} from 'react-native';
import { useTheme } from '../../theme/themeContext';
import { useTasks } from '../../hooks/useTasksContext';
import { useNavigation } from '../../navigation/NavigationContext';
import { ProgressRing } from '../../components/common/ProgressRing';
import { TaskCard } from '../../components/tasks/TaskCard';
import { Icon, IconName } from '../../components/common/Icon';
import { Header } from '../../components/common/Header';
import { formatLocalDate, formatFriendlyDate } from '../../utils/dateUtils';
import { formatNextDue, getCompletionStreak, getDailyBrief, getNextTask } from '../../utils/dashboardData';

export const DashboardScreen: React.FC = () => {
  const { colors, borderRadius, spacing } = useTheme();
  const { tasks, toggleTask, isLoading, loadError, refreshTasks } = useTasks();
  const { switchTab, openModal } = useNavigation();
  const addHomeWidget = async () => {
    try {
      const supported = await NativeModules.AstaMobile?.requestHomeWidget();
      if (!supported) Alert.alert('Add ASTA Today', 'Touch and hold your phone’s home screen, choose Widgets, then find ASTA Today.');
    } catch {
      Alert.alert('Widget unavailable', 'Open your home screen’s Widgets menu and look for ASTA Today.');
    }
  };
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);

  const todayStr = formatLocalDate(now);
  const streak = getCompletionStreak(tasks, now);
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowStr = formatLocalDate(tomorrowDate);

  // Statistics calculation based on real local SQLite data
  const activeTasks = tasks.filter(
    (t) => !t.is_completed && t.status !== 'completed' && t.status !== 'cancelled'
  );
  
  const todayAllTasks = tasks.filter((t) => t.due_date === todayStr && t.status !== 'cancelled');
  const todayTasks = activeTasks.filter((t) => t.due_date === todayStr);
  const nextTask = todayTasks.length === 0 ? getNextTask(tasks, now) : null;
  const overdueTasks = activeTasks
    .filter((t) => t.due_date && t.due_date < todayStr)
    .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
  const tomorrowTasks = activeTasks.filter((t) => t.due_date === tomorrowStr);
  const todayCompleted = todayAllTasks.filter((t) => t.is_completed || t.status === 'completed').length;
  const todayRemaining = todayAllTasks.length - todayCompleted;
  const todayProgress = todayAllTasks.length > 0 ? todayCompleted / todayAllTasks.length : 0;

  const urgentTasks = activeTasks.filter(
    (t) => t.priority === 'urgent' || t.priority === 'high'
  );

  const upcomingTasks = activeTasks
    .filter((t) => t.due_date && t.due_date > todayStr)
    .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
    .slice(0, 4);

  const quickActions: { label: string; icon: IconName; onPress: () => void }[] = [
    {
      label: 'Focus Timer',
      icon: 'clock',
      onPress: () => openModal({ type: 'focus_mode' }),
    },
    {
      label: 'Quick Note',
      icon: 'notes',
      onPress: () => openModal({ type: 'notes' }),
    },
    {
      label: 'Analytics',
      icon: 'analytics',
      onPress: () => openModal({ type: 'analytics' }),
    },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.content, { paddingBottom: 150 }]}
      showsVerticalScrollIndicator={false}
    >
      <Header onSyncPress={() => openModal({ type: 'sync_status' })} />

      {!isLoading && !loadError && streak > 0 ? (
        <View style={[styles.streakChip, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.full }]}>
          <Icon name="flame" size={14} color={colors.warning} />
          <Text style={[styles.actionLabel, { color: colors.textPrimary }]}>{streak}-day streak</Text>
        </View>
      ) : null}

      {/* Daily Progress Card - Linear & Things 3 styled */}
      <View
        style={[
          styles.progressCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.cardBorder,
            borderRadius: borderRadius.xl,
          },
        ]}
      >
        <View style={styles.cardLeft}>
          <Text style={[styles.cardEyebrow, { color: colors.accentLight }]}>
            TODAY'S EXECUTION
          </Text>
          <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
            {todayAllTasks.length === 0 ? 'Nothing due today' : "Today's progress"}
          </Text>
          <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
            {todayAllTasks.length === 0
              ? 'Your schedule is clear. Add a task whenever you’re ready.'
              : `${todayCompleted} of ${todayAllTasks.length} tasks completed.`}
          </Text>

          {todayAllTasks.length > 0 ? (
            <View style={styles.progressStatsRow}>
              <View style={styles.statItem}>
                <Text style={[styles.statNum, { color: colors.textPrimary }]}>{todayAllTasks.length}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Today</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={[styles.statNum, { color: colors.success }]}>{todayCompleted}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Done</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={[styles.statNum, { color: colors.warning }]}>{todayRemaining}</Text>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Remaining</Text>
              </View>
            </View>
          ) : null}
        </View>

          <View style={styles.cardRight}>
            <ProgressRing
              progress={todayProgress}
              size={96}
              strokeWidth={9}
              color={colors.accentLight}
              centerText={`${Math.round(todayProgress * 100)}%`}
              subText="DONE"
            />
          </View>
      </View>

      <View style={[styles.briefCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.xl }]}>
        <View style={styles.briefHeading}>
          <Icon name="sparkles" size={16} color={colors.accentLight} />
          <Text style={[styles.actionLabel, { color: colors.textPrimary }]}>Daily AI brief</Text>
        </View>
        <Text numberOfLines={2} style={[styles.cardDesc, { color: colors.textSecondary }]}>
          {isLoading ? 'Loading your brief…' : loadError ? 'Brief unavailable until tasks are loaded.' : getDailyBrief(tasks, now)}
        </Text>
        {loadError ? (
          <Pressable onPress={() => void refreshTasks()}>
            <Text style={[styles.viewAllText, { color: colors.accentLight, marginTop: 8 }]}>Retry</Text>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => switchTab('asta')}>
            <Text style={[styles.viewAllText, { color: colors.accentLight, marginTop: 8 }]}>Ask ASTA ›</Text>
          </Pressable>
        )}
      </View>

      {/* Quick Action Buttons */}
      <View style={styles.quickActionsGrid}>
        {quickActions.map((qa) => (
          <Pressable
            key={qa.label}
            onPress={qa.onPress}
            style={({ pressed }) => [
              styles.actionTile,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: borderRadius.md,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.actionIconCircle,
                { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.sm },
              ]}
            >
              <Icon name={qa.icon} size={18} color={colors.accentLight} />
            </View>
            <Text style={[styles.actionLabel, { color: colors.textPrimary }]}>{qa.label}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}
        contentContainerStyle={styles.chipRow}>
        {([
          { label: 'Voice Note', icon: 'mic', action: () => openModal({ type: 'notes' }) },
          { label: 'Ask ASTA', icon: 'asta', action: () => switchTab('asta') },
          { label: 'Add Deadline', icon: 'calendar', action: () => openModal({ type: 'create_task', focusDueDate: true }) },
        ] as const).map((item) => (
          <Pressable key={item.label} accessibilityRole="button" onPress={item.action}
            style={[styles.actionChip, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, borderRadius: borderRadius.full }]}>
            <Icon name={item.icon} size={15} color={colors.accentLight} />
            <Text style={[styles.actionLabel, { color: colors.textPrimary }]}>{item.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {Platform.OS === 'android' && (
        <Pressable accessibilityRole="button" onPress={addHomeWidget}
          style={{ paddingHorizontal: spacing.lg, paddingVertical: 10 }}>
          <Text style={{ color: colors.accentLight, fontWeight: '700' }}>Add ASTA home widget</Text>
        </Pressable>
      )}

      {!isLoading && !loadError && nextTask ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Next up, ${nextTask.title}, ${formatNextDue(nextTask, now)}`}
          onPress={() => openModal({ type: 'task_details', taskId: nextTask.local_id })}
          style={[styles.nextCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.xl }]}
        >
          <Text style={[styles.cardEyebrow, { color: colors.accentLight }]}>NEXT UP</Text>
          <Text style={[styles.cardTitle, { color: colors.textPrimary }]} numberOfLines={2}>{nextTask.title}</Text>
          <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
            {formatFriendlyDate(nextTask.due_date)} · {nextTask.due_time || 'All day'}
          </Text>
          <Text style={[styles.actionLabel, { color: colors.accentLight, marginTop: 8 }]}>{formatNextDue(nextTask, now)} ›</Text>
        </Pressable>
      ) : null}

      {!isLoading && !loadError && todayTasks.length === 0 && !nextTask ? (
        <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.xl }]}>
          <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.full }]}>
            <Icon name="check" size={22} color={colors.accentLight} />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>All caught up</Text>
          <Text style={[styles.emptyDescription, { color: colors.textSecondary }]}>
            {tasks.length === 0
              ? 'No tasks on your list yet. Add one and ASTA will help you keep it on track.'
              : 'No active tasks right now. You can review completed work in Tasks.'}
          </Text>
          <Pressable onPress={() => openModal({ type: 'create_task' })} style={[styles.emptyButton, { backgroundColor: colors.accent }]}>
            <Text style={styles.emptyButtonText}>{tasks.length === 0 ? 'Create your first task' : 'Create a task'}</Text>
          </Pressable>
        </View>
      ) : null}

      {isLoading || loadError ? (
        <View style={[styles.emptyState, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.xl }]}>
          <Text style={[styles.emptyDescription, { color: colors.textSecondary }]}>
            {isLoading ? 'Loading your tasks…' : 'Could not load your tasks on this device.'}
          </Text>
          {loadError && !isLoading ? (
            <Pressable onPress={() => void refreshTasks()} style={[styles.emptyButton, { backgroundColor: colors.accent }]}>
              <Text style={styles.emptyButtonText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Urgent & Important Section (if any) */}
      {urgentTasks.length > 0 ? (
        <View style={styles.sectionWrap}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.fireIcon}>⚡</Text>
              <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>
                Important & Urgent
              </Text>
            </View>
            <Text style={[styles.sectionCount, { color: colors.priorityUrgent }]}>
              {urgentTasks.length}
            </Text>
          </View>

          {urgentTasks.slice(0, 3).map((task) => (
            <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />
          ))}
        </View>
      ) : null}

      {overdueTasks.length > 0 ? (
        <View style={styles.sectionWrap}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeading, { color: colors.priorityUrgent }]}>Overdue</Text>
            <Text style={[styles.sectionCount, { color: colors.priorityUrgent }]}>{overdueTasks.length}</Text>
          </View>
          {overdueTasks.slice(0, 4).map((task) => <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />)}
        </View>
      ) : null}

      {/* Today's Tasks */}
      {todayTasks.length > 0 ? <View style={styles.sectionWrap}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>Today's Agenda</Text>
          <Pressable onPress={() => switchTab('tasks')}>
            <Text style={[styles.viewAllText, { color: colors.accentLight }]}>View all ›</Text>
          </Pressable>
        </View>

        {todayTasks.map((task) => (
          <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />
        ))}
      </View> : null}

      {tomorrowTasks.length > 0 ? (
        <View style={styles.sectionWrap}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>Tomorrow</Text>
            <Text style={[styles.sectionCount, { color: colors.textMuted }]}>{tomorrowTasks.length}</Text>
          </View>
          {tomorrowTasks.slice(0, 4).map((task) => <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />)}
        </View>
      ) : null}

      {/* Upcoming Deadlines */}
      {upcomingTasks.length > 0 ? (
        <View style={styles.sectionWrap}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionHeading, { color: colors.textPrimary }]}>
              Upcoming Deadlines
            </Text>
            <Pressable onPress={() => switchTab('calendar')}>
              <Text style={[styles.viewAllText, { color: colors.accentLight }]}>Calendar ›</Text>
            </Pressable>
          </View>

          {upcomingTasks.map((task) => (
            <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />
          ))}
        </View>
      ) : null}

    </ScrollView>
  );
};

const styles = StyleSheet.create({
  chipScroll: { flexGrow: 0, marginBottom: 16 },
  chipRow: { gap: 8 },
  actionChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9 },
  briefCard: { padding: 16, borderWidth: 1, marginBottom: 16 },
  briefHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nextCard: { padding: 18, borderWidth: 1, marginBottom: 22 },
  streakChip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 12 },
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
  },
  progressCard: {
    flexDirection: 'row',
    padding: 18,
    borderWidth: 1,
    marginBottom: 16,
    alignItems: 'center',
  },
  cardLeft: {
    flex: 1,
    paddingRight: 10,
  },
  cardRight: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 4,
  },
  cardDesc: {
    fontSize: 12,
    marginTop: 4,
    lineHeight: 17,
  },
  progressStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    gap: 12,
  },
  statItem: {
    alignItems: 'flex-start',
  },
  statNum: {
    fontSize: 16,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  statDivider: {
    width: 1,
    height: 18,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  quickActionsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 22,
  },
  actionTile: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
  },
  actionIconCircle: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  actionLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  sectionWrap: {
    marginBottom: 22,
  },
  emptyState: { alignItems: 'center', borderWidth: 1, padding: 22, marginBottom: 22 },
  emptyIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '800' },
  emptyDescription: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  emptyButton: { marginTop: 16, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 11 },
  emptyButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fireIcon: {
    fontSize: 16,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '800',
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
