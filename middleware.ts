import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/lib/supabase';

function matchesRoute(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

function isPublicPath(path: string): boolean {
  return (
    path === '/' ||
    matchesRoute(path, '/login') ||
    matchesRoute(path, '/signup') ||
    matchesRoute(path, '/find-photos') ||
    matchesRoute(path, '/upload') ||
    matchesRoute(path, '/upload-event-photos') ||
    matchesRoute(path, '/terms') ||
    matchesRoute(path, '/privacy') ||
    matchesRoute(path, '/cookies') ||
    matchesRoute(path, '/opportunities') ||
    matchesRoute(path, '/payment') ||
    path.startsWith('/_next') ||
    path.startsWith('/favicon')
  );
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const path = request.nextUrl.pathname;

  // API routes handle their own authentication and authorization
  if (matchesRoute(path, '/api')) {
    return response;
  }

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        // Update both the incoming request (for Server Components) and outgoing response (for the browser)
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  /** Copies any refreshed session cookies onto a redirect response. */
  const redirectWithCookies = (targetPath: string): NextResponse => {
    const redirectResponse = NextResponse.redirect(new URL(targetPath, request.url));
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    return redirectResponse;
  };

  // Refresh the auth session on page navigations
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isPublicPath(path)) {
    return response;
  }

  const isAdminArea = matchesRoute(path, '/admin');
  const isAccountArea = matchesRoute(path, '/account');
  const isOrganizerArea = matchesRoute(path, '/organizer');

  if (!isAdminArea && !isAccountArea && !isOrganizerArea) {
    return response;
  }

  if (!user) {
    return redirectWithCookies('/login');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, status')
    .eq('id', user.id)
    .single();

  const role = profile?.role;
  const status = profile?.status;

  // Suspended page: active users go back to subscriptions; non-active users can view it
  if (matchesRoute(path, '/account/suspended')) {
    if (status === 'active') {
      return redirectWithCookies('/account/subscriptions');
    }
    return response;
  }

  // Send any inactive or suspended user (including admins and organizers) to the suspended page
  if (status !== 'active') {
    return redirectWithCookies('/account/suspended');
  }

  if (isAccountArea) {
    return response;
  }

  if (isAdminArea) {
    if (path === '/admin' || path === '/admin/') {
      if (role === 'admin') return redirectWithCookies('/admin/dashboard');
      if (role === 'organizer') return redirectWithCookies('/organizer/dashboard');
      return redirectWithCookies('/');
    }
    if (role !== 'admin') {
      if (role === 'organizer') return redirectWithCookies('/organizer/dashboard');
      return redirectWithCookies('/');
    }
    return response;
  }

  if (isOrganizerArea) {
    if (path === '/organizer' || path === '/organizer/') {
      if (role === 'organizer') return redirectWithCookies('/organizer/dashboard');
      if (role === 'admin') return redirectWithCookies('/admin/dashboard');
      return redirectWithCookies('/');
    }
    if (role !== 'organizer') {
      if (role === 'admin') return redirectWithCookies('/admin/dashboard');
      return redirectWithCookies('/');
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
