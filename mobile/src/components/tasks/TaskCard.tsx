import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useTheme } from '../../theme/themeContext';
import { LocalTask } from '../../types/task';
import { Badge } from '../common/Badge';
import { formatFriendlyDate, formatLocalDate } from '../../utils/dateUtils';
import { useNavigation } from '../../navigation/NavigationContext';

interface TaskCardProps {
  task: LocalTask;
  onToggle: (localId: string) => void;
  onPress?: (task: LocalTask) => void;
}

export const TaskCard: React.FC<TaskCardProps> = ({ task, onToggle, onPress }) => {
  const { colors, borderRadius, spacing } = useTheme();
  const { openModal } = useNavigation();

  const handleCardPress = () => {
    if (onPress) onPress(task);
    else openModal({ type: 'task_details', taskId: task.local_id });
  };

  const isCompleted = task.is_completed || task.status === 'completed';
  const isOverdue = Boolean(
    task.due_date && task.due_date < formatLocalDate() && !isCompleted && task.status !== 'cancelled'
  );
  const friendlyDueDate = formatFriendlyDate(task.due_date);
  const completionDate = new Date(task.completed_at || task.updated_at);
  const completionLabel = (() => {
    if (!isCompleted || Number.isNaN(completionDate.getTime())) return null;
    const today = formatLocalDate();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const completedDay = formatLocalDate(completionDate);
    const dayLabel = completedDay === today ? 'today' : completedDay === formatLocalDate(yesterday)
      ? 'yesterday'
      : completionDate.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const time = completionDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `Completed ${dayLabel}, ${time}`;
  })();
  const completedSubtasks = task.subtasks.filter((s) => s.is_completed).length;
  const totalSubtasks = task.subtasks.length;

  return (
    <Pressable
      onPress={handleCardPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.cardBorder,
          borderRadius: borderRadius.lg,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      {/* Priority accent strip on left */}
      <View
        style={[
          styles.priorityStrip,
          {
            backgroundColor:
              task.priority === 'urgent'
                ? colors.priorityUrgent
                : task.priority === 'high'
                ? colors.priorityHigh
                : task.priority === 'medium'
                ? colors.priorityMedium
                : colors.priorityLow,
          },
        ]}
      />

      <View style={styles.contentWrap}>
        <View style={styles.topRow}>
          {/* Checkbox */}
          <Pressable
            hitSlop={12}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isCompleted }}
            accessibilityLabel={`${isCompleted ? 'Reopen' : 'Complete'} task: ${task.title}`}
            accessibilityHint={isCompleted ? 'Moves this task back to active tasks' : 'Moves this task into completed tasks'}
            onPress={(event) => {
              event.stopPropagation();
              onToggle(task.local_id);
            }}
            style={({ pressed }) => [
              styles.checkbox,
              {
                borderColor: isCompleted ? colors.success : colors.borderStrong,
                backgroundColor: isCompleted ? colors.success : 'transparent',
                borderRadius: borderRadius.xs,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            {isCompleted ? <Text style={styles.checkIcon}>✓</Text> : null}
          </Pressable>

          {/* Title & Description */}
          <View style={styles.titleArea}>
            <Text
              style={[
                styles.titleText,
                {
                  color: isCompleted ? colors.textMuted : colors.textPrimary,
                  textDecorationLine: isCompleted ? 'line-through' : 'none',
                },
              ]}
              numberOfLines={2}
            >
              {task.title}
            </Text>

            {task.description ? (
              <Text
                style={[styles.descriptionText, { color: colors.textSecondary }]}
                numberOfLines={2}
              >
                {task.description}
              </Text>
            ) : null}
          </View>
        </View>

        {/* Badges & Meta info */}
        <View style={styles.metaRow}>
          <Badge type="category" category={task.category} />
          <Badge type="priority" priority={task.priority} />
          {task.tags.map((tag, index) => (
            <View key={`${tag}-${index}`} style={[styles.tagBadge, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.xs }]}>
              <Text numberOfLines={1} style={[styles.tagText, { color: colors.textSecondary }]}>#{tag}</Text>
            </View>
          ))}

          {completionLabel ? (
            <View accessibilityLabel={`${completionLabel}. Full timestamp ${completionDate.toISOString()}`} style={[styles.dueBadge, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.xs }]}>
              <Text style={[styles.dueText, { color: colors.textSecondary }]}>✓ {completionLabel}</Text>
            </View>
          ) : task.due_date ? (
            <View style={[styles.dueBadge, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.xs }]}>
              <Text style={[styles.dueText, { color: colors.textSecondary }]}>
                ◷ {friendlyDueDate}
                {task.due_time ? ` ${task.due_time}` : ''}
              </Text>
            </View>
          ) : null}

          {task.scheduled_start && !isCompleted ? (
            <View style={[styles.dueBadge, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.xs }]}>
              <Text style={[styles.dueText, { color: colors.accentLight }]}>
                Scheduled {new Date(task.scheduled_start).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          ) : null}
          {isOverdue ? (
            <Badge
              type="custom"
              label="OVERDUE"
              color={colors.danger}
              backgroundColor={colors.isDark ? 'rgba(239, 68, 68, 0.18)' : 'rgba(220, 38, 38, 0.1)'}
            />
          ) : null}

          {totalSubtasks > 0 ? (
            <View style={[styles.subtaskBadge, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.xs }]}>
              <Text style={[styles.subtaskText, { color: colors.textMuted }]}>
                {completedSubtasks}/{totalSubtasks}
              </Text>
            </View>
          ) : null}

          <View style={styles.syncWrap}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Task sync status: ${task.sync_state.replace('_', ' ')}. Tap for sync details.`}
            onPress={(event) => {
              event.stopPropagation();
              openModal({ type: 'sync_status' });
            }}
            hitSlop={6}
          >
            <Badge
              type="sync"
              syncState={task.sync_state}
              label={
                isCompleted && task.sync_state === 'pending_sync'
                  ? 'DONE · WAITING TO SYNC'
                  : isCompleted && task.sync_state === 'sync_failed'
                  ? 'DONE · SYNC FAILED'
                  : undefined
              }
            />
          </Pressable>
          </View>
        </View>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderWidth: 1,
    marginBottom: 10,
    overflow: 'hidden',
  },
  priorityStrip: {
    width: 4,
  },
  contentWrap: {
    flex: 1,
    padding: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkIcon: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  titleArea: {
    flex: 1,
  },
  titleText: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  descriptionText: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  dueBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  tagBadge: { maxWidth: 150, paddingHorizontal: 7, paddingVertical: 3 },
  tagText: { fontSize: 10, fontWeight: '600' },
  dueText: {
    fontSize: 10,
    fontWeight: '600',
  },
  subtaskBadge: {
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  subtaskText: {
    fontSize: 10,
    fontWeight: '700',
  },
  syncWrap: {
    marginLeft: 'auto',
  },
});
