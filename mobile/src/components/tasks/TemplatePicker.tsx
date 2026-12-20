import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { getTemplates, TaskTemplate } from '../../database/taskSeries';
import { useTasks } from '../../hooks/useTasksContext';
import { useTheme } from '../../theme/themeContext';

export function TemplatePicker() {
  const { colors, borderRadius } = useTheme();
  const { addNewTask } = useTasks();
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<TaskTemplate[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTemplates(null); setError('');
    getTemplates().then(setTemplates).catch(() => setError('Could not load templates.'));
  }, [open]);
  const create = async (template: TaskTemplate) => {
    setBusy(true);
    try {
      await addNewTask({ title: template.title, priority: template.priority, tags: template.tags,
        subtasks: template.subtasks?.map((s) => ({ ...s, is_completed: false })) });
      setOpen(false);
    } catch { setError('Could not create the task.'); }
    finally { setBusy(false); }
  };
  return <>
    <Pressable onPress={() => setOpen(true)} style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
      <Text style={{ color: colors.accentLight }}>Task templates</Text>
    </Pressable>
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' }}>
        <View style={{ padding: 20, maxHeight: '75%', backgroundColor: colors.surface, borderRadius: borderRadius.lg }}>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>Task templates</Text>
          <ScrollView>
            {error ? <Text style={{ color: colors.warning }}>{error}</Text> : !templates ?
              <Text style={{ color: colors.textMuted }}>Loading…</Text> : templates.length === 0 ?
              <Text style={{ color: colors.textMuted }}>No templates yet.</Text> :
              templates.map((template) => <Pressable key={template.id} disabled={busy} onPress={() => create(template)}
                style={{ paddingVertical: 14, borderBottomWidth: 1, borderColor: colors.border }}>
                <Text style={{ color: colors.textPrimary }}>{template.title}</Text>
                <Text style={{ color: colors.textMuted }}>Create task · {template.priority}</Text>
              </Pressable>)}
          </ScrollView>
          <Pressable onPress={() => setOpen(false)} style={{ paddingVertical: 12 }}><Text style={{ color: colors.accentLight }}>Close</Text></Pressable>
        </View>
      </View>
    </Modal>
  </>;
}
