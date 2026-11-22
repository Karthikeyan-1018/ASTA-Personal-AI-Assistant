import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Switch,
  Alert,
} from 'react-native';
import { useTheme } from '../../theme/themeContext';
import { useTasks } from '../../hooks/useTasksContext';
import { Icon } from '../../components/common/Icon';
import { notificationService, ScheduledReminder } from '../../services/notificationService';

interface RemindersScreenProps {
  onClose?: () => void;
}

export const RemindersScreen: React.FC<RemindersScreenProps> = ({ onClose }) => {
  const { colors, borderRadius, spacing } = useTheme();
  const { tasks } = useTasks();

  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [dailyBriefing, setDailyBriefing] = useState(true);
  const [urgentAlerts, setUrgentAlerts] = useState(true);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [permissionsReady, setPermissionsReady] = useState(false);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testSentAt, setTestSentAt] = useState<Date | null>(null);
  const [reminders, setReminders] = useState<ScheduledReminder[]>([]);

  useEffect(() => {
    let active = true;
    void notificationService.getVibrationEnabled().then((enabled) => {
      if (active) setVibrationEnabled(enabled);
    }).catch(() => {});
    void notificationService.hasPermission().then((granted) => {
      if (active) {
        setNotificationsEnabled(granted);
        setPermissionsReady(true);
      }
    }).catch((error: any) => {
      if (active) {
        setNotificationError(error?.message || 'Notifications are unavailable in this Expo runtime.');
        setPermissionsReady(true);
      }
    });
    return () => { active = false; };
  }, []);

  const handleToggleVibration = async (enabled: boolean) => {
    setVibrationEnabled(enabled);
    try {
      await notificationService.setVibrationEnabled(enabled);
      setNotificationError(null);
    } catch (error: any) {
      setVibrationEnabled(!enabled);
      setNotificationError(error?.message || 'Could not update vibration preference.');
    }
  };

  const refreshReminders = useCallback(async () => {
    const scheduled = await notificationService.getScheduledReminders();
    setReminders(scheduled);
  }, []);

  useEffect(() => {
    if (!permissionsReady) return;
    let active = true;
    const updateSchedules = async () => {
      try {
        if (!notificationsEnabled) {
          await notificationService.cancelManagedReminders();
          if (active) setReminders([]);
          return;
        }

        await notificationService.syncTaskReminders(tasks);
        await notificationService.setDailyBriefing(dailyBriefing);
        await notificationService.syncPriorityAlerts(tasks, urgentAlerts);
        if (active) await refreshReminders();
      } catch (error) {
        console.warn('Could not update ASTA notifications:', error);
        if (active) setNotificationError('Could not update scheduled reminders. Check notification support and permission on this device.');
      }
    };
    void updateSchedules();
    return () => { active = false; };
  }, [
    tasks,
    notificationsEnabled,
    dailyBriefing,
    urgentAlerts,
    vibrationEnabled,
    permissionsReady,
    refreshReminders,
  ]);

  const handleToggleNotifications = async (enabled: boolean) => {
    if (enabled) {
      try {
        const granted = await notificationService.requestPermission();
        if (!granted) {
          Alert.alert(
            'Notifications are off',
            'Allow notifications for ASTA Mobile in Android Settings to receive reminders.'
          );
          return;
        }
        setNotificationError(null);
      } catch (error: any) {
        setNotificationError(error?.message || 'Notifications are unavailable in this Expo runtime.');
        Alert.alert('Notifications unavailable', error?.message || 'Use a compatible Expo Go version or an ASTA development build.');
        return;
      }
    }
    setNotificationsEnabled(enabled);
  };

  const handleTestNotification = async () => {
    setIsSendingTest(true);
    try {
      await notificationService.sendTestNotification();
      setNotificationsEnabled(true);
      setTestSentAt(new Date());
    } catch (error: any) {
      setNotificationError(error?.message || 'Please check notification permission in Android Settings.');
      Alert.alert('Could not send notification', error?.message || 'Please check notification permission in Android Settings.');
    } finally {
      setIsSendingTest(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={[styles.content, { paddingBottom: 150 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.topRow, { paddingHorizontal: spacing.lg, paddingTop: spacing.md }]}>
        <View style={styles.titleWrap}>
          <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>Reminders</Text>
          <Text style={[styles.screenSub, { color: colors.textSecondary }]}>
            Thoughtful nudges, right when they help.
          </Text>
        </View>
        {onClose ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close reminders"
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: colors.surfaceSubtle }]}
          >
            <Icon name="close" size={16} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: spacing.lg, marginTop: 12 }}>
        <View style={[styles.permissionCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.xl }]}>
          <View style={styles.permissionHeader}>
            <View style={[styles.bellTile, { backgroundColor: colors.isDark ? 'rgba(129, 140, 248, 0.16)' : '#EEF2FF', borderRadius: borderRadius.md }]}>
              <Icon name="bell" size={21} color={colors.accentLight} />
            </View>
            <View style={styles.permissionTextWrap}>
              <Text style={[styles.permissionTitle, { color: colors.textPrimary }]}>ASTA notifications</Text>
              <Text style={[styles.permissionSub, { color: colors.textSecondary }]}>
                {notificationsEnabled ? 'Ready to keep your day on track' : 'Turn on gentle task reminders'}
              </Text>
            </View>
            <Switch
              value={notificationsEnabled}
              onValueChange={handleToggleNotifications}
              trackColor={{ false: colors.surfaceSubtle, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={[styles.notificationPreview, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.md }]}>
            <View style={styles.previewTopRow}>
              <View style={styles.previewBrandRow}>
                <View style={[styles.previewMark, { backgroundColor: colors.accent }]}>
                  <Text style={styles.previewMarkText}>✦</Text>
                </View>
                <Text style={[styles.previewBrand, { color: colors.textSecondary }]}>ASTA · TASK REMINDER</Text>
              </View>
              <Text style={[styles.previewTime, { color: colors.textMuted }]}>NOW</Text>
            </View>
            <Text style={[styles.previewTitle, { color: colors.textPrimary }]}>A little momentum goes a long way</Text>
            <Text style={[styles.previewBody, { color: colors.textSecondary }]}>Your next step is waiting. Open ASTA and give one task your full attention.</Text>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={handleTestNotification}
            disabled={isSendingTest}
            style={({ pressed }) => [
              styles.testBtn,
              { backgroundColor: colors.accent, borderRadius: borderRadius.md, opacity: pressed || isSendingTest ? 0.82 : 1 },
            ]}
          >
            <Icon name="bell" size={16} color="#FFFFFF" />
            <Text style={styles.testBtnText}>{isSendingTest ? 'Sending…' : 'Send a test notification'}</Text>
            <Icon name="chevron-right" size={16} color="#FFFFFF" />
          </Pressable>
          <Text style={[styles.testHint, { color: notificationError ? colors.danger : testSentAt ? colors.success : colors.textMuted }]}>
            {notificationError || (testSentAt
              ? `Test notification sent at ${testSentAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
              : 'You’ll see the real Android notification banner.')}
          </Text>
        </View>
      </View>

      <View style={{ paddingHorizontal: spacing.lg, marginTop: 22 }}>
        <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>YOUR RHYTHM</Text>
        <View style={[styles.preferencesCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.lg }]}>
          <View style={[styles.preferenceRow, { borderBottomColor: colors.border }]}>
            <View style={styles.preferenceCopy}>
              <Text style={[styles.preferenceTitle, { color: colors.textPrimary }]}>Morning briefing</Text>
              <Text style={[styles.preferenceSub, { color: colors.textMuted }]}>A calm start to the day · 8:30 AM</Text>
            </View>
            <Switch
              value={dailyBriefing}
              onValueChange={setDailyBriefing}
              disabled={!notificationsEnabled}
              trackColor={{ false: colors.surfaceSubtle, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={styles.preferenceRow}>
            <View style={styles.preferenceCopy}>
              <Text style={[styles.preferenceTitle, { color: colors.textPrimary }]}>Priority deadline nudge</Text>
              <Text style={[styles.preferenceSub, { color: colors.textMuted }]}>One hour before high-priority tasks</Text>
            </View>
            <Switch
              value={urgentAlerts}
              onValueChange={setUrgentAlerts}
              disabled={!notificationsEnabled}
              trackColor={{ false: colors.surfaceSubtle, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={[styles.preferenceRow, { borderBottomWidth: 0 }]}>
            <View style={styles.preferenceCopy}>
              <Text style={[styles.preferenceTitle, { color: colors.textPrimary }]}>Vibrate for notifications</Text>
              <Text style={[styles.preferenceSub, { color: colors.textMuted }]}>Use a short double pulse for ASTA alerts</Text>
            </View>
            <Switch
              value={vibrationEnabled}
              onValueChange={handleToggleVibration}
              disabled={!notificationsEnabled}
              trackColor={{ false: colors.surfaceSubtle, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>
      </View>

      <View style={{ paddingHorizontal: spacing.lg, marginTop: 22 }}>
        <View style={styles.remindersHeadingRow}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary, marginBottom: 0 }]}>UPCOMING ALERTS</Text>
          <Text style={[styles.alertCount, { color: colors.textMuted }]}>{reminders.length}</Text>
        </View>

        {reminders.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.lg }]}>
            <View style={[styles.emptyIconTile, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.full }]}>
              <Icon name="bell" size={20} color={colors.accentLight} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>Your reminders will appear here</Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>Turn notifications on and add a future task deadline to get started.</Text>
          </View>
        ) : (
          reminders.map((reminder) => {
            const scheduled = new Date(reminder.scheduledTime);
            return (
              <View
                key={reminder.id}
                style={[styles.reminderItem, { backgroundColor: colors.surface, borderColor: colors.cardBorder, borderRadius: borderRadius.md }]}
              >
                <View style={[styles.reminderIconTile, { backgroundColor: colors.surfaceSubtle, borderRadius: borderRadius.sm }]}>
                  <Icon name={reminder.kind === 'priority-alert' ? 'flame' : 'bell'} size={16} color={reminder.kind === 'priority-alert' ? colors.warning : colors.accentLight} />
                </View>
                <View style={styles.reminderInfo}>
                  <Text numberOfLines={1} style={[styles.reminderTaskTitle, { color: colors.textPrimary }]}>{reminder.title}</Text>
                  <Text style={[styles.reminderTimeText, { color: colors.textSecondary }]}>
                    {scheduled.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · {scheduled.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </Text>
                </View>
                <View style={[styles.scheduledPill, { backgroundColor: colors.isDark ? 'rgba(16,185,129,0.12)' : '#ECFDF5', borderRadius: borderRadius.full }]}>
                  <Text style={[styles.scheduledText, { color: colors.success }]}>Scheduled</Text>
                </View>
              </View>
            );
          })
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 4 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  titleWrap: { flex: 1, paddingRight: 12 },
  screenTitle: { fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  screenSub: { fontSize: 12, marginTop: 3 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  permissionCard: { padding: 16, borderWidth: 1 },
  permissionHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  bellTile: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  permissionTextWrap: { flex: 1, minWidth: 0 },
  permissionTitle: { fontSize: 14, fontWeight: '800' },
  permissionSub: { fontSize: 11, marginTop: 3 },
  notificationPreview: { marginTop: 16, padding: 14 },
  previewTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  previewBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  previewMark: { width: 19, height: 19, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  previewMarkText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  previewBrand: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  previewTime: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  previewTitle: { fontSize: 14, fontWeight: '800', lineHeight: 19 },
  previewBody: { fontSize: 12, lineHeight: 17, marginTop: 4 },
  testBtn: { marginTop: 14, minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  testBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  testHint: { fontSize: 10, textAlign: 'center', marginTop: 8 },
  sectionHeading: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 9 },
  preferencesCard: { borderWidth: 1, overflow: 'hidden' },
  preferenceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1 },
  preferenceCopy: { flex: 1 },
  preferenceTitle: { fontSize: 13, fontWeight: '700' },
  preferenceSub: { fontSize: 10, marginTop: 3 },
  remindersHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 },
  alertCount: { fontSize: 11, fontWeight: '700' },
  emptyCard: { padding: 22, alignItems: 'center', borderWidth: 1 },
  emptyIconTile: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  emptyTitle: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  emptySub: { fontSize: 11, textAlign: 'center', marginTop: 5, lineHeight: 16, maxWidth: 260 },
  reminderItem: { flexDirection: 'row', alignItems: 'center', padding: 12, borderWidth: 1, marginBottom: 8, gap: 10 },
  reminderIconTile: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  reminderInfo: { flex: 1, minWidth: 0 },
  reminderTaskTitle: { fontSize: 12, fontWeight: '700' },
  reminderTimeText: { fontSize: 10, marginTop: 3 },
  scheduledPill: { paddingHorizontal: 8, paddingVertical: 5 },
  scheduledText: { fontSize: 9, fontWeight: '800' },
});
