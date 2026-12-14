import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import PropTypes from 'prop-types';
import { MdCheck, MdClose, MdDarkMode, MdEdit, MdEmail, MdInfo, MdKeyboardArrowDown, MdLink, MdPerson, MdPhone } from 'react-icons/md';
import { Account } from "../Settings/Account";
import { PrivacySettings } from "../Settings/PrivacySettings";
import { ChatsSettings } from "../Settings/ChatsSettings";
import { NotificationsSettings } from "../Settings/NotificationsSettings";
import { AppLockSettings } from '../Settings/AppLockSettings';
import { AppsSettings } from '../Settings/AppsSettings';
import cloeAppIcon from '../../icon/foreground.svg';
import './Profile.css';
import { loadMyPrivacy, ensurePrivacyLiveSync } from '../utils/privacy';
import { supabase } from '../supabase/client.js';
import { auth } from '../supabase/index.js';

const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  return isMobile;
};

const ProfileInfo = ({ user, validationErrors, generateDefaultAvatar, isLoading, onSaveField, setStatusMessage }) => {
  const avatarInputRef = useRef(null);
  const [editingField, setEditingField] = useState(null);
  const [draftValue, setDraftValue] = useState('');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [areLinksExpanded, setAreLinksExpanded] = useState(false);

  const handleAvatarUpload = async event => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setStatusMessage({ text: 'Choose an image file', type: 'error' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setStatusMessage({ text: 'Image must be smaller than 2MB', type: 'error' });
      return;
    }

    setIsUploadingAvatar(true);
    try {
      const { blob, localAvatarUrl } = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the selected image'));
        reader.onload = () => {
          const image = new Image();
          image.onerror = () => reject(new Error('Could not decode the selected image'));
          image.onload = () => {
            const maxDimension = 512;
            const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
            const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
            canvas.toBlob(compressedBlob => {
              if (!compressedBlob) {
                reject(new Error('Could not process the selected image'));
                return;
              }
              resolve({
                blob: compressedBlob,
                localAvatarUrl: canvas.toDataURL(mimeType, 0.82),
              });
            }, mimeType, 0.82);
          };
          image.src = reader.result;
        };
        reader.readAsDataURL(file);
      });

      const { data, error } = supabase ? await supabase.auth.getUser() : { data: null, error: null };
      if (error) console.warn('Could not verify the current user for avatar upload.', error);
      const authUser = data?.user;
      if (supabase && authUser?.id) {
        try {
          const extension = blob.type === 'image/png' ? 'png' : 'jpg';
          const bucket = supabase.storage.from('profile-avatars');
          const fileName = `profile-avatar-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
          const avatarPath = `${authUser.id}/${fileName}`;
          const { error: uploadError } = await bucket
            .upload(avatarPath, blob, { upsert: true, contentType: blob.type, cacheControl: '3600' });
          if (uploadError) throw uploadError;

          const { data: publicUrlData } = bucket.getPublicUrl(avatarPath);
          const avatarUrl = publicUrlData?.publicUrl;
          if (!avatarUrl) throw new Error('Avatar URL unavailable');
          if (await onSaveField('avatar', avatarUrl, { userId: authUser.id })) {
            const { data: existingAvatars, error: listError } = await bucket.list(authUser.id, { search: 'profile-avatar' });
            if (listError) {
              console.warn('Could not list previous profile photos for cleanup.', listError);
            } else {
              const oldAvatarPaths = (existingAvatars || [])
                .filter(object => object.name?.startsWith('profile-avatar') && object.name !== fileName)
                .map(object => `${authUser.id}/${object.name}`);
              if (oldAvatarPaths.length) {
                const { error: cleanupError } = await bucket.remove(oldAvatarPaths);
                if (cleanupError) console.warn('Could not remove previous profile photos.', cleanupError);
              }
            }
            setStatusMessage({ text: 'Profile photo updated', type: 'success' });
            return;
          }
          const { error: removeError } = await bucket.remove([avatarPath]);
          if (removeError) console.warn('Could not remove the unsaved profile photo.', removeError);
        } catch (uploadError) {
          console.warn('Remote avatar upload failed; keeping the local image.', uploadError);
        }
      }

      if (await onSaveField('avatar', localAvatarUrl, { localOnly: true })) {
        setStatusMessage({ text: 'Profile photo saved on this device only', type: 'success' });
      }
    } catch (error) {
      console.error('Local avatar save failed:', error);
      setStatusMessage({ text: 'Could not save this image. Please try another photo.', type: 'error' });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const beginEditing = (field, value) => {
    setEditingField(field);
    setDraftValue(value || '');
  };

  const cancelEditing = () => {
    setEditingField(null);
    setDraftValue('');
  };

  const saveEditing = async () => {
    if (await onSaveField(editingField, draftValue)) cancelEditing();
  };

  const formatSocialLink = (platform, value) => {
    if (!value) return '';
    if (value.startsWith('http')) return value;
    const username = value.replace('@', '');
    if (platform === 'x') return `https://x.com/${username}`;
    if (platform === 'instagram') return `https://instagram.com/${username}`;
    if (platform === 'linkedin') return `https://${value.replace(/^https?:\/\//, '')}`;
    return `https://facebook.com/${username}`;
  };

  const renderField = ({ field, label, icon, value, type = 'text', placeholder, displayValue, editable = true }) => {
    const isEditing = editingField === field;
    const inputId = `profile-${field.replace('.', '-')}`;
    const error = validationErrors[field];

    return (
      <div className={`profile-field ${field === 'email' ? 'email-field' : ''} ${error ? 'has-error' : ''}`} key={field}>
        <div className={`field-wrapper ${isEditing && field !== 'bio' ? 'field-wrapper-editing' : ''}`}>
          <div className="field-icon">{icon}</div>
          <div className="field-content">
            <label htmlFor={inputId}>{label}</label>
            {isEditing ? (
              <>
                <div className={`profile-edit-control ${field === 'bio' ? 'profile-edit-control-multiline' : ''}`}>
                  {field === 'bio' ? (
                    <textarea id={inputId} value={draftValue} onChange={event => setDraftValue(event.target.value)} placeholder={placeholder} rows={3} maxLength={500} className="profile-textarea" autoFocus />
                  ) : (
                    <input id={inputId} type={type} value={draftValue} onChange={event => setDraftValue(event.target.value)} placeholder={placeholder} className="profile-input" autoFocus />
                  )}
                  <button type="button" className="field-edit-button profile-save-button" onClick={saveEditing} disabled={isLoading} aria-label={`Save ${label}`} title={`Save ${label}`}><MdCheck aria-hidden="true" /></button>
                </div>
                {field === 'bio' && <div className="char-counter">{500 - draftValue.length} characters remaining</div>}
                {error && <div className="error-message">{error}</div>}
              </>
            ) : (
              <div className="field-value">{displayValue || value || 'Not provided'}</div>
            )}
          </div>
          <div className={`field-edit-actions ${isEditing && field !== 'bio' ? 'field-edit-actions-editing' : ''}`}>
            {isEditing ? (
              <button type="button" className="field-edit-button field-cancel-button" onClick={cancelEditing} disabled={isLoading} aria-label={`Cancel editing ${label}`} title="Cancel"><MdClose aria-hidden="true" /></button>
            ) : (
              editable && <button type="button" className="field-edit-button" onClick={() => beginEditing(field, value)} aria-label={`Edit ${label}`} title={`Edit ${label}`}><MdEdit aria-hidden="true" /></button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const profileFields = [
    { field: 'username', label: 'Username', icon: <MdPerson aria-hidden="true" />, value: user.username || user.name, placeholder: 'Your username' },
    { field: 'email', label: 'Email', icon: <MdEmail aria-hidden="true" />, value: user.email, type: 'email', placeholder: 'your.email@example.com', editable: false },
    { field: 'phone', label: 'Phone', icon: <MdPhone aria-hidden="true" />, value: user.phone, type: 'tel', placeholder: 'Phone number' },
    { field: 'bio', label: 'Bio', icon: <MdInfo aria-hidden="true" />, value: user.bio || user.about, placeholder: 'Tell something about yourself' }
  ];
  const socialFields = [
    { key: 'x', label: 'X', placeholder: '@username' },
    { key: 'linkedin', label: 'LinkedIn', placeholder: 'linkedin.com/in/username' },
    { key: 'facebook', label: 'Facebook', placeholder: 'facebook.com/username' },
    { key: 'instagram', label: 'Instagram', placeholder: '@username' }
  ];

  return (
    <div className="profile-info-container">
      <div className="profile-avatar">
        <button
          className="profile-avatar-upload"
          type="button"
          onClick={() => avatarInputRef.current?.click()}
          disabled={isLoading || isUploadingAvatar}
          aria-label={isUploadingAvatar ? 'Uploading profile photo' : 'Change profile photo'}
          title={isUploadingAvatar ? 'Uploading profile photo' : 'Change profile photo'}
        >
          <img src={user.avatar || generateDefaultAvatar()} alt="" />
        </button>
        <input
          ref={avatarInputRef}
          className="profile-avatar-input"
          type="file"
          accept="image/*"
          onChange={handleAvatarUpload}
          tabIndex={-1}
          aria-hidden="true"
        />
      </div>
      <div className="profile-section">{profileFields.map(renderField)}</div>
      <div className="profile-section">
        <button
          className="section-title links-toggle"
          type="button"
          aria-expanded={areLinksExpanded}
          onClick={() => setAreLinksExpanded(expanded => !expanded)}
        >
          <span className="links-toggle-title"><MdLink className="section-icon" />Links</span>
          <MdKeyboardArrowDown className={`links-chevron ${areLinksExpanded ? 'expanded' : ''}`} aria-hidden="true" />
        </button>
        {areLinksExpanded && socialFields.map(({ key, label, placeholder }) => {
          const value = user.socialMedia?.[key] || '';
          const href = formatSocialLink(key, value);
          return renderField({ field: `socialMedia.${key}`, label, icon: <MdLink aria-hidden="true" />, value, placeholder, displayValue: value ? <a href={href} target="_blank" rel="noopener noreferrer">{value}</a> : null });
        })}
      </div>
    </div>
  );
};

const StatusMessage = ({ statusMessage, setStatusMessage }) => {
  useEffect(() => {
    if (!statusMessage || statusMessage.persistent) return undefined;
    const timeoutId = window.setTimeout(() => setStatusMessage(null), 4000);
    return () => window.clearTimeout(timeoutId);
  }, [statusMessage, setStatusMessage]);

  if (!statusMessage) return null;
  return (
    <div className={`status-message ${statusMessage.type}`} role="status" aria-live="polite" onClick={() => !statusMessage.persistent && setStatusMessage(null)}>
      {statusMessage.type === 'success' ? (
        <img className="status-message-app-icon" src={cloeAppIcon} alt="" aria-hidden="true" />
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2ZM13 17H11V15H13V17ZM13 13H11V7H13V13Z" fill="currentColor" />
        </svg>
      )}
      <span className="status-message-text">
        {statusMessage.text === 'Profile photo updated' ? <>Profile Photo<br /><span className="status-message-updated">Updated</span></> : statusMessage.text}
      </span>
    </div>
  );
};

export const Profile = ({ isMobileView, user: initialUser, resolvedTheme = 'dark', onUserUpdate, initialTab, onBack }) => {
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem('userProfile');
    const defaultUser = {
      id: initialUser?.uid || initialUser?.id || '',
      uid: initialUser?.uid || initialUser?.id || '',
      username: initialUser?.username || initialUser?.name || initialUser?.email?.split('@')[0] || '',
      name: initialUser?.username || initialUser?.name || initialUser?.email?.split('@')[0] || '',
      email: initialUser?.email || '',
      phone: initialUser?.phone || initialUser?.phoneNumber || '',
      bio: initialUser?.bio || '',
      avatar: '',
      jobTitle: 'Software Developer',
      company: 'Tech Corp',
      socialMedia: {
        x: '',
        linkedin: '',
        facebook: '',
        instagram: ''
      },
      about: initialUser?.bio || '',
      lastSeen: 'everyone',
      profilePhotoVisibility: 'everyone',
      readReceipts: true,
      blockedContacts: [],
      chatWallpaper: 'default',
      fontSize: 'medium',
      notificationTone: 'default',
      vibration: true,
      popupNotifications: true,
      notificationLight: true,
      highPriorityNotifications: true,
      mediaVisibility: 'show',
      archiveChats: true,
      autoDownloadWiFi: 'all',
      autoDownloadCellular: 'photos',
      accountInfo: {
        device: 'iPhone 13',
        storageUsage: '3.2 GB',
        networkUsage: '1.5 GB this month'
      },
      security: {
        twoFactorEnabled: false,
        activeSessions: []
      },
      dataSettings: {
        exportFormat: 'json',
        selectedDataTypes: []
      }
    };
    return savedUser ? { ...defaultUser, ...JSON.parse(savedUser) } : defaultUser;
  });

  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile() || isMobileView;
  const [activeTab, setActiveTab] = useState(isMobile ? null : (initialTab || 'profile'));

  const [statusMessage, setStatusMessage] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [showSidebar, setShowSidebar] = useState(true);
  const onUserUpdateRef = useRef(onUserUpdate);
  onUserUpdateRef.current = onUserUpdate;
  const [authProfile, setAuthProfile] = useState({ resolved: false });

  useEffect(() => auth.onAuthStateChanged(authUser => {
    setAuthProfile(authUser ? {
      resolved: true,
      loaded: authUser.profileLoaded,
      uid: authUser.uid,
      username: authUser.username,
      email: authUser.email,
      phone: authUser.phoneNumber || '',
      bio: authUser.bio || '',
      socialMedia: authUser.socialMedia || {},
      photoURL: authUser.photoURL || '',
    } : { resolved: true });
  }), []);

  useEffect(() => {
    if (!authProfile.resolved || !authProfile.loaded || !authProfile.uid) return;
    setUser(previous => {
      const updated = {
        ...previous,
        id: authProfile.uid,
        uid: authProfile.uid,
        username: authProfile.username || '',
        name: authProfile.username || '',
        email: authProfile.email || previous.email,
        phone: authProfile.phone,
        bio: authProfile.bio,
        about: authProfile.bio,
        socialMedia: { ...previous.socialMedia, ...authProfile.socialMedia },
        avatar: authProfile.photoURL || previous.avatar,
      };
      localStorage.setItem('userProfile', JSON.stringify(updated));
      onUserUpdateRef.current(updated);
      return updated;
    });
  }, [authProfile]);

  useEffect(() => {
    if (!isMobile) {
      setActiveTab(initialTab || 'profile');
    }
  }, [initialTab, isMobile]);

  // Load privacy settings from Firestore and merge into local profile state
  useEffect(() => {
    (async () => {
      try {
        const remote = await loadMyPrivacy({ preferCache: true });
        if (remote) {
          setUser(prev => ({ ...prev, ...remote }));
          localStorage.setItem('userProfile', JSON.stringify({ ...user, ...remote }));
        }
        // Start live sync to keep cache fresh with minimal reads
        ensurePrivacyLiveSync();
        // Listen for instant local updates
        const onPriv = (e) => {
          const all = e?.detail?.all || {};
          setUser(prev => ({ ...prev, ...all }));
        };
        window.addEventListener('privacy:updated', onPriv);
        return () => window.removeEventListener('privacy:updated', onPriv);
      } catch (e) {
        console.warn('Failed to load privacy settings', e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveProfileField = async (field, value, options = {}) => {
    setIsLoading(true);
    setStatusMessage(null);
    const errors = {};
    if (field === 'username' && !value.trim()) errors.username = 'Username is required';
    if (field === 'email' && !value) errors.email = 'Email is required';
    else if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      errors.email = 'Invalid email address';
    }
    if (Object.keys(errors).length > 0) {
      setValidationErrors(prev => ({ ...prev, ...errors }));
      setIsLoading(false);
      return false;
    }
    try {
      const path = field.split('.');
      const updatedUser = { ...user };
      let current = updatedUser;
      for (let index = 0; index < path.length - 1; index++) {
        current[path[index]] = { ...current[path[index]] };
        current = current[path[index]];
      }
      current[path[path.length - 1]] = value;
      if (field === 'username') {
        updatedUser.username = value.trim();
        updatedUser.name = updatedUser.username;
      }
      if (field === 'bio') updatedUser.about = value;
      const updatedAt = new Date().toISOString();
      updatedUser.lastModified = updatedAt;

      if (!options.localOnly) {
        if (!supabase) throw new Error('Supabase is not configured');
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const authUser = authData?.user;
        if (!authUser) throw new Error('You must be signed in to save profile changes');
        if (options.userId && options.userId !== authUser.id) throw new Error('The signed-in user changed during this update');

        updatedUser.id = authUser.id;
        updatedUser.uid = authUser.id;
        updatedUser.email = authUser.email || updatedUser.email;
        const username = updatedUser.username || updatedUser.name || '';
        const profileChanges = { updatedAt };
        if (field === 'username') Object.assign(profileChanges, { username, name: username, displayName: username });
        else if (field === 'phone') profileChanges.phone = updatedUser.phone || '';
        else if (field === 'bio') profileChanges.bio = updatedUser.bio || '';
        else if (field === 'avatar') profileChanges.photoURL = updatedUser.avatar || null;
        else if (path[0] === 'socialMedia') {
          const { data: existingProfile, error: readError } = await supabase
            .from('users')
            .select('socialMedia')
            .eq('uid', authUser.id)
            .maybeSingle();
          if (readError) throw readError;
          profileChanges.socialMedia = {
            ...(existingProfile?.socialMedia || {}),
            [path[1]]: value,
          };
        }

        const { data: savedProfile, error } = await supabase
          .from('users')
          .update(profileChanges)
          .eq('uid', authUser.id)
          .select('uid')
          .maybeSingle();
        if (error) throw error;
        if (!savedProfile) {
          const { error: insertError } = await supabase.from('users').upsert({
            id: authUser.id,
            uid: authUser.id,
            email: authUser.email,
            username,
            name: username,
            displayName: username,
            isManual: false,
            ...profileChanges,
          }, { onConflict: 'id' });
          if (insertError) throw insertError;
        }
      }

      localStorage.setItem('userProfile', JSON.stringify(updatedUser));
      setUser(updatedUser);
      onUserUpdate(updatedUser);
      setStatusMessage({
        text: 'Profile updated',
        type: 'success'
      });
      setValidationErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
      return true;
    } catch (error) {
      setStatusMessage({
        text: 'Failed to update profile. Please try again.',
        type: 'error',
        persistent: true
      });
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const path = name.split('.');
    if (validationErrors[name]) {
      setValidationErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[name];
        return newErrors;
      });
    }
    setUser(prev => {
      const newUser = { ...prev };
      let current = newUser;
      for (let i = 0; i < path.length - 1; i++) {
        if (!current[path[i]]) current[path[i]] = {};
        current = current[path[i]];
      }
      current[path[path.length - 1]] = type === 'checkbox' ? checked : value;
      return newUser;
    });
  };

  const handleNotificationToggle = (setting) => {
    const updatedUser = { ...user, [setting]: !user[setting] };
    setUser(updatedUser);
    onUserUpdate(updatedUser);
  };

  const handleThemeChange = (theme) => {
    const updatedUser = { ...user, theme };
    setUser(updatedUser);
    onUserUpdate(updatedUser);
  };

  const generateDefaultAvatar = (name = user.name) => {
    const initials = name
      ? name.split(' ').map(n => n[0]).join('').toUpperCase()
      : 'US';
    const colors = ['FFAD08', 'EDD382', 'FC7174', '6DD3CE', 'C8E9A0'];
    const randomColor = colors[Math.floor(Math.random() * colors.length)];
    return `https://ui-avatars.com/api/?name=${initials}&background=${randomColor}&color=fff&size=256`;
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    if (isMobile) {
      setShowSidebar(false);
    }
  };

  const handleBackToSidebar = () => {
    setShowSidebar(true);
    setActiveTab(null);
  };

  useEffect(() => {
    if (!authProfile.resolved) return;
    const isPlaceholder = !user.avatar || user.avatar.startsWith('https://ui-avatars.com/api/');
    if (!isPlaceholder || (user.avatar && !authProfile.photoURL)) return;

    const updatedUser = {
      ...user,
      avatar: authProfile.photoURL || generateDefaultAvatar(user.name),
    };
    setUser(updatedUser);
    localStorage.setItem('userProfile', JSON.stringify(updatedUser));
    onUserUpdate(updatedUser);
  }, [authProfile, user.avatar, user.name, onUserUpdate]);

  const handlePageBack = () => {
    if (typeof onBack === 'function') {
      onBack();
      return;
    }
    navigate(-1);
  };

  useEffect(() => {
    const handleNativeBack = () => {
      window.__cloeNativeBackHandled = true;
      if (isMobile && activeTab !== null && !showSidebar) {
        handleBackToSidebar();
      } else {
        handlePageBack();
      }
    };

    window.addEventListener('cloenativeback', handleNativeBack);
    return () => window.removeEventListener('cloenativeback', handleNativeBack);
  }, [isMobile, activeTab, showSidebar, onBack, navigate]);

  return (
    <div className={`profile-managementprof ${isMobile ? 'mobile-viewprof' : ''}`}>
      <div className={`profile-sidebarprof ${showSidebar ? 'visibleprof' : 'hiddenprof'}`}>
        <div className="settings-headerprof">
          <button
            className="profile-page-backprof"
            type="button"
            onClick={handlePageBack}
            aria-label="Back to chats"
            title="Back"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
            </svg>
          </button>
          <h2 className="settings-titleprof">Settings</h2>
        </div>

        <div className="profile-header-sectionprof">
          <div className="profile-header-avatar-containerprof">
            <img 
              src={user.avatar || generateDefaultAvatar()} 
              alt="Profile" 
              className="profile-header-avatarprof"
            />
          </div>
          <div className="profile-header-infoprof">
            <h2 className="profile-header-nameprof">{user.username || user.name}</h2>
            <p className="profile-header-phoneprof">{user.email}</p>
            <p className="profile-header-phoneprof">{user.phone}</p>
            <p className="profile-header-bioprof">{user.bio}</p>
          </div>
        </div>

        <div className="settings-tabs-containerprof">
          <button 
            className={`profile-tabprof ${activeTab === 'profile' ? 'activeprof' : ''}`}
            onClick={() => handleTabChange('profile')}
            aria-current={activeTab === 'profile'}
          >
            <div className="tab-icon-wrapperprof">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
              </svg>
            </div>
            <div className="tab-contentprof">
              <span className="tab-titleprof">Profile</span>
              <span className="tab-subtitleprof">Edit name, photo, bio and more</span>
            </div>
          </button>
          
          <button 
            className={`profile-tabprof ${activeTab === 'account' ? 'activeprof' : ''}`}
            onClick={() => handleTabChange('account')}
            aria-current={activeTab === 'account'}
          >
            <div className="tab-icon-wrapperprof">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/>
              </svg>
            </div>
            <div className="tab-contentprof">
              <span className="tab-titleprof">Account</span>
              <span className="tab-subtitleprof">Security, change number, two-step verification</span>
            </div>
          </button>
          
          <button 
            className={`profile-tabprof ${activeTab === 'privacy' ? 'activeprof' : ''}`}
            onClick={() => handleTabChange('privacy')}
            aria-current={activeTab === 'privacy'}
          >
            <div className="tab-icon-wrapperprof">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11V11.99z"/>
              </svg>
            </div>
            <div className="tab-contentprof">
              <span className="tab-titleprof">Privacy</span>
              <span className="tab-subtitleprof">Last seen, profile photo, read receipts</span>
            </div>
          </button>
          
          <button 
            className={`profile-tabprof ${activeTab === 'chats' ? 'activeprof' : ''}`}
            onClick={() => handleTabChange('chats')}
            aria-current={activeTab === 'chats'}
          >
            <div className="tab-icon-wrapperprof">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/>
              </svg>
            </div>
            <div className="tab-contentprof">
              <span className="tab-titleprof">Chats</span>
              <span className="tab-subtitleprof">Theme, wallpapers, chat history</span>
            </div>
          </button>

          <button
            className={`profile-tabprof ${activeTab === 'theme' ? 'activeprof' : ''}`}
            onClick={() => handleTabChange('theme')}
            aria-current={activeTab === 'theme'}
          >
            <div className="tab-icon-wrapperprof"><MdDarkMode aria-hidden="true" /></div>
            <div className="tab-contentprof">
              <span className="tab-titleprof">Theme</span>
              <span className="tab-subtitleprof">Light and dark mode</span>
            </div>
          </button>
          
          <button 
            className={`profile-tabprof ${activeTab === 'notifications' ? 'activeprof' : ''}`}
            onClick={() => handleTabChange('notifications')}
            aria-current={activeTab === 'notifications'}
          >
            <div className="tab-icon-wrapperprof">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>
              </svg>
            </div>
            <div className="tab-contentprof">
              <span className="tab-titleprof">Notifications</span>
              <span className="tab-subtitleprof">Message, group & call tones</span>
            </div>
          </button>

          <button 
            className={`profile-tabprof ${activeTab === 'app-lock' ? 'activeprof' : ''}`}
            onClick={() => handleTabChange('app-lock')}
            aria-current={activeTab === 'app-lock'}
          >
            <div className="tab-icon-wrapperprof">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M18 8h-1V6a5 5 0 0 0-10 0v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2ZM9 6a3 3 0 0 1 6 0v2H9Zm3 11a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z" />
              </svg>
            </div>
            <div className="tab-contentprof">
              <span className="tab-titleprof">App lock</span>
              <span className="tab-subtitleprof">Biometric protection for Cloe</span>
            </div>
          </button>

          <button 
            className={`profile-tabprof ${activeTab === 'apps' ? 'activeprof' : ''}`}
            onClick={() => handleTabChange('apps')}
            aria-current={activeTab === 'apps'}
          >
            <div className="tab-icon-wrapperprof">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z" />
              </svg>
            </div>
            <div className="tab-contentprof">
              <span className="tab-titleprof">Apps</span>
              <span className="tab-subtitleprof">Download and install Paltech apps</span>
            </div>
          </button>
        </div>
      </div>
      
      <div className={`profile-contentprof ${!showSidebar ? 'full-widthprof' : ''}`}>
        {isMobile && !showSidebar && (
          <div className="mobile-content-headerprof">
            <button 
              className="back-to-sidebarprof" 
              onClick={handleBackToSidebar}
              aria-label="Back to settings"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
              </svg>
            </button>
            <h2 className="mobile-content-titleprof">
              {activeTab === 'profile' && 'Profile'}
              {activeTab === 'account' && 'Account'}
              {activeTab === 'privacy' && 'Privacy'}
              {activeTab === 'chats' && 'Chats'}
              {activeTab === 'theme' && 'Theme'}
              {activeTab === 'notifications' && 'Notifications'}
              {activeTab === 'app-lock' && 'App lock'}
              {activeTab === 'apps' && 'Apps'}
            </h2>
          </div>
        )}
        
        {isMobile && showSidebar && (
          <div className="mobile-empty-stateprof">
            <div className="empty-contentprof">
              <h4>Be Honest. Be Real. Be you</h4>
            </div>
          </div>
        )}

        {(!isMobile || (activeTab !== null && !showSidebar)) && (
          <>
            {activeTab === 'profile' && (
              <ProfileInfo 
                user={user} 
                setUser={setUser}
                validationErrors={validationErrors}
                handleChange={handleChange}
                generateDefaultAvatar={generateDefaultAvatar}
                isLoading={isLoading}
                onSaveField={saveProfileField}
                setStatusMessage={setStatusMessage}
                setValidationErrors={setValidationErrors}
              />
            )}
            {activeTab === 'account' && (
              <Account 
                user={user}
                onChange={handleChange}
                setUser={setUser}
                setStatusMessage={setStatusMessage}
              />
            )}
            {activeTab === 'privacy' && (
              <PrivacySettings 
                user={user}
                onChange={handleChange}
                setUser={setUser}
                setStatusMessage={setStatusMessage}
              />
            )}
            {activeTab === 'chats' && (
              <ChatsSettings 
                user={user}
                onChange={handleChange}
              />
            )}
            {activeTab === 'theme' && (
              <ThemeSettings
                user={user}
                resolvedTheme={resolvedTheme}
                onChange={handleThemeChange}
              />
            )}
            {activeTab === 'notifications' && (
              <NotificationsSettings 
                user={user}
                onToggle={handleNotificationToggle}
              />
            )}
            {activeTab === 'app-lock' && <AppLockSettings />}
            {activeTab === 'apps' && <AppsSettings />}
          </>
        )}
      </div>
      
      <StatusMessage 
        statusMessage={statusMessage}
        setStatusMessage={setStatusMessage}
      />
    </div>
  );
};

Profile.propTypes = {
  isMobileView: PropTypes.bool,
  user: PropTypes.object,
  resolvedTheme: PropTypes.oneOf(['light', 'dark']),
  onUserUpdate: PropTypes.func,
  initialTab: PropTypes.string,
  onBack: PropTypes.func
};

Profile.defaultProps = {
  isMobileView: false,
  user: {},
  resolvedTheme: 'dark',
  onUserUpdate: () => {},
  initialTab: undefined,
  onBack: undefined
};

const ThemeSettings = ({ user, resolvedTheme, onChange }) => {
  const selectedTheme = ['system', 'light', 'dark'].includes(user.theme) ? user.theme : 'system';
  const themeOptions = [
    { value: 'system', label: 'System', description: `Automatically match your device (${resolvedTheme})` },
    { value: 'light', label: 'Light', description: 'Always use light mode' },
    { value: 'dark', label: 'Dark', description: 'Always use dark mode' }
  ];

  return (
    <div className="profile-theme-settings">
      {themeOptions.map((option) => (
        <label className="profile-theme-option" key={option.value}>
          <span className="profile-theme-copy">
            <strong>{option.label}</strong>
            <span>{option.description}</span>
          </span>
          <input
            type="radio"
            name="profile-theme"
            value={option.value}
            checked={selectedTheme === option.value}
            onChange={() => onChange(option.value)}
          />
        </label>
      ))}
    </div>
  );
};