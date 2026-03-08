"use client";

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { User, Bell, Palette, Shield, Save, Upload, Image as ImageIcon } from 'lucide-react';
import { OrganizerLayout } from '@/components/organizer-layout';
import { toast } from 'sonner';

// --- TYPES & STORAGE LOGIC ---
const ORGANIZER_SETTINGS_KEY = 'organizer_settings_v2';

type OrganizerSettings = {
  // General
  name: string;
  email: string;
  // Branding
  brandColor: string;
  logo: string | null;
  // Watermark
  watermarkEnabled: boolean;
  watermarkText: string;
  watermarkOpacity: number;
  // Notifications
  notifyNewUploads: boolean;
  notifyNewClaims: boolean;
};

const defaultSettings: OrganizerSettings = {
  name: 'Event Organizer',
  email: 'organizer@event.com',
  brandColor: '#2563eb', // Default Blue
  logo: null,
  watermarkEnabled: true,
  watermarkText: '© 2024 Copyright',
  watermarkOpacity: 30,
  notifyNewUploads: true,
  notifyNewClaims: true,
};

function loadSettings(): OrganizerSettings {
  if (typeof window === 'undefined') return defaultSettings;
  try {
    const raw = localStorage.getItem(ORGANIZER_SETTINGS_KEY);
    if (!raw) return defaultSettings;
    return { ...defaultSettings, ...JSON.parse(raw) };
  } catch {
    return defaultSettings;
  }
}

function saveSettingsToStorage(settings: OrganizerSettings) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ORGANIZER_SETTINGS_KEY, JSON.stringify(settings));
}

