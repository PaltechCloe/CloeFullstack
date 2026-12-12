import { FiBell, FiSearch, FiWifiOff, FiX } from "react-icons/fi";
import { BiArchiveOut } from "react-icons/bi";
import { ChatItem } from "../Chat/ChatItem";

export const ChatListView = ({ view }) => {
  const {
    isSelectionMode, selectedUserIds, onAddToFolders, onArchive, onDelete,
    setIsSelectionMode, setSelectedUserIds, setShowBatchDeleteConfirm, cancelSelection,
    notificationCount, setShowNotificationModal, isSearchOpen, searchInputRef, searchPlaceholder,
    searchQuery, setSearchQuery, setSearchFocused, setIsSearchOpen, showArchived, setShowArchived,
    onShowAll, activeTab, hasFolders, onShowFolders, activeFolderName, hasArchivedChats, isOnline,
    isLoading, filteredChats, handleChatItemClick, onAvatarClick, handleOptionsClick, showChatOptions,
    onUnarchive, onToggleMute, onTogglePin, db, doc, updateDoc,
    serverTimestamp, currentUserUid, handleLongPress, handleSelect, selectedChat,
    showBatchDeleteConfirm, showNotificationModal, notifications, addUserToChatList, markAsSeen,
  } = view;

  return (
    <div className="chatme-chat-list-container">
      {/* Header matching Groups layout */}
      <div className="chatme-header">
        {isSelectionMode && selectedUserIds.length > 0 ? (
          <div className="chatme-bulk-bar">
            <div className="bulk-count">{selectedUserIds.length} selected</div>
            <div className="bulk-actions">
              <button className="bulk-btn" title="Add to Folder" onClick={() => onAddToFolders && onAddToFolders(selectedUserIds)}>Add to Folder</button>
              <button className="bulk-btn" title="Archive" onClick={() => {
                selectedUserIds.forEach(uid => onArchive(uid));
                setIsSelectionMode(false);
                setSelectedUserIds([]);
              }}>Archive</button>
              <button className="bulk-btn danger" title="Delete" onClick={() => setShowBatchDeleteConfirm(true)}>Delete</button>
              <button className="bulk-btn" title="Cancel" onClick={cancelSelection}>Cancel</button>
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
              {isSearchOpen ? (
                <>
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
                        setSearchFocused(false);
                        searchInputRef.current?.blur();
                      }
                    }}
                    className="chatme-search-input is-open"
                    aria-label="Search chats"
                  />
                  <button
                    type="button"
                    className="chatme-search-toggle"
                    onClick={() => {
                      setSearchQuery('');
                      setIsSearchOpen(false);
                    }}
                    aria-label="Close search"
                    title="Close search"
                  >
                    <FiX />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="chatme-search-toggle"
                  onClick={() => setIsSearchOpen(true)}
                  aria-label="Open search"
                  title="Search"
                >
                  <FiSearch />
                </button>
              )}
            </div>
            <div className="chatme-header-buttons">
              <button
                className="chatme-all-btn"
                onClick={() => {
                  setShowArchived(false);
                  if (typeof onShowAll === 'function') onShowAll();
                }}
                style={{
                  borderBottom: (!showArchived && activeTab === 'all') ? '2px solid var(--accent, #00a884)' : '2px solid transparent',
                  fontWeight: (!showArchived && activeTab === 'all') ? 600 : 500,
                  color: (!showArchived && activeTab === 'all') ? 'var(--accent, #00a884)' : '#ffffff',
                }}
              >
                All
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
      <div className="chatme-chat-list-items">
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
    </div>
  );
};
