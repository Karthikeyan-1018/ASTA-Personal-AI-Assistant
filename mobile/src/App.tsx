import React, { useEffect, useState } from 'react';
import {
  SafeAreaView,
  StatusBar,
  StyleSheet,
  View,
  Modal,
  Platform,
  Keyboard,
  AppState,
  Linking,
  NativeModules,
} from 'react-native';
import { ThemeProvider, useTheme } from './theme/themeContext';
import { NavigationProvider, useNavigation } from './navigation/NavigationContext';
import { TasksProvider, useTasks } from './hooks/useTasksContext';
import { syncPlannerNotifications } from './services/plannerNotifications';
import { readTimer } from './services/focusTimer';
import { getDatabase } from './database/db';
import { BottomTabBar } from './navigation/BottomTabBar';
import { FloatingActionButton } from './components/common/FloatingActionButton';
import { DashboardScreen } from './features/dashboard/DashboardScreen';
import { TasksScreen } from './features/tasks/TasksScreen';
import { CalendarScreen } from './features/calendar/CalendarScreen';
import { AssistantScreen } from './features/assistant/AssistantScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { TaskFormBottomSheet } from './components/tasks/TaskFormBottomSheet';
import { TaskDetailsModal } from './components/tasks/TaskDetailsModal';
import { SyncStatusSheet } from './components/common/SyncStatusSheet';
import { FocusScreen } from './features/focus/FocusScreen';
import { NotesScreen } from './features/notes/NotesScreen';
import { AnalyticsScreen } from './features/analytics/AnalyticsScreen';
import { RemindersScreen } from './features/reminders/RemindersScreen';

function MainAppShell() {
  const { colors, isDark } = useTheme();
  const { currentTab, activeModal, closeModal, openModal, switchTab } = useNavigation();
  const { tasks, isLoading, refreshTasks, syncStatus } = useTasks();
  useEffect(() => {
    if (Platform.OS === 'android' && !isLoading) NativeModules.AstaMobile?.setWidgetSignedIn(syncStatus.isAuthenticated);
  }, [isLoading, syncStatus.isAuthenticated]);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refreshTasks(); });
    return () => sub.remove();
  }, [refreshTasks]);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const recover = () => { void readTimer().catch(() => {}); };
    recover();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') recover(); });
    const interval = setInterval(recover, 10000);
    return () => { sub.remove(); clearInterval(interval); };
  }, []);
  useEffect(() => {
    if (isLoading) return;
    const update = () => {
      if (Platform.OS === 'android') NativeModules.AstaMobile?.refreshWidget();
      void syncPlannerNotifications(tasks).catch(() => {});
    };
    update();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') update(); });
    return () => sub.remove();
  }, [tasks, isLoading]);
  useEffect(() => {
    const route = (url: string | null | undefined) => {
      if (url === 'asta://home') { closeModal(); switchTab('home'); }
      else if (url === 'asta://focus') { switchTab('home'); openModal({ type: 'focus_mode' }); }
      else if (url === 'asta://ask') { closeModal(); switchTab('asta'); }
      else if (url === 'asta://create') { switchTab('tasks'); openModal({ type: 'create_task' }); }
      else if (url === 'asta://tasks') { closeModal(); switchTab('tasks'); }
      else if (url?.startsWith('asta://task/')) {
        try { switchTab('tasks'); openModal({ type: 'task_details', taskId: decodeURIComponent(url.slice('asta://task/'.length)) }); } catch { }
      }
    };
    void Linking.getInitialURL().then(route).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => route(url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    // Ensure SQLite database and tables are initialized
    getDatabase().catch((err) => {
      console.warn('Database initialization warning:', err);
    });
  }, []);

  return (
    <SafeAreaView
      style={[
        styles.safeArea,
        {
          backgroundColor: colors.background,
          paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0,
        },
      ]}
    >
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />

      <View style={styles.mainContainer}>
        <View style={styles.screenContainer}>
        {/* Tab Router */}
        {currentTab === 'home' && <DashboardScreen />}
        {currentTab === 'tasks' && <TasksScreen />}
        {currentTab === 'calendar' && <CalendarScreen />}
        {currentTab === 'asta' && <AssistantScreen />}
        {currentTab === 'profile' && <SettingsScreen />}

        {/* Floating Action Button (visible on Home, Tasks, Calendar) */}
        {(currentTab === 'home' || currentTab === 'tasks' || currentTab === 'calendar') && (
          <FloatingActionButton />
        )}

        </View>

        {/* Custom tab bar hides while the keyboard is open (tabBarHideOnKeyboard). */}
        <BottomTabBar hidden={keyboardVisible} />

        {/* Global Modals */}
        {/* 1. Quick Task Creation Bottom Sheet */}
        <TaskFormBottomSheet
          visible={activeModal?.type === 'create_task'}
          onClose={closeModal}
          initialDate={activeModal?.type === 'create_task' ? activeModal.initialDate : undefined}
          initialCategory={activeModal?.type === 'create_task' ? activeModal.initialCategory : undefined}
          focusDueDate={activeModal?.type === 'create_task' && activeModal.focusDueDate}
        />

        {/* 2. Task Details & Subtasks Modal */}
        <TaskDetailsModal
          visible={activeModal?.type === 'task_details'}
          taskId={activeModal?.type === 'task_details' ? activeModal.taskId : null}
          onClose={closeModal}
        />

        <SyncStatusSheet
          visible={activeModal?.type === 'sync_status'}
          onClose={closeModal}
        />

        {/* 3. Focus Timer Modal */}
        <Modal
          visible={activeModal?.type === 'focus_mode'}
          animationType="slide"
          onRequestClose={closeModal}
        >
          {activeModal?.type === 'focus_mode' && (
            <FocusScreen initialTaskId={activeModal.taskId} onClose={closeModal} />
          )}
        </Modal>

        {/* 4. Notes Modal */}
        <Modal
          visible={activeModal?.type === 'notes'}
          animationType="slide"
          onRequestClose={closeModal}
        >
          <NotesScreen onClose={closeModal} />
        </Modal>

        {/* 5. Analytics Modal */}
        <Modal
          visible={activeModal?.type === 'analytics'}
          animationType="slide"
          onRequestClose={closeModal}
        >
          {activeModal?.type === 'analytics' && <AnalyticsScreen onClose={closeModal} />}
        </Modal>

        {/* 6. Reminders Modal */}
        <Modal
          visible={activeModal?.type === 'reminders'}
          animationType="slide"
          onRequestClose={closeModal}
        >
          <RemindersScreen onClose={closeModal} />
        </Modal>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <NavigationProvider>
        <TasksProvider>
          <MainAppShell />
        </TasksProvider>
      </NavigationProvider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  mainContainer: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
    position: 'relative',
  },
});
