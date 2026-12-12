import { useEffect, useState } from "react";
import {
  collection, collectionGroup, query, getDocs, getDoc, onSnapshot, doc, setDoc, deleteDoc,
  writeBatch, serverTimestamp, where, orderBy, limit, updateDoc, arrayUnion, arrayRemove,
} from "@supabase/firestore";
import { auth, db } from "../supabase/index.js";
import { FormatTime } from "../Chat/TimeFormatters";
import { ChatCache } from "../Chat/chatCache";
import useWebSocket from "react-use-websocket";

export const useHomeChatData = ({ user, selectedChat }) => {
  const [initialData] = useState(() => {
    const authUser = auth.currentUser;
    if (!authUser?.uid) {
      return { currentUser: null, chats: [], isLoading: true };
    }

    const currentUser = {
      uid: authUser.uid,
      name: authUser.displayName || user?.name || 'You',
      profilePicture: authUser.photoURL || user?.avatar || 'https://ui-avatars.com/api/?name=You',
      email: authUser.email || user?.email || 'user@example.com',
      phone: authUser.phoneNumber || user?.phone || '',
      status: 'online',
      role: 'user',
    };
    const cachedChats = ChatCache.load(
      ChatCache.KEYS.CHATLIST(authUser.uid),
      Number.MAX_SAFE_INTEGER
    );
    const hasCachedChats = Array.isArray(cachedChats) && cachedChats.length > 0;

    return {
      currentUser,
      chats: hasCachedChats ? cachedChats : [],
      isLoading: !hasCachedChats,
    };
  });
  const [currentUser, setCurrentUser] = useState(initialData.currentUser);
  const yourselfChatId = currentUser?.uid ? "yourself_" + currentUser.uid : "yourself";
  const [chats, setChats] = useState(initialData.chats);
  const [isLoading, setIsLoading] = useState(initialData.isLoading);
  const [contacts, setContacts] = useState([]);
  const [typingUsers, setTypingUsers] = useState({});
  const [onlineUsers, setOnlineUsers] = useState(new Set());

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

  // FIXED: Clear typing when no chat selected (user not typing anymore)
  useEffect(() => {
    if (!selectedChat) {
      // Don't clear typingUsers - we want to see who's typing even when no chat is selected
      // setTypingUsers({});
      // Keep onlineUsers as global
    }
  }, [selectedChat]);

  // FIXED: Handle status updates from Chat (typing/online for list)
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
          name: supabaseUser.displayName || user?.name || 'You',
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
    if (!hasCache && chats.length === 0) setIsLoading(true);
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
            name: isCurrent ? `${data.name || 'Yourself'} (You)` : data.name || 'Unknown',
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

        // Subscribe to disappearing settings per chat (for clock badge on list)
        const disappearingUnsubscribers = chatsData
          .filter((chat) => !chat.isYourself && chat.chatId !== yourselfChatId)
          .map((chat) => {
            const chatDocRef = doc(db, 'chats', chat.chatId);
            return onSnapshot(chatDocRef, (snap) => {
              const d = snap.data() || {};
              const daysRaw = d.disappearingDurationDays;
              const days = Number(daysRaw ?? 0);
              const safeDays = Number.isFinite(days) ? days : 0;
              setChats((prev) => prev.map((c) => (
                c.uid === chat.uid
                  ? { ...c, disappearingDays: safeDays, hasDisappearingActive: safeDays > 0 }
                  : c
              )));
            }, () => {
              // On error, default to off
              setChats((prev) => prev.map((c) => (
                c.uid === chat.uid
                  ? { ...c, hasDisappearingActive: false, disappearingDays: 0 }
                  : c
              )));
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
          disappearingUnsubscribers.forEach((unsub) => unsub());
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

    return () => unsubscribe();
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



  return { currentUser, chats, setChats, isLoading, contacts, typingUsers, onlineUsers, setTypingUsers, setOnlineUsers, yourselfChatId };
};
