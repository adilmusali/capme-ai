import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const path = request.nextUrl.pathname;

  // API routes are public; avoid auth work here.
  if (path.startsWith('/api')) {
    return response;
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Public routes: no auth required
  if (
    path === '/' ||
    path === '/login' ||
    path.startsWith('/signup') ||
    path.startsWith('/find-photos') ||
    path.startsWith('/upload') ||
    path.startsWith('/terms') ||
    path.startsWith('/privacy') ||
    path.startsWith('/cookies') ||
    path.startsWith('/opportunities') ||
    path.startsWith('/payment') ||
    path.startsWith('/_next') ||
    path.startsWith('/favicon')
  ) {
    return response;
  }

  // /admin: redirect to login if not auth, else to dashboard (handled by client)
  if (path === '/admin') {
    if (!user) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();
    const role = profile?.role;
    const status = profile?.status;
    if (role === 'admin' && status === 'active') {
      return NextResponse.redirect(new URL('/admin/dashboard', request.url));
    }
    if (role === 'organizer' && status === 'active') {
      return NextResponse.redirect(new URL('/organizer/dashboard', request.url));
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Protected: /admin/* (except /admin itself, handled above)
  if (path.startsWith('/admin/')) {
    if (!user) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();
    const role = profile?.role;
    const status = profile?.status;
    if (role !== 'admin' || status !== 'active') {
      if (role === 'organizer') {
        return NextResponse.redirect(new URL('/organizer/dashboard', request.url));
      }
      return NextResponse.redirect(new URL('/', request.url));
    }
    return response;
  }

  // /account/suspended — authenticated users only; active users are sent to subscriptions
  if (path.startsWith('/account/suspended')) {
    if (!user) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    const { data: profile } = await supabase
      .from('profiles')
      .select('status')
      .eq('id', user.id)
      .single();
    if (profile?.status === 'active') {
      return NextResponse.redirect(new URL('/account/subscriptions', request.url));
    }
    return response;
  }

  // Protected: /account/* (active profiles only, except /account/suspended above)
  if (path.startsWith('/account/')) {
    if (!user) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    const { data: profile } = await supabase
      .from('profiles')
      .select('status')
      .eq('id', user.id)
      .single();
    if (profile?.status !== 'active') {
      return NextResponse.redirect(new URL('/account/suspended', request.url));
    }
    return response;
  }

  // Protected: /organizer/*
  if (path.startsWith('/organizer/')) {
    if (!user) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();
    const role = profile?.role;
    const status = profile?.status;
    if (role !== 'organizer' || status !== 'active') {
      if (role === 'admin') {
        return NextResponse.redirect(new URL('/admin/dashboard', request.url));
      }
      return NextResponse.redirect(new URL('/', request.url));
    }
    return response;
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
