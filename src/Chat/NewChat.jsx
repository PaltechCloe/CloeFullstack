import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { FiArrowLeft, FiSearch, FiUser, FiX } from 'react-icons/fi';
import { db, supabase } from '../supabase/index.js';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from '@supabase/firestore';
import './NewChat.css';

const SkeletonContactItem = () => (
  <div className="new-chat-contact skeleton">
    <div className="new-chat-avatar skeleton-avatar" />
    <div className="new-chat-contact-info">
      <div className="skeleton-text skeleton-name" />
      <div className="skeleton-text skeleton-email" />
    </div>
    <div className="skeleton-button" />
  </div>
);

export const NewChat = ({
  isOpen,
  onClose,
  currentUser,
  onNewChat,
}) => {
  const [contactError, setContactError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [users, setUsers] = useState([]);
  const [addedContactUids, setAddedContactUids] = useState([]);
  const [imageErrors, setImageErrors] = useState({});

  const visibleUsers = users.filter((user) => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return !normalizedQuery || `${user.name} ${user.email} ${user.phone}`.toLowerCase().includes(normalizedQuery);
  });

  useEffect(() => {
    if (!currentUser?.uid) {
      setAddedContactUids([]);
      return undefined;
    }

    const chatsQuery = query(collection(db, 'userChats', currentUser.uid, 'chats'));
    return onSnapshot(chatsQuery, (snapshot) => {
      const activeChats = snapshot.docs.filter((chatDoc) => !chatDoc.data().isDeleted);
      setAddedContactUids(activeChats.map((chatDoc) => chatDoc.id));
    }, (error) => {
      console.error('NewChat: Failed to load chat list:', error);
      setContactError('Failed to load contacts.');
    });
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!isOpen || !currentUser?.uid) return undefined;

    let cancelled = false;
    const loadUsers = async () => {
      setIsLoading(true);
      setContactError(null);
      try {
        if (!supabase) throw new Error('Supabase is not configured');

        const pageSize = 500;
        const userRows = [];
        let offset = 0;
        while (true) {
          const { data, error } = await supabase
            .from('user_directory')
            .select('*')
            .order('id', { ascending: true })
            .range(offset, offset + pageSize - 1);
          if (error) throw error;
          userRows.push(...(data || []));
          if (!data || data.length < pageSize) break;
          offset += pageSize;
        }

        const normalizedUsers = userRows
          .map((row) => {
            const uid = row.uid || row.id;
            const name = row.name || row.displayName || 'Unknown';
            return {
              id: uid,
              uid,
              name,
              email: row.email || '',
              phone: row.phone || '',
              photoURL: row.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}`,
              isOnline: row.isOnline || false,
              lastSeen: row.lastSeen ? new Date(row.lastSeen) : new Date(0),
              isManual: row.isManual || false,
            };
          })
          .filter((user) => user.uid && user.uid !== currentUser.uid && !user.isManual)
          .sort((left, right) => left.name.localeCompare(right.name));

        if (!cancelled) setUsers(normalizedUsers);
      } catch (error) {
        console.error('NewChat: Failed to load users:', error);
        if (!cancelled) {
          setUsers([]);
          setContactError(`Failed to load users: ${error.message || 'Check your connection and profile access.'}`);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    loadUsers();
    return () => { cancelled = true; };
  }, [isOpen, currentUser?.uid]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleNativeBack = () => {
      window.__cloeNativeBackHandled = true;
      onClose();
    };
    window.addEventListener('cloenativeback', handleNativeBack);
    return () => window.removeEventListener('cloenativeback', handleNativeBack);
  }, [isOpen, onClose]);

  const closePage = () => {
    setSearchQuery('');
    setShowSearch(false);
    setContactError(null);
    onClose();
  };

  const handleAddUser = async (user) => {
    if (!currentUser?.uid || !user?.uid) {
      setContactError('Cannot add user: authentication is required.');
      return;
    }

    const name = user.name || user.displayName || 'Unknown';
    try {
      if (!addedContactUids.includes(user.uid)) {
        await setDoc(doc(db, 'userChats', currentUser.uid, 'chats', user.uid), {
          contactUid: user.uid,
          addedAt: serverTimestamp(),
          isPinned: false,
          isArchived: false,
          isMuted: false,
          isLocked: false,
          isDeleted: false,
        });
      }

      await onNewChat({
        id: user.uid,
        uid: user.uid,
        name: user.uid === currentUser.uid ? 'You' : name,
        email: user.email || 'No email',
        phone: user.phone || '',
        photoURL: user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}`,
        isOnline: user.isOnline || false,
      });
      closePage();
    } catch (error) {
      console.error('NewChat: Failed to add user:', error);
      setContactError(`Failed to add user to chat list: ${error.message || 'Please try again.'}`);
    }
  };

  const handleImageError = (uid) => {
    setImageErrors((previous) => ({ ...previous, [uid]: true }));
  };

  const getRandomColor = () => {
    const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEEAD', '#D4A5A5'];
    return colors[Math.floor(Math.random() * colors.length)];
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const page = (
    <main className="new-chat-page">
      <header className={`new-chat-header${showSearch ? ' is-searching' : ''}`}>
        <button className="new-chat-back" type="button" onClick={closePage} aria-label="Back to chats" title="Back">
          <FiArrowLeft />
        </button>
        <h1>New Chats</h1>
        {contactError && <p className="new-chat-error" role="alert">{contactError}</p>}
        {showSearch && (
          <label className="new-chat-search">
            <FiSearch aria-hidden="true" />
            <input
              type="search"
              placeholder="Search users by name or email..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              disabled={isLoading}
              autoFocus
              aria-label="Search users"
            />
          </label>
        )}
        <button
          className="new-chat-search-toggle"
          type="button"
          onClick={() => {
            if (showSearch) setSearchQuery('');
            setShowSearch((visible) => !visible);
          }}
          aria-label={showSearch ? 'Close search' : 'Search users'}
          title={showSearch ? 'Close search' : 'Search users'}
        >
          {showSearch ? <FiX /> : <FiSearch />}
        </button>
      </header>
      <section className="new-chat-content" aria-label="Available users">
        {isLoading ? (
          <div className="new-chat-list">
            <SkeletonContactItem />
            <SkeletonContactItem />
            <SkeletonContactItem />
          </div>
        ) : visibleUsers.length ? (
          <div className="new-chat-list">
            {visibleUsers.map((user) => {
              const isAdded = addedContactUids.includes(user.uid);
              const hasImageError = imageErrors[user.uid];
              return (
                <article className="new-chat-contact" key={user.uid}>
                  <div className="new-chat-avatar">
                    {user.photoURL && !hasImageError ? (
                      <img
                        src={user.photoURL}
                        alt={`${user.name || 'User'}'s profile photo`}
                        onError={() => handleImageError(user.uid)}
                      />
                    ) : (
                      <span style={{ backgroundColor: getRandomColor() }}>
                        {user.name?.charAt(0)?.toUpperCase() || '?'}
                      </span>
                    )}
                  </div>
                  <div className="new-chat-contact-info">
                    <h2>{user.name || 'No name'}</h2>
                    <p>{user.email || ''}</p>
                  </div>
                  <div className="new-chat-contact-actions">
                    <button
                      className={`new-chat-add ${isAdded ? 'is-added' : ''}`}
                      type="button"
                      onClick={!isAdded ? () => handleAddUser(user) : undefined}
                      disabled={isAdded}
                      title={isAdded ? 'Already added' : 'Add to chat'}
                    >
                      {isAdded ? 'Added' : 'Add'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="new-chat-empty">
            <FiUser aria-hidden="true" />
            <p>{searchQuery.trim() ? 'No users found' : 'No authenticated users available'}</p>
          </div>
        )}
      </section>
    </main>
  );

  return createPortal(page, document.body);
};

NewChat.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  currentUser: PropTypes.shape({ uid: PropTypes.string }),
  onNewChat: PropTypes.func.isRequired,
};
