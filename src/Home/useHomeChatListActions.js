import { useCallback, useEffect } from "react";
import { collection, doc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from "@supabase/firestore";
import { db } from "../supabase/index.js";
import { FormatTime, FormatMessageTime } from "../Chat/TimeFormatters";
import { ChatCache } from "../Chat/chatCache";
import { useSupabaseRealtime } from "../supabase/useSupabaseRealtime.js";
import { subscribeToGroupTopic } from "../supabase/topics.js";

export const useHomeChatListActions = ({
  currentUser, chats, setChats, selectedChat, setSelectedChat, onChatSelect, yourselfChatId,
  user, onlineUsers, setOnlineUsers, setTypingUsers, setShowGroupCreation, folderState,
}) => {
  const { activeTab, folders, selectedFolder, setSelectedFolder, setActiveTab, setCameFromFolder,
    fromFolderId, setFromFolderId, fromFolderSnapshot, setFromFolderSnapshot, cameFromFolder } = folderState;

  const handleStatusUpdate = useCallback((userId, type, isActive) => {
    if (type === 'typing') {
      setTypingUsers(prev => {
        const updated = { ...prev };
        if (isActive) updated[userId] = true;
        else delete updated[userId];
        return updated;
      });
    } else if (type === 'online') {
      setOnlineUsers(prev => {
        const next = new Set(prev);
        if (isActive) next.add(userId);
        else next.delete(userId);
        return next;
      });
    }
  }, []);

  // Auto-open DM intent coming from group message action
  useEffect(() => {
    const tryConsumeIntent = async () => {
      let raw;
      try {
        raw = localStorage.getItem('chat_dm_intent');
      } catch (_) {}
      if (!raw) return;
      let intent;
      try {
        intent = JSON.parse(raw);
      } catch (_) {
        intent = null;
      }
      if (!intent?.contactUid || !currentUser?.uid) return;

      const uid = intent.contactUid;
      // If already selected, just clear intent
      if (selectedChat?.id === uid) {
        return;
      }

      // Find existing chat in list
      const existing = chats.find(c => c.id === uid || c.uid === uid);
      if (existing) {
        setSelectedChat(existing);
        onChatSelect(existing);
        return;
      }

      // Ensure chat exists in Firestore via handleNewChat
      await handleNewChat({ id: uid, name: intent.quote?.senderName || 'User' });

      // Immediately ensure local list includes this chat so desktop pane renders
      const minimal = {
        id: uid,
        uid,
        name: intent.quote?.senderName || 'User',
        profilePicture: '',
        isOnline: false,
        lastMessage: null,
        lastMessageAt: null,
        messages: [],
      };
      setChats((prev) => {
        const exists = prev.some(c => (c.id === uid || c.uid === uid));
        return exists ? prev : [minimal, ...prev];
      });
      setSelectedChat(minimal);
      onChatSelect(minimal);
      try { localStorage.removeItem('chat_dm_intent'); } catch (_) {}
    };

    if (currentUser && Array.isArray(chats)) {
      tryConsumeIntent();
    }
  }, [currentUser, chats, selectedChat, onChatSelect]);


  const handleChatClick = (chat) => {
    const inFolderNow = activeTab === 'folders' && !!selectedFolder && (selectedFolder.members || []).includes(chat.uid);
    console.log('🔵 ChatMe: Chat clicked:', {
      chatName: chat.name,
      activeTab,
      selectedFolderName: selectedFolder?.name,
      inFolderNow,
      settingCameFromFolder: Boolean(inFolderNow)
    });
    setCameFromFolder(Boolean(inFolderNow));
    if (inFolderNow && selectedFolder?.id) {
      setFromFolderId(selectedFolder.id);
      // Keep a copy of the folder object so we can recover even if
      // `folders` hasn't updated or the live snapshot isn't available yet.
      setFromFolderSnapshot(selectedFolder);
      console.log('🔍 ChatMe: Snapshot folder for back navigation:', selectedFolder.id);
    }

    setSelectedChat(chat);
    onChatSelect(chat);
  };

  const handleBackToContacts = () => {
    console.log('🔙 ChatMe: handleBackToContacts FIRED! selectedFolder:', selectedFolder, 'fromFolderId:', fromFolderId, 'activeTab:', activeTab);
    const hasFolderContext = Boolean(cameFromFolder || fromFolderId || fromFolderSnapshot);
    const recoveredFolder = selectedFolder || fromFolderSnapshot || (fromFolderId ? folders.find(f => f.id === fromFolderId) : null);

    if (hasFolderContext && recoveredFolder) {
      // Always set the selectedFolder to the recovered folder so the UI has a concrete object
      // to render from (avoids relying on lookups from `folders` which may lag on mobile).
      setSelectedFolder(recoveredFolder);
      console.log('🔍 ChatMe: Recovered selectedFolder from snapshot (applied):', recoveredFolder.id);
      setActiveTab('folders');
    } else {
      setActiveTab('all');
    }

    // Clear chat AFTER tab/folder is set to avoid small-screen flicker to 'all'
    setSelectedChat(null);
    onChatSelect(null);

    // Clear the temporary snapshot/id AFTER a short delay to avoid racing with the
    // render caused by setSelectedChat(null) in mobile mode. This ensures the
    // folder view can read `selectedFolder` during the immediate render pass.
    setCameFromFolder(false);
    setTimeout(() => {
      setFromFolderId(null);
      setFromFolderSnapshot(null);
    }, 50);

    setTimeout(() => {
      console.log('🔙 Post-back:', { activeTab, hasSelectedFolder: !!selectedFolder });
    }, 0);
  };

  const setChatArchived = (chatId, isArchived) => {
    setChats((prev) => prev.map((chat) => (
      chat.id === chatId || chat.uid === chatId
        ? { ...chat, isArchived }
        : chat
    )));

    if (currentUser?.uid) {
      const cacheKey = ChatCache.KEYS.CHATLIST(currentUser.uid);
      const cachedChats = ChatCache.load(cacheKey, ChatCache.MAX_AGE.CHATLIST);
      const chatsToCache = Array.isArray(cachedChats) ? cachedChats : chats;
      ChatCache.save(cacheKey, chatsToCache.map((chat) => (
        chat.id === chatId || chat.uid === chatId
          ? { ...chat, isArchived }
          : chat
      )), ChatCache.MAX_AGE.CHATLIST);
    }
  };

  const updateChatArchive = async (chatId, isArchived) => {
    if (!currentUser?.uid || !chatId) return;

    const previousIsArchived = Boolean(
      chats.find((chat) => chat.id === chatId || chat.uid === chatId)?.isArchived
    );
    setChatArchived(chatId, isArchived);

    try {
      const chatRef = doc(db, 'userChats', currentUser.uid, 'chats', chatId);
      await updateDoc(chatRef, { isArchived });
      if (isArchived && (selectedChat?.id === chatId || selectedChat?.uid === chatId)) {
        setSelectedChat(null);
        onChatSelect(null);
      }
    } catch (error) {
      setChatArchived(chatId, previousIsArchived);
      console.error(`ChatMe: Error ${isArchived ? 'archiving' : 'unarchiving'} chat:`, error);
    }
  };

  const handleArchive = (chatId) => updateChatArchive(chatId, true);

  const handleUnarchive = (chatId) => updateChatArchive(chatId, false);

  const toggleMute = async (chatId) => {
    try {
      const chatRef = doc(db, 'userChats', currentUser.uid, 'chats', chatId);
      const chat = chats.find((c) => c.id === chatId);
      await setDoc(chatRef, { isMuted: !chat.isMuted }, { merge: true });
    } catch (error) {
      console.error('ChatMe: Error toggling mute:', error);
    }
  };

  const togglePin = async (chatIdOrUid) => {
    try {
      const chat = chats.find((c) => c.id === chatIdOrUid || c.uid === chatIdOrUid);
      if (!chat) {
        console.error('ChatMe: togglePin: chat not found for id/uid:', chatIdOrUid);
        return;
      }
      const docId = chat.id === yourselfChatId ? currentUser.uid : chat.id;
      const chatRef = doc(db, 'userChats', currentUser.uid, 'chats', docId);
      const nextPinned = !Boolean(chat.isPinned);

      // Optimistic update
      setChats((prev) => prev.map((c) => (c.id === chat.id ? { ...c, isPinned: nextPinned } : c)));

      await setDoc(chatRef, { isPinned: nextPinned }, { merge: true });
    } catch (error) {
      console.error('ChatMe: Error toggling pin:', error);
    }
  };

  const toggleLock = async (chatIdOrUid) => {
    const chat = chats.find((item) => item.id === chatIdOrUid || item.uid === chatIdOrUid);
    if (!chat || !currentUser?.uid) return false;

    const nextLocked = !Boolean(chat.isLocked);

    if (nextLocked) {
      setChats((previous) => previous.map((item) => (
        (item.id === chat.id || item.uid === chat.id)
          ? { ...item, isLocked: true }
          : item
      )));

      if (selectedChat?.id === chat.id || selectedChat?.uid === chat.id) {
        setSelectedChat(null);
        onChatSelect(null);
      }
    } else {
      setChats((previous) => previous.map((item) => (
        (item.id === chat.id || item.uid === chat.id)
          ? { ...item, isLocked: false }
          : item
      )));
    }

    try {
      const docId = chat.id === yourselfChatId ? currentUser.uid : chat.id;
      const chatRef = doc(db, 'userChats', currentUser.uid, 'chats', docId);
      await updateDoc(chatRef, { isLocked: nextLocked });
      return true;
    } catch (error) {
      setChats((previous) => previous.map((item) => (
        (item.id === chat.id || item.uid === chat.id)
          ? { ...item, isLocked: Boolean(chat.isLocked) }
          : item
      )));
      console.error('ChatMe: Error toggling chat lock:', error);
      return false;
    }
  };

  const handleDeleteChat = async (chatId) => {
    if (chatId === yourselfChatId) {
      console.log('ChatMe: Cannot delete "Me" chat');
      return;
    }
    try {
      // console.log('ChatMe: Deleting chat:', { chatId, currentUserUid: currentUser.uid });
      const batch = writeBatch(db);
      const chatIdFirestore = [currentUser.uid, chatId].sort().join('_');

      // Mark messages as deleted
      const messagesRef = collection(db, 'chats', chatIdFirestore, 'messages');
      const snapshot = await getDocs(messagesRef);
      if (!snapshot.empty) {
        // console.log('ChatMe: Updating messages with deletedBy', { chatId: chatIdFirestore, messageCount: snapshot.docs.length });
        snapshot.docs.forEach((d) => {
          batch.update(d.ref, {
            deletedBy: [...(d.data().deletedBy || []), currentUser.uid],
          });
        });
      } else {
        // console.log('ChatMe: No messages found for chat', { chatId: chatIdFirestore });
      }

      // Delete the chat document
      const chatDocRef = doc(db, 'userChats', currentUser.uid, 'chats', chatId);
      // console.log('ChatMe: Deleting chat document:', chatDocRef.path);
      batch.delete(chatDocRef);

      // Commit batch
      await batch.commit();
      // console.log('ChatMe: Batch deletion committed successfully');

      // Update local state
      setChats((prevChats) => {
        const updatedChats = prevChats.filter((c) => c.id !== chatId);
        // console.log('ChatMe: Updated local chats state:', updatedChats.map((c) => c.id));
        return updatedChats;
      });

      // Trigger snapshot update
      await setDoc(doc(db, 'userChats', currentUser.uid, 'trigger'), { updated: new Date() });

      if (selectedChat?.id === chatId) {
        setSelectedChat(null);
        onChatSelect(null);
      }
      // console.log('ChatMe: Chat deleted successfully:', chatId);
    } catch (error) {
      console.error('ChatMe: Error deleting chat:', error);
    }
  };

  const handleMessageCreated = async (newMessage, chatId) => {
    const now = new Date();
    const messageWithTime = {
      ...newMessage,
      id: `${chatId}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      timestamp: now,
      time: FormatMessageTime(now),
      status: 'delivered', // Start with delivered (backend will update)
    };

    console.log('ChatMe: Message created - immediate update', {
      chatId,
      text: newMessage.text?.substring(0, 30),
      status: 'delivered',
      sender: currentUser.uid
    });

    setChats((prevChats) => {
      const updated = prevChats.map((chat) => {
        if (chat.id === chatId || chat.uid === chatId) {
          return {
            ...chat,
            lastMessage: newMessage.text || 'Attachment',
            time: FormatTime(now),
            lastMessageTimestamp: now,
            lastMessageStatus: 'delivered',
            lastMessageSenderUid: currentUser.uid,
            messages: [...chat.messages, messageWithTime],
            lastActivity: now,
            isTyping: false, // Clear typing when message sent
          };
        }
        return chat;
      });

      // Instant sort: pinned first, then non-self before self, then typing, then online, then by lastActivity desc
      return updated.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        // Keep your own chat lower in the list unless pinned
        if ((a.isYourself || a.isCurrent || false) !== (b.isYourself || b.isCurrent || false)) return (a.isYourself || a.isCurrent) ? 1 : -1;
        if (a.isTyping !== b.isTyping) return a.isTyping ? -1 : 1;
        if (onlineUsers.has(a.uid) !== onlineUsers.has(b.uid)) return onlineUsers.has(a.uid) ? -1 : 1;
        return new Date(b.lastActivity) - new Date(a.lastActivity);
      });
    });
  };

  const handleNewChat = async (contact) => {
    if (!contact.id || !contact.name) {
      console.error('ChatMe: Invalid contact data:', contact);
      return;
    }
    if (contact.id === yourselfChatId) {
      console.log('ChatMe: Selecting existing "Me" chat');
      handleChatClick(chats.find((c) => c.id === yourselfChatId));
      return;
    }
    const existingChat = chats.find((c) => c.id === contact.id);
    if (existingChat) {
      console.log('ChatMe: Existing chat found, selecting:', existingChat);
      handleChatClick(existingChat);
      return;
    }
    try {
      const chatRef = doc(db, 'userChats', currentUser.uid, 'chats', contact.id);
      await setDoc(chatRef, {
        contactUid: contact.id,
        addedAt: serverTimestamp(),
        isPinned: false,
        isArchived: false,
        isMuted: false,
        isLocked: false,
        isDeleted: false,
      });
      const now = new Date();
      const chatId = [currentUser.uid, contact.id].sort().join('_');
      setChats((previousChats) => {
        if (previousChats.some((chat) => chat.id === contact.id)) return previousChats;
        return [{
          id: contact.id,
          uid: contact.id,
          name: contact.name,
          profilePicture: contact.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(contact.name)}`,
          photoURL: contact.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(contact.name)}`,
          email: contact.email || '',
          lastMessage: 'Say Hello',
          time: FormatTime(now),
          lastMessageTimestamp: now,
          lastMessageStatus: 'sent',
          lastMessageSenderUid: null,
          unreadCount: 0,
          isOnline: contact.isOnline || false,
          isMuted: false,
          isPinned: false,
          isArchived: false,
          isLocked: false,
          lastActivity: now,
          messages: [],
          isYourself: false,
          isCurrent: false,
          currentUserUid: currentUser.uid,
          chatId,
        }, ...previousChats];
      });
      console.log('ChatMe: Added new chat to Firestore:', contact);
    } catch (error) {
      console.error('ChatMe: Error adding new chat:', error);
    }
  };

  const handleNewContact = async (contact) => {
    const normalized = {
      id: contact.id || Date.now().toString(),
      name: contact.name || 'Unknown',
      phone: contact.phone || '',
      email: contact.email || '',
      isManual: contact.isManual || false,
    };
    try {
      const userRef = doc(db, 'users', normalized.id);
      await setDoc(userRef, {
        uid: normalized.id,
        owner_uid: currentUser.uid,
        name: normalized.name,
        phone: normalized.phone,
        email: normalized.email,
        isManual: normalized.isManual,
        photoURL: `https://ui-avatars.com/api/?name=${encodeURIComponent(normalized.name)}`,
        lastLogin: serverTimestamp(),
      }, { merge: true });
      console.log('ChatMe: Added new contact to Firestore:', normalized);
      handleNewChat(normalized);
    } catch (error) {
      console.error('ChatMe: Error adding new contact:', error);
    }
  };

  const handleDeleteContact = async (contactId) => {
    if (contactId === yourselfChatId) {
      console.log('ChatMe: Cannot delete "Me" contact');
      return;
    }
    await handleDeleteChat(contactId);
  };

  const handleCreateGroup = () => {
    console.log('ChatMe: Opening group creation modal');
    setShowGroupCreation(true);
  };

  const handleGroupCreated = (group) => {
    console.log('ChatMe: Group created:', group);
    setShowGroupCreation(false);
    // Optionally navigate to the new group or show success message
    // For now, just close the modal
  };

  // Supabase realtime: subscribe current device to the group's topic when group is created
  const { token: realtimeToken } = useSupabaseRealtime();
  const handleGroupCreatedAndSubscribe = async (group) => {
    try {
      await handleGroupCreated(group);
      if (group?.id && realtimeToken) {
        const res = await subscribeToGroupTopic(group.id, realtimeToken);
        if (!res.ok) console.warn('Supabase realtime topic subscribe failed:', res.error);
      }
    } catch (e) {
      consolewarn('handleGroupCreatedAndSubscribe error', e);
    }
  };

  return { handleChatClick, handleBackToContacts, handleArchive, handleUnarchive, toggleMute, togglePin, toggleLock,
    handleDeleteChat, handleMessageCreated, handleNewChat,
    handleNewContact, handleDeleteContact, handleCreateGroup, handleGroupCreated, handleGroupCreatedAndSubscribe,
    handleStatusUpdate };
};
