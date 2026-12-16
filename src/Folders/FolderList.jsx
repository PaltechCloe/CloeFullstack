import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { FiFolder, FiLock } from 'react-icons/fi';
import { MdFingerprint } from 'react-icons/md';
import { BiPin } from 'react-icons/bi';
import { authenticateChatBiometrics, getChatSecurity, saveChatSecurity, verifyChatSecurity } from '../utils/chatSecurity';

export const FolderList = ({ folders, onOpen, onRename, onDelete, chatsMap, searchQuery, onTogglePinFolder, onLockFolders, onUnlockFolders }) => {
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const pressTimer = useRef(null);
  const [showLockedFolders, setShowLockedFolders] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const pullStartYRef = useRef(null);
  const pullReadyAtRef = useRef(null);
  const [securityDialogMode, setSecurityDialogMode] = useState(null);
  const [securityStep, setSecurityStep] = useState(2);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [securityError, setSecurityError] = useState('');
  const [pendingFolders, setPendingFolders] = useState([]);
  const [pendingAction, setPendingAction] = useState(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setSelectionMode(false);
        setSelectedIds(new Set());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startLongPress = (id) => {
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      setSelectionMode(true);
      setSelectedIds(new Set([id]));
    }, 500);
  };
  const endLongPress = () => clearTimeout(pressTimer.current);

  const cancelSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedIds(new Set(filteredFolders.map((folder) => folder.id)));

  const selectedCount = selectedIds.size;
  const selectedFolders = folders.filter(f => selectedIds.has(f.id));
  const anySelectedLocked = selectedFolders.some(f => f.isLocked);
  const anySelectedUnlocked = selectedFolders.some(f => !f.isLocked);
  const hasLockedFolders = folders.some((folder) => folder.isLocked);

  const closeSecurityDialog = () => {
    setSecurityDialogMode(null);
    setSecurityError('');
    setPin('');
    setPinConfirm('');
    setPendingFolders([]);
    setPendingAction(null);
  };

  const completePendingAction = async () => {
    if (pendingAction === 'lock') {
      await onLockFolders?.(pendingFolders);
      cancelSelection();
    }
    if (pendingAction === 'unlock') {
      await onUnlockFolders?.(pendingFolders);
      cancelSelection();
    }
    if (pendingAction === 'reveal') setShowLockedFolders(true);
    closeSecurityDialog();
  };

  const requestLockFolders = async (targets) => {
    if (getChatSecurity()) {
      await onLockFolders?.(targets);
      cancelSelection();
      return;
    }
    setPendingFolders(targets);
    setPendingAction('lock');
    setSecurityStep(2);
    setSecurityDialogMode('setup');
  };

  const requestUnlockFolders = (targets) => {
    setPendingFolders(targets);
    setPendingAction('unlock');
    setPin('');
    setSecurityError('');
    setSecurityDialogMode(getChatSecurity() ? 'unlock' : 'setup');
    setSecurityStep(2);
  };

  const revealLockedFolders = () => {
    if (showLockedFolders) {
      setShowLockedFolders(false);
      return;
    }
    if (!hasLockedFolders) return;
    setPendingFolders([]);
    setPendingAction('reveal');
    setPin('');
    setSecurityError('');
    setSecurityDialogMode(getChatSecurity() ? 'unlock' : 'setup');
    setSecurityStep(2);
  };

  const handlePullStart = (event) => {
    if (!hasLockedFolders && !showLockedFolders) return;
    const organizerTop = event.currentTarget.getBoundingClientRect().top;
    if (event.touches[0].clientY - organizerTop > 140) return;
    pullStartYRef.current = event.touches[0].clientY;
  };

  const handlePullMove = (event) => {
    if (pullStartYRef.current === null) return;
    const distance = Math.max(0, Math.min(event.touches[0].clientY - pullStartYRef.current, 30));
    if (distance < 3) return;
    setPullDistance(distance);
    if (distance >= 10 && pullReadyAtRef.current === null) pullReadyAtRef.current = Date.now();
    if (distance < 10) pullReadyAtRef.current = null;
    event.preventDefault();
  };

  const handlePullEnd = () => {
    if (pullDistance >= 10 && pullReadyAtRef.current && Date.now() - pullReadyAtRef.current >= 1000) {
      revealLockedFolders();
    }
    pullStartYRef.current = null;
    pullReadyAtRef.current = null;
    setPullDistance(0);
  };

  const handleSecuritySubmit = async () => {
    if (securityDialogMode === 'setup') {
      if (securityStep === 2) {
        if (pin.length < 4) {
          setSecurityError('Use at least 4 digits.');
          return;
        }
        setSecurityStep(3);
        setSecurityError('');
        return;
      }
      if (pin !== pinConfirm) {
        setSecurityError('The PINs do not match.');
        return;
      }
      await saveChatSecurity('pin', pin);
      await completePendingAction();
      return;
    }

    const security = getChatSecurity();
    const verified = security
      ? await verifyChatSecurity(security.method, security.method === 'pin' ? pin : '')
      : false;
    if (!verified) {
      setSecurityError(security?.method === 'pin' ? 'That PIN does not match.' : 'Biometric authentication was not completed.');
      return;
    }
    await completePendingAction();
  };

  const handleBiometricSetup = async () => {
    const authenticated = await authenticateChatBiometrics();
    if (!authenticated) {
      setSecurityError('Biometric authentication was not completed.');
      return;
    }
    await saveChatSecurity('biometric', '');
    await completePendingAction();
  };

  const activePin = securityDialogMode === 'setup' && securityStep === 3 ? pinConfirm : pin;
  const setActivePin = (value) => {
    if (securityDialogMode === 'setup' && securityStep === 3) setPinConfirm(value);
    else setPin(value);
  };
  const appendPinDigit = (digit) => {
    const currentPin = activePin;
    if (currentPin.length < 8) setActivePin(currentPin + digit);
  };

  const normalizedQuery = (searchQuery || '').toLowerCase().trim();
  const filteredFolders = (normalizedQuery
    ? folders.filter((f) => (f.name || '').toLowerCase().includes(normalizedQuery))
    : folders
  ).slice().sort((a, b) => {
    // Pinned first, then by name
    const ap = a.isPinned ? 0 : 1;
    const bp = b.isPinned ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return (a.name || '').localeCompare(b.name || '');
  }).filter((folder) => Boolean(folder.isLocked) === showLockedFolders);

  return (
    <div
      className="chatme-chat-list-items"
      onTouchStart={handlePullStart}
      onTouchMove={handlePullMove}
      onTouchEnd={handlePullEnd}
      onTouchCancel={handlePullEnd}
    >
      {hasLockedFolders && pullDistance > 0 && (
        <div className="chatme-locked-pull-indicator" style={{ height: `${pullDistance}px` }}>
          {pullDistance >= 10 ? 'Hold, then release' : 'Keep pulling to unlock folders'}
        </div>
      )}
      <style>
        .glow-folder {`
  position: relative;
  /* Reduced spread and blur, lower opacity */
  box-shadow: 
    0 0 6px 1px rgba(0, 150, 255, 0.3),     /* Tight inner glow */
    0 0 12px 3px rgba(0, 150, 255, 0.15);   /* Subtle outer glow */
}

.glow-folder svg {
  /* Much softer drop-shadow */
  filter: drop-shadow(0 0 3px rgba(0, 150, 255, 0.8));
}

.folder-unread-badge {
  position: absolute;
  top: -6px;
  right: -6px;
  background: #ff3b30;
  color: #fff;
  border-radius: 999px;
  font-size: 10px;
  line-height: 1;
  padding: 2px 6px;
  min-width: 16px;
  text-align: center;
  /* Optional: reduce badge shadow too for consistency */
  box-shadow: 0 0 3px rgba(0, 0, 0, 0.3);
  pointer-events: none;
`}
      </style>
      {selectionMode && (
        <div className="chatme-selection-bar" style={{ position: 'sticky', top: 0, zIndex: 5, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', borderBottom: '1px solid #eee', flexWrap: 'wrap' }}>
          <strong>{selectedCount}</strong>
          <span>selected</span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            {selectedCount === 1 ? (
              <>
                <button className="chatme-all-btn" onClick={() => onRename && onRename(selectedFolders[0])}>Rename</button>
                {anySelectedUnlocked && (
                  <button className="chatme-all-btn" onClick={() => requestLockFolders(selectedFolders)}>Lock</button>
                )}
                {anySelectedLocked && (
                  <button className="chatme-all-btn" onClick={() => requestUnlockFolders(selectedFolders)}>Unlock</button>
                )}
                <button className="chatme-archive-btn danger" onClick={() => onDelete && onDelete(selectedFolders)}>Delete</button>
              </>
            ) : (
              <>
                <button className="chatme-all-btn" onClick={selectAll}>Select All</button>
                {anySelectedUnlocked && (
                  <button className="chatme-all-btn" onClick={() => requestLockFolders(selectedFolders)}>Lock</button>
                )}
                {anySelectedLocked && (
                  <button className="chatme-all-btn" onClick={() => requestUnlockFolders(selectedFolders)}>Unlock</button>
                )}
                <button className="chatme-archive-btn danger" onClick={() => onDelete && onDelete(selectedFolders)}>Delete</button>
              </>
            )}
            <button className="chatme-all-btn" onClick={cancelSelection}>Cancel</button>
          </div>
        </div>
      )}
      {filteredFolders.length === 0 ? (
        <div className="chatme-empty-state">
          <p>{showLockedFolders ? 'No locked folders' : 'No folders found'}</p>
        </div>
      ) : (
        filteredFolders.map((f) => (
          <div
            key={f.id}
            className={`chatme-chat-item ${selectionMode && selectedIds.has(f.id) ? 'selected' : ''}`}
            onClick={() => selectionMode ? toggleSelect(f.id) : onOpen(f)}
            onMouseDown={() => startLongPress(f.id)}
            onMouseUp={endLongPress}
            onMouseLeave={endLongPress}
            onTouchStart={() => startLongPress(f.id)}
            onTouchEnd={endLongPress}
          >
            <div className="chatme-avatar-container glow-folder">
              <div
                className="chatme-avatar"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '50%',
                }}
              >
                <FiFolder color="#0096FF" size={24} />
                {(() => {
                  const unread = (f.members || []).reduce((sum, uid) => {
                    const c = chatsMap?.get(uid);
                    return sum + (c?.unreadCount || 0);
                  }, 0);
                  return unread > 0 ? (
                    <span className="folder-unread-badge">{unread}</span>
                  ) : null;
                })()}
              </div>
            </div>
            <div className="chatme-chat-content">
              <div className="chatme-chat-header">
                <div className="chatme-chat-name" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {f.name}
                  {f.isLocked && <FiLock size={14} />}
                  {f.isPinned && <BiPin size={16} />}
                </div>
                <div className="chatme-timestamp">{(f.members || []).length} chats</div>

              </div>
              <div className="chatme-chat-preview">
              </div>
            </div>
            {!selectionMode && (
              <div className="chatme-options-wrapper" style={{ marginLeft: 'auto' }}>
                <button
                  className="chatme-chat-options-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (typeof onTogglePinFolder === 'function') onTogglePinFolder(f);
                  }}
                  title={f.isPinned ? 'Unpin folder' : 'Pin folder'}
                  aria-label={f.isPinned ? 'Unpin folder' : 'Pin folder'}
                >
                  <BiPin style={{ transform: f.isPinned ? 'rotate(45deg)' : 'none' }} />
                </button>
              </div>
            )}
          </div>
        ))
      )}
      {securityDialogMode && (
        <div className="chatlock-modal-overlay" onClick={closeSecurityDialog}>
          <div className="chatlock-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="chatlock-modal-header">
              <h3>{securityDialogMode === 'setup' ? 'Set PIN' : 'Unlock folders'}</h3>
              <button type="button" className="chatlock-close-btn" onClick={closeSecurityDialog} aria-label="Close">×</button>
            </div>

            {(securityDialogMode === 'setup' || getChatSecurity()?.method === 'pin') && (
              <div className="chatlock-pin-entry">
                <p className="chatlock-pin-label">
                  {securityDialogMode === 'setup'
                    ? (securityStep === 2 ? 'Enter a new 4–8 digit PIN' : 'Repeat your PIN')
                    : 'Enter your PIN'}
                </p>
                <div className="chatlock-pin-display" aria-label={`${activePin.length} digits entered`}>
                  {Array.from({ length: Math.max(4, activePin.length) }, (_, index) => (
                    <span key={index} className={index < activePin.length ? 'filled' : ''} />
                  ))}
                </div>
                <div className="chatlock-keypad" role="group" aria-label="PIN keypad">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                    <button type="button" key={digit} onClick={() => appendPinDigit(String(digit))}>{digit}</button>
                  ))}
                  <button type="button" className="chatlock-keypad-secondary" onClick={() => setActivePin('')} aria-label="Clear PIN">C</button>
                  <button type="button" onClick={() => appendPinDigit('0')}>0</button>
                  <button type="button" className="chatlock-keypad-secondary chatlock-keypad-delete" onClick={() => setActivePin(activePin.slice(0, -1))} aria-label="Delete last digit">⌫</button>
                </div>
              </div>
            )}

            {securityDialogMode === 'unlock' && getChatSecurity()?.method === 'biometric' && (
              <p className="chatlock-error" style={{ color: '#8696a0' }}>Use your device biometrics to unlock.</p>
            )}
            {securityError && <p className="chatlock-error">{securityError}</p>}

            <div className="chatlock-buttons">
              {securityDialogMode === 'setup' && (
                <>
                  <button type="button" className="chatlock-btn-secondary chatlock-biometric-btn" onClick={handleBiometricSetup}>
                    <MdFingerprint aria-hidden="true" /> Biometric
                  </button>
                  {((securityStep === 2 && pin.length >= 4) || (securityStep === 3 && pinConfirm.length >= 4)) && (
                    <button type="button" className="chatlock-btn-primary chatlock-continue-btn" onClick={handleSecuritySubmit}>Continue</button>
                  )}
                </>
              )}
              {securityDialogMode === 'unlock' && (
                <button type="button" className="chatlock-btn-primary" onClick={handleSecuritySubmit}>Unlock</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

FolderList.propTypes = {
  folders: PropTypes.array.isRequired,
  onOpen: PropTypes.func.isRequired,
  onRename: PropTypes.func,
  onDelete: PropTypes.func,
  chatsMap: PropTypes.instanceOf(Map),
  searchQuery: PropTypes.string,
  onTogglePinFolder: PropTypes.func,
  onLockFolders: PropTypes.func,
  onUnlockFolders: PropTypes.func,
};
