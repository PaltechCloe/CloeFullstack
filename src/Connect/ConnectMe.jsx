import React, { useState, useEffect } from 'react';
import {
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
    {
      key: 'Chats',
      icon: (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z" />
        </svg>
      ),
      label: 'Chats'
    },
    {
      key: 'Groups',
      icon: (
        <svg width="24" height="24" viewBox="0 0 52 52" fill="currentColor" aria-hidden="true">
          <g>
            <path d="M15.9,28c-1.4-2.1-2.1-4.5-2.1-7.2c0-4.6,1.9-8.4,4.9-10.7c-1-1.8-3-3.1-5.6-3.1c-4.4,0-6.9,3.6-6.9,7.7c0,2.2,0.7,4.1,2.2,5.4c0.8,0.8,1.5,1.8,1.5,2.8S9.5,24.9,7,26c-3.6,1.6-6.9,3.8-7,7.1C0.1,35.3,1.5,37,3.6,37h3.3c0.5,0,1-0.3,1.3-0.8c1.6-2.9,4.6-4.7,7.1-6C16.2,29.8,16.4,28.7,15.9,28z" />
            <path d="M45.1,26c-2.5-1.1-2.9-2-2.9-3.1s0.7-2.1,1.5-2.8c1.5-1.4,2.2-3.2,2.2-5.4c0-4.1-2.4-7.7-6.9-7.7c-2.6,0-4.6,1.3-5.7,3.1c3,2.3,4.9,6.1,4.9,10.7c0,2.7-0.7,5.1-2.1,7.2c-0.5,0.8-0.2,1.8,0.6,2.2c2.5,1.2,5.5,3.1,7.1,6c0.3,0.5,0.8,0.8,1.3,0.8h3.3c2.1,0,3.5-1.7,3.5-3.9C52,29.8,48.7,27.6,45.1,26z" />
            <path d="M32.7,33.3c-2.7-1.2-3.2-2.3-3.2-3.4c0-1.2,0.8-2.3,1.7-3.1c1.6-1.5,2.5-3.6,2.5-6c0-4.5-2.7-8.4-7.6-8.4s-7.6,3.9-7.6,8.4c0,2.4,0.9,4.5,2.5,6c0.9,0.9,1.7,2,1.7,3.1c0,1.2-0.4,2.2-3.2,3.4c-4,1.7-7.8,3.6-7.9,7.2c0,2.4,1.8,4.4,4.1,4.4h10.4h10.4c2.3,0,4.1-2,4.1-4.4C40.5,37,36.7,35.1,32.7,33.3z" />
          </g>
        </svg>
      ),
      label: 'Groups'
    },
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
        <nav className="mobile-bottom-navConnect" aria-label="Main navigation">
          {tabs.filter(tab => tab.key === 'Chats' || tab.key === 'Groups').map(tab => (
            <button
              key={tab.key}
              type="button"
              className={`mobile-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
              aria-current={activeTab === tab.key ? 'page' : undefined}
              onClick={() => handleTabClick(tab.key)}
            >
              {React.cloneElement(tab.icon, { size: 24, 'aria-hidden': true })}
              <span className="mobile-tab-labelConnect">{tab.label}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
};