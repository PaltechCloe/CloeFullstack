import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';

import { db } from '../supabase/index.js';
import {
  collection,
  collectionGroup,
  query,
  getDocs,
  getDoc,
  onSnapshot,
  doc,
  setDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
  where,
  orderBy,
  limit,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from '@supabase/firestore';
import { FiArrowLeft } from 'react-icons/fi';

import PropTypes from 'prop-types';
import { FiX, FiTrash2, FiLock, FiBell, FiWifiOff } from 'react-icons/fi';
import { BiArchiveIn, BiArchiveOut } from 'react-icons/bi';
import { ChatItem } from '../Chat/ChatItem';

import { getChatId } from "./chatListUtils";

import { ChatListView } from "./ChatListView";

export const ChatList = ({
  chats = [],  // Receive chats from ChatMe (already has WS updates, last messages, unread counts)
  currentUser,  // Receive currentUser for filtering
  searchQuery,
  setSearchQuery,
  showArchived,
  setShowArchived,
  onChatClick,
  onAvatarClick,
  onArchive,
  onUnarchive,
  onToggleMute,
  onTogglePin,
  onToggleLock,
  onDelete,
  selectedChat,
  typingUsers = {},  // Real-time from WebSocket
  onlineUsers = new Set(),  // Real-time from WebSocket
  isLoading = false,
  onShowFolders,
  hasFolders = false,
  hasArchivedChats = false,
  onShowAll,
  activeTab,
  activeFolderName,
  onAddToFolders,
  onProfileClick,
  user,
}) => {
  const [showChatOptions, setShowChatOptions] = useState(null);
  const searchInputRef = useRef(null);
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [showBatchDeleteConfirm, setShowBatchDeleteConfirm] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [notifications, setNotifications] = useState([]);
  const [notificationCount, setNotificationCount] = useState(0);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [showLockedChats, setShowLockedChats] = useState(false);
  
  const currentUserUid = currentUser?.uid;

  const archivedUsersCount = useMemo(() => {
    return chats.filter((chat) => chat.isArchived).length;
  }, [chats]);

  // Apply real-time updates from WebSocket to chats
  const enrichedChats = useMemo(() => {
    // console.log('ChatList: Enriching chats with typing/online status', {
    //   chatsCount: chats.length,
    //   typingUsers: Object.keys(typingUsers),
    //   onlineUsers: Array.from(onlineUsers)
    // });
    return chats.map(chat => {
      const isTyping = !!typingUsers[chat.uid];
      const isOnline = onlineUsers.has(chat.uid) || chat.isOnline;
      if (isTyping) {
        console.log(`ChatList: User ${chat.uid} (${chat.name}) is typing`);
      }
      return {
        ...chat,
        isTyping,
        isOnline,
      };
    });
  }, [chats, typingUsers, onlineUsers]);

  // Sorted chats with real-time updates applied
  const sortedChats = useMemo(() => {
    return [...enrichedChats].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (a.isTyping !== b.isTyping) return a.isTyping ? -1 : 1;
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return new Date(b.lastMessageTimestamp) - new Date(a.lastMessageTimestamp);
    });
  }, [enrichedChats]);

  // Update self presence (online/offline, lastSeen)
  useEffect(() => {
    if (!currentUserUid) return;

    const setOnlineStatus = async (online) => {
      try {
        await updateDoc(doc(db, 'users', currentUserUid), {
          isOnline: online,
          lastSeen: serverTimestamp(),
        });
      } catch (error) {
        console.error('ChatList.jsx: Failed to update presence:', error);
      }
    };

    const visibilityHandler = () => {
      if (document.visibilityState === 'visible') {
        setOnlineStatus(true);
      } else {
        setOnlineStatus(false);
      }
    };

    const onlineHandler = () => {
      setOnlineStatus(true);
      setIsOnline(true);
      // showToast('You are back online', 'success');
    };

    const offlineHandler = () => {
      setOnlineStatus(false);
      setIsOnline(false);
      // showToast('You are offline', 'error');
    };

    setOnlineStatus(true);

    window.addEventListener('visibilitychange', visibilityHandler);
    window.addEventListener('online', onlineHandler);
    window.addEventListener('offline', offlineHandler);

    return () => {
      window.removeEventListener('visibilitychange', visibilityHandler);
      window.removeEventListener('online', onlineHandler);
      window.removeEventListener('offline', offlineHandler);
      setOnlineStatus(false);
    };
  }, [currentUserUid]);

  // Listen for incoming messages from non-contacts (only this remains from old code)
  useEffect(() => {
    if (!currentUserUid) return;

    let incomingUnsubscriber = null;

    const fetchIncomingNotifications = async () => {
      try {
        const userChatsQuery = query(collection(db, 'userChats', currentUserUid, 'chats'));
        const userChatsSnapshot = await getDocs(userChatsQuery);
        const contactUids = userChatsSnapshot.docs
          .filter((doc) => doc.id !== 'trigger' && !doc.data().isDeleted)
          .map((doc) => doc.id);

        const incomingQuery = query(
          collectionGroup(db, 'messages'),
          where('receiver', '==', currentUserUid),
          where('status', 'in', ['sent', 'delivered']),
          orderBy('timestamp', 'desc'),
          limit(50)
        );

        incomingUnsubscriber = onSnapshot(incomingQuery, async (snap) => {
          const visible = snap.docs.filter(
            (d) => !(d.data().deletedBy || []).includes(currentUserUid)
          );

          const senders = {};
          visible.forEach((d) => {
            const senderUid = d.data().sender;
            if (!contactUids.includes(senderUid) && senderUid !== currentUserUid) {
              if (!senders[senderUid]) {
                senders[senderUid] = { uid: senderUid, count: 0, lastTimestamp: d.data().timestamp };
              }
              senders[senderUid].count++;
            }
          });

          const senderUids = Object.keys(senders);
          if (senderUids.length === 0) {
            setNotifications([]);
            setNotificationCount(0);
            return;
          }

          const userPromises = senderUids.map(async (uid) => {
            const userDocRef = doc(db, 'user_directory', uid);
            const userSnap = await getDoc(userDocRef);
            if (userSnap.exists()) {
              const data = userSnap.data();
              return {
                uid,
                name: data.name || 'Unknown User',
                email: data.email || 'No email',
                photoURL: data.photoURL || 'https://cdn-icons-png.flaticon.com/512/847/847969.png',
                count: senders[uid].count,
              };
            }
            return null;
          });

          const notifUsers = (await Promise.all(userPromises)).filter(Boolean);
          setNotifications(notifUsers);
          setNotificationCount(notifUsers.reduce((sum, n) => sum + n.count, 0));
        });
      } catch (error) {
        console.error('ChatList.jsx: Error fetching incoming notifications:', error);
        setNotifications([]);
        setNotificationCount(0);
      }
    };

    fetchIncomingNotifications();

    return () => {
      if (incomingUnsubscriber) incomingUnsubscriber();
    };
  }, [currentUserUid]);

  // Add user to chatlist from notifications
  const addUserToChatList = async (user) => {
    if (!currentUserUid || !user.uid) {
      showToast('Cannot add user: invalid data', 'error');
      return;
    }

    const existingChatRef = doc(db, 'userChats', currentUserUid, 'chats', user.uid);
    const existingSnap = await getDoc(existingChatRef);
    if (existingSnap.exists()) {
      showToast('User already in chatlist', 'info');
      setNotifications(prev => {
        const updated = prev.filter(n => n.uid !== user.uid);
        // Close modal if no more notifications
        if (updated.length === 0) setShowNotificationModal(false);
        return updated;
      });
      setNotificationCount(prev => prev - user.count);
      return;
    }

    const chatId = getChatId(currentUserUid, user.uid);
    if (!chatId) {
      console.error('addUserToChatList: Invalid chatId', { currentUserUid, userUid: user.uid });
      showToast('Invalid chat ID', 'error');
      return;
    }

    try {
      await setDoc(existingChatRef, {
        contactUid: user.uid,
        addedAt: serverTimestamp(),
        isPinned: false,
        isArchived: false,
        isMuted: false,
        isLocked: false,
        isDeleted: false,
      });

      setNotifications(prev => {
        const updated = prev.filter(n => n.uid !== user.uid);
        // Close modal if no more notifications
        if (updated.length === 0) setShowNotificationModal(false);
        return updated;
      });
      setNotificationCount(prev => prev - user.count);
      showToast(`Added ${user.name} to chatlist`, 'success');
    } catch (error) {
      console.error('ChatList.jsx: Error adding user to chatlist:', error);
      showToast('Failed to add user', 'error');
    }
  };

  // Mark messages as seen from notifications
  const markAsSeen = async (user) => {
    if (!currentUserUid || !user.uid) {
      showToast('Invalid user data', 'error');
      return;
    }

    const chatId = getChatId(currentUserUid, user.uid);
    if (!chatId) {
      showToast('Invalid chat ID', 'error');
      return;
    }

    try {
      const messagesQuery = query(
        collection(db, 'chats', chatId, 'messages'),
        where('sender', '==', user.uid),
        where('receiver', '==', currentUserUid),
        where('status', 'in', ['sent', 'delivered'])
      );

      const messagesSnapshot = await getDocs(messagesQuery);
      const batch = writeBatch(db);

      messagesSnapshot.docs.forEach((doc) => {
        const deletedBy = doc.data().deletedBy || [];
        if (!deletedBy.includes(currentUserUid)) {
          batch.update(doc.ref, {
            deletedBy: [...deletedBy, currentUserUid]
          });
        }
      });

      await batch.commit();
      
      setNotifications(prev => {
        const updated = prev.filter(n => n.uid !== user.uid);
        // Close modal if no more notifications
        if (updated.length === 0) setShowNotificationModal(false);
        return updated;
      });
      setNotificationCount(prev => prev - user.count);
      showToast(`Marked ${user.name} as seen`, 'info');
    } catch (error) {
      console.error('ChatList.jsx: Error marking messages as seen:', error);
      showToast('Failed to mark as seen', 'error');
    }
  };
  // Filtered chats (archived/search)
  const filteredChats = useMemo(() => {
    let filtered = showLockedChats
      ? sortedChats.filter(chat => chat.isLocked)
      : sortedChats.filter(chat => !chat.isLocked);

    // Filter by archived status
    if (showArchived) {
      filtered = filtered.filter(chat => chat.isArchived);
    } else {
      filtered = filtered.filter(chat => !chat.isArchived);
    }

    // Filter by search query
    if (searchQuery && searchQuery.trim()) {
      const lowerQuery = searchQuery.trim().toLowerCase();
      filtered = filtered.filter(chat =>
        chat.name?.toLowerCase().includes(lowerQuery) ||
        chat.lastMessage?.toLowerCase().includes(lowerQuery)
      );
    }

    return filtered;
  }, [sortedChats, showArchived, searchQuery, showLockedChats]);

  // Dynamic search placeholder per active context
  const searchPlaceholder = useMemo(() => {
    if (activeTab === 'folders') {
      if (activeFolderName && activeFolderName.trim()) {
        return `Search ${activeFolderName} ...`;
      }
      return 'Search folders ...';
    }
    if (showArchived) return 'Search archived ...';
    return 'Search chats...';
  }, [activeTab, showArchived, activeFolderName]);

  // Handle chat options
  const handleOptionsClick = (chatId) => {
    setShowChatOptions(showChatOptions === chatId ? null : chatId);
  };

  const closeChatOptions = () => setShowChatOptions(null);

  // Handle long press for selection mode
  const handleLongPress = (chatId) => {
    setIsSelectionMode(true);
    setSelectedUserIds([chatId]);
  };

  // Handle chat selection
  const handleSelect = (chatId) => {
    setSelectedUserIds(prev =>
      prev.includes(chatId)
        ? prev.filter(id => id !== chatId)
        : [...prev, chatId]
    );
  };

  const handleChatItemClick = (chat) => {
    if (isSelectionMode) return;
    onChatClick(chat);
  };

  // Cancel selection mode
  const cancelSelection = () => {
    setIsSelectionMode(false);
    setSelectedUserIds([]);
  };

  const view = {
    isSelectionMode, selectedUserIds, onAddToFolders, onArchive, onDelete,
    setIsSelectionMode, setSelectedUserIds, setShowBatchDeleteConfirm, cancelSelection,
    notificationCount, setShowNotificationModal, searchInputRef, searchPlaceholder,
    searchQuery, setSearchQuery, showArchived, setShowArchived,
    onShowAll, activeTab, hasFolders, onShowFolders, activeFolderName, hasArchivedChats, isOnline,
    isLoading, filteredChats, handleChatItemClick, onAvatarClick, handleOptionsClick, closeChatOptions, showChatOptions,
    onUnarchive, onToggleMute, onTogglePin, onToggleLock, showLockedChats, setShowLockedChats, hasLockedChats: sortedChats.some(chat => chat.isLocked), db, doc, updateDoc,
    serverTimestamp, currentUserUid, handleLongPress, handleSelect, selectedChat,
    showBatchDeleteConfirm, showNotificationModal, notifications, addUserToChatList, markAsSeen,
    onProfileClick, user,
  };
  return <ChatListView view={view} />;
};

ChatList.propTypes = {
  chats: PropTypes.array,
  currentUser: PropTypes.object,
  searchQuery: PropTypes.string,
  setSearchQuery: PropTypes.func,
  showArchived: PropTypes.bool,
  setShowArchived: PropTypes.func,
  onChatClick: PropTypes.func,
  onAvatarClick: PropTypes.func,
  onArchive: PropTypes.func,
  onUnarchive: PropTypes.func,
  onToggleMute: PropTypes.func,
  onTogglePin: PropTypes.func,
  onToggleLock: PropTypes.func,
  onDelete: PropTypes.func,
  selectedChat: PropTypes.object,
  typingUsers: PropTypes.object,
  onlineUsers: PropTypes.instanceOf(Set),
  isLoading: PropTypes.bool,
  onShowFolders: PropTypes.func,
  hasFolders: PropTypes.bool,
  hasArchivedChats: PropTypes.bool,
  activeFolderName: PropTypes.string,
  onAddToFolders: PropTypes.func,
  onProfileClick: PropTypes.func,
  user: PropTypes.object,
  isMobileView: PropTypes.bool,
};
