import React, { useState, useEffect } from 'react';
import {
  Users,
  ChatCircleText,
  MagnifyingGlass,
  ArrowLeft,
  List,
  MegaphoneSimple,
  Gear
} from "phosphor-react";

import "./ConnectMe.css";
import { Home } from '../Home/Home';
import { MyGroups } from "../Group/MyGroups";
import { Profile } from '../Profile/Profile';
import { Settings } from '../Settings/Settings';
import { Chat } from '../Chat/Chat';
import { useLocation, useNavigate } from 'react-router-dom';

export const ConnectMe = ({ user: initialUser, onLogout, onForegroundToast }) => {
  const [activeTab, setActiveTab] = useState('Chats');
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChat, setSelectedChat] = useState(null);
  const [isGroupViewActive, setIsGroupViewActive] = useState(false);
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false);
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

  useEffect(() => {
    if (location.hash === '#chats') {
      setActiveTab('Chats');
    } else if (location.hash === '#chat') {
      setActiveTab(isMobile ? 'ChatView' : 'Chats');
    } else if (location.hash === '#groups') {
      setActiveTab('Groups');
    } else if (location.hash === '#group') {
      setActiveTab('Groups');
    }
  }, [location.hash, isMobile]);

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

  const handleBackToChats = () => {
    setSelectedChat(null);
    setActiveTab('Chats');
    navigate('#chats', { replace: true });
  };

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
    { key: 'Chats', icon: <ChatCircleText size={24} />, label: 'Chats' },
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
            <Home
              onChatSelect={handleChatSelect}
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
                initialMessages={selectedChat.messages}
                currentUser={{
                  id: 'user1',
                  name: user.name || 'You',
                  profilePicture: user.avatar,
                  status: 'online',
                  email: user.email || 'user@example.com',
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
    <div className={`connect-me-containerConnect ${isMobile ? 'mobile-viewConnect' : ''}`}>
      <div className="stars-containerConnect">
        <div className="starConnect"></div>
        <div className="starConnect"></div>
        <div className="starConnect"></div>
        <div className="starConnect"></div>
        <div className="starConnect"></div>
        <div className="starConnect"></div>
        <div className="starConnect"></div>
        <div className="starConnect"></div>
      </div>

      {!isMobile && (
        <div className={`desktop-sidebarConnect ${isSidebarExpanded ? 'expanded' : 'collapsed'} ${(activeTab === 'Groups' && isGroupViewActive) ? 'fullheight' : ''}`}>
          <button
            className="sidebar-toggleConnect"
            onClick={handleSidebarToggle}
            title={isSidebarExpanded ? "Collapse Sidebar" : "Expand Sidebar"}
            aria-label={isSidebarExpanded ? "Collapse Sidebar" : "Expand Sidebar"}
          >
            <List size={24} />
          </button>
          <div className="sidebar-tabsConnect">
            {tabs.filter(tab => tab.key !== 'Profile' && tab.key !== 'Settings').map(tab => (
              <button
                key={tab.key}
                className={`sidebar-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
                onClick={() => handleTabClick(tab.key)}
                title={tab.label}
              >
                {tab.icon}
                <span className="sidebar-tab-labelConnect">{tab.label}</span>
              </button>
            ))}
          </div>
          <div className="sidebar-spacerConnect"></div>
          {activeTab !== 'Profile' && activeTab !== 'Settings' && (
            <div className="sidebar-bottomConnect">
              {tabs.filter(tab => tab.key === 'Settings').map(tab => (
                <button
                  key={tab.key}
                  className={`sidebar-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
                  onClick={() => handleTabClick(tab.key)}
                  title={tab.label}
                >
                  {tab.icon}
                  <span className="sidebar-tab-labelConnect">{tab.label}</span>
                </button>
              ))}
              {tabs.filter(tab => tab.key === 'Profile').map(tab => (
                <button
                  key={tab.key}
                  className={`sidebar-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
                  onClick={() => handleTabClick(tab.key)}
                  title={tab.label}
                >
                  {tab.icon}
                  <span className="sidebar-tab-labelConnect">{tab.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!(activeTab === 'ChatView') && !selectedChat && !(activeTab === 'Groups' && isGroupViewActive) && (
        <header className={`app-headerConnect ${isScrolled ? 'scrolledConnect' : ''}`}>
          <div className="header-contentConnect">
            <div className="search-barConnect">
              <MagnifyingGlass size={20} className="search-iconConnect" />
              <input
                type="text"
                placeholder={
                  activeTab === 'Chats' ? "Search chats" :
                    activeTab === 'Groups' ? "Search groups" :
                      activeTab === 'Profile' ? "Search profile" :
                          `Search ${activeTab.toLowerCase()}`
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            {/* Removed Profile1 from header */}
          </div>
        </header>
      )}

      {isMobile && activeTab === 'ChatView' && (
        <div className="mobile-chat-headerConnect">
          <button onClick={handleBackToChats} className="mobile-back-buttonConnect">
            <ArrowLeft size={24} />
          </button>
          {selectedChat && (
            <div className="mobile-chat-titleConnect">
              <img
                src={selectedChat.profilePicture}
                alt={selectedChat.name}
                className="mobile-chat-avatarConnect"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = `https://ui-avatars.com/api/?name=${selectedChat.name.charAt(0)}&background=4285F4&color=fff&size=64`;
                }}
              />
              <span>{selectedChat.name}</span>
            </div>
          )}
        </div>
      )}

      <main className="main-contentConnect">
        {renderTabContent()}
      </main>

      {isMobile && activeTab !== 'ChatView' && !isGroupViewActive && activeTab !== 'Profile' && activeTab !== 'Settings' && (
        <nav className="mobile-bottom-navConnect">
          {tabs.filter(t => t.key !== 'Settings').map(tab => (
            <button
              key={tab.key}
              className={`mobile-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
              onClick={() => handleTabClick(tab.key)}
            >
              {React.cloneElement(tab.key === 'Profile' ?
                (user?.avatar ? (
                  <img
                    src={user.avatar}
                    alt={user.name || 'User'}
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      objectFit: 'cover'
                    }}
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = `https://ui-avatars.com/api/?name=${user?.name ? user.name.charAt(0) : 'U'}&background=4285F4&color=fff&size=64`;
                    }}
                  />
                ) : (
                  <div style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    backgroundColor: '#4285F4',
                    color: 'white',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 'bold',
                    fontSize: '14px'
                  }}>
                    {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
                  </div>
                )) : tab.icon,
                { size: 28 }
              )}
              <span className="mobile-tab-labelConnect">{tab.label}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
};