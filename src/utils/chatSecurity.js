const CHAT_SECURITY_KEY = 'cloe_chat_security';

const hashCredential = async (value) => {
  if (window.crypto?.subtle) {
    const data = new TextEncoder().encode(value);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  return btoa(unescape(encodeURIComponent(value)));
};

export const getChatSecurity = () => {
  try {
    return JSON.parse(localStorage.getItem(CHAT_SECURITY_KEY) || 'null');
  } catch (_) {
    return null;
  }
};

export const saveChatSecurity = async (method, value) => {
  const security = method === 'biometric'
    ? { method }
    : { method, hash: await hashCredential(`${method}:${value}`) };
  localStorage.setItem(CHAT_SECURITY_KEY, JSON.stringify(security));
  return security;
};

export const authenticateChatBiometrics = () => {
  const bridge = window.AndroidMessages;
  if (!bridge?.unlockAppLock) return Promise.resolve(false);

  return new Promise((resolve) => {
    let settled = false;
    let timeoutId;
    const finish = (authenticated) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      window.removeEventListener('cloeapplockhide', onSuccess);
      window.removeEventListener('cloeapplockauthfailed', onFailure);
      resolve(authenticated);
    };
    const onSuccess = () => finish(true);
    const onFailure = () => finish(false);

    window.addEventListener('cloeapplockhide', onSuccess);
    window.addEventListener('cloeapplockauthfailed', onFailure);
    timeoutId = window.setTimeout(() => finish(false), 30000);
    try {
      bridge.unlockAppLock();
    } catch (_) {
      finish(false);
    }
  });
};

export const verifyChatSecurity = async (method, value) => {
  const security = getChatSecurity();
  if (!security || security.method !== method) return false;

  if (method === 'biometric') {
    return authenticateChatBiometrics();
  }

  return security.hash === await hashCredential(`${method}:${value}`);
};
