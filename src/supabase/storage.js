import { supabase } from './client.js';

export const storage = {};
export const ref = (_storage, path) => ({ path });
export const uploadBytes = async (_ref, data) => {
  if (!supabase) throw new Error('Supabase is not configured');
  const { error } = await supabase.storage.from('cloe-assets').upload(_ref.path, data, { upsert: true });
  if (error) throw error;
  return {};
};
export const getDownloadURL = async (_ref) => {
  if (!supabase) return '';
  const { data } = supabase.storage.from('cloe-assets').getPublicUrl(_ref.path);
  return data?.publicUrl || '';
};
