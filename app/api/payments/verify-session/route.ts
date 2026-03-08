import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';

export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get('session_id');
  if (!sessionId) {
    return NextResponse.json({ error: 'Missing session_id' }, { status: 400 });
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      return NextResponse.json({ verified: false, paid: false }, { status: 200 });
    }
    const metadata = session.metadata ?? {};
    return NextResponse.json({
      verified: true,
      paid: true,
      eventName: metadata.eventName ?? '',
      matchCount: parseInt(metadata.matchCount ?? '0', 10) || 0,
      email: session.customer_email ?? session.customer_details?.email ?? metadata.userEmail ?? '',
    });
  } catch (err) {
    console.error('Verify session error:', err);
    return NextResponse.json({ error: 'Failed to verify session' }, { status: 500 });
  }
}
