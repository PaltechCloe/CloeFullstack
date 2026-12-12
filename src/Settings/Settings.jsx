import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Account } from './Account';
import { AppLockSettings } from './AppLockSettings';
import { AppsSettings } from './AppsSettings';
import { ChatsSettings } from './ChatsSettings';
import { NotificationsSettings } from './NotificationsSettings';
import { PrivacySettings } from './PrivacySettings';
import './Settings.css';

const settingsTabs = [
  { id: 'account', label: 'Account', description: 'Security and account details' },
  { id: 'privacy', label: 'Privacy', description: 'Visibility and permissions' },
  { id: 'chats', label: 'Chats', description: 'Chat preferences and history' },
  { id: 'notifications', label: 'Notifications', description: 'Message and group alerts' },
  { id: 'app-lock', label: 'App lock', description: 'Protect access to Cloe' },
  { id: 'apps', label: 'Apps', description: 'Paltech apps' }
];

export const Settings = ({ user = {}, onUserUpdate = () => {}, isMobileView = false, onBack }) => {
  const [activeTab, setActiveTab] = useState('account');
  const [showTabList, setShowTabList] = useState(true);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768 || isMobileView);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768 || isMobileView);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isMobileView]);

  const handleNotificationToggle = (setting) => {
    const updatedUser = { ...user, [setting]: !user[setting] };
    onUserUpdate(updatedUser);
  };

  const renderActivePanel = () => {
    switch (activeTab) {
      case 'account':
        return <Account />;
      case 'privacy':
        return <PrivacySettings user={user} />;
      case 'chats':
        return <ChatsSettings user={user} />;
      case 'notifications':
        return <NotificationsSettings user={user} onToggle={handleNotificationToggle} />;
      case 'app-lock':
        return <AppLockSettings />;
      case 'apps':
        return <AppsSettings />;
      default:
        return null;
    }
  };

  const selectTab = (tab) => {
    setActiveTab(tab);
    setShowTabList(false);
  };

  return (
    <main className={`settings-page ${isMobile ? 'settings-page-mobile' : ''}`}>
      {(!isMobile || showTabList) && (
        <aside className="settings-page-sidebar" aria-label="Settings sections">
          <header className="settings-page-header">
            {onBack && (
              <button type="button" className="settings-page-back" onClick={onBack} aria-label="Back">
                <span aria-hidden="true">&#8592;</span>
              </button>
            )}
            <h1>Settings</h1>
          </header>
          <nav className="settings-page-tabs" aria-label="Settings tabs">
            {settingsTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`settings-page-tab ${activeTab === tab.id ? 'active' : ''}`}
                aria-current={activeTab === tab.id ? 'page' : undefined}
                onClick={() => selectTab(tab.id)}
              >
                <span className="settings-page-tab-label">{tab.label}</span>
                <span className="settings-page-tab-description">{tab.description}</span>
              </button>
            ))}
          </nav>
        </aside>
      )}

      {(!isMobile || !showTabList) && (
        <section className="settings-page-panel" aria-label={`${settingsTabs.find(tab => tab.id === activeTab)?.label || 'Settings'} settings`}>
          {isMobile && (
            <header className="settings-page-mobile-header">
              <button type="button" className="settings-page-back" onClick={() => setShowTabList(true)} aria-label="Back to settings tabs">
                <span aria-hidden="true">&#8592;</span>
              </button>
              <h2>{settingsTabs.find(tab => tab.id === activeTab)?.label}</h2>
            </header>
          )}
          <div className="settings-page-panel-content">{renderActivePanel()}</div>
        </section>
      )}
    </main>
  );
};

Settings.propTypes = {
  user: PropTypes.object,
  onUserUpdate: PropTypes.func,
  isMobileView: PropTypes.bool,
  onBack: PropTypes.func
};