export default function OrganizerSettingsPage() {
  const [settings, setSettings] = useState<OrganizerSettings>(defaultSettings);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setSettings(loadSettings());
    setMounted(true);
  }, []);

  const update = (patch: Partial<OrganizerSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    // Auto-save for switches/toggles instantly
    if (mounted) {
       saveSettingsToStorage(next);
    }
  };

  const handleManualSave = () => {
    saveSettingsToStorage(settings);
    toast.success('Settings saved successfully');
  };

  if (!mounted) return null;

  return (
    <OrganizerLayout>
      <div className="max-w-4xl mx-auto space-y-8 pb-20">
        <div>
          <h1 className="text-3xl font-bold">Settings</h1>
          <p className="text-gray-600 dark:text-gray-300">
            Manage your brand identity and security preferences
          </p>
        </div>

        <Tabs defaultValue="general" className="w-full">
          <TabsList className="grid w-full grid-cols-4 lg:w-[500px]">
            <TabsTrigger value="general">Profile</TabsTrigger>
            <TabsTrigger value="branding">Branding</TabsTrigger>
            <TabsTrigger value="watermark">Watermark</TabsTrigger>
            <TabsTrigger value="notifications">Alerts</TabsTrigger>
          </TabsList>

          {/* --- TAB 1: GENERAL --- */}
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
                      onChange={(e) => update({ name: e.target.value })} 
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Contact Email</Label>
                    <Input 
                      id="email" 
                      value={settings.email} 
                      onChange={(e) => update({ email: e.target.value })} 
                    />
                  </div>
                </div>
              </CardContent>
              <CardFooter className="bg-gray-50/50 dark:bg-black/20 border-t border-gray-200 dark:border-white/10 px-6 py-4">
                <Button onClick={handleManualSave}>Save Profile</Button>
              </CardFooter>
            </Card>
          </TabsContent>

          {/* --- TAB 2: BRANDING (The Visuals) --- */}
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
                  {/* Controls */}
                  <div className="space-y-6 flex-1">
                    <div className="space-y-3">
                      <Label>Primary Brand Color</Label>
                      <div className="flex flex-wrap gap-3">
                        {['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed'].map((c) => (
                          <button
                            key={c}
                            onClick={() => update({ brandColor: c })}
                            className={`w-8 h-8 rounded-full border-2 transition-all ${settings.brandColor === c ? 'border-gray-900 dark:border-white scale-110' : 'border-transparent'}`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                        <input 
                          type="color" 
                          value={settings.brandColor}
                          onChange={(e) => update({ brandColor: e.target.value })}
                          className="w-8 h-8 rounded cursor-pointer border-0 p-0"
                        />
                      </div>
                    </div>
                    
                    <div className="space-y-3">
                       <Label>Logo Upload</Label>
                       <div className="border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-lg p-6 flex flex-col items-center justify-center text-center hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors cursor-pointer">
                          <Upload className="w-8 h-8 text-gray-400 mb-2" />
                          <p className="text-sm text-gray-500">Click to upload logo</p>
                       </div>
                    </div>
                  </div>

                  {/* LIVE PREVIEW: Mobile Phone */}
                  <div className="w-full md:w-64 border-4 border-gray-800 rounded-[2rem] overflow-hidden shadow-2xl bg-white dark:bg-black">
                     <div className="h-6 bg-gray-800 w-32 mx-auto rounded-b-xl mb-4"></div> {/* Notch */}
                     <div className="p-4 flex flex-col items-center justify-center gap-3 h-48">
                        <div className="w-12 h-12 rounded-full bg-gray-100 dark:bg-zinc-800 flex items-center justify-center">
                           <ImageIcon className="w-6 h-6 text-gray-400" />
                        </div>
                        <div className="h-2 w-24 bg-gray-100 dark:bg-zinc-800 rounded" />
                        <Button 
                          size="sm" 
                          className="w-full mt-2 text-xs"
                          style={{ backgroundColor: settings.brandColor }}
                        >
                          Find My Face
                        </Button>
                     </div>
                  </div>
                </div>
              </CardContent>
              <CardFooter className="bg-gray-50/50 dark:bg-black/20 border-t border-gray-200 dark:border-white/10 px-6 py-4">
                <Button onClick={handleManualSave}>Save Branding</Button>
              </CardFooter>
            </Card>
          </TabsContent>

          {/* --- TAB 3: WATERMARK (The Protection) --- */}
          <TabsContent value="watermark" className="space-y-4 mt-6">
             <Card className="bg-white/70 dark:bg-zinc-800/70 backdrop-blur-xl border border-gray-200/80 dark:border-white/10">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="w-5 h-5 text-emerald-500" /> Content Protection
                </CardTitle>
                <CardDescription>Apply watermarks to unpaid/preview photos</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                 <div className="flex items-center justify-between p-4 border rounded-lg bg-gray-50/50 dark:bg-black/20">
                    <div className="space-y-0.5">
                      <Label className="text-base font-medium">Enable Watermarking</Label>
                      <p className="text-sm text-gray-500">Visible on previews, removed after payment/download.</p>
                    </div>
                    <Switch 
                      checked={settings.watermarkEnabled} 
                      onCheckedChange={(c) => update({ watermarkEnabled: c })} 
                    />
                 </div>

                 {settings.watermarkEnabled && (
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-in fade-in">
                      <div className="space-y-4">
                         <div className="space-y-2">
                           <Label>Watermark Text</Label>
                           <Input 
                             value={settings.watermarkText} 
                             onChange={(e) => update({ watermarkText: e.target.value })} 
                           />
                         </div>
                         <div className="space-y-2">
                           <Label>Opacity ({settings.watermarkOpacity}%)</Label>
                           <input 
                             type="range" 
                             min="10" 
                             max="90" 
                             value={settings.watermarkOpacity} 
                             onChange={(e) => update({ watermarkOpacity: parseInt(e.target.value) })}
                             className="w-full accent-purple-600" 
                           />
                         </div>
                      </div>
                      
                      {/* PREVIEW IMAGE */}
                      <div className="relative aspect-video bg-gray-100 dark:bg-zinc-900 rounded-lg overflow-hidden flex items-center justify-center border">
                         <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&q=80')] bg-cover bg-center opacity-50" />
                         <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <span 
                              className="text-2xl font-bold -rotate-12 select-none whitespace-nowrap"
                              style={{ 
                                color: `rgba(255, 255, 255, ${settings.watermarkOpacity / 100})`,
                                textShadow: '0px 0px 4px rgba(0,0,0,0.5)'
                              }}
                            >
                              {settings.watermarkText}
                            </span>
                         </div>
                      </div>
                   </div>
                 )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* --- TAB 4: NOTIFICATIONS --- */}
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
                    <span className="font-normal text-sm text-gray-500">Email me when a guest uploads photos</span>
                  </Label>
                  <Switch 
                    checked={settings.notifyNewUploads} 
                    onCheckedChange={(c) => update({ notifyNewUploads: c })} 
                  />
                </div>
                <div className="flex items-center justify-between">
                  <Label className="flex flex-col gap-1">
                    <span>Claim Alerts</span>
                    <span className="font-normal text-sm text-gray-500">Email me when a face search is successful</span>
                  </Label>
                  <Switch 
                    checked={settings.notifyNewClaims} 
                    onCheckedChange={(c) => update({ notifyNewClaims: c })} 
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </OrganizerLayout>
  );
}