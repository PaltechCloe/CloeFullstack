import React, { useRef, useEffect, useLayoutEffect, useState } from 'react';
import { FiLock, FiVolumeX, FiVolume2, FiClock, FiTrash2 } from 'react-icons/fi';
import { BiPin, BiArchiveIn, BiArchiveOut } from 'react-icons/bi';
import { FaUserCircle } from 'react-icons/fa';
import { BsThreeDotsVertical } from 'react-icons/bs';
import { formatDistanceToNow, isToday, isYesterday, format } from 'date-fns';
import { parseTimestamp } from '../utils/parseTimestamp';
import PropTypes from 'prop-types';
import { useLongPress } from './useLongPress';
import './ChatItem.css';
import { getMaskedProfilePhoto } from '../utils/privacyVisibility';

const renderSearchMatches = (text, searchQuery) => {
  const content = String(text ?? '');
  const query = searchQuery?.trim();
  if (!query) return content;

  const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matchPattern = new RegExp(`(${escapedQuery})`, 'gi');
  return content.split(matchPattern).map((segment, index) => (
    index % 2 === 1
      ? <mark className="chatme-search-match" key={index}>{segment}</mark>
      : segment
  ));
};

const isEmptyChatPreview = (message) => {
  const preview = String(message ?? '');
  return /^(?:say hi(?:\s+(?:\u{1F44B}|\uFFFD))?|say hello)$/iu.test(preview.trim());
};

const getChatPreview = (message) => {
  const preview = String(message ?? '');
  return isEmptyChatPreview(preview) ? 'Say Hello' : preview;
};

