import { useCallback, useEffect, useRef, useState } from 'react';
import { Gear, Users } from 'phosphor-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Chat } from '../Chat/Chat';
import { ChatListContent } from './HomeChatList';
import { HomePageLayout } from './HomePageLayout';
import { Profile } from '../Profile/Profile';
import { Settings } from '../Settings/Settings';
import { MyGroups } from '../Group/MyGroups';
import { auth } from '../supabase/index.js';
import './Home.css';

const getSystemTheme = () => {
  try {
    if (typeof window.AndroidMessages?.isSystemDarkMode === 'function') {
      return window.AndroidMessages.isSystemDarkMode() ? 'dark' : 'light';
    }
  } catch (error) {
    console.warn('Unable to read the Android system theme:', error);
  }

  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const Home = ({ user: initialUser, onLogout, onForegroundToast }) => {
  const [activeTab, setActiveTab] = useState('Chats');
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChat, setSelectedChat] = useState(null);
  const [isGroupViewActive, setIsGroupViewActive] = useState(false);
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false);
  const hasInitializedHomeRoute = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('userProfile');
      return savedUser ? JSON.parse(savedUser) : initialUser || {};
    } catch (error) {
      console.error("Error parsing user data:", error);
      return initialUser || {};
    }
  });
  const [systemTheme, setSystemTheme] = useState(getSystemTheme);
  const themeMode = ['system', 'light', 'dark'].includes(user.theme) ? user.theme : 'system';
  const currentTheme = themeMode === 'system' ? systemTheme : themeMode;

  useEffect(() => {
    const colorScheme = window.matchMedia?.('(prefers-color-scheme: dark)');
    const updateSystemTheme = () => setSystemTheme(getSystemTheme());

    colorScheme?.addEventListener?.('change', updateSystemTheme);
    window.addEventListener('systemthemechanged', updateSystemTheme);
    updateSystemTheme();

    return () => {
      colorScheme?.removeEventListener?.('change', updateSystemTheme);
      window.removeEventListener('systemthemechanged', updateSystemTheme);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = currentTheme;
    document.documentElement.style.colorScheme = currentTheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      currentTheme === 'light' ? '#f5f7f8' : '#111820'
    );
  }, [currentTheme]);

  useEffect(() => {
    if (!hasInitializedHomeRoute.current) {
      hasInitializedHomeRoute.current = true;
      setActiveTab('Chats');
      if (location.hash !== '#chats') {
        navigate('#chats', { replace: true });
      }
      return;
    }

    if (location.hash === '#chats') {
      setActiveTab('Chats');
    } else if (location.hash === '#chat') {
      setActiveTab(isMobile && selectedChat ? 'ChatView' : 'Chats');
    } else if (location.hash === '#groups') {
      setActiveTab('Groups');
    } else if (location.hash === '#group') {
      setActiveTab('Groups');
    }
  }, [location.hash, isMobile, navigate, selectedChat]);

  useEffect(() => {
    const handleResize = () => {
      const newIsMobile = window.innerWidth < 768;
      setIsMobile(newIsMobile);
      if (newIsMobile) {
        setIsSidebarExpanded(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (activeTab === 'Groups') {
      const targetHash = isGroupViewActive ? '#group' : '#groups';
      if (location.hash !== targetHash) {
        navigate(targetHash, { replace: true });
      }
    }
  }, [isGroupViewActive, activeTab, location.hash, navigate]);

  useEffect(() => {
    try {
      localStorage.setItem('userProfile', JSON.stringify(user));
    } catch (error) {
      console.error("Error saving user data:", error);
    }
  }, [user]);

  const handleChatSelect = (chat) => {
    setSelectedChat(chat);
    if (isMobile) {
      setActiveTab('ChatView');
    }
    navigate('#chat', { replace: true });
  };

  const handleBackToChats = useCallback(() => {
    setSelectedChat(null);
    setActiveTab('Chats');
    navigate('#chats', { replace: true });
  }, [navigate]);

  useEffect(() => {
    const handleNativeBack = () => {
      if (!isMobile || activeTab !== 'ChatView' || !selectedChat) return;

      window.__cloeNativeBackHandled = true;
      handleBackToChats();
    };

    window.addEventListener('cloenativeback', handleNativeBack);
    return () => window.removeEventListener('cloenativeback', handleNativeBack);
  }, [activeTab, handleBackToChats, isMobile, selectedChat]);

  const handleGroupViewChange = (isActive) => {
    setIsGroupViewActive(isActive);
  };

  const handleUserUpdate = (updatedUser) => {
    setUser(updatedUser);
  };

  const handleSidebarToggle = () => {
    setIsSidebarExpanded(prev => !prev);
  };

  const handleTabClick = (tabKey) => {
    setActiveTab(tabKey);
    setSelectedChat(null);
    setIsGroupViewActive(false);
    if (isMobile) {
      setIsSidebarExpanded(true);
    }
    navigate(
      tabKey === 'Chats' ? '#chats' :
        tabKey === 'Groups' ? '#groups' :
          tabKey === 'Profile' ? '#profile' :
            tabKey === 'Settings' ? '#settings' :
              ''
    );
  };

  const tabs = [
    {
      key: 'Chats',
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z" />
        </svg>
      ),
      label: 'Chats'
    },
    { key: 'Groups', icon: <Users size={24} />, label: 'Groups' },
    { key: 'Settings', icon: <Gear size={24} />, label: 'Settings' },
    {
      key: 'Profile',
      icon: user?.avatar ? (
        <img
          src={user.avatar}
          alt={user.name || 'User'}
          className="profile-tab-avatarConnect"
          style={{
            width: '24px',
            height: '24px',
            borderRadius: '50%',
            objectFit: 'cover'
          }}
          onError={(e) => {
            e.target.onerror = null;
            e.target.src = `https://ui-avatars.com/api/?name=${user?.name ? user.name.charAt(0) : 'U'}&background=4285F4&color=fff&size=64`;
          }}
        />
      ) : (
        <div className="default-profile-tab-avatarConnect">
          {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
        </div>
      ),
      label: 'Profile'
    }
  ];

  const renderTabContent = () => {
    switch (activeTab) {
      case 'Chats':
        return (
          <div className="tab-contentConnect chatme-chat-list-containerConnect">
            <ChatListContent
              onChatSelect={handleChatSelect}
              onProfileClick={() => handleTabClick('Profile')}
              searchQuery={searchQuery}
              isMobileView={isMobile}
              user={user}
            />
          </div>
        );
      case 'Groups':
        return (
          <div className={`tab-contentConnect groups-contentConnect ${isGroupViewActive ? 'group-detail-activeConnect' : ''}`}>
            <MyGroups
              searchQuery={searchQuery}
              onGroupViewChange={handleGroupViewChange}
            />
          </div>
        );
      case 'Profile':
        return (
          <div className="tab-contentConnect profile-contentConnect">
            <Profile
              user={user}
              resolvedTheme={currentTheme}
              onUserUpdate={handleUserUpdate}
              isMobileView={isMobile}
              initialTab={'profile'}
              onBack={handleBackToChats}
            />
          </div>
        );
      case 'Settings':
        return (
          <div className="tab-contentConnect profile-contentConnect">
            <Settings
              user={user}
              onUserUpdate={handleUserUpdate}
              isMobileView={isMobile}
              onBack={handleBackToChats}
            />
          </div>
        );
      case 'ChatView':
        return (
          <div className="tab-contentConnect chat-view-contentConnect">
            {selectedChat && (
              <Chat
                theme={currentTheme}
                initialMessages={selectedChat.messages}
                currentUser={{
                  id: selectedChat.currentUserUid || auth.currentUser?.uid || user.uid || user.id,
                  name: user.name || auth.currentUser?.displayName || 'You',
                  profilePicture: user.avatar || auth.currentUser?.photoURL,
                  status: 'online',
                  email: user.email || auth.currentUser?.email || '',
                  role: 'user'
                }}
                contact={{
                  id: selectedChat.id,
                  name: selectedChat.name,
                  avatar: selectedChat.profilePicture,
                  status: selectedChat.isOnline ? 'online' : 'offline',
                  lastSeen: selectedChat.lastSeen
                }}
                onMessageCreated={(msg) => {
                  const updatedMessages = [...selectedChat.messages, msg];
                  setSelectedChat({ ...selectedChat, messages: updatedMessages });
                }}
                isMobileView={isMobile}
                onBackClick={handleBackToChats}
                onForegroundToast={onForegroundToast}
              />
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <HomePageLayout
      activeTab={activeTab}
      isGroupViewActive={isGroupViewActive}
      isMobile={isMobile}
      isScrolled={isScrolled}
      isSidebarExpanded={isSidebarExpanded}
      onBackToChats={handleBackToChats}
      onSidebarToggle={handleSidebarToggle}
      onTabClick={handleTabClick}
      searchQuery={searchQuery}
      selectedChat={selectedChat}
      setSearchQuery={setSearchQuery}
      tabs={tabs}
      user={user}
    >
      {renderTabContent()}
    </HomePageLayout>
  );
};

