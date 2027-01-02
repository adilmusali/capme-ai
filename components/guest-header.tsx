"use client";

import type { ReactNode } from 'react';
import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';

export function GuestHeader({ right }: { right?: ReactNode }) {
  return (
    <header className="border-b border-border/60 bg-background/85 backdrop-blur-sm">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <Link
          href="/"
          className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <BrandMark />
        </Link>
        <div className="flex items-center gap-3">{right}</div>
      </div>
    </header>
  );
}

