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

    {isMobile && !selectedChat && activeTab !== 'ChatView' && activeTab !== 'Profile' && activeTab !== 'Settings' && !isGroupViewActive && (
      <nav className="mobile-tabsConnect" aria-label="Main navigation">
        {tabs.filter(tab => tab.key === 'Chats' || tab.key === 'Groups').map(tab => (
          <button
            key={tab.key}
            className={`mobile-tabConnect ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => onTabClick(tab.key)}
            type="button"
          >
            <span className="mobile-tab-iconConnect" aria-hidden="true">{tab.icon}</span>
            <span className="mobile-tab-labelConnect">{tab.label}</span>
          </button>
        ))}
      </nav>
    )}
  </div>
);