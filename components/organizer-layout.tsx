"use client";

import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Camera,
  LayoutDashboard,
  Calendar,
  Images,
  CreditCard,
  Eye,
  Settings,
  LogOut,
  Menu,
  X,
  Bell,
  QrCode,
  BarChart3,
  Plus,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/theme-toggle';
import { toast } from 'sonner';
import { useOrganizerModals } from '@/components/organizer-modals-context';
import { CreateEventModal } from '@/components/create-event-modal';
import { GenerateQRModal } from '@/components/generate-qr-modal';
import { useAuth } from '@/contexts/auth-context';
import type { Event } from '@/lib/types';

export interface OrganizerSidebarStats {
  eventsCount: number;
  mediaCount: number;
  claimsCount: number;
  pendingClaimsCount: number;
}

export interface OrganizerShellContextValue {
  events: Event[];
  eventsLoading: boolean;
  sidebarStats: OrganizerSidebarStats | null;
  refreshOrganizerShell: () => Promise<void>;
}

const OrganizerShellContext = createContext<OrganizerShellContextValue | null>(null);

export function useOrganizerShell(): OrganizerShellContextValue {
  const ctx = useContext(OrganizerShellContext);
  if (!ctx) {
    throw new Error('useOrganizerShell must be used within OrganizerLayout');
  }
  return ctx;
}

interface OrganizerLayoutProps {
  children: React.ReactNode;
}

export function OrganizerLayout({ children }: OrganizerLayoutProps) {
  return (
    <Suspense fallback={null}>
      <OrganizerLayoutInner>{children}</OrganizerLayoutInner>
    </Suspense>
  );
}

