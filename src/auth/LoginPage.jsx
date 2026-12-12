import React from 'react';
import './LoginPage.css';
import cloeLogo from '../../icon/foreground.svg';

export default function LoginPage({ onContinueWithGoogle }) {
  return (
    <main className="cloe-login-page">
      <img className="cloe-login-logo" src={cloeLogo} alt="Cloe" />
      <button
        className="cloe-login-google-button"
        onClick={onContinueWithGoogle}
        aria-label="Continue with Google"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M21.35 12.18c0-.64-.06-1.26-.16-1.85H12v3.5h5.25a4.49 4.49 0 0 1-1.95 2.95v2.48h3.16c1.85-1.71 2.89-4.22 2.89-7.08z" />
          <path fill="#34A853" d="M12 21.75c2.64 0 4.86-.88 6.48-2.38l-3.16-2.48c-.88.59-2 0.94-3.32.94-2.55 0-4.71-1.72-5.48-4.04H3.24v2.56A9.75 9.75 0 0 0 12 21.75z" />
          <path fill="#FBBC05" d="M6.52 13.79A5.86 5.86 0 0 1 6.2 12c0-.62.11-1.22.32-1.79V7.65H3.24A9.75 9.75 0 0 0 2.25 12c0 1.57.38 3.06 1.05 4.35l3.22-2.56z" />
          <path fill="#EA4335" d="M12 6.17c1.44 0 2.73.49 3.75 1.46l2.82-2.82A9.35 9.35 0 0 0 12 2.25a9.75 9.75 0 0 0-8.76 5.4l3.28 2.56C7.29 7.89 9.45 6.17 12 6.17z" />
        </svg>
        Continue with Google
      </button>
    </main>
  );
}
