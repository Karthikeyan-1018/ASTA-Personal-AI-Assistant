import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
  Pressable,
} from 'react-native';
import { secureStorage } from '../../services/secureStorage';
import { useTheme } from '../../theme/themeContext';
import { useTasks } from '../../hooks/useTasksContext';
import { useNavigation } from '../../navigation/NavigationContext';
import { TaskCard } from '../../components/tasks/TaskCard';
import { TemplatePicker } from '../../components/tasks/TemplatePicker';
import { TaskCategory, TaskFilter, TaskSortOption, LocalTask } from '../../types/task';
import { Icon } from '../../components/common/Icon';
import { formatLocalDate } from '../../utils/dateUtils';
import { groupMobileCompletedTasks, pageMobileOlderTasks, MobileCompletionGroupKey } from '../../utils/completedTaskGroups';

const GROUPS: { key: MobileCompletionGroupKey; label: string }[] = [
  { key: 'today', label: 'Completed today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'thisWeek', label: 'Earlier this week' },
  { key: 'older', label: 'Older' },
];
const GROUP_STATE_KEY = 'asta.mobile.task-completion-groups.v1';

const FILTERS: { id: TaskFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'important', label: 'Important' },
  { id: 'completed', label: 'Completed' },
];

const CATEGORIES: { id: TaskCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All Categories' },
  { id: 'college', label: 'College' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'exams', label: 'Exams' },
  { id: 'projects', label: 'Projects' },
  { id: 'personal', label: 'Personal' },
  { id: 'meetings', label: 'Meetings' },
  { id: 'learning', label: 'Learning' },
  { id: 'other', label: 'Other' },
];

