import React from 'react';
import './SettingsRows.css';

const NotificationToggle = ({ label, description, checked, onChange }) => (
  <div className="settings-page-row">
    <div className="settings-page-copy">
      <h3>{label}</h3>
      <p>{description}</p>
    </div>
    <label className="settings-page-switch">
      <span className="visually-hidden">{label}</span>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="settings-page-switch-track" aria-hidden="true" />
    </label>
  </div>
);

export const NotificationsSettings = ({ user = {}, onToggle = () => {} }) => {
  const tone = user.notificationTone === 'default' ? 'Default' : 'Custom';

  return (
    <main className="settings-page-content">
      <section className="settings-page-section" aria-label="Notifications">
        <div className="settings-page-row">
          <div className="settings-page-copy">
            <h3>Message notifications</h3>
            <p>Tone: {tone}</p>
          </div>
        </div>
        <div className="settings-page-row">
          <div className="settings-page-copy">
            <h3>Group notifications</h3>
            <p>Tone: {tone}</p>
          </div>
        </div>
        <NotificationToggle
          label="Vibration"
          description={user.vibration ? 'On' : 'Off'}
          checked={Boolean(user.vibration)}
          onChange={() => onToggle('vibration')}
        />
        <NotificationToggle
          label="Popup notifications"
          description={user.popupNotifications ? 'On' : 'Off'}
          checked={Boolean(user.popupNotifications)}
          onChange={() => onToggle('popupNotifications')}
        />
        <NotificationToggle
          label="Light"
          description={user.notificationLight ? 'White' : 'Off'}
          checked={Boolean(user.notificationLight)}
          onChange={() => onToggle('notificationLight')}
        />
        <NotificationToggle
          label="Use high priority notifications"
          description="Show previews of notifications"
          checked={Boolean(user.highPriorityNotifications)}
          onChange={() => onToggle('highPriorityNotifications')}
        />
      </section>
    </main>
  );
};