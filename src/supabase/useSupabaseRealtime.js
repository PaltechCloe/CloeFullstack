import { useEffect, useState } from 'react';

export const useSupabaseRealtime = () => {
  const [token] = useState(null);
  useEffect(() => {}, []);
  return { token, isSupported: false };
};
