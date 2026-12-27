"use client";

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { User, Bell, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/auth-context';
import {
  DEFAULT_USER_SETTINGS,
  type UpdateUserSettingsInput,
  type UserSettingsData,
} from '@/lib/settings-types';

export default function AdminSettingsPage() {
  const { refreshProfile } = useAuth();
  const [settings, setSettings] = useState<UserSettingsData>(DEFAULT_USER_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/settings');
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to load settings');
        }
        if (!cancelled) {
          setSettings({ ...DEFAULT_USER_SETTINGS, ...data });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load settings');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistPatch = async (patch: UpdateUserSettingsInput, successMessage?: string) => {
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to save settings');
      }
      setSettings({ ...DEFAULT_USER_SETTINGS, ...data });
      if (patch.name !== undefined) {
        await refreshProfile();
      }
      if (successMessage) {
        toast.success(successMessage);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-20">
      <div>
        <h1 className="text-3xl font-bold">Settings</h1>
        <p className="text-gray-600 dark:text-gray-300">
          Platform admin profile and notification preferences
        </p>
      </div>

      {error && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="p-4">
            <p className="text-sm text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="profile" className="w-full">
        <TabsList className="grid w-full grid-cols-2 lg:w-[300px]">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-4 mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="w-5 h-5 text-purple-500" />
                Profile
              </CardTitle>
              <CardDescription>Your admin account display information</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="admin-name">Name</Label>
                  <Input
                    id="admin-name"
                    value={settings.name}
                    onChange={(e) => setSettings((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Admin name"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="admin-email">Email</Label>
                  <Input id="admin-email" type="email" value={settings.email} readOnly disabled />
                  <p className="text-xs text-muted-foreground">
                    Account email is managed through your authentication provider.
                  </p>
                </div>
              </div>
            </CardContent>
            <CardFooter>
              <Button
                disabled={saving || !settings.name.trim()}
                onClick={() =>
                  void persistPatch({ name: settings.name.trim() }, 'Settings saved successfully')
                }
              >
                {saving ? 'Saving…' : 'Save Profile'}
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-4 mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-orange-500" />
                Notifications
              </CardTitle>
              <CardDescription>Choose which platform events trigger alerts</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <Label className="flex flex-col gap-1">
                  <span>New claims</span>
                  <span className="font-normal text-sm text-gray-500">
                    Get notified when a user submits a photo claim
                  </span>
                </Label>
                <Switch
                  checked={settings.notifyNewClaims}
                  onCheckedChange={(checked) => {
                    setSettings((prev) => ({ ...prev, notifyNewClaims: checked }));
                    void persistPatch({ notifyNewClaims: checked });
                  }}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label className="flex flex-col gap-1">
                  <span>New users</span>
                  <span className="font-normal text-sm text-gray-500">
                    Get notified when a new organizer or user signs up
                  </span>
                </Label>
                <Switch
                  checked={settings.notifyNewUsers}
                  onCheckedChange={(checked) => {
                    setSettings((prev) => ({ ...prev, notifyNewUsers: checked }));
                    void persistPatch({ notifyNewUsers: checked });
                  }}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label className="flex flex-col gap-1">
                  <span>System alerts</span>
                  <span className="font-normal text-sm text-gray-500">
                    Important platform updates and maintenance notices
                  </span>
                </Label>
                <Switch
                  checked={settings.notifySystemAlerts}
                  onCheckedChange={(checked) => {
                    setSettings((prev) => ({ ...prev, notifySystemAlerts: checked }));
                    void persistPatch({ notifySystemAlerts: checked });
                  }}
                />
              </div>
            </CardContent>
            <CardFooter>
              <Button
                disabled={saving}
                onClick={() =>
                  void persistPatch(
                    {
                      notifyNewClaims: settings.notifyNewClaims,
                      notifyNewUsers: settings.notifyNewUsers,
                      notifySystemAlerts: settings.notifySystemAlerts,
                    },
                    'Notification preferences saved'
                  )
                }
              >
                {saving ? 'Saving…' : 'Save preferences'}
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
