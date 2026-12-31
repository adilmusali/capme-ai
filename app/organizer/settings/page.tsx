"use client";

import { useState, useEffect, useRef } from 'react';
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
import {
  User,
  Bell,
  Palette,
  Shield,
  Upload,
  Image as ImageIcon,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/auth-context';
import {
  DEFAULT_USER_SETTINGS,
  type UpdateUserSettingsInput,
  type UserSettingsData,
} from '@/lib/settings-types';

const BRAND_PRESET_COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed'] as const;

export default function OrganizerSettingsPage() {
  const { refreshProfile } = useAuth();
  const [settings, setSettings] = useState<UserSettingsData>(DEFAULT_USER_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleLogoSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast.error('Please upload a PNG, JPEG, or WebP logo image');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Logo image must be 5 MB or smaller');
      return;
    }

    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/settings/logo', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Failed to upload logo');
      }
      setSettings((prev) => ({ ...prev, logoUrl: data.logoUrl ?? prev.logoUrl }));
      await refreshProfile();
      toast.success('Brand logo uploaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload logo');
    } finally {
      setUploadingLogo(false);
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
          Manage your brand identity and security preferences
        </p>
      </div>

      {error && (
        <Card className="border-destructive/50 bg-destructive/5">
          <CardContent className="p-4">
            <p className="text-sm text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="general" className="w-full">
        <TabsList className="grid w-full grid-cols-4 lg:w-[500px]">
          <TabsTrigger value="general">Profile</TabsTrigger>
          <TabsTrigger value="branding">Branding</TabsTrigger>
          <TabsTrigger value="watermark">Watermark</TabsTrigger>
          <TabsTrigger value="notifications">Alerts</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-4 mt-6">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="w-5 h-5 text-purple-500" /> Profile
              </CardTitle>
              <CardDescription>Your public organizer information</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Business Name</Label>
                  <Input
                    id="name"
                    value={settings.name}
                    onChange={(e) => setSettings((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Event Organizer"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Account Email</Label>
                  <Input id="email" value={settings.email} readOnly disabled />
                  <p className="text-xs text-muted-foreground">
                    Account email is managed through your authentication provider.
                  </p>
                </div>
              </div>
            </CardContent>
            <CardFooter className="bg-gray-50/50 dark:bg-black/20 border-t border-gray-200 dark:border-white/10 px-6 py-4">
              <Button
                disabled={saving || !settings.name.trim()}
                onClick={() =>
                  void persistPatch({ name: settings.name.trim() }, 'Profile saved')
                }
              >
                {saving ? 'Saving…' : 'Save Profile'}
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>

        <TabsContent value="branding" className="space-y-4 mt-6">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Palette className="w-5 h-5 text-pink-500" /> Visual Identity
              </CardTitle>
              <CardDescription>Customize how your event pages look to guests</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex flex-col md:flex-row gap-8">
                <div className="space-y-6 flex-1">
                  <div className="space-y-3">
                    <Label>Primary Brand Color</Label>
                    <div className="flex flex-wrap gap-3">
                      {BRAND_PRESET_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setSettings((prev) => ({ ...prev, brandColor: c }))}
                          aria-label={`Select brand color ${c}`}
                          className={`w-8 h-8 rounded-full border-2 transition-all ${
                            settings.brandColor === c
                              ? 'border-gray-900 dark:border-white scale-110'
                              : 'border-transparent'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom brand color"
                        value={settings.brandColor}
                        onChange={(e) =>
                          setSettings((prev) => ({ ...prev, brandColor: e.target.value }))
                        }
                        className="w-8 h-8 rounded cursor-pointer border-0 p-0"
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    <Label htmlFor="organizer-logo-upload">Logo Upload</Label>
                    <input
                      ref={logoInputRef}
                      id="organizer-logo-upload"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleLogoSelected(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="w-full border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-lg p-6 flex flex-col items-center justify-center text-center hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {uploadingLogo ? (
                        <Loader2 className="w-8 h-8 text-purple-500 animate-spin mb-2" />
                      ) : (
                        <Upload className="w-8 h-8 text-gray-400 mb-2" />
                      )}
                      <p className="text-sm text-gray-500">
                        {uploadingLogo
                          ? 'Uploading logo…'
                          : settings.logoUrl
                            ? 'Click to replace brand logo (PNG, JPEG, WebP up to 5 MB)'
                            : 'Click to upload logo (PNG, JPEG, WebP up to 5 MB)'}
                      </p>
                    </button>
                  </div>
                </div>

                {/* Live mobile preview */}
                <div className="w-full md:w-64 border-4 border-gray-800 rounded-[2rem] overflow-hidden shadow-2xl bg-white dark:bg-black">
                  <div className="h-6 bg-gray-800 w-32 mx-auto rounded-b-xl mb-4" />
                  <div className="p-4 flex flex-col items-center justify-center gap-3 h-48">
                    <div className="w-14 h-14 rounded-full bg-gray-100 dark:bg-zinc-800 flex items-center justify-center overflow-hidden border">
                      {settings.logoUrl ? (
                        <img
                          src={settings.logoUrl}
                          alt="Brand logo preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-gray-400" />
                      )}
                    </div>
                    <p className="text-xs font-medium truncate max-w-full">
                      {settings.name || 'Your Brand'}
                    </p>
                    <Button
                      size="sm"
                      type="button"
                      className="w-full mt-1 text-xs text-white"
                      style={{ backgroundColor: settings.brandColor }}
                    >
                      Find My Face
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
            <CardFooter className="bg-gray-50/50 dark:bg-black/20 border-t border-gray-200 dark:border-white/10 px-6 py-4">
              <Button
                disabled={saving}
                onClick={() =>
                  void persistPatch({ brandColor: settings.brandColor }, 'Branding saved')
                }
              >
                {saving ? 'Saving…' : 'Save Branding'}
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>

        <TabsContent value="watermark" className="space-y-4 mt-6">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-emerald-500" /> Content Protection
              </CardTitle>
              <CardDescription>
                Apply server-side watermarks to newly generated guest preview photos
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between p-4 border rounded-lg bg-gray-50/50 dark:bg-black/20">
                <div className="space-y-0.5">
                  <Label className="text-base font-medium">Enable Watermarking</Label>
                  <p className="text-sm text-gray-500">
                    Visible on previews, removed after payment/download.
                  </p>
                </div>
                <Switch
                  checked={settings.watermarkEnabled}
                  onCheckedChange={(checked) => {
                    setSettings((prev) => ({ ...prev, watermarkEnabled: checked }));
                    void persistPatch({ watermarkEnabled: checked });
                  }}
                />
              </div>

              {settings.watermarkEnabled && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-in fade-in">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="watermark-text">Watermark Text</Label>
                      <Input
                        id="watermark-text"
                        value={settings.watermarkText}
                        onChange={(e) =>
                          setSettings((prev) => ({ ...prev, watermarkText: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="watermark-opacity">
                        Opacity ({settings.watermarkOpacity}%)
                      </Label>
                      <input
                        id="watermark-opacity"
                        type="range"
                        min="10"
                        max="90"
                        value={settings.watermarkOpacity}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            watermarkOpacity: parseInt(e.target.value, 10),
                          }))
                        }
                        className="w-full accent-purple-600"
                      />
                    </div>
                  </div>

                  <div className="relative aspect-video bg-gray-100 dark:bg-zinc-900 rounded-lg overflow-hidden flex items-center justify-center border">
                    <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&q=80')] bg-cover bg-center opacity-50" />
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span
                        className="text-2xl font-bold -rotate-12 select-none whitespace-nowrap"
                        style={{
                          color: `rgba(255, 255, 255, ${settings.watermarkOpacity / 100})`,
                          textShadow: '0px 0px 4px rgba(0,0,0,0.5)',
                        }}
                      >
                        {settings.watermarkText}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
            <CardFooter className="bg-gray-50/50 dark:bg-black/20 border-t border-gray-200 dark:border-white/10 px-6 py-4">
              <Button
                disabled={saving}
                onClick={() =>
                  void persistPatch(
                    {
                      watermarkEnabled: settings.watermarkEnabled,
                      watermarkText: settings.watermarkText,
                      watermarkOpacity: settings.watermarkOpacity,
                    },
                    'Watermark settings saved'
                  )
                }
              >
                {saving ? 'Saving…' : 'Save Watermark'}
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-4 mt-6">
          <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-orange-500" /> Notifications
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <Label className="flex flex-col gap-1">
                  <span>New Upload Alerts</span>
                  <span className="font-normal text-sm text-gray-500">
                    Email me when a guest uploads photos
                  </span>
                </Label>
                <Switch
                  checked={settings.notifyNewUploads}
                  onCheckedChange={(checked) => {
                    setSettings((prev) => ({ ...prev, notifyNewUploads: checked }));
                    void persistPatch({ notifyNewUploads: checked }, 'Notification preferences saved');
                  }}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label className="flex flex-col gap-1">
                  <span>Claim Alerts</span>
                  <span className="font-normal text-sm text-gray-500">
                    Email me when a face search is successful
                  </span>
                </Label>
                <Switch
                  checked={settings.notifyNewClaims}
                  onCheckedChange={(checked) => {
                    setSettings((prev) => ({ ...prev, notifyNewClaims: checked }));
                    void persistPatch({ notifyNewClaims: checked }, 'Notification preferences saved');
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
