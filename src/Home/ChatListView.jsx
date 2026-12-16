import React, { useEffect, useRef, useState } from "react";
import { createPortal } from 'react-dom';
import { FiBell, FiFolderPlus, FiLock, FiSearch, FiTrash2, FiUnlock, FiWifiOff, FiX } from "react-icons/fi";
import { BiArchiveIn, BiArchiveOut } from "react-icons/bi";
import { MdFingerprint } from "react-icons/md";
import { toast } from 'react-toastify';
import { ChatItem } from "../Chat/ChatItem";
import { authenticateChatBiometrics, getChatSecurity, saveChatSecurity, verifyChatSecurity } from '../utils/chatSecurity';
import { DeviceDetection } from '../utils/deviceDetection';
import cloeLogo from '../../icon/foreground.svg';

const showChatLockToast = (message) => toast(
  <span className="chat-lock-toast-content">
    <img src={cloeLogo} alt="" aria-hidden="true" />
    <span>{message}</span>
  </span>,
  {
    position: 'bottom-center',
    autoClose: 1800,
    hideProgressBar: true,
    closeButton: false,
    draggable: false,
    icon: false,
    className: 'chat-lock-toast',
    bodyClassName: 'chat-lock-toast-body',
  }
);

export const ChatListView = ({ view }) => {
  const {
    isSelectionMode, selectedUserIds, onAddToFolders, onArchive, onDelete,
    setIsSelectionMode, setSelectedUserIds, setShowBatchDeleteConfirm, cancelSelection,
    notificationCount, setShowNotificationModal, searchInputRef, searchPlaceholder,
    searchQuery, setSearchQuery, showArchived, setShowArchived,
    onShowAll, activeTab, hasFolders, onShowFolders, activeFolderName, hasArchivedChats, isOnline,
    isLoading, filteredChats, handleChatItemClick, onAvatarClick, handleOptionsClick, closeChatOptions, showChatOptions,
    onUnarchive, onToggleMute, onTogglePin, onToggleLock, showLockedChats, setShowLockedChats, hasLockedChats, db, doc, updateDoc,
    serverTimestamp, currentUserUid, handleLongPress, handleSelect, selectedChat,
    showBatchDeleteConfirm, showNotificationModal, notifications, addUserToChatList, markAsSeen,
    onProfileClick, user,
  } = view;

  const [chatLockRequest, setChatLockRequest] = useState(null);
  const [chatPin, setChatPin] = useState('');
  const [chatPinConfirm, setChatPinConfirm] = useState('');
  const [chatLockStep, setChatLockStep] = useState(1);
  const [chatLockError, setChatLockError] = useState('');
  const [pullDistance, setPullDistance] = useState(0);
  const pullStartYRef = useRef(null);
  const pullDistanceRef = useRef(0);
  const selectedChats = filteredChats.filter((chat) => selectedUserIds.includes(chat.uid));
  const requestedChatUids = chatLockRequest?.chatUids || (chatLockRequest?.chatUid ? [chatLockRequest.chatUid] : []);
  const requestedChatNames = filteredChats
    .filter((chat) => requestedChatUids.includes(chat.uid))
    .map((chat) => chat.name)
    .filter(Boolean);
  const lockTargetLabel = requestedChatNames.length === 1
    ? `chat with ${requestedChatNames[0]}`
    : requestedChatNames.length > 1
      ? `${requestedChatNames.length} selected chats`
      : 'locked chats';

  const revealLockedChats = () => {
    if (showLockedChats) {
      setShowLockedChats(false);
      return;
    }
    if (!hasLockedChats) return;
    openChatLockRequest(null, true);
  };

  const handleLockedChatsTouchStart = (event) => {
    if (!hasLockedChats || event.currentTarget.scrollTop > 0) return;
    pullStartYRef.current = event.touches[0].clientY;
    pullDistanceRef.current = 0;
  };

  const handleLockedChatsTouchMove = (event) => {
    if (pullStartYRef.current === null) return;
    const distance = Math.max(0, Math.min(event.touches[0].clientY - pullStartYRef.current, 64));
    pullDistanceRef.current = distance;
    setPullDistance(distance);
    if (distance > 0) event.preventDefault();
  };

  const finishLockedChatsPull = () => {
    const shouldToggle = pullDistanceRef.current >= 48;
    pullStartYRef.current = null;
    pullDistanceRef.current = 0;
    setPullDistance(0);
    if (shouldToggle) revealLockedChats();
  };

  const cancelLockedChatsPull = () => {
    pullStartYRef.current = null;
    pullDistanceRef.current = 0;
    setPullDistance(0);
  };

  const openChatLockRequest = (chatUid, locked) => {
    const security = getChatSecurity();
    setChatPin('');
    setChatPinConfirm('');
    setChatLockError('');
    setChatLockStep(security ? 1 : 2);
    setChatLockRequest({ chatUid, mode: locked ? 'unlock' : (security ? 'lock' : 'setup') });
  };

  const closeChatLockRequest = () => {
    setChatLockRequest(null);
    setChatPin('');
    setChatPinConfirm('');
    setChatLockError('');
  };

  const completeChatLockRequest = async () => {
    const chatUids = chatLockRequest.chatUids || (chatLockRequest.chatUid ? [chatLockRequest.chatUid] : []);
    if (chatUids.length > 0) {
      const results = await Promise.all(chatUids.map((chatUid) => onToggleLock(chatUid)));
      if (results.some((result) => result !== true)) {
        setChatLockError('Could not update the chat lock. Please try again.');
        toast.error('Could not update chat lock');
        return false;
      }
      if (chatLockRequest.isBulk) {
        setIsSelectionMode(false);
        setSelectedUserIds([]);
      }
      const action = chatLockRequest.mode === 'unlock' ? 'unlocked' : 'locked';
      showChatLockToast(chatUids.length > 1 ? `Chats ${action}` : `Chat ${action}`);
      return true;
    }
    setShowLockedChats(true);
    showChatLockToast('Locked chats revealed');
    return true;
  };

  const requestSelectedChatLock = () => {
    const chatUids = selectedChats.map((chat) => chat.uid);
    if (chatUids.length === 0) return;

    const security = getChatSecurity();
    setChatPin('');
    setChatPinConfirm('');
    setChatLockError('');
    setChatLockStep(security ? 1 : 2);
    setChatLockRequest({
      chatUids,
      isBulk: true,
      mode: showLockedChats ? 'unlock' : (security ? 'lock' : 'setup'),
    });
  };

  const handleChatLockSubmit = async () => {
    if (!chatLockRequest) return;

    if (chatLockRequest.mode === 'setup') {
      const value = chatLockStep === 2 ? chatPin : chatPinConfirm;
      if (chatLockStep === 2) {
        if (chatPin.length < 4) {
          setChatLockError('Use at least 4 digits.');
          return;
        }
        setChatLockStep(3);
        setChatLockError('');
        return;
      }
      if (value !== chatPin) {
        setChatLockError('The PINs do not match.');
        return;
      }
      await saveChatSecurity('pin', chatPin);
      if (!await completeChatLockRequest()) return;
      closeChatLockRequest();
      return;
    }

    const security = getChatSecurity();
    if (chatLockRequest.mode === 'unlock') {
      const verified = security?.method === 'pin'
        ? await verifyChatSecurity('pin', chatPin)
        : security?.method === 'biometric'
          ? await verifyChatSecurity('biometric', '')
          : false;
      if (!verified) {
        setChatLockError(security?.method === 'pin' ? 'That PIN does not match.' : 'Biometric authentication was not completed.');
        return;
      }
      if (!await completeChatLockRequest()) return;
      closeChatLockRequest();
      return;
    }

    if (!await completeChatLockRequest()) return;
    closeChatLockRequest();
  };

  const getActiveChatPin = () => {
    if (chatLockRequest?.mode === 'setup' && chatLockStep === 3) return chatPinConfirm;
    if (chatLockRequest?.mode === 'setup') return chatPin;
    return chatPin;
  };

  const setActiveChatPin = (value) => {
    if (chatLockRequest?.mode === 'setup' && chatLockStep === 3) {
      setChatPinConfirm(value);
    } else {
      setChatPin(value);
    }
  };

  const appendChatPinDigit = (digit) => {
    const current = getActiveChatPin();
    if (current.length >= 8) return;
    DeviceDetection.vibrate(30);
    setActiveChatPin(`${current}${digit}`);
  };

  useEffect(() => {
    const overlayVisible = Boolean(chatLockRequest);
    document.body.classList.toggle('chatlock-active', overlayVisible);
    window.AndroidMessages?.setChatLockOverlayVisible?.(overlayVisible);
    return () => {
      document.body.classList.remove('chatlock-active');
      window.AndroidMessages?.setChatLockOverlayVisible?.(false);
    };
  }, [chatLockRequest]);

  return (
    <div className="chatme-chat-list-container">
      {/* Header matching Groups layout */}
      <div className="chatme-header">
        {isSelectionMode && selectedUserIds.length > 0 ? (
          <div className="chatme-bulk-bar">
            <div className="bulk-count" aria-label={`${selectedUserIds.length} selected`}>{selectedUserIds.length}</div>
            <div className="bulk-actions">
              <button className="bulk-btn bulk-icon-btn" type="button" title="Add to Folder" aria-label="Add to Folder" onClick={() => onAddToFolders && onAddToFolders(selectedUserIds)}>
                <FiFolderPlus size={18} aria-hidden="true" />
              </button>
              <button className="bulk-btn bulk-icon-btn" type="button" title={showLockedChats ? 'Unlock' : 'Lock'} aria-label={showLockedChats ? 'Unlock selected chats' : 'Lock selected chats'} onClick={requestSelectedChatLock}>
                {showLockedChats ? <FiUnlock size={18} aria-hidden="true" /> : <FiLock size={18} aria-hidden="true" />}
              </button>
              <button className="bulk-btn bulk-icon-btn" type="button" title="Archive" aria-label="Archive" onClick={() => {
                selectedUserIds.forEach(uid => onArchive(uid));
                setIsSelectionMode(false);
                setSelectedUserIds([]);
              }}>
                <BiArchiveIn size={18} aria-hidden="true" />
              </button>
              <button className="bulk-btn danger bulk-icon-btn" type="button" title="Delete" aria-label="Delete" onClick={() => setShowBatchDeleteConfirm(true)}>
                <FiTrash2 size={18} aria-hidden="true" />
              </button>
              <button className="bulk-btn bulk-icon-btn" type="button" title="Cancel" aria-label="Cancel" onClick={cancelSelection}>
                <FiX size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="chatme-header-top">
              <h2 className="cloe-brand-name">Cloe</h2>
              {notificationCount > 0 && (
                <button
                  className="chatme-notification-btn"
                  onClick={() => setShowNotificationModal(true)}
                >
                  <FiBell />
                  <span className="notification-badge">{notificationCount}</span>
                </button>
              )}
              <div className="chatme-search-field">
                <FiSearch aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="search"
                  inputMode="search"
                  enterKeyHint="search"
                  placeholder={searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      searchInputRef.current?.blur();
                    }
                  }}
                  className="chatme-search-input"
                  aria-label="Search chats"
                />
              </div>
              <button
                type="button"
                className="chatme-profile-shortcut"
                onClick={onProfileClick}
                aria-label="Open profile"
                title="Profile"
              >
                <span className="chatme-profile-shortcut-fallback" hidden={Boolean(user?.avatar)}>
                  {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
                </span>
                {user?.avatar && (
                  <img
                    src={user.avatar}
                    alt=""
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                      event.currentTarget.previousElementSibling.hidden = false;
                    }}
                  />
                )}
              </button>
            </div>
            <div className="chatme-header-buttons">
              <button
                className="chatme-all-btn"
                onClick={() => {
                  setShowArchived(false);
                  if (typeof onShowAll === 'function') onShowAll();
                }}
                style={{
                  borderBottom: 'none',
                  textDecoration: 'none',
                  fontWeight: 700,
                  color: (!showArchived && activeTab === 'all') ? 'var(--accent, #00a884)' : '#ffffff',
                }}
              >
                Chats
              </button>
              {hasFolders && (
                <button
                  className="chatme-archive-btn"
                  onClick={() => onShowFolders && onShowFolders()}
                  title="Folders"
                  style={{
                    borderBottom: (activeTab === 'folders') ? '2px solid var(--accent, #00a884)' : '2px solid transparent',
                    fontWeight: (activeTab === 'folders') ? 600 : 500,
                    color: (activeTab === 'folders') ? 'var(--accent, #00a884)' : '#ffffff',
                  }}
                >
                  {activeFolderName && activeFolderName.trim() ? activeFolderName : 'Folders'}
                </button>
              )}
              {hasArchivedChats && (
                <button
                  className="chatme-archive-btn"
                  onClick={() => setShowArchived(!showArchived)}
                  style={{
                    borderBottom: (showArchived && activeTab === 'all') ? '2px solid var(--accent, #00a884)' : '2px solid transparent',
                    fontWeight: (showArchived && activeTab === 'all') ? 600 : 500,
                    color: (showArchived && activeTab === 'all') ? 'var(--accent, #00a884)' : '#ffffff',
                  }}
                >
                  {showArchived ? 'Archived' : 'Archived'}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Offline Indicator */}
      {!isOnline && (
        <div className="chatme-offline-banner">
          <FiWifiOff />
          <span>You are offline</span>
        </div>
      )}

      {/* Chat List */}
      <div
        className="chatme-chat-list-items"
        onScroll={closeChatOptions}
        onTouchStart={handleLockedChatsTouchStart}
        onTouchMove={handleLockedChatsTouchMove}
        onTouchEnd={finishLockedChatsPull}
        onTouchCancel={cancelLockedChatsPull}
      >
        {hasLockedChats && pullDistance > 0 && (
          <div className="chatme-locked-pull-indicator" style={{ height: `${pullDistance}px` }}>
            {pullDistance >= 48
              ? `Release to ${showLockedChats ? 'hide' : 'unlock'} locked chats`
              : `Pull down to ${showLockedChats ? 'hide' : 'unlock'} locked chats`}
          </div>
        )}
        {isLoading ? null : filteredChats.length === 0 ? (
          showArchived ? (
            <div className="chatme-empty-state" style={{ textAlign: 'center', padding: '24px 12px' }}>
              <div style={{ fontSize: 48, opacity: 0.6, marginBottom: 8 }}>
                <BiArchiveOut />
              </div>
              <h3 style={{ margin: 0 }}>Archive is empty</h3>
              <p style={{ opacity: 0.8, marginTop: 6 }}>Chats you archive will appear here.</p>
            </div>
          ) : (
            <div className="chatme-empty-state">
              <p>{searchQuery ? 'No chats found' : 'No chats yet'}</p>
            </div>
          )
        ) : (
          filteredChats.map((chat) => (
            <ChatItem
              key={chat.uid}
              chat={chat}
              searchQuery={searchQuery}
              onClick={() => handleChatItemClick(chat)}
              onAvatarClick={() => onAvatarClick(chat)}
              onOptionsClick={() => handleOptionsClick(chat.uid)}
              showOptions={showChatOptions === chat.uid}
              onArchive={() => onArchive(chat.uid)}
              onUnarchive={() => onUnarchive(chat.uid)}
              onToggleMute={() => onToggleMute(chat.uid)}
              onTogglePin={() => onTogglePin(chat.uid)}
              onToggleLock={() => openChatLockRequest(chat.uid, Boolean(chat.isLocked))}
              onDelete={() => onDelete(chat.uid)}
              onLongPress={() => handleLongPress(chat.uid)}
              onSelect={() => handleSelect(chat.uid)}
              isActive={selectedChat?.uid === chat.uid}
              isSelected={selectedUserIds.includes(chat.uid)}
              isSelectionMode={isSelectionMode}
            />
          ))
        )}
      </div>

      {/* Batch Delete Confirmation Modal */}
      {showBatchDeleteConfirm && (
        <div className="confirm-modal-overlay" onClick={() => setShowBatchDeleteConfirm(false)}>
          <div className="confirm-modal" onClick={(e) => e.stopPropagation()}>
            <p>Delete {selectedUserIds.length} chat{selectedUserIds.length > 1 ? 's' : ''}?</p>
            <div className="confirm-buttons">
              <button onClick={() => setShowBatchDeleteConfirm(false)}>Cancel</button>
              <button onClick={() => {
                selectedUserIds.forEach(uid => onDelete(uid));
                setShowBatchDeleteConfirm(false);
                setIsSelectionMode(false);
                setSelectedUserIds([]);
              }} className="delete-btn">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Notification Modal */}
      {showNotificationModal && (
        <div className="chatme-modal-overlay" onClick={() => setShowNotificationModal(false)}>
          <div className="chatme-modal" onClick={(e) => e.stopPropagation()}>
            <div className="chatme-modal-header">
              <h5>New Message</h5>
              <button className="chatme-modal-close" onClick={() => setShowNotificationModal(false)}>
                <FiX />
              </button>
            </div>
            <div className="chatme-modal-content">

              {notifications.length === 0 ? (
                <div className="empty-state">
                  <p>No new messages </p>
                </div>
              ) : (
                notifications.map((user) => (
                  <div key={user.uid} className="notification-user-item">
                    <img className="notification-avatar" src={user.photoURL} alt={user.name} />
                    <div className="notification-info">
                      <h4>{user.name}</h4>
                      <p>
                        {user.email || ''}
                      </p>
                      <span className="unread-count">{user.count} new message{user.count > 1 ? 's' : ''}</span>
                    </div>
                    <div className="notification-actions">
                      <button className="add-btn" onClick={() => addUserToChatList(user)}>Add</button>
                      <button className="seen-btn" onClick={() => markAsSeen(user)}>Mark as Seen</button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Chat Lock Setup/Unlock Modal */}
      {chatLockRequest && createPortal(
        <div className="chatlock-modal-overlay chat-list-lock-overlay" onClick={closeChatLockRequest}>
          <div
            className="chatlock-modal chat-list-lock-modal"
            role="dialog"
            aria-modal="true"
            aria-label={chatLockRequest.mode === 'lock' ? 'Confirm chat lock' : chatLockRequest.mode === 'unlock' ? 'Unlock chat' : 'Set chat lock'}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="chatlock-modal-header">
              {chatLockRequest.mode === 'lock' ? (
                <FiLock className="chat-list-lock-icon" aria-hidden="true" />
              ) : (
                <h3>
                  {chatLockRequest.mode === 'setup'
                    ? (requestedChatNames.length ? `Set PIN for ${lockTargetLabel}` : 'Set PIN')
                    : `Unlock ${lockTargetLabel}`}
                </h3>
              )}
            </div>
            <button type="button" className="chatlock-close-btn" onClick={closeChatLockRequest} aria-label="Close">×</button>

            {chatLockRequest.mode === 'lock' && (
              <p className="chat-list-lock-message">
                {requestedChatNames.length > 1
                  ? `Do you want to lock these ${requestedChatNames.length} chats from your chat list?`
                  : (
                    <>
                      Do you want to lock <strong className="chat-list-lock-highlight">{requestedChatNames[0] || 'this contact'}'s chat</strong> from your chat list?
                    </>
                  )}
              </p>
            )}

            {((chatLockRequest.mode === 'unlock' && getChatSecurity()?.method === 'pin') || chatLockRequest.mode === 'setup') && (
              <div className="chatlock-pin-entry">
                <p className="chatlock-pin-label">
                  {chatLockRequest.mode === 'setup'
                    ? (chatLockStep === 2 ? 'Enter a new 4–8 digit PIN' : 'Repeat your PIN')
                    : 'Enter your PIN'}
                </p>
                <div className="chatlock-pin-display" aria-label={`${getActiveChatPin().length} digits entered`}>
                  {Array.from({ length: Math.max(4, getActiveChatPin().length) }, (_, index) => (
                    <span key={index} className={index < getActiveChatPin().length ? 'filled' : ''} />
                  ))}
                </div>
                <div className="chatlock-keypad" role="group" aria-label="PIN keypad">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                    <button type="button" key={digit} onClick={() => appendChatPinDigit(String(digit))}>{digit}</button>
                  ))}
                  <button type="button" className="chatlock-keypad-secondary" onClick={() => setActiveChatPin('')} aria-label="Clear PIN">C</button>
                  <button type="button" onClick={() => appendChatPinDigit('0')}>0</button>
                  <button type="button" className="chatlock-keypad-secondary chatlock-keypad-delete" onClick={() => {
                    const current = getActiveChatPin();
                    setActiveChatPin(current.slice(0, -1));
                  }} aria-label="Delete last digit">⌫</button>
                </div>
              </div>
            )}

            {chatLockRequest.mode === 'unlock' && getChatSecurity()?.method === 'biometric' && (
              <p className="chatlock-error" style={{ color: '#8696a0' }}>Use your device biometrics to unlock.</p>
            )}

            {chatLockError && <p className="chatlock-error">{chatLockError}</p>}

            <div className="chatlock-buttons">
              {chatLockRequest.mode === 'setup' && (
                <>
                  <button
                    type="button"
                    className="chatlock-btn-secondary chatlock-biometric-btn"
                    onClick={async () => {
                      const authenticated = await authenticateChatBiometrics();
                      if (!authenticated) {
                        setChatLockError('Biometric authentication was not completed.');
                        return;
                      }
                      await saveChatSecurity('biometric', '');
                      if (!await completeChatLockRequest()) return;
                      closeChatLockRequest();
                    }}
                  ><MdFingerprint aria-hidden="true" /> Biometric</button>
                  {((chatLockStep === 2 && chatPin.length >= 4) || (chatLockStep === 3 && chatPinConfirm.length >= 4)) && (
                    <button type="button" className="chatlock-btn-primary chatlock-continue-btn" onClick={handleChatLockSubmit}>Continue</button>
                  )}
                </>
              )}
              {chatLockRequest.mode === 'unlock' && (
                <button type="button" className="chatlock-btn-primary" onClick={handleChatLockSubmit}>Unlock</button>
              )}
              {chatLockRequest.mode === 'lock' && (
                <button type="button" className="chatlock-btn-primary" onClick={handleChatLockSubmit}>Lock</button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
