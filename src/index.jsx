import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import ChatMe from './ChatMe';
import SpeedTracker from './SpeedTracker';
import LoginPage from './auth/LoginPage';
import { supabase } from './supabase/client.js';
import { initAppLockPage } from './AppLockPage.js';

initAppLockPage();

const root = ReactDOM.createRoot(document.getElementById('root'));

const AppEntry = () => {
  const readyCalled = useRef(false);
  const [signedIn, setSignedIn] = useState(false);
  const [authReady, setAuthReady] = useState(!supabase);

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
    return <div aria-busy="true" style={{ position: 'fixed', inset: 0, backgroundColor: '#111820' }} />;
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