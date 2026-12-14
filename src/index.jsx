import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import ChatMe from './ChatMe';
import SpeedTracker from './SpeedTracker';
import LoginPage from './auth/LoginPage';
import { supabase } from './supabase/client.js';
import { initAppLockPage } from './AppLockPage.js';

const getThemePreference = () => {
  try {
    const user = JSON.parse(localStorage.getItem('userProfile') || '{}');
    return ['system', 'light', 'dark'].includes(user.theme) ? user.theme : 'system';
  } catch {
    return 'system';
  }
};

const getResolvedTheme = () => {
  const preference = getThemePreference();
  if (preference !== 'system') return preference;

  try {
    if (typeof window.AndroidMessages?.isSystemDarkMode === 'function') {
      return window.AndroidMessages.isSystemDarkMode() ? 'dark' : 'light';
    }
  } catch (error) {
    console.warn('Unable to read the Android system theme:', error);
  }

  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

const applyDocumentTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    theme === 'light' ? '#f5f7f8' : '#111820'
  );
  window.AndroidMessages?.setAppTheme?.(theme);
};

initAppLockPage();

const root = ReactDOM.createRoot(document.getElementById('root'));
const initialTheme = getResolvedTheme();
applyDocumentTheme(initialTheme);

const AppEntry = () => {
  const readyCalled = useRef(false);
  const [signedIn, setSignedIn] = useState(false);
  const [authReady, setAuthReady] = useState(!supabase);
  const [appTheme, setAppTheme] = useState(initialTheme);

  useEffect(() => {
    const viewport = window.visualViewport;
    const updateViewportHeight = () => {
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      const keyboardInset = Math.max(0, window.innerHeight - top - height);
      document.documentElement.style.setProperty('--app-viewport-height', `${height}px`);
      document.documentElement.style.setProperty('--app-viewport-top', `${top}px`);
      document.documentElement.style.setProperty('--app-keyboard-inset', `${keyboardInset}px`);
    };

    updateViewportHeight();
    viewport?.addEventListener('resize', updateViewportHeight);
    viewport?.addEventListener('scroll', updateViewportHeight);
    window.addEventListener('resize', updateViewportHeight);

    return () => {
      viewport?.removeEventListener('resize', updateViewportHeight);
      viewport?.removeEventListener('scroll', updateViewportHeight);
      window.removeEventListener('resize', updateViewportHeight);
    };
  }, []);

  useEffect(() => {
    const updateTheme = () => {
      const nextTheme = getResolvedTheme();
      setAppTheme(nextTheme);
      applyDocumentTheme(nextTheme);
    };
    const colorScheme = window.matchMedia?.('(prefers-color-scheme: dark)');
    colorScheme?.addEventListener?.('change', updateTheme);
    window.addEventListener('systemthemechanged', updateTheme);

    return () => {
      colorScheme?.removeEventListener?.('change', updateTheme);
      window.removeEventListener('systemthemechanged', updateTheme);
    };
  }, []);

  useEffect(() => {
    const markReady = () => {
      if (readyCalled.current) return;
      readyCalled.current = true;
      window.AndroidMessages?.markAppReady?.();
    };

    const fallback = window.setTimeout(markReady, 2500);

    if (!supabase) {
      setAuthReady(true);
      markReady();
      return () => {
        window.clearTimeout(fallback);
      };
    }

    supabase.auth.getSession().then(({ data }) => {
      setSignedIn(Boolean(data?.session));
      setAuthReady(true);
      markReady();
    }).catch((error) => {
      console.error('Error checking authentication session:', error);
      setSignedIn(false);
      setAuthReady(true);
      markReady();
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
      setAuthReady(true);
      markReady();
    });

    return () => {
      window.clearTimeout(fallback);
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    window.receiveGoogleIdToken = async (idToken) => {
      if (!supabase) return;
      await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
    };

    return () => {
      delete window.receiveGoogleIdToken;
    };
  }, []);

  const continueWithGoogle = async () => {
    if (window.AndroidMessages?.startGoogleSignIn) {
      window.AndroidMessages.startGoogleSignIn();
      return;
    }

    if (!supabase) return;

    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href },
    });
  };

  if (window.location.pathname === '/speed') return <SpeedTracker />;

  if (!authReady) {
    return <div aria-busy="true" style={{ position: 'fixed', inset: 0, backgroundColor: appTheme === 'light' ? '#f5f7f8' : '#111820' }} />;
  }

  if (!signedIn) {
    return <LoginPage onContinueWithGoogle={continueWithGoogle} />;
  }

  return <ChatMe />;
};

root.render(
  <React.StrictMode>
    <AppEntry />
  </React.StrictMode>
);