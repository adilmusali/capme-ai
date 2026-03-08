"use client";

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { User, Bell } from 'lucide-react';
import { AdminLayout } from '@/components/admin-layout';
import { toast } from 'sonner';
import {
  type AdminSettings,
  defaultAdminSettings,
  loadAdminSettings,
  saveAdminSettings,
} from '@/lib/admin-settings-storage';

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<AdminSettings>(defaultAdminSettings);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setSettings(loadAdminSettings());
    setMounted(true);
  }, []);

  const update = (patch: Partial<AdminSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (mounted) {
      saveAdminSettings(next);
    }
  };

  const handleSaveProfile = () => {
    saveAdminSettings(settings);
    toast.success('Settings saved successfully');
  };

  if (!mounted) return null;

  return (
    <AdminLayout>
      <div className="max-w-4xl mx-auto space-y-8 pb-20">
        <div>
          <h1 className="text-3xl font-bold">Settings</h1>
          <p className="text-gray-600 dark:text-gray-300">
            Platform admin profile and notification preferences
          </p>
        </div>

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
                <CardDescription>
                  Your admin account display information
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="admin-name">Name</Label>
                    <Input
                      id="admin-name"
                      value={settings.name}
                      onChange={(e) => update({ name: e.target.value })}
                      placeholder="Admin name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="admin-email">Email</Label>
                    <Input
                      id="admin-email"
                      type="email"
                      value={settings.email}
                      onChange={(e) => update({ email: e.target.value })}
                      placeholder="admin@example.com"
                    />
                  </div>
                </div>
              </CardContent>
              <CardFooter>
                <Button onClick={handleSaveProfile}>Save Profile</Button>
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
                <CardDescription>
                  Choose which platform events trigger alerts
                </CardDescription>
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
                    onCheckedChange={(c) => update({ notifyNewClaims: c })}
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
                    onCheckedChange={(c) => update({ notifyNewUsers: c })}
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
                    onCheckedChange={(c) => update({ notifySystemAlerts: c })}
                  />
                </div>
              </CardContent>
              <CardFooter>
                <Button onClick={handleSaveProfile}>Save preferences</Button>
              </CardFooter>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AdminLayout>
  );
}
