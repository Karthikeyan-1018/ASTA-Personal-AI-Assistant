import React, { useEffect, useState } from 'react';
import { Text, TextInput, View, Pressable } from 'react-native';
import { useTheme } from '../theme/themeContext';
import { defaultWorkHours, getSetting, putSetting, WorkHours } from '../database/localPlanner';
import { isValidTaskTime } from '../utils/taskFields';

export function WorkHoursSettings() {
  const { colors } = useTheme();
  const [hours, setHours] = useState<WorkHours>(defaultWorkHours);
  const [error, setError] = useState('');
  useEffect(() => { getSetting('workHours', defaultWorkHours).then(setHours).catch(() => setError('Could not load working hours.')); }, []);
  const save = async () => {
    if (!hours.start || !hours.end || !isValidTaskTime(hours.start) || !isValidTaskTime(hours.end) || hours.start >= hours.end) {
      setError('Enter valid HH:MM times with the end after the start.'); return;
    }
    try { await putSetting('workHours', hours); setError('Saved.'); } catch { setError('Could not save working hours.'); }
  };
  return <View style={{ padding: 16, gap: 8 }}>
    <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>Working hours</Text>
    {(['start', 'end'] as const).map((key) => <TextInput key={key} value={hours[key]} placeholder={key}
      placeholderTextColor={colors.textMuted} onChangeText={(value) => setHours({ ...hours, [key]: value })}
      style={{ color: colors.textPrimary, backgroundColor: colors.inputBackground, padding: 10 }} />)}
    <Pressable onPress={save}><Text style={{ color: colors.accentLight }}>Save working hours</Text></Pressable>
    {!!error && <Text style={{ color: colors.textSecondary }}>{error}</Text>}
  </View>;
}
