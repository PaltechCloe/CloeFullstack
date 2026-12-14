import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';

import { Chat } from '../Chat/Chat';
import { auth, db } from '../supabase/index.js';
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
import { FormatTime, FormatMessageTime } from '../Chat/TimeFormatters';
import { EmptyChatView } from '../Chat/EmptyChatView';
import { FloatingActionButton } from '../Chat/FloatingActionButton';
import { NewChat } from '../Chat/NewChat';
import { GroupCreation } from '../Group/GroupCreation';
import { ChatCache } from '../Chat/chatCache';
import useWebSocket from 'react-use-websocket';
import { FolderCreateModal } from '../Folders/FolderCreateModal';
import { FolderList } from '../Folders/FolderList';
import { FolderDetail } from '../Folders/FolderDetail';
import { AddToFolderModal } from '../Folders/AddToFolderModal';
import { FolderRenameModal } from '../Folders/FolderRenameModal';
import { FiArrowLeft } from 'react-icons/fi';
import { FolderPickerModal } from '../Folders/FolderPickerModal';

import { ChatList } from './ChatListRenderer';

import { useHomeChatFolders } from "./useHomeChatFolders";
import { useHomeChatListActions } from "./useHomeChatListActions";

import { getChatId } from "./chatListUtils";

const ChatListContent = ({ onChatSelect = () => { }, onProfileClick = () => {}, searchQuery = '', isMobileView = false, user }) => {
  const [currentUser, setCurrentUser] = useState(null);
  
  // Compute yourselfChatId based on currentUser to ensure each user has unique self-chat
  const yourselfChatId = currentUser?.uid ? `yourself_${currentUser.uid}` : 'yourself';
  
  const [chats, setChats] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [contacts, setContacts] = useState([]);
  const [selectedChat, setSelectedChat] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery);
  const [typingUsers, setTypingUsers] = useState({});  // FIXED: Real updates from Chat via callback
  const [onlineUsers, setOnlineUsers] = useState(new Set());  // FIXED: Real updates from Chat via callback
  const [showGroupCreation, setShowGroupCreation] = useState(false);
  const [showNewChatPage, setShowNewChatPage] = useState(false);
  const folderState = useHomeChatFolders({ currentUser, chats });
  const {
    activeTab, setActiveTab, folders, setFolders, selectedFolder, setSelectedFolder,
    showFolderCreate, setShowFolderCreate, showAddToFolder, setShowAddToFolder,
    showFolderRename, setShowFolderRename, showFolderDeleteConfirm, setShowFolderDeleteConfirm,
    foldersToDelete, setFoldersToDelete, showFolderPicker, setShowFolderPicker,
    pendingSelectedChatUids, setPendingSelectedChatUids, pendingCreateAndAdd, setPendingCreateAndAdd,
    cameFromFolder, setCameFromFolder, fromFolderId, setFromFolderId, fromFolderSnapshot, setFromFolderSnapshot,
    allFolderMembers, folderChatsMap, handleCreateFolder, createFolder, lockFolders, unlockFolders,
    openFolder, openAddChats, closeAddChats, openFolderPickerForChats, confirmAddToFolders,
    startCreateFolderFromPicker, addChatToFolder, removeChatFromFolder, removeChatsFromFolder,
    deleteCurrentFolder, renameCurrentFolder, openFolderDeleteConfirm, openFolderRename, toggleFolderPin,
  } = folderState;

  const {
    handleChatClick, handleBackToContacts, handleArchive, handleUnarchive, toggleMute, togglePin, toggleLock,
    handleDeleteChat, handleMessageCreated, handleNewChat,
    handleNewContact, handleDeleteContact, handleCreateGroup, handleGroupCreated, handleGroupCreatedAndSubscribe,
  } = useHomeChatListActions({
    currentUser, chats, setChats, selectedChat, setSelectedChat, onChatSelect, yourselfChatId,
    user, onlineUsers, setShowGroupCreation, folderState,
  });
  // Global WebSocket connection for receiving typing/online status updates even when no chat is open
  const { sendJsonMessage: globalSendJsonMessage, lastJsonMessage: globalLastJsonMessage, readyState: globalReadyState } = useWebSocket(
    currentUser?.uid ? `ws://localhost:5000` : null,
    {
      onOpen: () => {
        // console.log(`🔌 Global WS connected for user: ${currentUser.uid}`);
      },
      onClose: () => {}, // console.log(`🔌 Global WS disconnected`)
      shouldReconnect: () => true,
      reconnectAttempts: 10,
      reconnectInterval: 3000,
    }
  );

  // Join all chat rooms when chats are loaded and WebSocket is connected
  useEffect(() => {
    if (!currentUser?.uid || !globalSendJsonMessage || globalReadyState !== 1) return;
    if (chats.length === 0) return;

    // console.log(`🔌 Global WS: Joining ${chats.length} chat rooms for typing/online updates`);

    // Join each chat room to receive typing/online events
    chats.forEach(chat => {
      if (chat.chatId && chat.chatId !== yourselfChatId) {
        // console.log(`🔌 Joining chat room: ${chat.chatId} for user ${chat.uid}`);
        globalSendJsonMessage({
          type: "join",
          chatId: chat.chatId,
          userId: currentUser.uid
        });
      }
    });
  }, [currentUser?.uid, chats, globalSendJsonMessage, globalReadyState]);

  // Handle global WebSocket messages for typing and online status
  useEffect(() => {
    if (!globalLastJsonMessage) return;

    const { type, data } = globalLastJsonMessage;
    // console.log('ChatMe: Global WS message received:', { type, data });

    switch (type) {
      case "typing_start":
        // console.log(`⌨️ ChatMe Global WS: User ${data.userId} started typing`);
        setTypingUsers(prev => {
          const updated = { ...prev, [data.userId]: true };
          // console.log('ChatMe: Updated typingUsers (typing_start):', updated);
          return updated;
        });
        break;
      case "typing_stop":
        // console.log(`⏹️ ChatMe Global WS: User ${data.userId} stopped typing`);
        setTypingUsers(prev => {
          const updated = { ...prev };
          delete updated[data.userId];
          // console.log('ChatMe: Updated typingUsers (typing_stop):', updated);
          return updated;
        });
        break;
      case "user_online":
        // console.log(`🟢 ChatMe Global WS: User ${data.userId} is online`);
        setOnlineUsers(prev => new Set([...prev, data.userId]));
        break;
      case "user_offline":
        // console.log(`🔴 ChatMe Global WS: User ${data.userId} is offline`);
        setOnlineUsers(prev => {
          const newSet = new Set(prev);
          newSet.delete(data.userId);
          return newSet;
        });
        break;
      case "users_online":
        // console.log(`👥 ChatMe Global WS: ${data.length} users online`);
        setOnlineUsers(prev => new Set([...prev, ...data]));
        break;
      case 'new_message':
        try {
          // Normalize identifiers
          const senderId = data.sender || data.senderId || data.userId || null;
          const chatId = data.chatId || (senderId ? [currentUser?.uid, senderId].sort().join('_') : null);
          const text = data.text || data.message || '';
          const timestamp = data.timestamp ? new Date(data.timestamp) : new Date();

          setChats((prevChats) => {
            // If no chats yet, just return prev
            if (!Array.isArray(prevChats) || prevChats.length === 0) return prevChats;

            let found = false;
            const updated = prevChats.map((c) => {
              // Match by chat.chatId or uid
              const matches = (c.chatId && chatId && c.chatId === chatId) || (c.uid && senderId && String(c.uid) === String(senderId)) || (c.id && senderId && String(c.id) === String(senderId));
              if (matches) {
                found = true;
                const isSelected = selectedChat && (selectedChat.id === c.id || selectedChat.uid === c.uid || selectedChat.chatId === c.chatId);
                return {
                  ...c,
                  lastMessage: text || c.lastMessage,
                  lastMessageTimestamp: timestamp,
                  lastActivity: timestamp,
                  lastMessageStatus: data.status || 'sent',
                  lastMessageSenderUid: senderId || c.lastMessageSenderUid,
                  unreadCount: isSelected ? 0 : ((c.unreadCount || 0) + 1),
                };
              }
              return c;
            });

            // If chat not found, optionally add a minimal entry at top
            if (!found && senderId) {
              const newChat = {
                id: senderId,
                uid: senderId,
                name: data.senderName || 'New contact',
                profilePicture: data.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(data.senderName || 'User')}`,
                photoURL: data.photoURL || null,
                lastMessage: text || '',
                lastMessageTimestamp: timestamp,
                lastActivity: timestamp,
                lastMessageStatus: data.status || 'sent',
                lastMessageSenderUid: senderId,
                unreadCount: 1,
                isOnline: false,
                chatId: chatId || null,
              };
              updated.unshift(newChat);
            }

            // Sort: pinned first, then non-self before self, then typing, then online, then by lastActivity desc
            updated.sort((a, b) => {
              if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
              // Ensure the user's own chat is deprioritized unless pinned
              if ((a.isYourself || a.isCurrent || false) !== (b.isYourself || b.isCurrent || false)) return (a.isYourself || a.isCurrent) ? 1 : -1;
              if ((a.isTyping || false) !== (b.isTyping || false)) return a.isTyping ? -1 : 1;
              if ((onlineUsers.has(a.uid) || false) !== (onlineUsers.has(b.uid) || false)) return onlineUsers.has(a.uid) ? -1 : 1;
              return new Date(b.lastActivity) - new Date(a.lastActivity);
            });

            return updated;
          });
        } catch (err) {
          console.error('ChatMe: Failed to apply new_message WS update', err);
        }
        break;
      default:
        break;
    }
  }, [globalLastJsonMessage]);

  // Load user's folders
  useEffect(() => {
    if (!currentUser?.uid) {
      setFolders([]);
      setSelectedFolder(null);
      return;
    }
    const foldersCol = collection(db, 'userFolders', currentUser.uid, 'folders');
    const unsub = onSnapshot(foldersCol, (snap) => {
      const f = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setFolders(f);
      if (selectedFolder) {
        const updated = f.find((x) => x.id === selectedFolder.id);
        if (updated) setSelectedFolder(updated);
      }
    });
    return () => unsub();
  }, [currentUser?.uid]);

  // FIXED: Clear typing when no chat selected (user not typing anymore)
  useEffect(() => {
    if (!selectedChat) {
      // Don't clear typingUsers - we want to see who's typing even when no chat is selected
      // setTypingUsers({});
      // Keep onlineUsers as global
    }
  }, [selectedChat]);

  // FIXED: Handle status updates from Chat (typing/online for list)
  const handleStatusUpdate = useCallback((userId, type, isActive) => {
    // console.log('ChatMe: handleStatusUpdate called:', { userId, type, isActive });
    if (type === 'typing') {
      setTypingUsers(prev => {
        const updated = { ...prev };
        if (isActive) {
          updated[userId] = true;
        } else {
          delete updated[userId]; // Remove when stopped typing
        }
        // console.log('ChatMe: Updated typingUsers:', updated);
        return updated;
      });
    } else if (type === 'online') {
      setOnlineUsers(prev => {
        const newSet = new Set(prev);
        if (isActive) {
          newSet.add(userId);
        } else {
          newSet.delete(userId);
        }
        // console.log('ChatMe: Updated onlineUsers:', Array.from(newSet));
        return newSet;
      });
    }
  }, []);

  // Auth state listener
  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((supabaseUser) => {
      if (supabaseUser) {
        // console.log('ChatMe: Auth state changed, user:', {
        //   uid: supabaseUser.uid,
        //   isUidLowercase: supabaseUser.uid === supabaseUser.uid.toLowerCase(),
        // });
        setCurrentUser({
          uid: supabaseUser.uid,
          name: supabaseUser.username || supabaseUser.displayName || user?.username || user?.name || 'You',
          profilePicture: supabaseUser.photoURL || user?.avatar || 'https://ui-avatars.com/api/?name=You',
          email: supabaseUser.email || user?.email || 'user@example.com',
          phone: supabaseUser.phoneNumber || user?.phone || '',
          status: 'online',
          role: 'user',
        });
      } else {
        // console.log('ChatMe: No authenticated user');

        // Clear cache on logout
        if (currentUser?.uid) {
          ChatCache.clearUserCache(currentUser.uid);
          // console.log('🗑️ Cleared cache for logged out user');
        }

        setCurrentUser(null);
        setChats([]);
        setContacts([]);
      }
    });
    return () => unsubscribe();
  }, [user]);

  // Fetch and listen to user chats
  useEffect(() => {
    if (!currentUser?.uid) {
      setChats([]);
      setIsLoading(false);
      return;
    }

    // 1. Load from cache immediately for instant UI
    const cacheKey = ChatCache.KEYS.CHATLIST(currentUser.uid);
    const cachedChats = ChatCache.load(cacheKey, ChatCache.MAX_AGE.CHATLIST);

    const hasCache = Array.isArray(cachedChats) && cachedChats.length > 0;
    if (hasCache) {
      // console.log('📦 Loaded', cachedChats.length, 'chats from cache');
      setChats(cachedChats);
      setIsLoading(false);
    }

    // 2. Fetch from Supabase in background
    if (!hasCache) setIsLoading(true);
    let userDirectoryUnsubscriber = null;
    const userChatsQuery = query(collection(db, 'userChats', currentUser.uid, 'chats'));
    const unsubscribe = onSnapshot(userChatsQuery, async (snapshot) => {
      try {
        // AUTO-CREATE SELF-CHAT: Ensure current user has a self-chat document in Firestore
        const allDocIds = snapshot.docs.map(doc => doc.id);
        if (!allDocIds.includes(currentUser.uid)) {
          // console.log('ChatMe: Creating self-chat document at /userChats/' + currentUser.uid + '/chats/' + currentUser.uid);
          try {
            await setDoc(doc(db, 'userChats', currentUser.uid, 'chats', currentUser.uid), {
              contactUid: currentUser.uid,
              addedAt: serverTimestamp(),
              isPinned: false,
              isArchived: false,
              isMuted: false,
              isLocked: false,
              isDeleted: false,
            });
            // console.log('ChatMe: Self-chat document created successfully');
          } catch (error) {
            console.error('ChatMe: Error creating self-chat document:', error);
          }
        }

        // Build unique contact IDs, excluding self to avoid duplicate "You" entries
        const contactUids = Array.from(new Set(
          snapshot.docs
            .filter((doc) => doc.id !== 'trigger' && !doc.data().isDeleted)
            .map((doc) => doc.id)
        ))
          .filter((id) => id !== currentUser.uid);
        // console.log('ChatMe: Contact UIDs from userChats:', contactUids);

        // Optimize: Batch fetch user profiles and latest messages in parallel to
        // reduce round-trips and speed up initial chatlist rendering.
        const chatsMap = new Map();

        // Build a map of chat meta (chatData) for quick lookup
        const chatMetaByUid = new Map();
        snapshot.docs.forEach((doc) => {
          if (doc.id === 'trigger' || doc.data().isDeleted) return;
          chatMetaByUid.set(doc.id, doc.data());
        });

        // 1) Batch fetch user documents using `in` queries (chunked to 10 per query)
        const userDocsMap = new Map();
        const chunkSize = 10; // Firestore 'in' supports up to 10 values
        for (let i = 0; i < contactUids.length; i += chunkSize) {
          const chunk = contactUids.slice(i, i + chunkSize);
          const q = query(collection(db, 'user_directory'), where('uid', 'in', chunk));
          const snapUsers = await getDocs(q);
          snapUsers.docs.forEach((d) => {
            const data = d.data();
            userDocsMap.set(data.uid || d.id, data);
          });
        }

        // 2) Prepare list of chats to fetch latest message for (including self-chat now)
        const chatsToFetch = contactUids
          .map((uid) => {
            const isCurrent = uid === currentUser.uid;
            const chatId = isCurrent ? yourselfChatId : [currentUser.uid, uid].sort().join('_');
            return { uid, isCurrent, chatId };
          });

        // Helper to fetch latest message for a batch of chats (limit concurrency)
        const fetchLatestMessagesInBatches = async (items, batchSize = 10) => {
          const results = new Map();
          for (let i = 0; i < items.length; i += batchSize) {
            const batch = items.slice(i, i + batchSize);
            const promises = batch.map(async (item) => {
              const messagesQuery = query(
                collection(db, 'chats', item.chatId, 'messages'),
                orderBy('timestamp', 'desc'),
                limit(1)
              );
              try {
                const messagesSnap = await getDocs(messagesQuery);
                const visibleDocs = messagesSnap.docs.filter(
                  (doc) => !(doc.data().deletedBy || []).includes(currentUser.uid)
                );
                if (visibleDocs.length > 0) {
                  return { uid: item.uid, message: visibleDocs[0].data() };
                }
                return { uid: item.uid, message: null };
              } catch (e) {
                console.error('ChatMe: Error fetching latest message for', item.uid, e);
                return { uid: item.uid, message: null };
              }
            });
            const settled = await Promise.all(promises);
            settled.forEach((r) => {
              results.set(r.uid, r.message);
            });
          }
          return results;
        };

        const latestMessagesMap = await fetchLatestMessagesInBatches(chatsToFetch, 12);

        // 3) Build chat entries using fetched user docs and latest messages
        contactUids.forEach((contactUid) => {
          const data = userDocsMap.get(contactUid) || {};
          const chatData = chatMetaByUid.get(contactUid) || {};
          const isCurrent = contactUid === currentUser.uid;
          const chatId = isCurrent ? yourselfChatId : [currentUser.uid, contactUid].sort().join('_');

          const lastMsg = latestMessagesMap.get(contactUid);
          const chatInfo = {
            id: contactUid,
            uid: contactUid,
            name: isCurrent
              ? `${data.username || data.name || 'Yourself'} (You)`
              : data.username || data.name || data.displayName || 'Unknown',
            profilePicture: data.photoURL || 'https://ui-avatars.com/api/?name=Unknown',
            photoURL: data.photoURL || 'https://ui-avatars.com/api/?name=Unknown',
            email: data.email || 'No email',
            lastMessage: lastMsg ? (lastMsg.text || (lastMsg.file ? 'File' : 'Media')) : (chatData.isLocked ? ' Locked Chat' : 'Say Hello'),
            time: FormatTime(chatData.addedAt?.toDate?.() || new Date()),
            lastMessageTimestamp: lastMsg ? (lastMsg.timestamp?.toDate?.() || new Date()) : (chatData.addedAt?.toDate?.() || new Date()),
            lastMessageStatus: lastMsg ? (lastMsg.status || 'sent') : 'sent',
            lastMessageSenderUid: lastMsg ? (lastMsg.sender || null) : null,
            unreadCount: 0,
            isOnline: onlineUsers.has(contactUid) || data.isOnline || false,
            lastSeen: data.lastLogin?.toDate?.() || new Date(),
            isMuted: chatData.isMuted || false,
            isPinned: chatData.isPinned || false,
            isArchived: chatData.isArchived || false,
            isLocked: chatData.isLocked || false,
            lastActivity: lastMsg ? (lastMsg.timestamp?.toDate?.() || new Date()) : (chatData.addedAt?.toDate?.() || new Date()),
            messages: [],
            isYourself: isCurrent,
            isCurrent,
            currentUserUid: currentUser.uid,
            chatId,
          };

          if (!chatsMap.has(contactUid)) {
            chatsMap.set(contactUid, chatInfo);
          }
        });

        // Add self-chat if not present
        if (!chatsMap.has(yourselfChatId)) {
          chatsMap.set(yourselfChatId, {
            id: yourselfChatId,
            uid: currentUser.uid,
            name: `${currentUser.name} (You)`,
            profilePicture: currentUser.profilePicture,
            photoURL: currentUser.profilePicture,
            email: currentUser.email,
            lastMessage: 'Say Hello',
            time: FormatTime(new Date()),
            lastMessageTimestamp: new Date(),
            lastMessageStatus: 'read',
            lastMessageSenderUid: currentUser.uid,
            unreadCount: 0,
            isOnline: true,
            lastSeen: new Date(),
            isMuted: false,
            isPinned: false,
            isArchived: false,
            isLocked: false,
            lastActivity: new Date(),
            messages: [],
            isYourself: true,
            isCurrent: true,
            currentUserUid: currentUser.uid,
            chatId: yourselfChatId,
          });
        }

        // 3. Update state and cache
        const chatsData = Array.from(chatsMap.values());
        setChats(chatsData);
        ChatCache.save(cacheKey, chatsData, ChatCache.MAX_AGE.CHATLIST);
        // console.log('💾 Saved', chatsData.length, 'chats to cache');
        setIsLoading(false);

        if (userDirectoryUnsubscriber) userDirectoryUnsubscriber();
        const directoryUids = [...contactUids, currentUser.uid];
        if (directoryUids.length) {
          const userDirectoryQuery = query(
            collection(db, 'user_directory'),
            where('uid', 'in', directoryUids)
          );
          userDirectoryUnsubscriber = onSnapshot(userDirectoryQuery, (profileSnapshot) => {
            const profilesByUid = new Map(
              profileSnapshot.docs.map((profileDoc) => {
                const profile = profileDoc.data();
                return [profile.uid || profileDoc.id, profile];
              })
            );
            setChats((previousChats) => {
              const updatedChats = previousChats.map((chat) => {
                const profile = profilesByUid.get(chat.uid);
                if (!profile) return chat;
                const photoURL = profile.photoURL || 'https://ui-avatars.com/api/?name=Unknown';
                const username = profile.username || profile.name || profile.displayName;
                const name = chat.uid === currentUser.uid
                  ? `${username || currentUser.name || 'Yourself'} (You)`
                  : username || chat.name;
                return { ...chat, name, photoURL, profilePicture: photoURL };
              });
              ChatCache.save(cacheKey, updatedChats, ChatCache.MAX_AGE.CHATLIST);
              return updatedChats;
            });
          });
        }

        // Set up message listeners for each chat (including self-chat)
        const messageUnsubscribers = chatsData
          .map((chat) => {
            const messagesQuery = query(
              collection(db, 'chats', chat.chatId, 'messages'),
              orderBy('timestamp', 'desc'),
              limit(1)
            );
            return onSnapshot(messagesQuery, (snap) => {
              const visibleDocs = snap.docs.filter(
                (doc) => !(doc.data().deletedBy || []).includes(currentUser.uid)
              );
              let lastMessage = chat.isLocked ? ' Locked Chat' : 'Say Hello';
              let lastMessageTimestamp = chat.lastActivity || new Date();
              let lastMessageStatus = 'sent';
              let lastMessageSenderUid = null;

              if (visibleDocs.length > 0 && !chat.isLocked) {
                const messageData = visibleDocs[0].data();
                lastMessage = messageData.text || (messageData.file ? 'File' : 'Media');
                lastMessageTimestamp = messageData.timestamp?.toDate?.() || new Date();
                lastMessageStatus = messageData.status || 'sent';
                lastMessageSenderUid = messageData.sender || null;
                // console.log('ChatMe: Message snapshot for', chat.uid, {
                //   lastMessage,
                //   lastMessageStatus,
                //   lastMessageSenderUid,
                //   timestamp: lastMessageTimestamp.toISOString(),
                // });
              }

              setChats((prevChats) => {
                const updatedChats = prevChats.map((c) =>
                  c.uid === chat.uid
                    ? {
                      ...c,
                      lastMessage,
                      lastMessageTimestamp,
                      lastMessageStatus,
                      lastMessageSenderUid,
                      lastActivity: lastMessageTimestamp,
                    }
                    : c
                ).sort((a, b) => {
                  if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
                  // Deprioritize the user's own chat unless pinned
                  if ((a.isYourself || a.isCurrent || false) !== (b.isYourself || b.isCurrent || false)) return (a.isYourself || a.isCurrent) ? 1 : -1;
                  if (typingUsers[a.uid] !== typingUsers[b.uid]) return typingUsers[a.uid] ? -1 : 1;
                  if (onlineUsers.has(a.uid) !== onlineUsers.has(b.uid)) return onlineUsers.has(a.uid) ? -1 : 1;
                  return new Date(b.lastActivity) - new Date(a.lastActivity);
                });

                // Update cache when messages change
                ChatCache.save(cacheKey, updatedChats, ChatCache.MAX_AGE.CHATLIST);

                return updatedChats;
              });
            }, (error) => {
              console.error('ChatMe: Error in messages snapshot for', chat.uid, error);
            });
          });

        // Set up unread message listeners
        const unreadUnsubscribers = chatsData
          .filter((chat) => !chat.isYourself && chat.chatId !== yourselfChatId)
          .map((chat) => {
            const unreadQuery = query(
              collection(db, 'chats', chat.chatId, 'messages'),
              where('receiver', '==', currentUser.uid),
              where('status', 'in', ['sent', 'delivered'])
            );
            return onSnapshot(unreadQuery, (snap) => {
              const unreadCount = snap.docs.filter(
                (doc) => !(doc.data().deletedBy || []).includes(currentUser.uid)
              ).length;
              setChats((prevChats) =>
                prevChats.map((c) =>
                  c.uid === chat.uid ? { ...c, unreadCount } : c
                )
              );
            }, (error) => {
              console.error('ChatMe: Error in unread snapshot for', chat.uid, error);
            });
          });

        return () => {
          messageUnsubscribers.forEach((unsub) => unsub());
          unreadUnsubscribers.forEach((unsub) => unsub());
        };
      } catch (error) {
        console.error('ChatMe: Error fetching chats:', error);
        setChats([]);
        setIsLoading(false);
      }
    }, (error) => {
      console.error('ChatMe: Error in chats snapshot:', error);
      setChats([]);
      setIsLoading(false);
    });

    return () => {
      unsubscribe();
      if (userDirectoryUnsubscriber) userDirectoryUnsubscriber();
    };
  }, [currentUser?.uid]);

  // Mark messages as read when chat is opened
  useEffect(() => {
    if (!selectedChat || selectedChat.isYourself || !currentUser?.uid) return;

    const markMessagesAsRead = async () => {
      const chatId = selectedChat.chatId;
      if (!chatId) return;

      try {
        const messagesQuery = query(
          collection(db, 'chats', chatId, 'messages'),
          where('receiver', '==', currentUser.uid),
          where('status', 'in', ['sent', 'delivered'])
        );
        const messagesSnap = await getDocs(messagesQuery);
        const batch = writeBatch(db);

        messagesSnap.docs.forEach((doc) => {
          if (!(doc.data().deletedBy || []).includes(currentUser.uid)) {
            batch.update(doc.ref, { status: 'read' });
          }
        });

        await batch.commit();
        // console.log('ChatMe: Marked messages as read for', selectedChat.uid);
        setChats((prevChats) =>
          prevChats.map((c) =>
            c.uid === selectedChat.uid ? { ...c, unreadCount: 0 } : c
          )
        );
      } catch (error) {
        console.error('ChatMe: Error marking messages as read:', error);
      }
    };

    markMessagesAsRead();
  }, [selectedChat, currentUser?.uid]);

  useEffect(() => {
    setLocalSearchQuery(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && selectedChat && !isMobileView) {
        setSelectedChat(null);
        onChatSelect(null);
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [selectedChat, isMobileView, onChatSelect]);

  return (
      <div className={`chatme-main-container ${isMobileView ? 'mobile-view' : 'desktop-view'}`}>
        {!isMobileView || !selectedChat ? (
          <div className="chatme-chat-list">
            {activeTab === 'all' ? (
              <ChatList
                chats={chats.filter((c) => !allFolderMembers.has(c.uid))}
                searchQuery={localSearchQuery}
                setSearchQuery={setLocalSearchQuery}
                showArchived={showArchived}
                setShowArchived={setShowArchived}
                onChatClick={handleChatClick}
                onAvatarClick={() => {}}
                onArchive={handleArchive}
                onUnarchive={handleUnarchive}
                onToggleMute={toggleMute}
                onTogglePin={togglePin}
                onToggleLock={toggleLock}
                onDelete={handleDeleteChat}
                selectedChat={selectedChat}
                typingUsers={typingUsers}
                onlineUsers={onlineUsers}
                currentUser={currentUser}
                isLoading={isLoading}
                onShowFolders={() => setActiveTab('folders')}
                hasFolders={folders.length > 0}
                hasArchivedChats={chats.some(c => c.isArchived)}
                onShowAll={() => setActiveTab('all')}
                activeTab={activeTab}
                onAddToFolders={openFolderPickerForChats}
                onProfileClick={onProfileClick}
                user={user}
              />
            ) : (selectedFolder || fromFolderId) ? (
              <>
                <div className="chatme-header">
                  <div className="chatme-header-top" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="chatme-all-btn"
                      onClick={() => { setSelectedFolder(null); setFromFolderId(null); }}
                      title="Back"
                      style={{ padding: '8px 12px', display: 'flex', alignItems: 'center' }}
                    >
                      <FiArrowLeft />
                    </button>
                    <h2 style={{ margin: 0, flexShrink: 0 }}>
                      {(selectedFolder?.name) || (folders.find(f => f.id === fromFolderId)?.name) || ''}
                    </h2>
                    <input
                      type="text"
                      placeholder={`Search ${(selectedFolder?.name) || (folders.find(f => f.id === fromFolderId)?.name) || 'folder'} ...`}
                      value={localSearchQuery}
                      onChange={(e) => setLocalSearchQuery(e.target.value)}
                      className="chatme-search-input"
                      style={{ flex: 1, minWidth: 150 }}
                    />
                  </div>
                </div>
                <FolderDetail
                  folder={selectedFolder || folders.find(f => f.id === fromFolderId)}
                  chatsMap={folderChatsMap}
                  onChatClick={handleChatClick}
                  onAddChats={openAddChats}
                  onRemoveMembers={removeChatsFromFolder}
                  typingUsers={typingUsers}
                  onlineUsers={onlineUsers}
                  searchQuery={localSearchQuery}
                />
                <button
                  className="chatme-fab -fab"
                  onClick={openAddChats}
                  title="Add chats to folder"
                >
                  +
                </button>
              </>
            ) : (
              <>
                <div className="chatme-header">
                  <div className="chatme-header-top">
                    <h2 className="cloe-brand-name">Cloe</h2>
                    <input
                      type="text"
                      placeholder="Search folders ..."
                      value={localSearchQuery}
                      onChange={(e) => setLocalSearchQuery(e.target.value)}
                      className="chatme-search-input"
                    />
                  </div>
                  <div className="chatme-header-buttons">
                    <button
                      className="chatme-all-btn"
                      onClick={() => { setShowArchived(false); setActiveTab('all'); }}
                      style={{
                        borderBottom: (activeTab === 'all' && !showArchived) ? '2px solid var(--accent, #00a884)' : '2px solid transparent',
                        fontWeight: (activeTab === 'all' && !showArchived) ? 600 : 500,
                        color: (activeTab === 'all' && !showArchived) ? 'var(--accent, #00a884)' : '#ffffff',
                      }}
                    >
                      All
                    </button>
                    <button
                      className="chatme-archive-btn"
                      onClick={() => setActiveTab('folders')}
                      title="Folders"
                      style={{
                        borderBottom: (activeTab === 'folders') ? '2px solid var(--accent, #00a884)' : '2px solid transparent',
                        fontWeight: (activeTab === 'folders') ? 600 : 500,
                        color: (activeTab === 'folders') ? 'var(--accent, #00a884)' : '#ffffff',
                      }}
                    >
                      Folders
                    </button>
                    {chats.some(c => c.isArchived) && (
                      <button
                        className="chatme-archive-btn"
                        onClick={() => { setShowArchived(!showArchived); setActiveTab('all'); }}
                        style={{
                          borderBottom: (showArchived && activeTab === 'all') ? '2px solid var(--accent, #00a884)' : '2px solid transparent',
                          fontWeight: (showArchived && activeTab === 'all') ? 600 : 500,
                          color: (showArchived && activeTab === 'all') ? 'var(--accent, #00a884)' : '#ffffff',
                        }}
                      >
                        Archived
                      </button>
                    )}
                  </div>
                </div>
                <FolderList
                  folders={folders}
                  onOpen={openFolder}
                  onRename={openFolderRename}
                  onDelete={openFolderDeleteConfirm}
                  chatsMap={folderChatsMap}
                  searchQuery={localSearchQuery}
                  onTogglePinFolder={toggleFolderPin}
                  onLockFolders={(arr) => lockFolders(arr)}
                  onUnlockFolders={(arr) => unlockFolders(arr)}
                />
              </>
            )}
          </div>
        ) : null}

        {(!isMobileView || selectedChat) && (
          <div className={`chatme-chat-window ${isMobileView ? 'full-width' : 'side-by-side'}`}>
            {selectedChat ? (
              <Chat
                initialMessages={selectedChat.messages}
                currentUser={currentUser}
                contact={{
                  id: selectedChat.isYourself ? currentUser?.uid : selectedChat.id,
                  name: selectedChat.name,
                  avatar: selectedChat.profilePicture,
                  status: selectedChat.isOnline && !selectedChat.isYourself ? 'online' : 'offline',
                  lastSeen: selectedChat.lastSeen,
                }}
                onMessageCreated={(msg) => handleMessageCreated(msg, selectedChat.id)}
                isMobileView={isMobileView}
                onBackClick={handleBackToContacts}
                onStatusUpdate={handleStatusUpdate}  // NEW: Pass callback to update list
              />
            ) : (
              <EmptyChatView />
            )}
          </div>
        )}

        {(!selectedChat || !isMobileView) && currentUser && !selectedFolder && (
          <FloatingActionButton
            className="chatme-fab-container"
            contacts={contacts}
            onNewChat={handleNewChat}
            onOpenNewChat={() => setShowNewChatPage(true)}
            onNewContact={handleNewContact}
            onDeleteContact={handleDeleteContact}
            onCreateGroup={handleCreateGroup}
            onCreateFolder={handleCreateFolder}
            isChatSelected={!!selectedChat}
            currentUser={currentUser}
          />
        )}
        <NewChat
          isOpen={showNewChatPage}
          onClose={() => setShowNewChatPage(false)}
          currentUser={currentUser}
          onNewChat={handleNewChat}
        />
        {showGroupCreation && (
          <GroupCreation
            onClose={() => setShowGroupCreation(false)}
            onGroupCreated={handleGroupCreatedAndSubscribe}
          />
        )}
        <FolderPickerModal
          show={showFolderPicker}
          folders={folders}
          onClose={() => { setShowFolderPicker(false); setPendingSelectedChatUids([]); }}
          onConfirm={confirmAddToFolders}
          onCreateNew={startCreateFolderFromPicker}
        />
        <FolderCreateModal
          show={showFolderCreate}
          onClose={() => setShowFolderCreate(false)}
          onCreate={createFolder}
        />
        <AddToFolderModal
          show={showAddToFolder}
          onClose={closeAddChats}
          chats={chats.filter((c) => !c.isArchived && (!selectedFolder || !(selectedFolder.members || []).includes(c.uid)))}
          excludedUids={(selectedFolder?.members) || []}
          onAdd={addChatToFolder}
          folderName={selectedFolder?.name}
        />
        <FolderRenameModal
          show={showFolderRename}
          onClose={() => setShowFolderRename(false)}
          onRename={renameCurrentFolder}
          initialName={selectedFolder?.name}
        />
        {showFolderDeleteConfirm && (
          <div className="confirm-modal-overlay" onClick={() => setShowFolderDeleteConfirm(false)}>
            <div className="confirm-modal" onClick={(e) => e.stopPropagation()}>
              <p>
                {foldersToDelete.length > 1
                  ? `Delete ${foldersToDelete.length} folders?`
                  : `Delete folder "${foldersToDelete[0]?.name || selectedFolder?.name}"?`}
              </p>
              <div className="confirm-buttons">
                <button onClick={() => setShowFolderDeleteConfirm(false)}>Cancel</button>
                <button className="delete-btn" onClick={deleteCurrentFolder}>Delete</button>
              </div>
            </div>
          </div>
        )}
      </div>
  );
};

export { ChatListContent };

