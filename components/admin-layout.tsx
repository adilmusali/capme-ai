"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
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
  Users, 
  CreditCard,
  Eye,
  Settings,
  LogOut,
  Menu,
  X,
  Bell,
  UserCog,
  BarChart3
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/theme-toggle';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/auth-context';

interface AdminLayoutProps {
  children: React.ReactNode;
}

export function AdminLayout({ children }: AdminLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingClaimsCount, setPendingClaimsCount] = useState(0);
  const { profile, user, signOut, loading: authLoading } = useAuth();

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    async function loadPendingAlerts() {
      try {
        const res = await fetch('/api/admin/claims?status=pending');
        if (!res.ok) return;
        const data = await res.json().catch(() => []);
        if (!cancelled && Array.isArray(data)) {
          setPendingClaimsCount(data.length);
        }
      } catch {
        // Ignore transient notification badge fetch errors.
      }
    }
    void loadPendingAlerts();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const navGroups = [
    {
      label: 'Overview',
      items: [
        { name: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
      ],
    },
    {
      label: 'Events & Analytics',
      items: [
        { name: 'Events', href: '/admin/events', icon: Calendar },
        { name: 'Organizers', href: '/admin/organizers', icon: BarChart3 },
      ],
    },
    {
      label: 'Content',
      items: [
        { name: 'Media', href: '/admin/media', icon: Images },
        { name: 'Claims', href: '/admin/claims', icon: Eye },
        { name: 'Face Library', href: '/admin/faces', icon: Users },
      ],
    },
    {
      label: 'Billing & Users',
      items: [
        { name: 'Payments', href: '/admin/payments', icon: CreditCard },
        { name: 'Users', href: '/admin/users', icon: UserCog },
      ],
    },
    {
      label: 'System',
      items: [
        { name: 'Settings', href: '/admin/settings', icon: Settings },
      ],
    },
  ];

  const handleSignOut = async () => {
    await signOut();
    toast.success('Signed out successfully');
    router.replace('/login');
  };

  return (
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

        <nav className="flex-1 overflow-y-auto mt-6 px-3 space-y-6 min-h-0" aria-label="Admin navigation">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="px-3 mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                {group.label}
              </p>
              <ul className="space-y-1">
                {group.items.map((item) => (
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
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Admin Info - fixed at bottom, no overlap with nav */}
        <div className="shrink-0 p-3 border-t bg-white/50 dark:bg-gray-900/50">
          <div className="bg-gradient-to-r from-purple-100 to-cyan-100 dark:from-purple-900/20 dark:to-cyan-900/20 rounded-lg p-3">
            <p className="text-sm font-medium truncate text-gray-900 dark:text-gray-100">
              {authLoading ? '…' : (profile?.full_name || 'Admin')}
            </p>
            <p className="text-xs text-gray-600 dark:text-gray-400 truncate mt-0.5">
              {authLoading ? '…' : (user?.email ?? '—')}
            </p>
            <div className="flex gap-1 mt-2">
              <Link href="/admin/settings" className="flex-1">
                <Button variant="ghost" size="sm" className="w-full justify-start">
                  <Settings className="w-4 h-4 mr-2" />
                  Settings
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                className="flex-1 justify-start"
                onClick={handleSignOut}
              >
                <LogOut className="w-4 h-4 mr-2" />
                Sign Out
              </Button>
            </div>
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
                      pendingClaimsCount > 0
                        ? `Notifications (${pendingClaimsCount} pending)`
                        : 'Notifications'
                    }
                  >
                    <Bell className="w-5 h-5" />
                    {pendingClaimsCount > 0 && (
                      <Badge className="absolute -top-1 -right-1 w-2 h-2 p-0 bg-red-500" />
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel>Notifications</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {pendingClaimsCount > 0 ? (
                    <DropdownMenuItem asChild>
                      <Link href="/admin/claims" className="cursor-pointer">
                        {pendingClaimsCount} pending claim{pendingClaimsCount === 1 ? '' : 's'}{' '}
                        awaiting review
                      </Link>
                    </DropdownMenuItem>
                  ) : (
                    <div className="px-2 py-3 text-xs text-muted-foreground">
                      No pending admin alerts.
                    </div>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/admin/dashboard" className="cursor-pointer">
                      Open system overview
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
    </div>
  );
}