export const TasksScreen: React.FC = () => {
  const { colors, borderRadius, spacing } = useTheme();
  const { tasks, toggleTask } = useTasks();
  const { openModal, switchTab } = useNavigation();

  const [activeFilter, setActiveFilter] = useState<TaskFilter>('all');
  const [selectedCategory, setSelectedCategory] = useState<TaskCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<TaskSortOption>('created_at');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<MobileCompletionGroupKey, boolean>>({ today: false, yesterday: true, thisWeek: true, older: true });
  const [olderVisibleCount, setOlderVisibleCount] = useState(10);

  useEffect(() => {
    secureStorage.getItemAsync(GROUP_STATE_KEY).then((stored) => {
      if (stored) setCollapsedGroups((current) => ({ ...current, ...JSON.parse(stored) }));
    }).catch(() => {});
  }, []);

  const toggleGroup = (key: MobileCompletionGroupKey) => {
    setCollapsedGroups((current) => {
      const next = { ...current, [key]: !current[key] };
      secureStorage.setItemAsync(GROUP_STATE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const todayStr = formatLocalDate();

  // Filter & sort logic
  const filteredTasks = useMemo(() => {
    let result = tasks.filter((task) => {
      // 1. Text Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = task.title.toLowerCase().includes(q);
        const matchDesc = task.description?.toLowerCase().includes(q) || false;
        const matchTags = task.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchTitle && !matchDesc && !matchTags) return false;
      }

      // 2. Category Filter
      if (selectedCategory !== 'all' && task.category !== selectedCategory) {
        return false;
      }

      // 3. Tab Filter
      switch (activeFilter) {
        case 'today':
          return task.due_date === todayStr && !task.is_completed;
        case 'upcoming':
          return Boolean(task.due_date && task.due_date > todayStr && !task.is_completed);
        case 'overdue':
          return Boolean(task.due_date && task.due_date < todayStr && !task.is_completed);
        case 'completed':
          return task.is_completed;
        case 'important':
          return (task.priority === 'urgent' || task.priority === 'high') && !task.is_completed;
        case 'all':
        default:
          return true;
      }
    });

    // Sort
    result.sort((a, b) => {
      switch (sortOption) {
        case 'due_date':
          if (!a.due_date) return 1;
          if (!b.due_date) return -1;
          return a.due_date.localeCompare(b.due_date);
        case 'priority': {
          const pOrder = { urgent: 4, high: 3, medium: 2, low: 1 };
          return pOrder[b.priority] - pOrder[a.priority];
        }
        case 'title':
          return a.title.localeCompare(b.title);
        case 'created_at':
        default:
          return b.created_at.localeCompare(a.created_at);
      }
    });

    return result;
  }, [tasks, activeFilter, selectedCategory, searchQuery, sortOption, todayStr]);

  const isCompleted = (task: LocalTask) => task.is_completed || task.status === 'completed';
  const activeTasks = useMemo(() => filteredTasks.filter((task) => !isCompleted(task) && task.status !== 'cancelled').sort((a, b) => {
    if (!a.due_date && b.due_date) return 1;
    if (a.due_date && !b.due_date) return -1;
    const due = (a.due_date || '').localeCompare(b.due_date || '');
    if (due) return due;
    const order = { urgent: 4, high: 3, medium: 2, low: 1 };
    return order[b.priority] - order[a.priority];
  }), [filteredTasks]);
  const completedTasks = useMemo(() => filteredTasks.filter(isCompleted), [filteredTasks]);
  const completionGroups = useMemo(() => groupMobileCompletedTasks(completedTasks), [completedTasks]);
  useEffect(() => setOlderVisibleCount(10), [activeFilter, searchQuery, selectedCategory]);

  const cycleSort = () => {
    const opts: TaskSortOption[] = ['created_at', 'due_date', 'priority', 'title'];
    const idx = opts.indexOf(sortOption);
    setSortOption(opts[(idx + 1) % opts.length]);
  };

  const sortLabels: Record<TaskSortOption, string> = {
    created_at: 'Recent',
    due_date: 'Deadline',
    priority: 'Priority',
    title: 'A-Z',
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <TemplatePicker />
      {/* Search & Header Bar */}
      <View style={[styles.headerArea, { paddingHorizontal: spacing.lg, paddingTop: spacing.md }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Tasks</Text>
          <View style={styles.headerActions}>
            <Pressable
              onPress={cycleSort}
              accessibilityRole="button"
              accessibilityLabel={`Sort tasks by ${sortLabels[sortOption]}`}
              style={[
                styles.sortBtn,
                { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.sm },
              ]}
            >
              <Icon name="sort" size={14} color={colors.textSecondary} />
              <Text style={[styles.sortBtnText, { color: colors.textSecondary }]}>
                {sortLabels[sortOption]}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => switchTab('profile')}
              accessibilityRole="button"
              accessibilityLabel="Open settings and profile"
              style={({ pressed }) => [
                styles.settingsBtn,
                { backgroundColor: colors.surfaceSubtle, borderColor: colors.border, borderRadius: borderRadius.sm, opacity: pressed ? 0.75 : 1 },
              ]}
            >
              <Icon name="settings" size={17} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>

        {/* Search Input */}
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: colors.inputBackground,
              borderColor: colors.inputBorder,
              borderRadius: borderRadius.md,
            },
          ]}
        >
          <Icon name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search tasks, notes, or tags…"
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
          {searchQuery.length > 0 ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Icon name="close" size={14} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Main Filter Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        style={styles.filterScroll}
        contentContainerStyle={[styles.filterScrollContent, { paddingLeft: spacing.lg, paddingRight: spacing.lg + 20 }]}
      >
        {FILTERS.map((f) => {
          const isActive = activeFilter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setActiveFilter(f.id)}
              style={[
                styles.filterTab,
                {
                  backgroundColor: isActive ? colors.accent : colors.surfaceSubtle,
                  borderRadius: borderRadius.sm,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterTabText,
                  { color: isActive ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Category Pills Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
        style={styles.categoryScroll}
        contentContainerStyle={[styles.categoryScrollContent, { paddingLeft: spacing.lg, paddingRight: spacing.lg + 20 }]}
      >
        {CATEGORIES.map((cat) => {
          const isSelected = selectedCategory === cat.id;
          return (
            <Pressable
              key={cat.id}
              onPress={() => setSelectedCategory(cat.id)}
              style={[
                styles.categoryPill,
                {
                  borderColor: isSelected ? colors.accent : colors.border,
                  backgroundColor: isSelected
                    ? colors.isDark
                      ? 'rgba(99, 102, 241, 0.18)'
                      : '#EEF2FF'
                    : 'transparent',
                  borderRadius: borderRadius.full,
                },
              ]}
            >
              <Text
                style={[
                  styles.categoryPillText,
                  { color: isSelected ? colors.accentLight : colors.textMuted },
                ]}
              >
                {cat.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Task List */}
      <ScrollView
        style={styles.listArea}
        contentContainerStyle={[styles.listContent, { paddingBottom: 120, paddingHorizontal: spacing.lg }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.countRow}>
          <Text style={[styles.countLabel, { color: colors.textMuted }]}>
            {filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'}
          </Text>
        </View>

        {(activeFilter === 'all' || activeFilter === 'completed') ? (
          <>
            {activeFilter === 'all' && (activeTasks.length > 0 ? activeTasks.map((task) => <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />) : (
              <View style={[styles.caughtUp, { borderColor: colors.border, backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.md }]}>
                <Text style={[styles.countLabel, { color: colors.textSecondary }]}>All caught up</Text>
                <Pressable onPress={() => openModal({ type: 'create_task' })} accessibilityRole="button" style={[styles.newTaskLink, { backgroundColor: colors.accent, borderRadius: borderRadius.sm }]}><Text style={styles.createBtnText}>＋ New Task</Text></Pressable>
              </View>
            ))}
            {GROUPS.map(({ key, label }) => {
              const groupTasks = completionGroups[key];
              if (!groupTasks.length) return null;
              const expanded = !collapsedGroups[key];
              const visibleTasks = key === 'older' ? pageMobileOlderTasks(groupTasks, olderVisibleCount) : groupTasks;
              return <View key={key} style={styles.completionGroup}>
                <Pressable onPress={() => toggleGroup(key)} accessibilityRole="button" accessibilityState={{ expanded }} style={[styles.groupHeader, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: borderRadius.md }]}>
                  <Text style={[styles.groupTitle, { color: colors.textPrimary }]}>{expanded ? '⌄' : '›'}  {label} ({groupTasks.length})</Text>
                </Pressable>
                {expanded && <View style={styles.groupTasks}>
                  {visibleTasks.map((task) => <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />)}
                  {key === 'older' && visibleTasks.length < groupTasks.length && <Pressable onPress={() => setOlderVisibleCount((count) => Math.min(count + 10, groupTasks.length))} accessibilityRole="button" style={[styles.showMore, { borderColor: colors.border, backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.md }]}><Text style={[styles.showMoreText, { color: colors.accentLight }]}>Show 10 more</Text></Pressable>}
                  {key === 'older' && olderVisibleCount > 10 && <Pressable onPress={() => setOlderVisibleCount(10)} accessibilityRole="button" style={styles.showLess}><Text style={[styles.showMoreText, { color: colors.textSecondary }]}>Show less</Text></Pressable>}
                </View>}
              </View>;
            })}
          </>
        ) : filteredTasks.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: borderRadius.lg,
              },
            ]}
          >
            <Text style={styles.emptyIcon}>✓</Text>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>No tasks found</Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {searchQuery
                ? 'Try a different search keyword.'
                : 'No tasks match this filter. Tap below to create one.'}
            </Text>
            <Pressable
              onPress={() => openModal({ type: 'create_task' })}
              style={[
                styles.createBtn,
                { backgroundColor: colors.accent, borderRadius: borderRadius.sm },
              ]}
            >
              <Text style={styles.createBtnText}>＋ Create New Task</Text>
            </Pressable>
          </View>
        ) : (
          filteredTasks.map((task) => (
            <TaskCard key={task.local_id} task={task} onToggle={toggleTask} />
          ))
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerArea: {
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  screenTitle: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    minWidth: 88,
    paddingHorizontal: 12,
  },
  settingsBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  sortBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  filterScroll: {
    maxHeight: 38,
    marginBottom: 8,
  },
  filterScrollContent: {
    gap: 8,
    alignItems: 'center',
  },
  filterTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  categoryScroll: {
    maxHeight: 34,
    marginBottom: 10,
  },
  categoryScrollContent: {
    gap: 6,
    alignItems: 'center',
  },
  categoryPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  listArea: {
    flex: 1,
  },
  listContent: {
    paddingTop: 6,
  },
  countRow: {
    marginBottom: 10,
  },
  countLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  emptyCard: {
    padding: 30,
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    marginTop: 10,
  },
  emptyIcon: {
    fontSize: 28,
    color: '#6366F1',
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 240,
    lineHeight: 18,
  },
  createBtn: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  createBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  caughtUp: {
    minHeight: 54,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  newTaskLink: { paddingHorizontal: 12, paddingVertical: 9 },
  completionGroup: { marginTop: 10 },
  groupHeader: { minHeight: 48, borderWidth: 1, justifyContent: 'center', paddingHorizontal: 14 },
  groupTitle: { fontSize: 13, fontWeight: '800' },
  groupTasks: { paddingTop: 10 },
  showMore: { minHeight: 48, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  showMoreText: { fontSize: 13, fontWeight: '800' },
  showLess: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
