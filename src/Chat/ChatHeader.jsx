import React, { useEffect, useRef, useState } from 'react';
import { FiArrowLeft, FiMoreVertical } from 'react-icons/fi';
import { ChatMenu } from './ChatMenu';
import './ChatHeader.css';

export const ChatHeader = ({
  contact = {},
  isTyping = false,
  isOnline = false,
  currentTheme = 'dark',
  setShowSettings,
  setShowClearChatConfirm,
  exportChat,
  setShowWallpaper,
  currentWallpaper = null,
  resetWallpaper = () => {},
  isMobileView = false,
  onBackClick,
  openDisappearingModal,
  scrollToBottom,
}) => {
  const [showChatMenu, setShowChatMenu] = useState(false);
  const chatMenuContainerRef = useRef(null);
  const name = contact.name || 'Unknown contact';
  const avatar = contact.avatar || contact.profilePicture;

  useEffect(() => {
    if (!showChatMenu) return undefined;

    const handleOutsidePointerDown = (event) => {
      if (!chatMenuContainerRef.current?.contains(event.target)) {
        setShowChatMenu(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [showChatMenu]);

  return (
    <header className="chatHeader-header">
      {isMobileView && onBackClick && (
        <button
          type="button"
          className="chatHeader-backButton chatHeader-iconButton"
          onClick={onBackClick}
          aria-label="Back to chats"
        >
          <FiArrowLeft size={22} />
        </button>
      )}
      <div className="chatHeader-contactInfo">
        <div className="chatHeader-contactAvatar">
          {avatar ? (
            <img src={avatar} alt="" />
          ) : (
            <div className="chatHeader-avatarPlaceholder">
              {name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
        <div className="chatHeader-contactDetails">
          <h3>{name}</h3>
          <div className="chatHeader-status" aria-live="polite">
            {isTyping ? (
              <span className="chatHeader-typingIndicator">typing...</span>
            ) : isOnline ? (
              <span className="chatHeader-onlineStatus">
                <span className="chatHeader-onlineDot" />
                online
              </span>
            ) : (
              contact.status || 'offline'
            )}
          </div>
        </div>
      </div>
      <div className="chatHeader-chatMenuContainer" ref={chatMenuContainerRef}>
        <button
          type="button"
          className="chatHeader-iconButton chatHeader-menuButton"
          onClick={() => setShowChatMenu((visible) => !visible)}
          aria-label="Chat options"
          aria-expanded={showChatMenu}
        >
          <FiMoreVertical size={18} />
        </button>
        <ChatMenu
          currentTheme={currentTheme}
          setShowSettings={setShowSettings}
          setShowClearChatConfirm={setShowClearChatConfirm}
          exportChat={exportChat}
          showChatMenu={showChatMenu}
          setShowChatMenu={setShowChatMenu}
          setShowWallpaper={setShowWallpaper}
          currentWallpaper={currentWallpaper}
          resetWallpaper={resetWallpaper}
          openDisappearingModal={openDisappearingModal}
        />
      </div>
    </header>
  );
};