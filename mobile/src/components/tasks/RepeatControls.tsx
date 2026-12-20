import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { LocalTask } from '../../types/task';
import { useTheme } from '../../theme/themeContext';
import { useTasks } from '../../hooks/useTasksContext';
import { deleteSeries, noRepeat, parseRepeat, RepeatRule, saveRepeat, saveTemplate, updateSeries } from '../../database/taskSeries';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function RepeatControls({ task, onClose }: { task: LocalTask; onClose: () => void }) {
  const { colors } = useTheme();
  const { refreshTasks } = useTasks();
  const [rule, setRule] = useState<RepeatRule>(noRepeat);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRule(parseRepeat(task.repeat_json)); }, [task.local_id, task.repeat_json]);
  const save = async (whole: boolean) => {
    if (rule.kind === 'weekly' && !rule.weekdays.length) { setMessage('Choose at least one weekday.'); return; }
    setBusy(true);
    try {
      await saveRepeat(task, rule);
      if (whole && task.series_id) await updateSeries(task.series_id, {}, rule);
      await refreshTasks(); setMessage('Repeat settings saved.');
    } catch { setMessage('Could not save repeat settings.'); }
    finally { setBusy(false); }
  };
  const remove = () => Alert.alert('Delete series?', 'This removes all occurrences on this device.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete series', style: 'destructive', onPress: async () => {
      try { await deleteSeries(task.series_id!); await refreshTasks(); onClose(); }
      catch { setMessage('Could not delete the series.'); }
    } },
  ]);
  return <View style={{ gap: 8, marginVertical: 12 }}>
    <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>Repeat</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {(['none', 'daily', 'weekly', 'monthly'] as const).map((kind) => <Pressable key={kind}
        onPress={() => setRule({ ...rule, kind })}>
        <Text style={{ color: rule.kind === kind ? colors.accentLight : colors.textMuted }}>{kind}</Text>
      </Pressable>)}
    </View>
    {rule.kind === 'weekly' && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {weekdays.map((day, index) => <Pressable key={day} onPress={() => setRule({ ...rule,
        weekdays: rule.weekdays.includes(index) ? rule.weekdays.filter((n) => n !== index) : [...rule.weekdays, index] })}>
        <Text style={{ color: rule.weekdays.includes(index) ? colors.accentLight : colors.textMuted }}>{day}</Text>
      </Pressable>)}
    </View>}
    <Pressable disabled={busy} onPress={() => save(false)}><Text style={{ color: colors.accentLight }}>Save repeat for this occurrence</Text></Pressable>
    {task.series_id && <>
      <Pressable disabled={busy} onPress={() => save(true)}><Text style={{ color: colors.accentLight }}>Save repeat for series</Text></Pressable>
      <Pressable onPress={remove}><Text style={{ color: colors.warning }}>Delete series</Text></Pressable>
    </>}
    <Pressable disabled={busy} onPress={async () => {
      try { await saveTemplate(task); setMessage('Template saved.'); }
      catch { setMessage('Could not save template.'); }
    }}><Text style={{ color: colors.accentLight }}>Save as template</Text></Pressable>
    {!!message && <Text style={{ color: colors.textSecondary }}>{message}</Text>}
  </View>;
}
