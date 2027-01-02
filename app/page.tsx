"use client";

import { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { 
  Camera, 
  Search, 
  Zap, 
  Shield, 
  Users, 
  Download,
  Sparkles,
  ArrowRight,
  Play,
  Upload,
  Briefcase,
  Facebook,
  Instagram,
  Linkedin,
  Twitter,
  QrCode
} from 'lucide-react';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import { GuestHeader } from '@/components/guest-header';
import { BrandMark } from '@/components/brand-mark';

export default function Home() {
  const [hoveredFeature, setHoveredFeature] = useState<number | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const [statsInView, setStatsInView] = useState(false);
  const [featuresInView, setFeaturesInView] = useState(false);
  const statsRef = useRef<HTMLDivElement>(null);
  const featuresRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.target === statsRef.current) setStatsInView(entry.isIntersecting);
          if (entry.target === featuresRef.current) setFeaturesInView(entry.isIntersecting);
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -40px 0px' }
    );
    if (statsRef.current) observer.observe(statsRef.current);
    if (featuresRef.current) observer.observe(featuresRef.current);
    return () => observer.disconnect();
  }, []);

  const features = [
    {
      icon: Camera,
      title: "QR Code Upload",
      description: "Guests scan QR codes to instantly upload photos and videos during events",
      color: "text-blue-500"
    },
    {
      icon: Sparkles,
      title: "AI Face Recognition",
      description: "Advanced AI matches your selfie with all photos containing your face",
      color: "text-purple-500"
    },
    {
      icon: Download,
      title: "Instant Download",
      description: "Pay once and download all your photos in a convenient ZIP file",
      color: "text-green-500"
    },
    {
      icon: Shield,
      title: "Secure & Private",
      description: "Your photos are processed securely and deleted after 30 days",
      color: "text-orange-500"
    }
  ];

  const stats = [
    { label: "Events Hosted", value: "2,500+", icon: Users },
    { label: "Photos Processed", value: "1M+", icon: Camera },
    { label: "Happy Customers", value: "50K+", icon: Sparkles },
    { label: "Success Rate", value: "99.9%", icon: Zap }
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <GuestHeader
        right={
          <>
            <ThemeToggle />
            <Link href="/login">
              <Button variant="outline" size="sm">
                Log in
              </Button>
            </Link>
          </>
        }
      />

      {/* Hero Section */}
      <section className="container mx-auto px-4 py-16 md:py-20 text-center">
        <div className="max-w-4xl mx-auto">
          <Badge
            variant="secondary"
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-muted/60 px-4 py-1.5 text-sm font-medium text-foreground"
          >
            <Sparkles className="h-4 w-4 text-primary" />
            AI-Powered
          </Badge>

          <h1 className="text-4xl md:text-6xl font-bold mb-6 text-foreground leading-tight">
            Find Your Photos with
            <br />
            <span className="text-primary">Smart AI</span>
          </h1>
          
          <p className="text-lg md:text-xl text-muted-foreground mb-8 max-w-2xl mx-auto">
            Upload photos at events, then use our AI to instantly find and download all photos containing your face. No more scrolling through hundreds of photos!
          </p>

          {/* 3-step How it works strip */}
          <div className="mb-12 flex flex-wrap items-center justify-center gap-4 sm:gap-6">
            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Upload className="h-4 w-4" />
              </div>
              <span className="font-semibold text-foreground">Upload</span>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="font-semibold text-foreground">Match</span>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Download className="h-4 w-4" />
              </div>
              <span className="font-semibold text-foreground">Download</span>
            </div>
          </div>
          
          <div className="flex flex-col sm:flex-row gap-4 justify-center mb-6">
            <Link href="/find-photos">
              <Button size="lg" variant="brand">
                <Search className="w-5 h-5 mr-2" />
                Find My Photos
                <ArrowRight className="w-5 h-5 ml-2" />
              </Button>
            </Link>
            <Button variant="outline" size="lg" onClick={() => setDemoOpen(true)}>
              <Play className="w-5 h-5 mr-2" />
              Watch Demo
            </Button>
          </div>

          {/* Secondary Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3 justify-center mb-12">
            <Link href="/upload-event-photos" className="inline-block">
              <Button size="lg" variant="outline">
                <Upload className="w-5 h-5 mr-2 text-primary" />
                Upload Event Photos
              </Button>
            </Link>
            <Link href="/opportunities" className="inline-block">
              <Button size="lg" variant="outline">
                <Briefcase className="w-5 h-5 mr-2 text-muted-foreground" />
                Event Opportunities
              </Button>
            </Link>
          </div>

          {/* Stats */}
          <div
            ref={statsRef}
            className={`grid grid-cols-2 md:grid-cols-4 gap-6 max-w-3xl mx-auto ${statsInView ? 'scroll-fade-in-visible' : ''}`}
          >
            {stats.map((stat, index) => (
              <Card key={index} variant="elevated" className="scroll-fade-in">
                <CardContent className="p-5 text-center">
                  <stat.icon className="w-7 h-7 mx-auto mb-2 text-primary" />
                  <div className="text-2xl font-bold text-foreground tabular-nums">
                    {stat.value}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {stat.label}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="bg-muted/40 border-y border-border/60 py-16">
        <div className="container mx-auto px-4">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold mb-4">
            How It Works
          </h2>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
            Our AI-powered platform makes finding your event photos effortless
          </p>
        </div>

        <div
          ref={featuresRef}
          className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto ${featuresInView ? 'scroll-fade-in-visible' : ''}`}
        >
          {features.map((feature, index) => (
            <Card 
              key={index}
              variant="elevated"
              className={`scroll-fade-in card-hover cursor-pointer transition-all duration-300 ${
                hoveredFeature === index ? 'border-primary/40 shadow-lg' : ''
              }`}
              onMouseEnter={() => setHoveredFeature(index)}
              onMouseLeave={() => setHoveredFeature(null)}
            >
              <CardHeader className="text-center">
                <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center mx-auto mb-4">
                  <feature.icon className="w-6 h-6" />
                </div>
                <CardTitle className="text-xl">{feature.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <CardDescription className="text-center">
                  {feature.description}
                </CardDescription>
              </CardContent>
            </Card>
          ))}
        </div>
        </div>
      </section>

      {/* Opportunities Section */}
      <section className="container mx-auto px-4 py-16">
        <div className="max-w-4xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <Card variant="elevated" className="hover:border-primary/40 transition-colors">
              <CardContent className="p-8">
                <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-5">
                  <Upload className="w-6 h-6" />
                </div>
                <h3 className="text-2xl font-bold mb-3">Share Your Event Photos</h3>
                <p className="text-muted-foreground mb-6">
                  Participated in an event? Upload your photos to help others find their memories using our AI technology.
                </p>
                <Link href="/upload-event-photos">
                  <Button variant="brand">
                    Upload Photos
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>
              </CardContent>
            </Card>

            <Card variant="elevated" className="hover:border-primary/40 transition-colors">
              <CardContent className="p-8">
                <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-5">
                  <Briefcase className="w-6 h-6" />
                </div>
                <h3 className="text-2xl font-bold mb-3">Earn with Your Skills</h3>
                <p className="text-muted-foreground mb-6">
                  Professional photographer or event host? Join our network and earn money by offering your services.
                </p>
                <Link href="/opportunities">
                  <Button variant="outline">
                    View Opportunities
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="bg-muted/40 border-t border-border/60 py-16">
        <div className="container mx-auto px-4">
        <Card className="max-w-4xl mx-auto bg-zinc-900 dark:bg-card border-border text-zinc-50">
          <CardContent className="p-10 md:p-12 text-center">
            <h2 className="text-3xl md:text-4xl font-bold mb-4 text-zinc-50">
              Ready to Find Your Photos?
            </h2>
            <p className="text-lg md:text-xl mb-8 text-zinc-300">
              Join thousands of users who&apos;ve already discovered their event memories
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link href="/find-photos">
                <Button size="lg" variant="brand">
                  <Search className="w-5 h-5 mr-2" />
                  Start Searching
                </Button>
              </Link>
              <Link href="/upload-event-photos">
                <Button size="lg" variant="outline" className="border-zinc-700 bg-transparent text-zinc-50 hover:bg-zinc-800 hover:text-zinc-50">
                  <Camera className="w-5 h-5 mr-2" />
                  Upload Photos
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
        </div>
      </section>

      {/* Footer */}
      <footer className="container mx-auto px-4 py-12 border-t border-border">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
            {/* Brand */}
            <div className="md:col-span-1">
              <div className="mb-4">
                <BrandMark />
              </div>
              <p className="text-sm text-muted-foreground mb-4">
                AI-powered photo discovery platform for events. Find your memories instantly.
              </p>
              {/* Social Media Icons */}
              <div className="flex gap-2.5">
                <a 
                  href="https://www.facebook.com/capmeai" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  aria-label="Capme.ai on Facebook"
                  className="w-8 h-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center hover:bg-primary hover:text-primary-foreground transition-colors"
                >
                  <Facebook className="w-4 h-4" />
                </a>
                <a 
                  href="https://instagram.com/capmeai" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  aria-label="Capme.ai on Instagram"
                  className="w-8 h-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center hover:bg-primary hover:text-primary-foreground transition-colors"
                >
                  <Instagram className="w-4 h-4" />
                </a>
                <a 
                  href="https://linkedin.com/company/capmeai" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  aria-label="Capme.ai on LinkedIn"
                  className="w-8 h-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center hover:bg-primary hover:text-primary-foreground transition-colors"
                >
                  <Linkedin className="w-4 h-4" />
                </a>
                <a 
                  href="https://x.com/capmeai" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  aria-label="Capme.ai on X"
                  className="w-8 h-8 rounded-full bg-muted text-muted-foreground flex items-center justify-center hover:bg-primary hover:text-primary-foreground transition-colors"
                >
                  <Twitter className="w-4 h-4" />
                </a>
              </div>
            </div>

            {/* Product */}
            <div>
              <h3 className="font-semibold mb-4">Product</h3>
              <ul className="space-y-2 text-sm text-gray-600 dark:text-gray-300">
                <li><Link href="/find-photos" className="hover:text-purple-600">Find Photos</Link></li>
                <li><Link href="/upload-event-photos" className="hover:text-purple-600">Upload Photos</Link></li>
                <li><Link href="/opportunities" className="hover:text-purple-600">Opportunities</Link></li>
                <li><Link href="/login" className="hover:text-purple-600">Admin Portal</Link></li>
              </ul>
            </div>

            {/* Company */}
            <div>
              <h3 className="font-semibold mb-4">Company</h3>
              <ul className="space-y-2 text-sm text-gray-600 dark:text-gray-300">
                <li><Link href="/about" className="hover:text-purple-600">About Us</Link></li>
                <li><Link href="/contact" className="hover:text-purple-600">Contact</Link></li>
                <li><Link href="/support" className="hover:text-purple-600">Support</Link></li>
              </ul>
            </div>

            {/* Legal */}
            <div>
              <h3 className="font-semibold mb-4">Legal</h3>
              <ul className="space-y-2 text-sm text-gray-600 dark:text-gray-300">
                <li><Link href="/terms" className="hover:text-purple-600">Terms & Conditions</Link></li>
                <li><Link href="/privacy" className="hover:text-purple-600">Privacy Policy</Link></li>
                <li><Link href="/cookies" className="hover:text-purple-600">Cookie Policy</Link></li>
                <li><Link href="/support" className="hover:text-purple-600">Support</Link></li>
              </ul>
            </div>
          </div>

          <div className="border-t pt-8 flex flex-col md:flex-row justify-between items-center">
            <div className="text-sm text-gray-600 dark:text-gray-300 mb-4 md:mb-0">
              © 2025 Capme.ai. All rights reserved.
            </div>
            <div className="text-sm text-gray-600 dark:text-gray-300">
              Made with ❤️ for event photographers and organizers
            </div>
          </div>
        </div>
      </footer>

      <Dialog open={demoOpen} onOpenChange={setDemoOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>How Capme.ai Works</DialogTitle>
            <DialogDescription>
              From event QR code to personalized photo downloads in four quick steps
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5 text-purple-600 dark:text-purple-300" />
              </div>
              <div>
                <p className="font-medium text-sm">1. Create an Event &amp; Share QR Codes</p>
                <p className="text-xs text-muted-foreground">
                  Organizers generate dedicated upload and photo-search QR codes with optional passcodes and limits.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5 text-blue-600 dark:text-blue-300" />
              </div>
              <div>
                <p className="font-medium text-sm">2. Guests &amp; Photographers Upload Media</p>
                <p className="text-xs text-muted-foreground">
                  Anyone at the event scans the QR code to drop high-res photos and videos right from their phone.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-cyan-100 dark:bg-cyan-900/40 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5 text-cyan-600 dark:text-cyan-300" />
              </div>
              <div>
                <p className="font-medium text-sm">3. Match Your Photos with a Selfie</p>
                <p className="text-xs text-muted-foreground">
                  Guests select their event, upload a quick selfie, and preview every photo they appear in.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-green-100 dark:bg-green-900/40 flex items-center justify-center shrink-0">
                <Download className="w-5 h-5 text-green-600 dark:text-green-300" />
              </div>
              <div>
                <p className="font-medium text-sm">4. Instant ZIP Download</p>
                <p className="text-xs text-muted-foreground">
                  Complete checkout via Stripe and download all matched files together in a single ZIP archive.
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <Link href="/find-photos" className="flex-1" onClick={() => setDemoOpen(false)}>
              <Button variant="brand" className="w-full">
                Try Photo Search
              </Button>
            </Link>
            <Link href="/upload-event-photos" className="flex-1" onClick={() => setDemoOpen(false)}>
              <Button variant="outline" className="w-full">
                Upload Event Photos
              </Button>
            </Link>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}