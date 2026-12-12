import React from 'react';
import { List, MagnifyingGlass } from 'phosphor-react';

export const HomePageLayout = ({
  activeTab,
  children,
  isGroupViewActive,
  isMobile,
  isScrolled,
  isSidebarExpanded,
  onBackToChats,
  onSidebarToggle,
  onTabClick,
  searchQuery,
  selectedChat,
  setSearchQuery,
  tabs,
  user,
}) => (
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
          onClick={onSidebarToggle}
          title={isSidebarExpanded ? 'Collapse Sidebar' : 'Expand Sidebar'}
          aria-label={isSidebarExpanded ? 'Collapse Sidebar' : 'Expand Sidebar'}
        >
          <List size={24} />
        </button>
        <div className="sidebar-tabsConnect">
          {tabs.filter(tab => tab.key !== 'Profile' && tab.key !== 'Settings').map(tab => (
            <button
              key={tab.key}
              className={`sidebar-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
              onClick={() => onTabClick(tab.key)}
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
            {tabs.filter(tab => tab.key === 'Settings' || tab.key === 'Profile').map(tab => (
              <button
                key={tab.key}
                className={`sidebar-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
                onClick={() => onTabClick(tab.key)}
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

    {activeTab !== 'ChatView' && !selectedChat && !(activeTab === 'Groups' && isGroupViewActive) && (
      <header className={`app-headerConnect ${isScrolled ? 'scrolledConnect' : ''}`}>
        <div className="header-contentConnect">
          <div className="search-barConnect">
            <MagnifyingGlass size={20} className="search-iconConnect" />
            <input
              type="text"
              placeholder={
                activeTab === 'Chats' ? 'Search chats' :
                  activeTab === 'Groups' ? 'Search groups' :
                    activeTab === 'Profile' ? 'Search profile' :
                      `Search ${activeTab.toLowerCase()}`
              }
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
        </div>
      </header>
    )}

    <main className="main-contentConnect">{children}</main>

    {isMobile && activeTab !== 'ChatView' && activeTab !== 'Profile' && activeTab !== 'Settings' && !isGroupViewActive && (
      <nav className="mobile-bottom-navConnect">
        {tabs.filter(tab => tab.key !== 'Settings').map(tab => (
          <button
            key={tab.key}
            className={`mobile-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => onTabClick(tab.key)}
          >
            {React.cloneElement(tab.key === 'Profile' ? (
              user?.avatar ? (
                <img
                  src={user.avatar}
                  alt={user.name || 'User'}
                  style={{ width: '28px', height: '28px', borderRadius: '50%', objectFit: 'cover' }}
                  onError={(event) => {
                    event.target.onerror = null;
                    event.target.src = `https://ui-avatars.com/api/?name=${user?.name ? user.name.charAt(0) : 'U'}&background=4285F4&color=fff&size=64`;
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
                  fontSize: '14px',
                }}>
                  {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
                </div>
              )
            ) : tab.icon, { size: 28 })}
            <span className="mobile-tab-labelConnect">{tab.label}</span>
          </button>
        ))}
      </nav>
    )}
  </div>
);