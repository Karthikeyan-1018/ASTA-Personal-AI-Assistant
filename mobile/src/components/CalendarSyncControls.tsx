import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTheme } from '../theme/themeContext';
import { useTasks } from '../hooks/useTasksContext';
import { DeviceCalendar, exportTasks, importCalendar, listDeviceCalendars, requestCalendarAccess } from '../services/deviceCalendar';

export function CalendarSyncControls({ onChanged }: { onChanged: () => Promise<void> }) {
  const { colors, borderRadius } = useTheme();
  const { tasks } = useTasks();
  const [calendars, setCalendars] = useState<DeviceCalendar[] | null>(null);
  const [selected, setSelected] = useState<DeviceCalendar | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  const choose = async () => {
    if (open) { setOpen(false); return; }
    setBusy(true); setMessage('');
    try {
      if (!(await requestCalendarAccess(false))) { setMessage('Calendar access was denied.'); return; }
      const list = await listDeviceCalendars();
      setCalendars(list); setOpen(true);
    } catch { setMessage('Could not load device calendars.'); }
    finally { setBusy(false); }
  };
  const sync = async (write: boolean) => {
    if (!selected) return;
    setBusy(true); setMessage('');
    try {
      if (write && !(await requestCalendarAccess(true))) { setMessage('Calendar write access was denied.'); return; }
      const count = write ? await exportTasks(selected, tasks) : await importCalendar(selected);
      if (!write) await onChanged();
      setMessage((write ? 'Exported ' : 'Imported ') + count + (write ? ' tasks.' : ' events.'));
    } catch { setMessage('Calendar sync failed. Check calendar access and try again.'); }
    finally { setBusy(false); }
  };
  return <View style={{ margin: 16, padding: 14, gap: 8, backgroundColor: colors.surface,
    borderColor: colors.cardBorder, borderWidth: 1, borderRadius: borderRadius.lg }}>
    <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>Device calendar sync</Text>
    <Text style={{ color: colors.textSecondary }}>{selected ? selected.name + ' · ' + selected.account : 'Choose a Google calendar on this device.'}</Text>
    <Pressable disabled={busy} onPress={choose}><Text style={{ color: colors.accentLight }}>{open ? 'Close calendar list' : 'Choose calendar'}</Text></Pressable>
    {open && <ScrollView style={{ maxHeight: 180 }}>
      {!calendars ? <Text style={{ color: colors.textMuted }}>Loading…</Text> : !calendars.length ?
        <Text style={{ color: colors.textMuted }}>No visible device calendars found.</Text> :
        calendars.map((calendar) => <Pressable key={calendar.id} onPress={() => { setSelected(calendar); setOpen(false); }}
          style={{ paddingVertical: 10 }}><Text style={{ color: colors.textPrimary }}>{calendar.name} · {calendar.account}</Text></Pressable>)}
    </ScrollView>}
    {selected && <View style={{ flexDirection: 'row', gap: 18 }}>
      <Pressable disabled={busy} onPress={() => sync(false)}><Text style={{ color: colors.accentLight }}>Import</Text></Pressable>
      <Pressable disabled={busy || !selected.writable} onPress={() => sync(true)}>
        <Text style={{ color: selected.writable ? colors.accentLight : colors.textMuted }}>Export</Text>
      </Pressable>
    </View>}
    {busy && <Text style={{ color: colors.textMuted }}>Working…</Text>}
    {!!message && <Text style={{ color: colors.textSecondary }}>{message}</Text>}
  </View>;
}
