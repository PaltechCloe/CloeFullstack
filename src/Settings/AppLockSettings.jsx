import React, { useEffect, useState } from 'react';
import './SettingsRows.css';

export const AppLockSettings = () => {
  const bridge = window.AndroidMessages;
  const canControlAppLock = Boolean(
    bridge?.isAppLockEnabled && bridge?.enableAppLock && bridge?.disableAppLock
  );
  const [enabled, setEnabled] = useState(() => Boolean(bridge?.isAppLockEnabled?.()));
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!canControlAppLock) return undefined;

    const updateSetting = () => {
      setEnabled(Boolean(window.AndroidMessages?.isAppLockEnabled?.()));
      setPending(false);
    };

    window.addEventListener('applockstatechanged', updateSetting);
    updateSetting();
    return () => window.removeEventListener('applockstatechanged', updateSetting);
  }, [canControlAppLock]);

  const handleChange = (event) => {
    setPending(true);
    try {
      if (event.target.checked) bridge.enableAppLock();
      else bridge.disableAppLock();
    } catch (error) {
      setPending(false);
      console.error('Could not update biometric app lock:', error);
    }
  };

  return (
    <main className="settings-page-content app-lock-settings-content">
      <section className="settings-page-section" aria-label="App lock settings">
        <div className="settings-page-row">
          <div className="settings-page-copy">
            <h3>Biometric app lock</h3>
            <p>Require authentication when you return to Cloe.</p>
          </div>
          <label className="settings-page-switch">
            <span className="visually-hidden">Biometric app lock</span>
            <input
              type="checkbox"
              checked={enabled}
              disabled={!canControlAppLock || pending}
              onChange={handleChange}
            />
            <span className="settings-page-switch-track" aria-hidden="true" />
          </label>
        </div>
      </section>
    </main>
  );
};