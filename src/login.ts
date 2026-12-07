// ============================================================================
// Vina Chess — Google OAuth Login Page & Strict Auth Gate Helpers
// ============================================================================

import './style.css';
import { isSupabaseConfigured, supabase } from './lib/supabase';

function getAppDirectoryUrl(): URL {
  const basePath = import.meta.env.BASE_URL || './';
  return new URL(basePath, window.location.href);
}

/**
 * Computes the post-OAuth redirect URL (`index.html` / app root) for our Vite setup.
 * Works across dev (`http://localhost:5173`), preview, and sub-path builds (`base: './'`).
 */
export function getViteAuthRedirectUrl(): string {
  return new URL('index.html', getAppDirectoryUrl()).toString();
}

/**
 * Computes the URL of `login.html` relative to the Vite app base.
 */
export function getViteLoginPageUrl(): string {
  return new URL('login.html', getAppDirectoryUrl()).toString();
}

/**
 * Initiates Google OAuth sign-in via Supabase and redirects back to the Vite app root.
 */
export async function signInWithGoogle(redirectTo: string = getViteAuthRedirectUrl()): Promise<void> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.'
    );
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
    },
  });

  if (error) {
    throw error;
  }
}

/**
 * Signs the current player out of Supabase and sends them back to `login.html`.
 */
export async function signOutAndRedirect(): Promise<void> {
  try {
    await supabase?.auth.signOut();
  } finally {
    window.location.replace(getViteLoginPageUrl());
  }
}

/**
 * Wires up the Google OAuth button, session redirect check, and status feedback on `login.html`.
 */
export function bindLoginControls(scope: ParentNode = document): void {
  const signInBtn = scope.querySelector<HTMLButtonElement>('#btn-google-signin');
  const labelEl = scope.querySelector<HTMLElement>('#btn-google-label');
  const statusEl = scope.querySelector<HTMLElement>('#auth-status-msg');

  if (!signInBtn) return;

  const showStatus = (message: string, isError = false) => {
    if (!statusEl) return;
    statusEl.hidden = false;
    statusEl.textContent = message;
    statusEl.classList.toggle('is-error', isError);
  };

  // Surface any OAuth error returned in the redirect query string / hash
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const oauthError =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');
  if (oauthError) {
    showStatus(oauthError, true);
  }

  if (!supabase || !isSupabaseConfigured) {
    signInBtn.disabled = true;
    showStatus(
      'Supabase credentials missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local.',
      true
    );
    return;
  }

  // If the user already holds an active session on /login.html, forward them into the game
  void supabase.auth.getSession().then(({ data }) => {
    if (data.session && window.location.pathname.endsWith('login.html')) {
      window.location.replace(getViteAuthRedirectUrl());
    }
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    if (session && window.location.pathname.endsWith('login.html')) {
      window.location.replace(getViteAuthRedirectUrl());
    }
  });

  signInBtn.addEventListener('click', async () => {
    if (signInBtn.disabled) return;

    signInBtn.disabled = true;
    if (labelEl) labelEl.textContent = 'Connecting to Google…';
    if (statusEl) {
      statusEl.hidden = true;
      statusEl.textContent = '';
      statusEl.classList.remove('is-error');
    }

    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to start Google sign-in. Please try again.';
      showStatus(message, true);
      signInBtn.disabled = false;
      if (labelEl) labelEl.textContent = 'Sign in with Google';
    }
  });
}

// Auto-bind when loaded directly by login.html
if (typeof document !== 'undefined' && document.getElementById('btn-google-signin')) {
  bindLoginControls(document);
}
