import { supabase } from './client.js';

export const db = {};
export const Timestamp = { fromDate: (value) => value, now: () => new Date() };

const normalizePath = (value) => typeof value === 'string' ? value : String(value?.path || '');
const splitPath = (value) => normalizePath(value).split('/').filter(Boolean);

export const collection = (_db, ...segments) => ({ path: segments.join('/'), kind: 'collection' });
export const collectionGroup = (_db, collectionId) => ({ path: collectionId, kind: 'collection-group', collectionId });
export const doc = (_db, ...segments) => ({ path: segments.join('/'), id: segments.at(-1), kind: 'document' });
export const where = (field, operator, value) => ({ type: 'where', field, operator, value });
export const query = (ref, ...constraints) => ({ ...ref, kind: 'query', constraints });
export const orderBy = (field, direction = 'asc') => ({ type: 'orderBy', field, direction });
export const limit = (value) => ({ type: 'limit', value });

const tableAndId = (ref) => {
  const parts = splitPath(ref);
  if (parts[0] === 'userChats' && parts[2] === 'chats') {
    return { table: parts[0], id: parts[3], ownerUid: parts[1] };
  }
  if (parts[0] === 'chats' && parts[2] === 'messages') {
    return { table: 'chat_messages', id: parts[3], chatId: parts[1] };
  }
  return { table: parts[0], id: parts[1] };
};

const applyPathScope = (request, ref) => {
  const { ownerUid, chatId } = tableAndId(ref);
  if (ownerUid) request = request.eq('owner_uid', ownerUid);
  if (chatId) request = request.eq('chat_id', chatId);
  return request;
};

export const serverTimestamp = () => new Date().toISOString();
export const arrayUnion = (...values) => ({ __supabaseArrayUnion: values });
export const arrayRemove = (...values) => ({ __supabaseArrayRemove: values });
export const increment = (value) => ({ __supabaseIncrement: value });
export const deleteField = () => ({ __supabaseDeleteField: true });

export const getDoc = async (ref) => {
  if (!supabase) return { exists: () => false, id: ref?.id, data: () => undefined };
  const { table, id } = tableAndId(ref);
  const { data, error } = await applyPathScope(supabase.from(table).select('*'), ref).eq('id', id).maybeSingle();
  if (error) throw error;
  return { exists: () => !error && Boolean(data), id, data: () => data || undefined };
};

export const getDocs = async (ref) => {
  if (!supabase) return { size: 0, empty: true, docs: [], forEach: () => {} };
  const { table } = tableAndId(ref);
  let request = applyPathScope(supabase.from(table).select('*'), ref);
  for (const constraint of ref?.constraints || []) {
    if (constraint.type === 'where') {
      if (constraint.operator === '==') request = request.eq(constraint.field, constraint.value);
      if (constraint.operator === '!=') request = request.neq(constraint.field, constraint.value);
      if (constraint.operator === 'in') request = request.in(constraint.field, constraint.value);
      if (constraint.operator === 'array-contains') request = request.contains(constraint.field, [constraint.value]);
    }
    if (constraint.type === 'orderBy') request = request.order(constraint.field, { ascending: constraint.direction !== 'desc' });
    if (constraint.type === 'limit') request = request.limit(constraint.value);
  }
  const { data = [], error } = await request;
  if (error) throw error;
  const docs = data.map((item) => ({ id: item.id, data: () => item, exists: () => true }));
  return { size: docs.length, empty: docs.length === 0, docs, forEach: (cb) => docs.forEach(cb) };
};

export const setDoc = async (ref, value, options) => {
  if (!supabase) throw new Error('Supabase is not configured');
  const { table, id, ownerUid, chatId } = tableAndId(ref);
  const row = { ...value, id, ...(ownerUid ? { owner_uid: ownerUid } : {}), ...(chatId ? { chat_id: chatId } : {}) };
  const { error } = await supabase.from(table).upsert(row, options?.merge
    ? { onConflict: ownerUid ? 'owner_uid,id' : 'id', ignoreDuplicates: false }
    : ownerUid ? { onConflict: 'owner_uid,id' } : undefined);
  if (error) throw error;
};

export const addDoc = async (ref, value) => {
  if (!supabase) throw new Error('Supabase is not configured');
  const { table, chatId } = tableAndId(ref);
  const row = { ...value, ...(chatId ? { chat_id: chatId } : {}) };
  const { data, error } = await supabase.from(table).insert(row).select('id').maybeSingle();
  if (error) throw error;
  return { id: data?.id || null };
};

export const updateDoc = async (ref, value) => {
  if (!supabase) return;
  const { table, id } = tableAndId(ref);
  const { error } = await applyPathScope(supabase.from(table).update(value), ref).eq('id', id);
  if (error) throw error;
};

export const deleteDoc = async (ref) => {
  if (!supabase) return;
  const { table, id } = tableAndId(ref);
  const { error } = await applyPathScope(supabase.from(table).delete(), ref).eq('id', id);
  if (error) throw error;
};

export const onSnapshot = (ref, next, errorCallback) => {
  if (!supabase) return () => {};
  const { table, ownerUid, chatId, id } = tableAndId(ref);
  const filter = chatId ? `chat_id=eq.${chatId}` : ownerUid ? `owner_uid=eq.${ownerUid}` : ref.kind === 'document' ? `id=eq.${id}` : undefined;
  const channel = supabase.channel(`cloe-${table}-${Math.random().toString(36).slice(2)}`);
  channel.on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, () => {
    getDocs(ref).then(next).catch(errorCallback);
  }).subscribe();
  getDocs(ref).then(next).catch(errorCallback);
  return () => supabase.removeChannel(channel);
};

export const runTransaction = async (_db, callback) => callback({
  get: getDoc,
  set: setDoc,
  update: updateDoc,
  delete: deleteDoc,
});

export const writeBatch = () => ({ set: () => {}, update: () => {}, delete: () => {}, commit: async () => {} });
export const getCountFromServer = async (ref) => {
  const result = await getDocs(ref);
  return { data: () => ({ count: result.size }) };
};
