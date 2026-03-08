"use client";

import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

type OrganizerModalsContextValue = {
  createEventOpen: boolean;
  generateQROpen: boolean;
  openCreateEvent: () => void;
  openGenerateQR: () => void;
  closeCreateEvent: () => void;
  closeGenerateQR: () => void;
};

const OrganizerModalsContext = createContext<OrganizerModalsContextValue | null>(null);

export function OrganizerModalsProvider({ children }: { children: ReactNode }) {
  const [createEventOpen, setCreateEventOpen] = useState(false);
  const [generateQROpen, setGenerateQROpen] = useState(false);

  const openCreateEvent = useCallback(() => setCreateEventOpen(true), []);
  const openGenerateQR = useCallback(() => setGenerateQROpen(true), []);
  const closeCreateEvent = useCallback(() => setCreateEventOpen(false), []);
  const closeGenerateQR = useCallback(() => setGenerateQROpen(false), []);

  return (
    <OrganizerModalsContext.Provider
      value={{
        createEventOpen,
        generateQROpen,
        openCreateEvent,
        openGenerateQR,
        closeCreateEvent,
        closeGenerateQR,
      }}
    >
      {children}
    </OrganizerModalsContext.Provider>
  );
}

export function useOrganizerModals() {
  const ctx = useContext(OrganizerModalsContext);
  if (!ctx) throw new Error('useOrganizerModals must be used within OrganizerModalsProvider');
  return ctx;
}
