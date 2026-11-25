import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/themeContext';
import { useTasks } from '../../hooks/useTasksContext';

interface SyncStatusSheetProps {
  visible: boolean;
  onClose: () => void;
}

export const SyncStatusSheet: React.FC<SyncStatusSheetProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const { syncStatus, triggerSync } = useTasks();
  const [message, setMessage] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const online = syncStatus.isOnline;

  const syncNow = async () => {
    setIsSyncing(true);
    setMessage('');
    try {
      const result = await triggerSync();
      setMessage(result.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sync could not be started.');
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable
          accessibilityViewIsModal
          onPress={(event) => event.stopPropagation()}
          style={[styles.sheet, { backgroundColor: colors.modalBackground, borderColor: colors.border }]}
        >
          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
          <Text style={[styles.title, { color: colors.textPrimary }]}>Sync status</Text>
          <Text style={[styles.description, { color: colors.textSecondary }]}>
            Your tasks are saved on this device first. Pending changes sync when ASTA is reachable.
          </Text>

          <View style={[styles.statusCard, { backgroundColor: colors.surfaceSubtle, borderColor: colors.border }]}>
            <View style={[styles.statusDot, { backgroundColor: online ? colors.success : colors.warning }]} />
            <View style={styles.statusCopy}>
              <Text style={[styles.statusTitle, { color: colors.textPrimary }]}>
                {online ? 'Connected to ASTA' : 'Offline'}
              </Text>
              <Text style={[styles.statusDescription, { color: colors.textSecondary }]}>
                {online ? 'The server is reachable.' : 'Changes stay safely on this device until you reconnect.'}
              </Text>
            </View>
          </View>

          <View style={styles.pendingRow}>
            <Text style={[styles.pendingLabel, { color: colors.textSecondary }]}>
              {syncStatus.pendingCount > 0 ? 'Changes waiting to sync' : 'No changes waiting to sync'}
            </Text>
            <Text style={[styles.pendingValue, { color: syncStatus.pendingCount ? colors.warning : colors.success }]}>
              {syncStatus.pendingCount}
            </Text>
          </View>
          {syncStatus.failedCount > 0 ? (
            <View style={styles.pendingRow}>
              <Text style={[styles.pendingLabel, { color: colors.danger }]}>Changes that failed</Text>
              <Text style={[styles.pendingValue, { color: colors.danger }]}>{syncStatus.failedCount}</Text>
            </View>
          ) : null}
          {message ? <Text accessibilityLiveRegion="polite" style={[styles.message, { color: colors.textSecondary }]}>{message}</Text> : null}

          <Pressable
            accessibilityRole="button"
            onPress={syncNow}
            disabled={isSyncing || syncStatus.isSyncing}
            style={({ pressed }) => [styles.syncButton, { backgroundColor: colors.accent, opacity: pressed || isSyncing || syncStatus.isSyncing ? 0.75 : 1 }]}
          >
            {isSyncing || syncStatus.isSyncing ? <ActivityIndicator color="#FFFFFF" /> : null}
            <Text style={styles.syncButtonText}>{isSyncing || syncStatus.isSyncing ? 'Syncing…' : 'Sync now'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
            <Text style={[styles.closeText, { color: colors.textSecondary }]}>Close</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.62)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28 },
  handle: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 18 },
  title: { fontSize: 20, fontWeight: '800' },
  description: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 18 },
  statusCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  statusCopy: { flex: 1 },
  statusTitle: { fontSize: 14, fontWeight: '700' },
  statusDescription: { fontSize: 12, marginTop: 3 },
  pendingRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 18 },
  pendingLabel: { fontSize: 14, fontWeight: '600' },
  pendingValue: { fontSize: 14, fontWeight: '800' },
  message: { fontSize: 12, lineHeight: 18, marginBottom: 12 },
  syncButton: { minHeight: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  syncButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  closeButton: { alignItems: 'center', paddingTop: 16 },
  closeText: { fontSize: 13, fontWeight: '700' },
});
