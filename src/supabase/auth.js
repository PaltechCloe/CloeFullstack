import { supabase } from './client.js';

export class GoogleAuthProvider {}
export const provider = new GoogleAuthProvider();

let currentUser = null;
if (supabase) {
  supabase.auth.getSession().then(({ data }) => {
    const session = data?.session;
    currentUser = session?.user ? {
      uid: session.user.id,
      email: session.user.email,
      displayName: session.user.user_metadata?.full_name || session.user.email,
      photoURL: session.user.user_metadata?.avatar_url || null,
      phoneNumber: session.user.phone || null,
    } : null;
  });
}

export const auth = {
  get currentUser() { return currentUser; },
  onAuthStateChanged(callback) {
    if (!supabase) { callback(null); return () => {}; }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      currentUser = session?.user ? {
        uid: session.user.id,
        email: session.user.email,
        displayName: session.user.user_metadata?.full_name || session.user.email,
        photoURL: session.user.user_metadata?.avatar_url || null,
        phoneNumber: session.user.phone || null,
      } : null;
      callback(currentUser);
    });
    supabase.auth.getSession().then(({ data: sessionData }) => {
      const session = sessionData?.session;
      currentUser = session?.user ? {
        uid: session.user.id,
        email: session.user.email,
        displayName: session.user.user_metadata?.full_name || session.user.email,
        photoURL: session.user.user_metadata?.avatar_url || null,
        phoneNumber: session.user.phone || null,
      } : null;
      callback(currentUser);
    });
    return () => data.subscription.unsubscribe();
  },
  async signOut() { if (supabase) await supabase.auth.signOut(); currentUser = null; },
};

export const getAuth = () => auth;
export const signInWithPopup = async (_auth, _provider) => {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.href } });
  if (error) throw error;
  return {};
};
export const signOut = () => auth.signOut();
