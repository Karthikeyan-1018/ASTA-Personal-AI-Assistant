import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LocalTask } from '../../types/task';
import { useTasks } from '../../hooks/useTasksContext';
import { useTheme } from '../../theme/themeContext';
import { defaultWorkHours, getCalendarEvents, getSetting, localSlotSource, saveSlot, Slot } from '../../database/localPlanner';

export function SuggestTime({ task }: { task: LocalTask }) {
  const { colors, borderRadius } = useTheme();
  const { tasks, refreshTasks } = useTasks();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const suggest = async () => {
    setBusy(true); setError('');
    try {
      const [events, hours] = await Promise.all([getCalendarEvents(), getSetting('workHours', defaultWorkHours)]);
      setSlots(localSlotSource.suggest(task, tasks, events, hours));
    } catch { setError('Could not find free time. Please try again.'); }
    finally { setBusy(false); }
  };
  const accept = async (slot: Slot) => {
    setBusy(true); setError('');
    try { await saveSlot(task.local_id, slot.start, slot.end); await refreshTasks(); setSlots(null); }
    catch { setError('Could not save the scheduled time.'); }
    finally { setBusy(false); }
  };
  if (!task.due_date || task.is_completed) return null;
  return <View style={{ gap: 8, marginVertical: 10 }}>
    {task.scheduled_start && <Text style={{ color: colors.textSecondary }}>Scheduled {new Date(task.scheduled_start).toLocaleString()}</Text>}
    <Pressable disabled={busy} onPress={suggest}><Text style={{ color: colors.accentLight }}>Suggest time</Text></Pressable>
    {busy && <Text style={{ color: colors.textMuted }}>Loading…</Text>}
    {error ? <Text style={{ color: colors.warning }}>{error}</Text> : null}
    {slots?.length === 0 && <Text style={{ color: colors.textMuted }}>No free 30-minute slots before the deadline.</Text>}
    {slots?.map((slot) => <Pressable key={slot.start} disabled={busy} onPress={() => accept(slot)}
      style={{ padding: 12, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.surface, borderRadius: borderRadius.md }}>
      <Text style={{ color: colors.textPrimary }}>{new Date(slot.start).toLocaleString()} – {new Date(slot.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
    </Pressable>)}
  </View>;
}
