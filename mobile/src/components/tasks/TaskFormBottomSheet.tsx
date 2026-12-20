import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Keyboard,
  findNodeHandle,
  GestureResponderEvent,
} from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useTheme } from '../../theme/themeContext';
import { useTasks } from '../../hooks/useTasksContext';
import { TaskCategory, TaskPriority } from '../../types/task';
import { Icon } from '../common/Icon';
import { formatLocalDate } from '../../utils/dateUtils';
import { parseTaskTags } from '../../utils/taskFields';

interface TaskFormBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  initialDate?: string;
  initialCategory?: string;
  focusDueDate?: boolean;
}

const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
const CATEGORIES: TaskCategory[] = [
  'college',
  'assignments',
  'exams',
  'projects',
  'personal',
  'meetings',
  'learning',
  'other',
];

type PickerMode = 'date' | 'time';

const parseLocalDate = (value: string): Date => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
};

const parseLocalTime = (value?: string): Date => {
  const now = new Date();
  if (!value) return now;
  const [hours, minutes] = value.split(':').map(Number);
  now.setHours(hours, minutes, 0, 0);
  return now;
};

const formatTime = (date: Date): string =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

export const TaskFormBottomSheet: React.FC<TaskFormBottomSheetProps> = ({
  visible,
  onClose,
  initialDate,
  initialCategory,
  focusDueDate,
}) => {
  const { colors, borderRadius, spacing } = useTheme();
  const { addNewTask } = useTasks();
  const titleInputRef = useRef<any>(null);
  const descriptionInputRef = useRef<any>(null);

  const dismissKeyboardOutsideInputs = (event: GestureResponderEvent) => {
    const target = Number(event.nativeEvent.target);
    const inputTargets = [titleInputRef, descriptionInputRef]
      .map((inputRef) => findNodeHandle(inputRef.current));
    if (!inputTargets.includes(target)) Keyboard.dismiss();
    return false;
  };

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState<TaskCategory>(
    initialCategory && CATEGORIES.includes(initialCategory as TaskCategory)
      ? (initialCategory as TaskCategory)
      : 'assignments'
  );
  const [dueDate, setDueDate] = useState(initialDate || formatLocalDate());
  const [dueTime, setDueTime] = useState('');
  const [tags, setTags] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [pickerMode, setPickerMode] = useState<PickerMode | null>(null);
  const [pickerValue, setPickerValue] = useState(new Date());

  useEffect(() => {
    if (visible) {
      if (initialDate) setDueDate(initialDate);
      if (initialCategory && CATEGORIES.includes(initialCategory as TaskCategory)) {
        setCategory(initialCategory as TaskCategory);
      }
    } else {
      setTitle('');
      setTitleError(false);
      setDescription('');
      setPriority('medium');
      setDueTime('');
      setTags('');
    }
  }, [visible, initialDate, initialCategory]);

  const handleSave = async () => {
    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const trimmedDueDate = dueDate.trim();
    const trimmedDueTime = dueTime.trim();

    if (!trimmedTitle) {
      setTitleError(true);
      Keyboard.dismiss();
      return;
    }

    if (trimmedTitle.length > 255) {
      Alert.alert('Title is too long', 'ASTA accepts task titles up to 255 characters. Shorten the title before saving.');
      return;
    }

    if (trimmedDescription.length > 5000) {
      Alert.alert('Description is too long', 'ASTA accepts descriptions up to 5,000 characters. Shorten the description before saving.');
      return;
    }

    if (trimmedDueDate) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmedDueDate);
      if (!match) {
        Alert.alert('Invalid date', 'Use the YYYY-MM-DD format, for example 2026-11-21.');
        return;
      }
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const isLeapYear = year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);
      const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) {
        Alert.alert('Invalid date', 'Enter a real calendar date, such as 2026-11-21.');
        return;
      }
    }

    if (trimmedDueTime && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(trimmedDueTime)) {
      Alert.alert('Invalid time', 'Enter a 24-hour time in HH:MM format, from 00:00 to 23:59.');
      return;
    }

    if (trimmedDueTime && !trimmedDueDate) {
      Alert.alert('Due date required', 'ASTA requires a due date when a due time is set. Add a date or clear the time.');
      return;
    }

    setIsSubmitting(true);
    try {
      await addNewTask({
        title: trimmedTitle,
        description: trimmedDescription || null,
        category,
        priority,
        due_date: trimmedDueDate || null,
        due_time: trimmedDueTime || null,
        tags: parseTaskTags(tags),
      });
      Keyboard.dismiss();
      onClose();
    } catch (err: any) {
      Alert.alert('Could not save task', err?.message || 'Local storage error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const setQuickDate = (daysFromToday: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysFromToday);
    setDueDate(formatLocalDate(d));
  };

  const openPicker = (mode: PickerMode) => {
    Keyboard.dismiss();
    const currentValue = mode === 'date' ? parseLocalDate(dueDate) : parseLocalTime(dueTime);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: currentValue,
        mode,
        display: mode === 'time' ? 'clock' : 'calendar',
        is24Hour: true,
        onChange: (event, selectedDate) => {
          if (event.type !== 'set' || !selectedDate) return;
          if (mode === 'date') setDueDate(formatLocalDate(selectedDate));
          else setDueTime(formatTime(selectedDate));
        },
      });
      return;
    }
    setPickerValue(currentValue);
    setPickerMode(mode);
  };

  const applyQuickTime = (time: string) => {
    Keyboard.dismiss();
    setDueTime(time);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}
      onShow={() => { if (focusDueDate) openPicker('date'); }}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View
          onStartShouldSetResponderCapture={dismissKeyboardOutsideInputs}
          style={[
            styles.sheetContainer,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderTopLeftRadius: borderRadius.xxl,
              borderTopRightRadius: borderRadius.xxl,
            },
          ]}
        >
          {/* Grab handle */}
          <View style={[styles.grabHandle, { backgroundColor: colors.borderStrong }]} />

          {/* Header */}
          <View style={styles.sheetHeader}>
            <View>
              <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>Quick Create Task</Text>
              <Text style={[styles.sheetSubtitle, { color: colors.textMuted }]}>
                Saves offline to phone immediately
              </Text>
            </View>
            <Pressable
              onPress={() => { Keyboard.dismiss(); onClose(); }}
              style={[styles.closeButton, { backgroundColor: colors.surfaceSubtle }]}
            >
              <Icon name="close" size={16} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* Keep the title visible while the options below scroll. */}
            <TextInput
              ref={titleInputRef}
              value={title}
              onChangeText={(value) => { setTitle(value); setTitleError(false); }}
              onBlur={() => { if (!title.trim()) setTitleError(true); }}
              maxLength={255}
              placeholder="What needs to be done?"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.titleInput,
                {
                  color: colors.textPrimary,
                  borderBottomColor: colors.border,
                },
              ]}
              returnKeyType="next"
            />
            {titleError && !title.trim() ? (
              <Text style={[styles.inlineError, { color: colors.danger }]}>A task title is required.</Text>
            ) : null}

          <ScrollView
            style={styles.formScroll}
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
          >

            {/* Description */}
            <TextInput
              ref={descriptionInputRef}
              value={description}
              onChangeText={setDescription}
              maxLength={5000}
              placeholder="Add details, notes, or instructions (optional)"
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={2}
              style={[
                styles.descInput,
                {
                  backgroundColor: colors.inputBackground,
                  borderColor: colors.inputBorder,
                  color: colors.textPrimary,
                  borderRadius: borderRadius.md,
                },
              ]}
            />

            {/* Quick Date Chips */}
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>DUE DATE</Text>
            <View style={styles.quickDateRow}>
              {[
                { label: 'Today', days: 0 },
                { label: 'Tomorrow', days: 1 },
                { label: 'Next Week', days: 7 },
              ].map((q) => {
                const target = new Date();
                target.setDate(target.getDate() + q.days);
                const iso = formatLocalDate(target);
                const isSelected = dueDate === iso;

                return (
                  <Pressable
                    key={q.label}
                    onPress={() => { Keyboard.dismiss(); setQuickDate(q.days); }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: isSelected ? colors.accent : colors.surfaceSubtle,
                        borderRadius: borderRadius.sm,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: isSelected ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      {q.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {dueTime ? (
              <Pressable onPress={() => setDueTime('')} accessibilityRole="button">
                <Text style={[styles.chipText, { color: colors.accentLight }]}>Clear due time</Text>
              </Pressable>
            ) : null}

            {/* Native date and time pickers */}
            <View style={styles.inputRow}>
              <View style={styles.flexHalf}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Choose due date, currently ${dueDate}`}
                  onPress={() => openPicker('date')}
                  style={[styles.pickerButton, { backgroundColor: colors.inputBackground, borderColor: colors.inputBorder, borderRadius: borderRadius.md }]}
                >
                  <Icon name="calendar" size={15} color={colors.accentLight} />
                  <Text numberOfLines={1} style={[styles.pickerButtonText, { color: colors.textPrimary }]}>
                    {parseLocalDate(dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.flexHalf}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={dueTime ? `Choose due time, currently ${dueTime}` : 'Choose due time'}
                  onPress={() => openPicker('time')}
                  style={[styles.pickerButton, { backgroundColor: colors.inputBackground, borderColor: colors.inputBorder, borderRadius: borderRadius.md }]}
                >
                  <Icon name="clock" size={15} color={colors.accentLight} />
                  <Text numberOfLines={1} style={[styles.pickerButtonText, { color: dueTime ? colors.textPrimary : colors.textMuted }]}>
                    {dueTime || 'Add a time'}
                  </Text>
                </Pressable>
              </View>
            </View>
            <View style={styles.quickDateRow}>
              {[
                { label: 'Morning', time: '09:00' },
                { label: 'Afternoon', time: '14:00' },
                { label: 'Evening', time: '18:00' },
              ].map((quickTime) => (
                <Pressable
                  key={quickTime.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: dueTime === quickTime.time }}
                  onPress={() => applyQuickTime(quickTime.time)}
                  style={[styles.chip, { backgroundColor: dueTime === quickTime.time ? colors.accent : colors.surfaceSubtle, borderRadius: borderRadius.sm }]}
                >
                  <Text style={[styles.chipText, { color: dueTime === quickTime.time ? '#FFFFFF' : colors.textSecondary }]}>
                    {quickTime.label} · {quickTime.time}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Priority Selector */}
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>PRIORITY</Text>
            <View style={styles.priorityRow}>
              {PRIORITIES.map((p) => {
                const isSelected = priority === p;
                let activeColor = colors.priorityMedium;
                if (p === 'urgent') activeColor = colors.priorityUrgent;
                if (p === 'high') activeColor = colors.priorityHigh;
                if (p === 'low') activeColor = colors.priorityLow;

                return (
                  <Pressable
                    key={p}
                    onPress={() => { Keyboard.dismiss(); setPriority(p); }}
                    style={[
                      styles.priorityOption,
                      {
                        backgroundColor: isSelected ? activeColor : colors.surfaceSubtle,
                        borderRadius: borderRadius.sm,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.priorityOptionText,
                        { color: isSelected ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      {p.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>TAGS</Text>
            <TextInput value={tags} onChangeText={setTags} placeholder="Add tags, separated by commas"
              placeholderTextColor={colors.textMuted}
              style={[styles.descInput, { color: colors.textPrimary, backgroundColor: colors.inputBackground,
                borderColor: colors.inputBorder, borderRadius: borderRadius.md }]} />

            {/* Category Selector */}
            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>CATEGORY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll}>
              {CATEGORIES.map((c) => {
                const isSelected = category === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => { Keyboard.dismiss(); setCategory(c); }}
                    style={[
                      styles.categoryChip,
                      {
                        backgroundColor: isSelected ? colors.accent : colors.surfaceSubtle,
                        borderRadius: borderRadius.sm,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryChipText,
                        { color: isSelected ? '#FFFFFF' : colors.textSecondary },
                      ]}
                    >
                      {c.charAt(0).toUpperCase() + c.slice(1)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Save Button */}
            <Pressable
              onPress={handleSave}
              disabled={isSubmitting || !title.trim()}
              style={({ pressed }) => [
                styles.saveButton,
                {
                  backgroundColor: colors.accent,
                  borderRadius: borderRadius.lg,
                  opacity: pressed || isSubmitting ? 0.8 : !title.trim() ? 0.5 : 1,
                },
              ]}
            >
              <Text style={styles.saveButtonText}>
                {isSubmitting ? 'Saving to Phone…' : 'Save Task Locally'}
              </Text>
              <Text style={styles.saveButtonIcon}>✓</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      {Platform.OS === 'ios' ? (
        <Modal visible={pickerMode !== null} transparent animationType="slide" onRequestClose={() => setPickerMode(null)}>
          <View style={styles.pickerOverlay}>
            <Pressable style={styles.pickerBackdrop} onPress={() => setPickerMode(null)} />
            <View style={[styles.pickerSheet, { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: spacing.lg }]}>
              <View style={styles.pickerSheetHeader}>
                <Text style={[styles.pickerSheetTitle, { color: colors.textPrimary }]}>{pickerMode === 'date' ? 'Choose date' : 'Choose time'}</Text>
                <Pressable accessibilityRole="button" onPress={() => {
                  if (pickerMode === 'date') setDueDate(formatLocalDate(pickerValue));
                  if (pickerMode === 'time') setDueTime(formatTime(pickerValue));
                  setPickerMode(null);
                }} style={[styles.pickerDoneButton, { backgroundColor: colors.accent }]}>
                  <Text style={styles.pickerDoneText}>Done</Text>
                </Pressable>
              </View>
              {pickerMode ? (
                <DateTimePicker
                  value={pickerValue}
                  mode={pickerMode}
                  display="spinner"
                  is24Hour
                  themeVariant={colors.isDark ? 'dark' : 'light'}
                  accentColor={colors.accent}
                  onValueChange={(_event, selectedDate) => setPickerValue(selectedDate)}
                />
              ) : null}
            </View>
          </View>
        </Modal>
      ) : null}
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  backdrop: {
    flex: 1,
  },
  sheetContainer: {
    flexShrink: 1,
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    borderTopWidth: 1,
  },
  grabHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formScroll: {
    flexShrink: 1,
    marginBottom: 10,
  },
  titleInput: {
    fontSize: 17,
    fontWeight: '700',
    paddingVertical: 12,
    borderBottomWidth: 1,
    marginBottom: 12,
  },
  descInput: {
    fontSize: 14,
    padding: 12,
    borderWidth: 1,
    minHeight: 60,
    marginBottom: 14,
    textAlignVertical: 'top',
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 8,
    marginTop: 6,
  },
  quickDateRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  flexHalf: {
    flex: 1,
  },
  smallInput: {
    fontSize: 13,
    padding: 10,
    borderWidth: 1,
  },
  inlineError: { fontSize: 11, marginTop: -6, marginBottom: 10 },
  pickerButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderWidth: 1 },
  pickerButtonText: { flexShrink: 1, fontSize: 12, fontWeight: '700' },
  pickerOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  pickerBackdrop: { flex: 1 },
  pickerSheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, padding: 18 },
  pickerSheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  pickerSheetTitle: { fontSize: 16, fontWeight: '800' },
  pickerDoneButton: { minWidth: 64, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 10, paddingHorizontal: 12 },
  pickerDoneText: { color: '#FFFFFF', fontWeight: '800' },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  priorityOption: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priorityOptionText: {
    fontSize: 11,
    fontWeight: '800',
  },
  categoryScroll: {
    flexDirection: 'row',
    marginBottom: 20,
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginRight: 8,
  },
  categoryChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    gap: 8,
    marginTop: 6,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  saveButtonIcon: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
});
