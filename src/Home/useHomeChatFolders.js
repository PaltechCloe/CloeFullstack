import React, { useState } from "react";
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from "@supabase/firestore";
import { db } from "../supabase/index.js";

export const useHomeChatFolders = ({ currentUser, chats }) => {
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'folders'
  const [folders, setFolders] = useState([]); // {id,name,members:[]}
  const [selectedFolder, setSelectedFolder] = useState(null);
  const [showFolderCreate, setShowFolderCreate] = useState(false);
  const [showAddToFolder, setShowAddToFolder] = useState(false);
  const [showFolderRename, setShowFolderRename] = useState(false);
  const [showFolderDeleteConfirm, setShowFolderDeleteConfirm] = useState(false);
  const [foldersToDelete, setFoldersToDelete] = useState([]);
  // Bulk add to folder flow
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [pendingSelectedChatUids, setPendingSelectedChatUids] = useState([]);
  const [pendingCreateAndAdd, setPendingCreateAndAdd] = useState(false);
  // Add this state near other states
  // const [navigationContext, setNavigationContext] = useState('main'); // 'main' | 'folder'
  const [cameFromFolder, setCameFromFolder] = useState(false);
  const [fromFolderId, setFromFolderId] = useState(null);
  const [fromFolderSnapshot, setFromFolderSnapshot] = useState(null);
  // ----- Folders: helpers (top-level hooks) -----
  const allFolderMembers = React.useMemo(() => {
    const s = new Set();
    folders.forEach((f) => (f.members || []).forEach((m) => s.add(m)));
    return s;
  }, [folders]);

  const folderChatsMap = React.useMemo(() => {
    const m = new Map();
    chats.forEach((c) => m.set(c.uid, c));
    return m;
  }, [chats]);

  const handleCreateFolder = () => setShowFolderCreate(true);

  const createFolder = async (name) => {
    if (!currentUser?.uid || !name) return;
    try {
      const colRef = collection(db, 'userFolders', currentUser.uid, 'folders');
      const docRef = doc(colRef);
      await setDoc(docRef, {
        name,
        members: [],
        createdAt: serverTimestamp(),
      });
      setShowFolderCreate(false);
      setActiveTab('folders');
      // If coming from bulk create-and-add, append members now
      if (pendingCreateAndAdd && pendingSelectedChatUids.length > 0) {
        try {
          await updateDoc(docRef, { members: arrayUnion(...pendingSelectedChatUids) });
          // also update local state optimistically
          setFolders((prev) => prev.map(f => f.id === docRef.id ? { ...f, members: Array.from(new Set([...(f.members||[]), ...pendingSelectedChatUids])) } : f));
        } catch (e) {
          console.error('ChatMe: add members to new folder error', e);
        }
      }
      setPendingCreateAndAdd(false);
    } catch (e) {
      console.error('ChatMe: createFolder error', e);
    }
  };

  const openFolder = (folder) => {
    setSelectedFolder(folder);
    setActiveTab('folders');
  };

  const openAddChats = () => setShowAddToFolder(true);
  const closeAddChats = () => setShowAddToFolder(false);

  // Open folder picker from ChatList bulk selection
  const openFolderPickerForChats = (chatUids) => {
    setPendingSelectedChatUids(chatUids || []);
    setShowFolderPicker(true);
  };

  // Confirm adding selected chats to selected folders (max 3)
  const confirmAddToFolders = async (folderIds) => {
    try {
      const ids = Array.isArray(folderIds) ? folderIds.slice(0, 3) : [];
      if (!currentUser?.uid || ids.length === 0 || pendingSelectedChatUids.length === 0) return;
      let updatedAny = false;
      for (const fid of ids) {
        const ref = doc(db, 'userFolders', currentUser.uid, 'folders', fid);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          console.warn('confirmAddToFolders: folder missing, skipping', fid);
          continue; // skip non-existent to avoid unnamed duplicates
        }
        await updateDoc(ref, { members: arrayUnion(...pendingSelectedChatUids) });
        updatedAny = true;
      }
      if (updatedAny) {
        // Optimistically reflect in local state
        setFolders((prev) => prev.map(f => ids.includes(f.id)
          ? { ...f, members: Array.from(new Set([...(f.members || []), ...pendingSelectedChatUids])) }
          : f
        ));
        showToast && showToast('Added chats to folder(s)', 'success');
      }
      setShowFolderPicker(false);
      setPendingSelectedChatUids([]);
    } catch (e) {
      console.error('ChatMe: confirmAddToFolders error', e);
      showToast && showToast('Failed to add to folders', 'error');
    }
  };

  const startCreateFolderFromPicker = () => {
    setPendingCreateAndAdd(true);
    setShowFolderPicker(false);
    setShowFolderCreate(true);
  };

  const addChatToFolder = async (uid) => {
    if (!currentUser?.uid || !selectedFolder) return;
    try {
      // Optimistic update so the modal list removes immediately
      setSelectedFolder((prev) => prev ? { ...prev, members: Array.from(new Set([...(prev.members || []), uid])) } : prev);
      setFolders((prev) => prev.map((f) => f.id === selectedFolder.id ? { ...f, members: Array.from(new Set([...(f.members || []), uid])) } : f));
      const ref = doc(db, 'userFolders', currentUser.uid, 'folders', selectedFolder.id);
      await updateDoc(ref, { members: arrayUnion(uid) });
    } catch (e) {
      console.error('ChatMe: addChatToFolder error', e);
    }
  };

  const removeChatFromFolder = async (uid) => {
    if (!currentUser?.uid || !selectedFolder) return;
    try {
      const ref = doc(db, 'userFolders', currentUser.uid, 'folders', selectedFolder.id);
      await updateDoc(ref, { members: arrayRemove(uid) });
    } catch (e) {
      console.error('ChatMe: removeChatFromFolder error', e);
    }
  };

  const removeChatsFromFolder = async (uids) => {
    if (!currentUser?.uid || !selectedFolder || !Array.isArray(uids) || uids.length === 0) return;
    try {
      // Optimistic update
      setSelectedFolder((prev) => prev ? { ...prev, members: (prev.members || []).filter((m) => !uids.includes(m)) } : prev);
      setFolders((prev) => prev.map((f) => f.id === selectedFolder.id ? { ...f, members: (f.members || []).filter((m) => !uids.includes(m)) } : f));
      const ref = doc(db, 'userFolders', currentUser.uid, 'folders', selectedFolder.id);
      await updateDoc(ref, { members: arrayRemove(...uids) });
    } catch (e) {
      console.error('ChatMe: removeChatsFromFolder error', e);
    }
  };

  const deleteCurrentFolder = async () => {
    if (!currentUser?.uid || (!selectedFolder && foldersToDelete.length === 0)) return;
    try {
      const targets = foldersToDelete.length > 0 ? foldersToDelete : [selectedFolder];
      for (const f of targets) {
        await deleteDoc(doc(db, 'userFolders', currentUser.uid, 'folders', f.id));
      }
      if (targets.find((f) => f.id === selectedFolder?.id)) {
        setSelectedFolder(null);
      }
      setFoldersToDelete([]);
      setShowFolderDeleteConfirm(false);
    } catch (e) {
      console.error('ChatMe: deleteCurrentFolder error', e);
    }
  };

  const renameCurrentFolder = async (newName) => {
    if (!currentUser?.uid || !selectedFolder || !newName) return;
    try {
      await updateDoc(doc(db, 'userFolders', currentUser.uid, 'folders', selectedFolder.id), { name: newName });
      setShowFolderRename(false);
    } catch (e) {
      console.error('ChatMe: renameCurrentFolder error', e);
    }
  };

  // Folder list action helpers
  const openFolderDeleteConfirm = (folderOrArray) => {
    if (Array.isArray(folderOrArray)) {
      setFoldersToDelete(folderOrArray);
    } else if (folderOrArray) {
      setFoldersToDelete([folderOrArray]);
      setSelectedFolder(folderOrArray);
    }
    setShowFolderDeleteConfirm(true);
  };
  const openFolderRename = (folder) => {
    setSelectedFolder(folder);
    setShowFolderRename(true);
  };

  const setFolderLockState = async (folderTargets, isLocked) => {
    if (!currentUser?.uid) return;
    const folderIds = [...new Set((Array.isArray(folderTargets) ? folderTargets : [])
      .map((folder) => folder?.id)
      .filter(Boolean))];
    if (folderIds.length === 0) return;

    try {
      await Promise.all(folderIds.map((folderId) =>
        updateDoc(doc(db, 'userFolders', currentUser.uid, 'folders', folderId), { isLocked })
      ));
      setFolders((prev) => prev.map((folder) =>
        folderIds.includes(folder.id) ? { ...folder, isLocked } : folder
      ));
      setSelectedFolder((prev) => prev && folderIds.includes(prev.id) ? { ...prev, isLocked } : prev);
    } catch (error) {
      console.error('ChatMe: update folder lock state error', error);
    }
  };

  const lockFolders = (folderTargets) => setFolderLockState(folderTargets, true);
  const unlockFolders = (folderTargets) => setFolderLockState(folderTargets, false);

  return {
    activeTab, setActiveTab, folders, setFolders, selectedFolder, setSelectedFolder,
    showFolderCreate, setShowFolderCreate, showAddToFolder, setShowAddToFolder,
    showFolderRename, setShowFolderRename, showFolderDeleteConfirm, setShowFolderDeleteConfirm,
    foldersToDelete, setFoldersToDelete, showFolderPicker, setShowFolderPicker,
    pendingSelectedChatUids, setPendingSelectedChatUids, pendingCreateAndAdd, setPendingCreateAndAdd,
    cameFromFolder, setCameFromFolder, fromFolderId, setFromFolderId, fromFolderSnapshot, setFromFolderSnapshot,
    allFolderMembers, folderChatsMap, handleCreateFolder, createFolder,
    openFolder, openAddChats, closeAddChats, openFolderPickerForChats, confirmAddToFolders,
    startCreateFolderFromPicker, addChatToFolder, removeChatFromFolder, removeChatsFromFolder,
    deleteCurrentFolder, renameCurrentFolder, openFolderDeleteConfirm, openFolderRename,
    lockFolders, unlockFolders,
  };
};
