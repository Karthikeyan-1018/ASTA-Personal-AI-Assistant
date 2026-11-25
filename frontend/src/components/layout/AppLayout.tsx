import React, { useEffect, useRef } from 'react';
import Sidebar, { type NavSectionId } from './Sidebar';
import Topbar from './Topbar';
import StatusBar from './StatusBar';
import ToastViewport from '../notifications/ToastViewport';
import { useUIStore } from '../../stores/ui.store';

export interface AppLayoutProps {
  children?: React.ReactNode;
  activeSection: NavSectionId;
  onNavigate: (section: NavSectionId) => void;
  pageAction?: React.ReactNode;
}

/** Keep the status bar labels aligned with the navigation labels in Sidebar. */
const SECTION_LABELS: Record<NavSectionId, string> = {
  home: 'Home',
  chat: 'Chat',
  tasks: 'Tasks',
  reminders: 'Reminders',
  recurrences: 'Recurrences',
  'background-tasks': 'Background Tasks',
  memory: 'Memory',
  tools: 'Tools',
  'system-monitor': 'System Monitor',
  settings: 'Settings',
};

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  activeSection,
  onNavigate,
  pageAction,
}) => {
  const mobileMenuOpen = useUIStore((s) => s.mobileMenuOpen);
  const setMobileMenuOpen = useUIStore((s) => s.setMobileMenuOpen);
  const navigationButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setMobileMenuOpen(!useUIStore.getState().mobileMenuOpen);
        return;
      }
      if (!mobileMenuOpen) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileMenuOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const drawer = document.getElementById('asta-main-navigation');
      const focusable = Array.from(drawer?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]') ?? []).filter((item) => item.getClientRects().length > 0);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!drawer?.contains(document.activeElement)) {
        event.preventDefault(); first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, setMobileMenuOpen]);

  useEffect(() => {
    if (mobileMenuOpen) {
      wasOpenRef.current = true;
      requestAnimationFrame(() => document.getElementById('asta-main-navigation')?.querySelector<HTMLElement>('button, a[href]')?.focus());
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      navigationButtonRef.current?.focus();
    }
  }, [mobileMenuOpen]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-950 text-slate-100 antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
      {/* Navigation Sidebar */}
      <Sidebar
        activeSection={activeSection}
        onSelectSection={onNavigate}
        collapsed={false}
        onToggleCollapse={() => setMobileMenuOpen(false)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main App Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900/60 to-slate-950">
        <Topbar
          activeSection={activeSection}
          navigationOpen={mobileMenuOpen}
          onToggleNavigation={() => setMobileMenuOpen(!mobileMenuOpen)}
          navigationButtonRef={navigationButtonRef}
          pageAction={pageAction}
        />

        <main className={`relative min-h-0 flex-1 ${activeSection === 'chat' ? 'overflow-hidden p-0' : 'overflow-y-auto px-4 py-5 sm:px-6 lg:px-8'}`}>
          <div className={`h-full w-full ${activeSection === 'chat' ? 'max-w-none' : 'mx-auto max-w-[1600px]'}`}>
            {children}
          </div>
        </main>

        <StatusBar activeSectionLabel={SECTION_LABELS[activeSection]} />
      </div>

      <ToastViewport />
    </div>
  );
};

export default AppLayout;
