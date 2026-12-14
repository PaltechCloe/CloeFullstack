import React, { useRef, useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import {
  FiMessageSquare,
  FiUserPlus,
  FiUsers,
  FiX,
  FiPlus,
  FiLink,
  FiTrash2,
  FiFolder,
} from 'react-icons/fi';
import './FloatingActionButton.css';

/**FloatingActionButton component for initiating new chats, contacts, and folder, group, and device actions.
Includes smart user suggestions and contact import functionality.
 */
export const FloatingActionButton = ({
  contacts,
  onNewChat,
  onNewContact,
  onDeleteContact,
  onCreateGroup,
  onCreateFolder,
  onOpenNewChat,
  isChatSelected,
  currentUser,
  className = '',
}) => {
  const fabContainerRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [contactError, setContactError] = useState(null);

  const [isContactApiSupported, setIsContactApiSupported] = useState(false);
  const [newContact, setNewContact] = useState({
    name: '',
    phone: '',
    email: '',
  });

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleOutsidePointerDown = (event) => {
      if (!fabContainerRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [isOpen]);

  // Set Contact API support
  useEffect(() => {
    setIsContactApiSupported('contacts' in navigator && 'ContactsManager' in window);
    // console.log('FAB: Contact API supported:', 'contacts' in navigator && 'ContactsManager' in window);
  }, []);

  const toggleMenu = () => {
    console.log('FAB: Toggling menu, isOpen:', !isOpen);
    setIsOpen(!isOpen);
  };

  const handleNewChatClick = () => {
    if (!currentUser?.uid) {
      // showToast('Please sign in to start a new chat.', 'error');
      return;
    }
    setIsOpen(false);
    onOpenNewChat?.();
  };

  const handleNewContactClick = () => {
    if (!currentUser?.uid) {
      // console.log('FAB: No current user, cannot open new contact modal');
      setContactError('Please sign in to add a new contact.');
      return;
    }
    console.log('FAB: Opening new contact modal');
    setShowContactModal(true);
    setIsOpen(false);
  };

  const closeModal = () => {
    console.log('FAB: Closing modal');
    setShowContactModal(false);
    setContactError(null);
    setNewContact({ name: '', phone: '', email: '' });
  };

  const getPhoneContacts = async () => {
    if (!isContactApiSupported) {
      console.log('FAB: Contact API not supported');
      setContactError('Contact API not supported in this browser.');
      return;
    }
    try {
      console.log('FAB: Fetching device contacts');
      const props = ['name', 'tel', 'email'];
      const opts = { multiple: true };
      const deviceContacts = await navigator.contacts.select(props, opts);
      const formattedContacts = deviceContacts.map((contact) => ({
        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
        name: contact.name?.[0] || '',
        phone: contact.tel?.[0] || '',
        email: contact.email?.[0] || '',
        isManual: false,
      }));
      console.log('FAB: Device contacts fetched:', formattedContacts);
      formattedContacts.forEach((contact) => {
        if (contact.phone && !contacts.some((c) => c.phone === contact.phone)) {
          console.log('FAB: Importing contact:', contact);
          onNewContact(contact);
          onNewChat(contact);
        }
      });
      setContactError(null);
    } catch (error) {
      console.error('FAB: Error accessing contacts:', error);
      setContactError('Failed to access contacts. Please ensure you have granted permission.');
    }
  };

  const handleManualContactChange = (e) => {
    const { name, value } = e.target;
    console.log('FAB: Manual contact field changed:', { [name]: value });
    setNewContact((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const validatePhoneNumber = (phone) => {
    return /^\+?[\d\s-]{6,}$/.test(phone);
  };

  const saveManualContact = () => {
    console.log('FAB: Attempting to save manual contact:', newContact);
    if (!newContact.name) {
      console.log('FAB: Validation failed: Name is required');
      setContactError('Name is required');
      return;
    }
    if (!newContact.phone) {
      console.log('FAB: Validation failed: Phone number is required');
      setContactError('Phone number is required');
      return;
    }
    if (!validatePhoneNumber(newContact.phone)) {
      console.log('FAB: Validation failed: Invalid phone number');
      setContactError('Please enter a valid phone number');
      return;
    }
    const contact = {
      id: Date.now().toString(),
      name: newContact.name,
      phone: newContact.phone,
      email: newContact.email,
      isManual: true,
    };
    const existingContact = contacts.find((c) => c.phone === contact.phone);
    if (existingContact) {
      console.log('FAB: Existing contact found, starting chat:', existingContact);
      onNewChat(existingContact);
      closeModal();
      return;
    }
    console.log('FAB: Saving new contact and starting chat:', contact);
    onNewContact(contact);
    onNewChat(contact);
    setNewContact({ name: '', phone: '', email: '' });
    setContactError(null);
    closeModal();
  };

  if (isChatSelected || !currentUser?.uid) {
    console.log('FAB: Not rendering: chat selected or no current user');
    return null;
  }

  return (
    <>
      <div className={`fab-container ${className}`} ref={fabContainerRef}>
        {isOpen && (
          <div className="fab-menu">
            <button className="fab-menu-item" onClick={() => {
              setIsOpen(false);
              if (onCreateFolder) {
                onCreateFolder();
              }
            }}>
              <span className="fab-icon">
                <FiFolder />
              </span>
              <span className="fab-label">New folder</span>
            </button>
            <button className="fab-menu-item" onClick={() => {
              setIsOpen(false);
              if (onCreateGroup) {
                onCreateGroup();
              } else {
                alert('Group creation not available');
              }
            }}>
              <span className="fab-icon">
                <FiUsers />
              </span>
              <span className="fab-label">New group</span>
            </button>
            <button className="fab-menu-item" onClick={() => alert('Link device functionality would go here')}>
              <span className="fab-icon">
                <FiLink />
              </span>
              <span className="fab-label">Link device</span>
            </button>
            <button className="fab-menu-item" onClick={handleNewChatClick}>
              <span className="fab-icon">
                <FiMessageSquare />
              </span>
              <span className="fab-label">New chats</span>
            </button>
          </div>
        )}
        <button
          className="fab-main"
          onClick={toggleMenu}
          aria-label="Create new"
        >
          <FiPlus size={24} strokeWidth={3} />
        </button>
      </div>

      {showContactModal && (
        <div className="fab-modal-overlay">
          <div className="fab-modal">
            <div className="fab-modal-header">
              <h3>New Contact</h3>
              {contactError && (
                <div className="contact-error">
                  {contactError}
                </div>
              )}
              <button className="fab-modal-close" onClick={closeModal}>
                <FiX />
              </button>
            </div>
            <div className="fab-modal-content">
              <div className="contact-form">
                <input
                  type="text"
                  name="name"
                  placeholder="Name"
                  value={newContact.name}
                  onChange={handleManualContactChange}
                  required
                />
                <input
                  type="tel"
                  name="phone"
                  placeholder="Phone number"
                  value={newContact.phone}
                  onChange={handleManualContactChange}
                  required
                />
                <input
                  type="email"
                  name="email"
                  placeholder="Email (optional)"
                  value={newContact.email}
                  onChange={handleManualContactChange}
                />
                <button className="save-contact-btn" onClick={saveManualContact}>
                  Save & Chat
                </button>
                {isContactApiSupported && (
                  <button className="import-contacts-btn" onClick={getPhoneContacts}>
                    Import from device
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

FloatingActionButton.propTypes = {
  className: PropTypes.string,
  contacts: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string,
      phone: PropTypes.string,
      email: PropTypes.string,
      isManual: PropTypes.bool,
    })
  ).isRequired,
  onNewChat: PropTypes.func.isRequired,
  onNewContact: PropTypes.func.isRequired,
  onDeleteContact: PropTypes.func.isRequired,
  onCreateFolder: PropTypes.func,
  onCreateGroup: PropTypes.func,
  onOpenNewChat: PropTypes.func,
  isChatSelected: PropTypes.bool.isRequired,
  currentUser: PropTypes.shape({
    uid: PropTypes.string,
    name: PropTypes.string,
    displayName: PropTypes.string,
    phone: PropTypes.string,
    email: PropTypes.string,
  }),
};

FloatingActionButton.defaultProps = {
  currentUser: null,
};

export default FloatingActionButton;