export const ChatItem = ({
  chat,
  searchQuery = '',
  onClick,
  onAvatarClick,
  onOptionsClick,
  showOptions,
  onArchive,
  onUnarchive,
  onToggleMute,
  onTogglePin,
  onToggleLock,
  onDelete,
  onLongPress,
  onSelect,
  isActive,
  isSelected,
  isSelectionMode,
}) => {
  const optionsRef = useRef(null);
  const optionsButtonRef = useRef(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [imageError, setImageError] = useState(false);

  const longPressHandlers = useLongPress(() => {
    onLongPress(chat.uid);
  }, 500);

  const handleAvatarClick = (e) => {
    e.stopPropagation();
    onAvatarClick();
  };

  const handleClick = (e) => {
    if (isSelectionMode) {
      onSelect();
    } else {
      onClick();
    }
  };

  const formatTimestamp = (timestamp) => {
    try {
      const date = parseTimestamp(timestamp);
      if (isNaN(date.getTime())) {
        console.warn('ChatItem: Invalid timestamp:', timestamp);
        return '';
      }
      if (isToday(date)) {
        return format(date, 'h:mm a');
      } else if (isYesterday(date)) {
        return 'Yesterday';
      } else if (new Date().getTime() - date.getTime() < 7 * 24 * 60 * 60 * 1000) {
        return format(date, 'EEEE');
      } else {
        return format(date, 'MM/dd/yy');
      }
    } catch (error) {
      console.warn('ChatItem: Error formatting timestamp:', error);
      return '';
    }
  };

  useLayoutEffect(() => {
    if (showOptions && optionsButtonRef.current) {
      const buttonRect = optionsButtonRef.current.getBoundingClientRect();
      const menuWidth = 200;
      const menuHeight = 260;
      let left = buttonRect.right - menuWidth;
      let top = buttonRect.bottom;
      if (left < 0) left = 0;
      if (top + menuHeight > window.innerHeight) {
        top = buttonRect.top - menuHeight;
      }
      setMenuPosition({ top, left });
    }
  }, [showOptions]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (optionsRef.current && !optionsRef.current.contains(event.target)) {
        const isOptionsButton = event.target.closest('.chatme-chat-options-button');
        if (!isOptionsButton && showOptions) {
          if (typeof onOptionsClick === 'function') onOptionsClick();
          setShowDeleteConfirm(false);
        }
      }
    };
    if (showOptions && typeof onOptionsClick === 'function') {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showOptions, onOptionsClick]);

  const handleDeleteClick = (e) => {
    e.stopPropagation();
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = (e) => {
    e.stopPropagation();
    setShowDeleteConfirm(false);
    onDelete(chat.id);
    onOptionsClick();
  };

  const handleCancelDelete = (e) => {
    e.stopPropagation();
    setShowDeleteConfirm(false);
  };

  const renderMessageStatus = () => {
    // Don't show ticks if locked or typing
    if (chat.isLocked || chat.isTyping) {
      return null;
    }

    // Show blue ticks for self-chat (always read)
    if (chat.isCurrent && chat.lastMessageSenderUid === chat.currentUserUid) {
      return (
        <span
          className="chatme-status-indicator read"
          aria-label="Message read"
        >
          <svg viewBox="0 0 20 14" aria-hidden="true">
            <path d="m1 7 3.5 3.5L12 2.5M7 7l3.5 3.5L18 2.5" />
          </svg>
        </span>
      );
    }

    // Only show ticks for outgoing messages (you sent it)
    if (chat.lastMessageSenderUid === chat.currentUserUid) {
      const status = (chat.lastMessageStatus || 'sent').toLowerCase();
      
      return (
        <span
          className={`chatme-status-indicator ${status}`}
          aria-label={`Last message ${status}`}
        >
          {status === 'sent' && (
            <svg viewBox="0 0 14 14" aria-hidden="true">
              <path d="m1.5 7 3.5 3.5L12 2.5" />
            </svg>
          )}
          {(status === 'delivered' || status === 'read') && (
            <svg viewBox="0 0 20 14" aria-hidden="true">
              <path d="m1 7 3.5 3.5L12 2.5M7 7l3.5 3.5L18 2.5" />
            </svg>
          )}
        </span>
      );
    }

    // Incoming messages - no ticks
    return null;
  };

  useEffect(() => {
    // console.log('DEBUG: ChatItem render for', chat.uid, {
    //   isTyping: chat.isTyping,
    //   lastMessage: chat.lastMessage,
    //   lastMessageSenderUid: chat.lastMessageSenderUid,
    //   lastMessageStatus: chat.lastMessageStatus,
    // });
  }, [chat.uid, chat.isTyping, chat.lastMessage, chat.lastMessageSenderUid, chat.lastMessageStatus]);

  return (
    <div
      className={`chatme-chat-item 
        ${chat.isPinned ? 'chatme-pinned' : ''} 
        ${chat.isArchived ? 'chatme-archived' : ''} 
        ${isActive ? 'active-chat' : ''} 
        ${isSelected ? 'chatme-selected' : ''} 
        ${isSelectionMode ? 'selection-mode' : ''}`}
      {...longPressHandlers}
      onClick={handleClick}
    >
      {isSelectionMode && (
        <div className="chatme-checkbox-container">
          <input
            type="checkbox"
            className="chatme-checkbox"
            checked={isSelected}
            onChange={() => onSelect()}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
      <div className="chatme-chat-content">
        <div className="chatme-avatar-container">
          {(() => {
            const maskedPhoto = getMaskedProfilePhoto(
              chat.photoURL,
              chat.targetPrivacy || {},
              !!chat.isContact
            );
            const photoToUse = maskedPhoto || '';
            const isCurrent = chat.isCurrent;
            if (photoToUse && photoToUse !== 'https://cdn-icons-png.flaticon.com/512/847/847969.png') {
              return (
                <>
                  <div className="chatme-avatar-image-wrapper" onClick={handleAvatarClick}>
                    {!imageError && getMaskedProfilePhoto(chat.photoURL, chat.targetPrivacy || {}, !!chat.isContact) ? (
                      <img
                        src={getMaskedProfilePhoto(chat.photoURL, chat.targetPrivacy || {}, !!chat.isContact)}
                        alt={chat.name}
                        className={`chatme-avatar-image ${chat.isCurrent ? 'chatme-avatar-you' : ''}`}
                        onError={() => {
                          console.warn('ChatItem.jsx: Failed to load profile picture:', chat.photoURL);
                          setImageError(true);
                        }}
                      />
                    ) : (
                      <FaUserCircle className="chatme-avatar-fallback-icon" />
                    )}
                  </div>
                  {chat.isCurrent && (
                    <span className="chatme-avatar-plus">+</span>
                  )}
                  {!chat.isCurrent && chat.isOnline && (
                    <span className="chatme-online-dot"></span>
                  )}
                  {((chat.hasDisappearingActive) || (chat.disappearingDays > 0)) && (
                    <span className="chatme-disappearing-badge" title="Disappearing messages">
                      <FiClock size={10} />
                    </span>
                  )}
                </>
              );
            } else {
              return (
                <>
                  <div
                    className={`chatme-avatar-circle ${!chat.isCurrent && chat.isOnline ? 'chatme-online' : ''}`}
                    onClick={handleAvatarClick}
                  >
                    <span>{chat.name.charAt(0).toUpperCase()}</span>
                  </div>
                  {chat.isCurrent && (
                    <span className="chatme-avatar-plus">+</span>
                  )}
                  {!chat.isCurrent && chat.isOnline && (
                    <span className="chatme-online-dot"></span>
                  )}
                  {((chat.hasDisappearingActive) || (chat.disappearingDays > 0)) && (
                    <span className="chatme-disappearing-badge" title="Disappearing messages">
                      <FiClock size={10} />
                    </span>
                  )}
                </>
              );
            }
          })()}
        </div>

        <div className="chatme-chat-info-container">
          <div className="chatme-chat-name-row">
            <span className="chatme-chat-name">
              {renderSearchMatches(chat.name, searchQuery)}
              {chat.isLocked && <FiLock className="chatme-lock-icon" />}
              {chat.isPinned && <BiPin className="chatme-pin-icon" />}
            </span>
            {!chat.isLocked && (
              <span className="chatme-chat-time">
                {chat.lastMessageTimestamp ? formatTimestamp(chat.lastMessageTimestamp) : ''}
              </span>
            )}
          </div>

          <div className={`chatme-last-message-row ${chat.isLocked ? 'locked' : ''}`}>
            <div className="chatme-last-message">
              {chat.isTyping && !chat.isLocked ? (
                <span className="chatme-typing-indicator">
                  <span className="chatme-typing-dot"></span>
                  <span className="chatme-typing-dot"></span>
                  <span className="chatme-typing-dot"></span>
                  <span className="chatme-typing-text">typing...</span>
                </span>
              ) : (
                <>
                  {!isEmptyChatPreview(chat.lastMessage) && renderMessageStatus()}
                  <span className="chatme-message-text">
                    {renderSearchMatches(getChatPreview(chat.lastMessage), searchQuery)}
                  </span>
                </>
              )}
            </div>

            {chat.unreadCount > 0 && !chat.isCurrent && !chat.isLocked && (
              <span className="chatme-unread-count chatme-unread-count-lowercase">
                {chat.unreadCount}
              </span>
            )}
          </div>
        </div>
      </div>

      {!isSelectionMode && typeof onOptionsClick === 'function' && (
        <div className="chatme-options-wrapper">
          <button
            ref={optionsButtonRef}
            className="chatme-chat-options-button"
            onClick={(e) => {
              e.stopPropagation();
              if (typeof onOptionsClick === 'function') onOptionsClick();
            }}
          >
            <BsThreeDotsVertical />
          </button>
          {showOptions && (
            <div
              className="chatme-chat-options-menu"
              ref={optionsRef}
              style={{ top: `${menuPosition.top}px`, left: `${menuPosition.left}px` }}
            >
              <button
                className="chatme-menu-button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMute();
                  if (typeof onOptionsClick === 'function') onOptionsClick();
                }}
              >
                <div className="chatme-menu-icon-wrapper">
                  {chat.isMuted ? <FiVolume2 /> : <FiVolumeX />}
                </div>
                <div className="chatme-menu-text-wrapper">{chat.isMuted ? 'Unmute' : 'Mute'}</div>
              </button>
              <button
                className="chatme-menu-button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePin();
                  if (typeof onOptionsClick === 'function') onOptionsClick();
                }}
              >
                <div className="chatme-menu-icon-wrapper">
                  <BiPin />
                </div>
                <div className="chatme-menu-text-wrapper">{chat.isPinned ? 'Unpin' : 'Pin'}</div>
              </button>
              <button
                className="chatme-menu-button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLock();
                }}
              >
                <div className="chatme-menu-icon-wrapper">
                  <FiLock />
                </div>
                <div className="chatme-menu-text-wrapper">{chat.isLocked ? 'Unlock' : 'Lock'}</div>
              </button>
              <button
                className="chatme-menu-button"
                onClick={(e) => {
                  e.stopPropagation();
                  chat.isArchived ? onUnarchive() : onArchive();
                  if (typeof onOptionsClick === 'function') onOptionsClick();
                }}
              >
                <div className="chatme-menu-icon-wrapper">
                  {chat.isArchived ? <BiArchiveOut /> : <BiArchiveIn />}
                </div>
                <div className="chatme-menu-text-wrapper">{chat.isArchived ? 'Unarchive' : 'Archive'}</div>
              </button>
              {!chat.isCurrent && !chat.isLocked && (
                <button className="chatme-menu-button chatme-delete-button" onClick={handleDeleteClick}>
                  <div className="chatme-menu-icon-wrapper">
                    <FiTrash2 />
                  </div>
                  <div className="chatme-menu-text-wrapper">Delete Chat</div>
                </button>
              )}
              {showDeleteConfirm && !chat.isCurrent && !chat.isLocked && (
                <div className="chatme-delete-confirmation">
                  <div className="chatme-delete-confirm-content">
                    <FiTrash2 className="chatme-delete-confirm-icon" />
                    <h3>Delete Chat?</h3>
                    <p>
                      This action cannot be undone. Are you sure you want to delete the
                      conversation with <strong>{chat.name}</strong>?
                    </p>
                    <div className="chatme-delete-confirm-buttons">
                      <button className="chatme-confirm-cancel-btn" onClick={handleCancelDelete}>
                        Cancel
                      </button>
                      <button className="chatme-confirm-delete-btn" onClick={handleConfirmDelete}>
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

ChatItem.propTypes = {
  searchQuery: PropTypes.string,
  chat: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    photoURL: PropTypes.string,
    lastMessage: PropTypes.string,
    lastMessageTimestamp: PropTypes.oneOfType([PropTypes.instanceOf(Date), PropTypes.string]),
    lastMessageStatus: PropTypes.oneOf(['sent', 'delivered', 'read']),
    lastMessageSenderUid: PropTypes.string,
    currentUserUid: PropTypes.string,
    isCurrent: PropTypes.bool,
    isPinned: PropTypes.bool,
    isArchived: PropTypes.bool,
    isMuted: PropTypes.bool,
    isLocked: PropTypes.bool,
    isOnline: PropTypes.bool,
    isTyping: PropTypes.bool,
    unreadCount: PropTypes.number,
  }).isRequired,
  onClick: PropTypes.func.isRequired,
  onAvatarClick: PropTypes.func.isRequired,
  onOptionsClick: PropTypes.func,
  showOptions: PropTypes.bool,
  onArchive: PropTypes.func,
  onUnarchive: PropTypes.func,
  onToggleMute: PropTypes.func,
  onTogglePin: PropTypes.func,
  onToggleLock: PropTypes.func,
  onDelete: PropTypes.func.isRequired,
  onLongPress: PropTypes.func.isRequired,
  onSelect: PropTypes.func.isRequired,
  isActive: PropTypes.bool,
  isSelected: PropTypes.bool.isRequired,
  isSelectionMode: PropTypes.bool.isRequired,
};

ChatItem.defaultProps = {
  showOptions: false,
  isActive: false,
  isSelected: false,
  isSelectionMode: false,
};

export default ChatItem;