function OrganizerLayoutInner({ children }: OrganizerLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [sidebarStats, setSidebarStats] = useState<OrganizerSidebarStats | null>(null);
  const { openCreateEvent, openGenerateQR } = useOrganizerModals();
  const { profile, user, signOut, loading: authLoading } = useAuth();

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    const create = searchParams.get('create');
    const generateQR = searchParams.get('generateQR');
    if (create === '1') {
      openCreateEvent();
      router.replace(pathname || '/organizer/dashboard');
    } else if (generateQR === '1') {
      openGenerateQR();
      router.replace(pathname || '/organizer/dashboard');
    }
  }, [searchParams, pathname, router, openCreateEvent, openGenerateQR]);

  const refreshOrganizerShell = useCallback(async () => {
    if (!user) {
      setEvents([]);
      setSidebarStats(null);
      setEventsLoading(false);
      return;
    }

    setEventsLoading(true);
    try {
      const [eventsRes, claimsRes] = await Promise.all([
        fetch('/api/organizer/events'),
        fetch('/api/organizer/claims'),
      ]);
      const [eventsData, claimsData] = await Promise.all([
        eventsRes.ok ? eventsRes.json() : [],
        claimsRes.ok ? claimsRes.json() : [],
      ]);
      const parsedEvents: Event[] = Array.isArray(eventsData) ? eventsData : [];
      const parsedClaims: { status?: string }[] = Array.isArray(claimsData) ? claimsData : [];
      const mediaCount = parsedEvents.reduce((s, e) => s + (e.uploads ?? 0), 0);
      const pendingClaimsCount = parsedClaims.filter((c) => c.status === 'pending').length;
      setEvents(parsedEvents);
      setSidebarStats({
        eventsCount: parsedEvents.length,
        mediaCount,
        claimsCount: parsedClaims.length,
        pendingClaimsCount,
      });
    } catch {
      setEvents([]);
      setSidebarStats(null);
    } finally {
      setEventsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    void refreshOrganizerShell();
  }, [authLoading, refreshOrganizerShell]);

  const shellValue = useMemo<OrganizerShellContextValue>(
    () => ({
      events,
      eventsLoading,
      sidebarStats,
      refreshOrganizerShell,
    }),
    [events, eventsLoading, sidebarStats, refreshOrganizerShell]
  );

  const navigation = useMemo(
    () => [
      { name: 'Dashboard', href: '/organizer/dashboard', icon: LayoutDashboard, badge: null as string | null },
      {
        name: 'My Events',
        href: '/organizer/events',
        icon: Calendar,
        badge: sidebarStats ? String(sidebarStats.eventsCount) : null,
      },
      {
        name: 'Media Library',
        href: '/organizer/media',
        icon: Images,
        badge: sidebarStats ? String(sidebarStats.mediaCount) : null,
      },
      {
        name: 'Photo Claims',
        href: '/organizer/claims',
        icon: Eye,
        badge: sidebarStats ? String(sidebarStats.claimsCount) : null,
      },
      { name: 'QR Codes', href: '/organizer/qr-codes', icon: QrCode, badge: null },
      { name: 'Analytics', href: '/organizer/analytics', icon: BarChart3, badge: null },
      { name: 'Payments', href: '/organizer/payments', icon: CreditCard, badge: null },
      { name: 'Settings', href: '/organizer/settings', icon: Settings, badge: null },
    ],
    [sidebarStats]
  );

  const handleSignOut = async () => {
    await signOut();
    toast.success('Signed out successfully');
    router.replace('/login');
  };

  return (
    <OrganizerShellContext.Provider value={shellValue}>
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-cyan-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900">
        {/* Mobile sidebar overlay */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="fixed inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          </div>
        )}

        {/* Sidebar */}
        <aside className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 flex flex-col bg-white/80 dark:bg-gray-900/80 backdrop-blur-lg border-r transform transition-transform lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}>
          <div className="flex h-16 shrink-0 items-center gap-2 px-6 border-b">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-cyan-500 flex items-center justify-center">
              <Camera className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold bg-gradient-to-r from-purple-600 to-cyan-600 bg-clip-text text-transparent">
              Capme.ai
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto lg:hidden"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto min-h-0 py-6 px-3 space-y-8">
            <nav aria-label="Organizer navigation">
              <ul className="space-y-1">
                {navigation.map((item) => (
                  <li key={item.name}>
                    <Link
                      href={item.href}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                        pathname === item.href
                          ? "bg-gradient-to-r from-purple-500 to-cyan-500 text-white"
                          : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                      )}
                    >
                      <item.icon className="w-5 h-5" />
                      {item.name}
                      {item.badge && (
                        <Badge variant="secondary" className="ml-auto text-xs">
                          {item.badge}
                        </Badge>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            {/* Quick Actions */}
            <div>
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
                Quick Actions
              </h3>
              <div className="space-y-2">
                <Button variant="outline" size="sm" className="w-full justify-start" onClick={openCreateEvent}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create Event
                </Button>
                <Button variant="outline" size="sm" className="w-full justify-start" onClick={openGenerateQR}>
                  <QrCode className="w-4 h-4 mr-2" />
                  Generate QR
                </Button>
              </div>
            </div>
          </div>

          {/* Organizer Info */}
          <div className="shrink-0 p-3 border-t bg-white/50 dark:bg-gray-900/50">
            <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-3">
              <p className="text-sm font-medium truncate">
                {authLoading ? '…' : (profile?.full_name || 'Event Organizer')}
              </p>
              <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
                {authLoading ? '…' : (user?.email ?? '—')}
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="w-full mt-2 justify-start"
                onClick={handleSignOut}
              >
                <LogOut className="w-4 h-4 mr-2" />
                Sign Out
              </Button>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <div className="lg:pl-64">
          {/* Top header */}
          <header className="sticky top-0 z-30 bg-white/80 dark:bg-gray-900/80 backdrop-blur-lg border-b">
            <div className="flex h-16 items-center gap-4 px-6">
              <Button
                variant="ghost"
                size="sm"
                className="lg:hidden"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </Button>

              <div className="flex-1" />

              <div className="flex items-center gap-3">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="relative"
                      aria-label={
                        sidebarStats && sidebarStats.pendingClaimsCount > 0
                          ? `Notifications (${sidebarStats.pendingClaimsCount} pending)`
                          : 'Notifications'
                      }
                    >
                      <Bell className="w-5 h-5" />
                      {sidebarStats && sidebarStats.pendingClaimsCount > 0 && (
                        <Badge className="absolute -top-1 -right-1 w-2 h-2 p-0 bg-red-500" />
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuLabel>Notifications</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {sidebarStats && sidebarStats.pendingClaimsCount > 0 ? (
                      <DropdownMenuItem asChild>
                        <Link href="/organizer/claims" className="cursor-pointer">
                          {sidebarStats.pendingClaimsCount} pending photo claim
                          {sidebarStats.pendingClaimsCount === 1 ? '' : 's'} awaiting review
                        </Link>
                      </DropdownMenuItem>
                    ) : (
                      <div className="px-2 py-3 text-xs text-muted-foreground">
                        You&apos;re all caught up. No pending alerts.
                      </div>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/organizer/dashboard" className="cursor-pointer">
                        View dashboard activity
                      </Link>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <ThemeToggle />
              </div>
            </div>
          </header>

          {/* Page content */}
          <main className="p-6">
            {children}
          </main>
        </div>

        <CreateEventModal />
        <GenerateQRModal />
      </div>
    </OrganizerShellContext.Provider>
  );
}