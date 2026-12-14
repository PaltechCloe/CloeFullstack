import { supabase } from './client.js';

export class GoogleAuthProvider {}
export const provider = new GoogleAuthProvider();

let currentUser = null;

const mapAuthUser = (authUser, profile = null) => {
  const username = profile?.username || profile?.name || profile?.displayName
    || authUser.user_metadata?.username || authUser.user_metadata?.full_name
    || authUser.user_metadata?.name || authUser.email;
  return {
    uid: authUser.id,
    email: authUser.email,
    username,
    displayName: username,
    photoURL: profile?.photoURL || authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || null,
    phoneNumber: profile?.phone || authUser.phone || null,
    bio: profile?.bio || '',
    socialMedia: profile?.socialMedia || {},
    profileLoaded: Boolean(profile),
  };
};

const updateCurrentUser = (session, callback = () => {}) => {
  const authUser = session?.user;
  if (!authUser) {
    currentUser = null;
    callback(null);
    return;
  }

  currentUser = mapAuthUser(authUser);
  callback(currentUser);

  window.setTimeout(async () => {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('uid', authUser.id)
      .maybeSingle();
    if (error) console.warn('Could not load the saved user profile:', error);
    if (currentUser?.uid !== authUser.id) return;
    currentUser = mapAuthUser(authUser, data || {});
    callback(currentUser);
  }, 0);
};

if (supabase) {
  supabase.auth.getSession().then(({ data }) => {
    updateCurrentUser(data?.session);
  });
}

export const auth = {
  get currentUser() { return currentUser; },
  onAuthStateChanged(callback) {
    if (!supabase) { callback(null); return () => {}; }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => updateCurrentUser(session, callback));
    supabase.auth.getSession().then(({ data: sessionData }) => {
      updateCurrentUser(sessionData?.session, callback);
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
