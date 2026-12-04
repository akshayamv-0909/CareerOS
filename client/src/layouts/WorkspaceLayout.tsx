import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  CalendarDays,
  ClipboardCheck,
  Compass,
  FolderGit2,
  LayoutDashboard,
  Map,
  Menu,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import { Badge, Button } from '../components/ui/Primitives';
import { ServiceStatusNotice } from '../components/ui/States';
import type { AgentContextPayload, CareerAlert, ServiceStatus } from '@shared/types';

const NAV_GROUPS = [
  {
    heading: null,
    items: [{ to: '/app/overview', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    heading: '1. Discover',
    items: [{ to: '/app/discover', label: 'Discover Careers', icon: Compass }],
  },
  {
    heading: '2. Career Development',
    items: [
      { to: '/app/roadmap', label: 'My Roadmap', icon: Map },
      { to: '/app/learn', label: 'Learn and Upskill', icon: BookOpen },
      { to: '/app/build', label: 'Build and Showcase', icon: FolderGit2 },
    ],
  },
  {
    heading: '3. Career Launch',
    items: [
      { to: '/app/identity', label: 'Professional Identity', icon: UserCheck },
      { to: '/app/opportunities', label: 'Opportunities', icon: CalendarDays },
      { to: '/app/jobs', label: 'Internships and Jobs', icon: Briefcase },
      { to: '/app/applications', label: 'Application Tracking', icon: ClipboardCheck },
    ],
  },
  {
    heading: 'Intelligence & Account',
    items: [
      { to: '/app/companion', label: 'AI Career Companion', icon: Bot },
      { to: '/app/profile', label: 'My Profile', icon: User },
      { to: '/admin', label: 'Dataset Admin', icon: ShieldCheck },
    ],
  },
];

export function WorkspaceLayout({
  status,
  userLabel,
  isDemo,
  agentContext,
  onOpenDrawer,
  onSignOut,
}: {
  status: ServiceStatus | null;
  userLabel: string;
  isDemo: boolean;
  agentContext?: AgentContextPayload;
  onOpenDrawer?: () => void;
  onSignOut?: () => void;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alerts, setAlerts] = useState<CareerAlert[]>([]);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await apiFetch<{ alerts?: CareerAlert[] }>('/api/workspace/alerts');
      if (Array.isArray(res?.alerts)) {
        setAlerts(res.alerts);
      }
    } catch {
      // ignore alert polling errors gracefully
    }
  }, []);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts, agentContext?.activeModule]);

  useEffect(() => {
    if (!sidebarOpen && !alertsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSidebarOpen(false);
        setAlertsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen, alertsOpen]);

  const unreadAlerts = alerts.filter((a) => !a.read);

  const handleMarkAllRead = async () => {
    if (unreadAlerts.length === 0) return;
    try {
      await apiFetch('/api/workspace/alerts/read', {
        method: 'POST',
        body: JSON.stringify({ alertIds: unreadAlerts.map((a) => a.id) }),
      });
      setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
    } catch {
      // ignore
    }
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors ${
      isActive
        ? 'bg-[#172C43] text-white'
        : 'text-[#263F58] hover:bg-[#F5F6F4] hover:text-[#172C43]'
    }`;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E1E5E2]">
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#E1E5E2] shrink-0">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-[#172C43] text-white flex items-center justify-center">
            <Compass className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-semibold text-[#172C43]">CareerOS</span>
        </Link>
        <div className="flex items-center gap-1.5">
          {isDemo && <Badge tone="amber">Demo</Badge>}
          <button
            type="button"
            className="lg:hidden p-1 rounded text-[#3E5266] hover:bg-[#F5F6F4] hover:text-[#172C43]"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-2 space-y-2.5">
        {NAV_GROUPS.map((group, idx) => (
          <div key={group.heading || idx} className="space-y-0.5">
            {group.heading && (
              <p className="px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#3E6358]">
                {group.heading}
              </p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={linkClass}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-2.5 border-t border-[#E1E5E2] bg-[#F5F6F4] space-y-2 shrink-0">
        <div className="text-xs">
          <p className="font-medium text-[#172C43] truncate">{userLabel}</p>
          <p className="text-[#3E5266]">{isDemo ? 'Demo Student Workspace' : 'Authenticated Student'}</p>
        </div>
        <ServiceStatusNotice status={status} compact />
        {onSignOut && (
          <Button variant="outline" size="sm" className="w-full" onClick={onSignOut}>
            Sign Out / Switch Mode
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F6F4]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-[#172C43] focus:text-white focus:rounded-md focus:text-xs"
      >
        Skip to main content
      </a>
      <aside aria-label="Primary sidebar" className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {sidebarOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile workspace navigation"
          className="fixed inset-0 z-40 lg:hidden flex"
        >
          <div className="w-64 h-full">{SidebarContent}</div>
          <div
            className="flex-1 bg-[#172C43]/40"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-[#E1E5E2] px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden p-1.5 rounded-md hover:bg-[#F5F6F4] text-[#172C43] shrink-0"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Open menu"
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
            </button>
            <span className="text-xs font-medium text-[#3E5266] truncate">
              Personal Career Operating System
            </span>
            {agentContext?.selectedRecord && (
              <Badge tone="sage" className="hidden sm:inline-flex">
                Context: {agentContext.selectedRecord.title}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <Button
              variant="outline"
              size="sm"
              aria-label="Deadlines and Alerts"
              aria-expanded={alertsOpen}
              onClick={() => setAlertsOpen((v) => !v)}
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Alerts</span>
              {unreadAlerts.length > 0 && (
                <Badge tone="amber">{unreadAlerts.length}</Badge>
              )}
            </Button>

            {alertsOpen && (
              <div
                role="region"
                aria-label="Deadlines and Alerts"
                className="absolute right-0 top-11 w-80 sm:w-96 bg-white border border-[#E1E5E2] rounded-lg shadow-lg p-3 z-30 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-[#E1E5E2] pb-2">
                  <p className="text-xs font-semibold text-[#172C43]">
                    Deadlines & Progress Alerts ({unreadAlerts.length} unread)
                  </p>
                  {unreadAlerts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-[11px] font-medium text-[#3E6358] hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                {alerts.length === 0 ? (
                  <p className="text-xs text-[#4A6075] py-2">
                    No active deadline alerts right now.
                  </p>
                ) : (
                  <ul className="space-y-2 max-h-72 overflow-y-auto text-xs">
                    {alerts.slice(0, 8).map((a) => (
                      <li
                        key={a.id}
                        className={`p-2 rounded border ${
                          a.severity === 'danger'
                            ? 'bg-[#FEF2F2] border-[#FECACA]'
                            : a.severity === 'warning'
                            ? 'bg-[#FEF7E6] border-[#E8C987]'
                            : a.severity === 'success'
                            ? 'bg-[#E8F0EB] border-[#C9DBD1]'
                            : 'bg-[#F5F6F4] border-[#E1E5E2]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#172C43]">{a.title}</span>
                          {!a.read && <Badge tone="amber">New</Badge>}
                        </div>
                        <p className="text-[#263F58] mt-0.5 leading-snug">{a.message}</p>
                        <Link
                          to={a.route}
                          onClick={() => setAlertsOpen(false)}
                          className="inline-block mt-1 text-[11px] font-medium text-[#3E6358] underline"
                        >
                          Open {a.module} →
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {onOpenDrawer && (
              <Button variant="secondary" size="sm" onClick={onOpenDrawer}>
                <Bot className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Ask Career Agent</span>
                <span className="sm:hidden">Ask Agent</span>
              </Button>
            )}
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
