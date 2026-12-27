"use client";

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  CreditCard,
  DollarSign,
  Clock,
  CheckCircle,
  XCircle,
  Calendar,
  Mail,
  TrendingUp,
  RotateCcw,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Event, Payment } from '@/lib/types';

function getStatusColor(status: string) {
  switch (status) {
    case 'succeeded':
      return 'bg-green-500';
    case 'pending':
    case 'processing':
    case 'requires_payment_method':
      return 'bg-yellow-500';
    case 'failed':
    case 'canceled':
      return 'bg-red-500';
    case 'refunded':
      return 'bg-orange-500';
    default:
      return 'bg-gray-500';
  }
}

function getStatusIcon(status: string) {
  switch (status) {
    case 'succeeded':
      return CheckCircle;
    case 'refunded':
      return RotateCcw;
    case 'pending':
    case 'processing':
    case 'requires_payment_method':
      return Clock;
    case 'failed':
    case 'canceled':
      return XCircle;
    default:
      return Clock;
  }
}

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface PaymentsHistoryViewProps {
  title: string;
  description: string;
  paymentsEndpoint: string;
  eventsEndpoint: string;
  cardClassName?: string;
}

export function PaymentsHistoryView(props: PaymentsHistoryViewProps) {
  return (
    <Suspense fallback={null}>
      <PaymentsHistoryViewInner {...props} />
    </Suspense>
  );
}

function PaymentsHistoryViewInner({
  title,
  description,
  paymentsEndpoint,
  eventsEndpoint,
  cardClassName,
}: PaymentsHistoryViewProps) {
  const searchParams = useSearchParams();
  const eventFromUrl = searchParams.get('event') ?? '';

  const [payments, setPayments] = useState<Payment[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [refundTarget, setRefundTarget] = useState<Payment | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [payRes, eventsRes] = await Promise.all([
        fetch(paymentsEndpoint),
        fetch(eventsEndpoint),
      ]);
      if (!payRes.ok) throw new Error('Failed to load payments');
      if (!eventsRes.ok) throw new Error('Failed to load events');
      const [payData, eventsData] = await Promise.all([payRes.json(), eventsRes.json()]);
      setPayments(Array.isArray(payData) ? payData : []);
      setEvents(Array.isArray(eventsData) ? eventsData : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [paymentsEndpoint, eventsEndpoint]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (eventFromUrl && events.some((e) => e.id === eventFromUrl)) {
      setSelectedEvent(eventFromUrl);
    }
  }, [eventFromUrl, events]);

  const confirmRefund = async () => {
    const payment = refundTarget;
    if (!payment || payment.status !== 'succeeded') return;
    setRefundTarget(null);
    setRefundingId(payment.id);
    try {
      const res = await fetch('/api/payments/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: payment.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Refund failed');
      toast.success('Refund initiated');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Refund failed');
    } finally {
      setRefundingId(null);
    }
  };

  const filteredPayments = payments.filter((p) => {
    const matchesEvent = selectedEvent === 'all' || p.eventId === selectedEvent;
    const matchesStatus = selectedStatus === 'all' || p.status === selectedStatus;
    return matchesEvent && matchesStatus;
  });

  const totalEarned = payments
    .filter((p) => p.status === 'succeeded')
    .reduce((sum, p) => sum + p.amount, 0);
  const pendingAmount = payments
    .filter((p) => ['pending', 'processing', 'requires_payment_method'].includes(p.status))
    .reduce((sum, p) => sum + p.amount, 0);
  const succeededCount = payments.filter((p) => p.status === 'succeeded').length;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-10 h-10 animate-spin text-purple-500" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-destructive">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-gray-600 dark:text-gray-300">{description}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className={cardClassName}>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-green-500/20 flex items-center justify-center">
                <DollarSign className="w-5 h-5 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Total earned</p>
                <p className="text-2xl font-bold">${totalEarned.toFixed(2)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className={cardClassName}>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-yellow-500/20 flex items-center justify-center">
                <Clock className="w-5 h-5 text-yellow-600 dark:text-yellow-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Pending</p>
                <p className="text-2xl font-bold">${pendingAmount.toFixed(2)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className={cardClassName}>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">Successful payments</p>
                <p className="text-2xl font-bold">{succeededCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className={cardClassName}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5" />
            Payment history
          </CardTitle>
          <CardDescription>Filter by event or status</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-4">
            <Select value={selectedEvent} onValueChange={setSelectedEvent}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Select event" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Events</SelectItem>
                {events.map((event) => (
                  <SelectItem key={event.id} value={event.id}>
                    {event.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={selectedStatus} onValueChange={setSelectedStatus}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="succeeded">Succeeded</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="refunded">Refunded</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border border-gray-200/80 dark:border-white/10 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800/50">
                <tr>
                  <th className="text-left py-3 px-4 font-medium">Date</th>
                  <th className="text-left py-3 px-4 font-medium">Event</th>
                  <th className="text-left py-3 px-4 font-medium">Customer</th>
                  <th className="text-right py-3 px-4 font-medium">Amount</th>
                  <th className="text-right py-3 px-4 font-medium">Status</th>
                  <th className="text-right py-3 px-4 font-medium w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200/80 dark:divide-white/10">
                {filteredPayments.map((payment) => {
                  const StatusIcon = getStatusIcon(payment.status);
                  return (
                    <tr
                      key={payment.id}
                      className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                          <Calendar className="w-4 h-4 shrink-0" />
                          {formatDate(payment.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">{payment.eventName ?? '—'}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400">
                          <Mail className="w-4 h-4 shrink-0" />
                          {payment.userEmail ?? '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-medium whitespace-nowrap">
                        ${payment.amount.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Badge
                          variant="secondary"
                          className={`text-white ${getStatusColor(payment.status)} flex items-center gap-1 w-fit ml-auto`}
                        >
                          <StatusIcon className="w-3 h-3" />
                          {payment.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {payment.status === 'succeeded' ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-orange-600 border-orange-200 hover:bg-orange-50 dark:border-orange-800 dark:hover:bg-orange-950/50"
                            disabled={refundingId === payment.id}
                            onClick={() => setRefundTarget(payment)}
                          >
                            {refundingId === payment.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <RotateCcw className="w-3 h-3 mr-1" />
                                Refund
                              </>
                            )}
                          </Button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filteredPayments.length === 0 && (
            <div className="text-center py-12 text-gray-500 dark:text-gray-400">
              <CreditCard className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>
                {selectedEvent !== 'all' || selectedStatus !== 'all'
                  ? 'No payments match your filters.'
                  : 'No payments yet.'}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!refundTarget} onOpenChange={(open) => !open && setRefundTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Refund</AlertDialogTitle>
            <AlertDialogDescription>
              {refundTarget
                ? `Refund $${refundTarget.amount.toFixed(2)} to ${refundTarget.userEmail ?? 'this customer'}? This action cannot be undone.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                void confirmRefund();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Issue Refund
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
