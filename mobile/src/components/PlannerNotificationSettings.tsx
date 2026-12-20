import React, { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, Switch, Text, TextInput, View } from 'react-native';
import notifee from '@notifee/react-native';
import { useTheme } from '../theme/themeContext';
import { useTasks } from '../hooks/useTasksContext';
import { notificationService } from '../services/notificationService';
import { exactAlarmsAvailable, getPlannerSettings, notificationDefaults, PlannerNotifications,
  savePlannerSettings, syncPlannerNotifications, testPlannerNotification } from '../services/plannerNotifications';
import { isValidTaskTime } from '../utils/taskFields';
import { getMorningBrief } from '../utils/dashboardData';

export function PlannerNotificationSettings() {
  const { colors } = useTheme();
  const { tasks } = useTasks();
  const [settings, setSettings] = useState<PlannerNotifications>(notificationDefaults);
  const saved = useRef<PlannerNotifications>(notificationDefaults);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    getPlannerSettings().then((value) => { saved.current = value; setSettings(value); })
      .catch(() => setMessage('Could not load notification settings.')).finally(() => setReady(true));
  }, []);
  const valid = (next: PlannerNotifications) => {
    if (!next.morningTime || !next.eveningTime || !isValidTaskTime(next.morningTime) || !isValidTaskTime(next.eveningTime) ||
      !Number.isInteger(next.leadMinutes) || next.leadMinutes < 1 || next.leadMinutes > 10080) {
      setMessage('Enter valid HH:MM times and a lead of 1–10080 minutes.'); return false;
    }
    return true;
  };
  const persist = async (next: PlannerNotifications) => {
    const previous = saved.current;
    await savePlannerSettings(next);
    try {
      await syncPlannerNotifications(tasks);
      saved.current = next;
      setSettings(next);
      setMessage(next.enabled ? 'Planning notifications enabled and saved.' : 'Planning notifications disabled.');
    } catch (error) {
      await savePlannerSettings(previous);
      void syncPlannerNotifications(tasks).catch(() => {});
      setSettings(previous);
      setMessage(error instanceof Error ? error.message : 'Android could not schedule reminders. Please try again.');
    }
  };
  const toggle = async (key: 'enabled' | 'deadlines' | 'morning' | 'evening' | 'exact', value: boolean) => {
    if (working.current) return;
    const next = { ...settings, [key]: value };
    if (!valid(next)) return;
    working.current = true; setBusy(true); setMessage('');
    try {
      if (key === 'enabled' && value && !(await notificationService.requestPermission())) {
        setMessage('Notification permission is off.');
        Alert.alert('Enable notifications', 'Allow ASTA notifications in Android Settings to receive planning reminders.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Open settings', onPress: () => { void Linking.openSettings(); } },
        ]);
        return;
      }
      if (key === 'exact' && value && !(await exactAlarmsAvailable())) {
        Alert.alert('Precise alarm access', 'Android may delay reminders without precise alarm access. You can enable it in system settings.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Open settings', onPress: () => { void notifee.openAlarmPermissionSettings().catch(() => setMessage('Could not open alarm settings.')); } },
        ]);
        return;
      }
      await persist(next);
    } catch { setMessage('Could not update notification settings. Please try again.'); }
    finally { working.current = false; setBusy(false); }
  };
  const save = async () => {
    if (working.current || !valid(settings)) return;
    working.current = true; setBusy(true);
    try { await persist(settings); }
    catch { setMessage('Could not save notification settings.'); }
    finally { working.current = false; setBusy(false); }
  };
  return <View style={{ padding: 16, gap: 10 }}>
    <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>Planning notifications</Text>
    <Text style={{ color: colors.textMuted }}>Morning preview · {getMorningBrief(tasks)}</Text>
    {([['enabled', 'Enable planning notifications'], ['deadlines', 'Deadline alerts'], ['morning', 'Morning summary'],
      ['evening', 'Plan tomorrow'], ['exact', 'Use precise alarms']] as const).map(([key, label]) =>
      <View key={key} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ color: colors.textSecondary, flex: 1 }}>{label}</Text>
        <Switch disabled={!ready || busy || (key !== 'enabled' && !settings.enabled)} value={settings[key]} onValueChange={(v) => { void toggle(key, v); }} />
      </View>)}
    {(['morningTime', 'eveningTime'] as const).map((key) => <TextInput key={key} value={settings[key]}
      placeholder={key} placeholderTextColor={colors.textMuted} onChangeText={(v) => setSettings({ ...settings, [key]: v })}
      style={{ color: colors.textPrimary, backgroundColor: colors.inputBackground, padding: 10 }} />)}
    <TextInput value={String(settings.leadMinutes)} keyboardType="number-pad" placeholder="Lead minutes"
      placeholderTextColor={colors.textMuted} onChangeText={(v) => setSettings({ ...settings, leadMinutes: Number(v) })}
      style={{ color: colors.textPrimary, backgroundColor: colors.inputBackground, padding: 10 }} />
    <Pressable disabled={!ready || busy} onPress={save}><Text style={{ color: colors.accentLight }}>Save notification times</Text></Pressable>
    <Pressable disabled={!ready || busy} onPress={async () => {
      try {
        if (!(await notificationService.requestPermission())) {
          setMessage('Allow notifications in Android Settings first.'); return;
        }
        setMessage(await testPlannerNotification() ? 'Test notification sent.' : 'Check the Morning summaries channel in Android Settings.');
      } catch { setMessage('Could not send the test notification.'); }
    }}><Text style={{ color: colors.accentLight }}>Send test notification</Text></Pressable>
    {!!message && <Text style={{ color: colors.textSecondary }}>{message}</Text>}
  </View>;
}
