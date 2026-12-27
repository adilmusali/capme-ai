"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { useOrganizerModals } from '@/components/organizer-modals-context';
import { useOrganizerShell } from '@/components/organizer-layout';
import { toast } from 'sonner';

export function CreateEventModal() {
  const router = useRouter();
  const { createEventOpen, closeCreateEvent } = useOrganizerModals();
  const { refreshOrganizerShell } = useOrganizerShell();
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [budget, setBudget] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !date) {
      toast.error('Please fill in all fields');
      return;
    }
    setSubmitting(true);
    try {
      const body: { name: string; date: string; budget?: number } = { name: name.trim(), date };
      if (budget.trim() !== '') {
        const b = Number(budget);
        if (!Number.isNaN(b) && b >= 0) body.budget = b;
      }
      const res = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (res.status === 401) {
          toast.error('Please sign in to create an event.');
          return;
        }
        toast.error(data?.error ?? 'Failed to create event.');
        return;
      }

      toast.success('Event created successfully!');
      setName('');
      setDate('');
      setBudget('');
      closeCreateEvent();
      void refreshOrganizerShell();
      const view = data?.id
        ? `/organizer/events?view=${encodeURIComponent(data.id)}`
        : '/organizer/events';
      router.push(view);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      closeCreateEvent();
    }
  };

  return (
    <Dialog open={createEventOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create Event</DialogTitle>
          <DialogDescription>
            Add a new event to start collecting photos from guests
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="modal-eventName">Event name</Label>
            <Input
              id="modal-eventName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Summer Wedding 2024"
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="modal-eventDate">Event date</Label>
            <Input
              id="modal-eventDate"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="modal-eventBudget">Budget (optional)</Label>
            <Input
              id="modal-eventBudget"
              type="number"
              min={0}
              step={0.01}
              placeholder="e.g. 1500"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="mt-1"
            />
          </div>
          <div className="flex gap-2 pt-2">
            <Button
              type="submit"
              disabled={submitting}
              className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700 text-white flex-1"
            >
              {submitting ? 'Creating…' : 'Create event'}
            </Button>
            <Button type="button" variant="outline" onClick={closeCreateEvent}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
