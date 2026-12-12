import React, { forwardRef, useState, useRef, useEffect } from 'react';
import './Wallpaper.css';
import WP0 from './WP0.jpg';
import WP1 from './WP1.jpg';
import WP2 from './WP2.jpg';
import WP3 from './WP3.jpg';
import WP4 from './WP4.jpg';

const wallpapers = [WP0, WP1, WP2, WP3, WP4];

export const defaultChatWallpaper = {
  id: 'default-chat-background',
  value: '#111820',
  name: 'Default',
  isDefault: true
};

export const defaultWallpapers = wallpapers.map((wallpaper, index) => ({
  id: `local_wp${index + 1}`,
  value: `url(${wallpaper})`,
  name: `Wallpaper ${index + 1}`,
  isDefault: true
}));

export const wallpaperLibrary = [...defaultWallpapers];

export const useWallpaper = (initialWallpaper) => {
  const [customImages, setCustomImages] = useState([]);
  const [currentWallpaper, setCurrentWallpaper] = useState(() => {
    const savedWallpaper = localStorage.getItem('chat_wallpaper');
    if (savedWallpaper) {
      try {
        const parsed = JSON.parse(savedWallpaper);
        if (parsed?.id && parsed?.value) return parsed;
      } catch (error) {
        console.error('Failed to parse saved wallpaper', error);
      }
    }

    if (initialWallpaper) {
      if (typeof initialWallpaper === 'object') return initialWallpaper;

      const savedCustomWallpapers = JSON.parse(localStorage.getItem('custom_wallpapers') || '[]');
      const found = [...defaultWallpapers, ...savedCustomWallpapers]
        .find(wallpaper => wallpaper.id === initialWallpaper);
      if (found) return found;
    }

    return defaultWallpapers[0];
  });

  useEffect(() => {
    if (currentWallpaper) {
      localStorage.setItem('chat_wallpaper', JSON.stringify(currentWallpaper));
    }
  }, [currentWallpaper]);

  useEffect(() => {
    const savedImages = localStorage.getItem('custom_wallpapers');
    if (!savedImages) return;

    try {
      setCustomImages(JSON.parse(savedImages));
    } catch (error) {
      console.error('Failed to parse saved wallpapers', error);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('custom_wallpapers', JSON.stringify(customImages));
  }, [customImages]);

  const handleImageUpload = (event) => {
    const files = Array.from(event.target.files || []);

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (loadEvent) => {
        const newWallpaper = {
          id: `custom_${Date.now()}_${file.name}`,
          value: loadEvent.target.result,
          name: file.name.replace(/\.[^/.]+$/, '') || 'My Photo',
          isCustom: true,
          lastModified: Date.now()
        };

        setCustomImages(previous => [...previous, newWallpaper]);
        setCurrentWallpaper(newWallpaper);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeCustomImage = (id) => {
    setCustomImages(previous => previous.filter(image => image.id !== id));
    if (currentWallpaper?.id === id) {
      setCurrentWallpaper(defaultWallpapers[0]);
    }
  };

  const getPreviewStyle = (wallpaper) => {
    if (!wallpaper?.value) return { backgroundColor: '#ffffff' };

    if (wallpaper.value.startsWith('url(') || wallpaper.value.startsWith('data:image')) {
      return {
        backgroundImage: wallpaper.value.startsWith('url(')
          ? wallpaper.value
          : `url(${wallpaper.value})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat'
      };
    }

    if (wallpaper.value.startsWith('linear-gradient')) {
      return { background: wallpaper.value };
    }

    if (wallpaper.value.startsWith('#')) {
      return { backgroundColor: wallpaper.value };
    }

    return { backgroundColor: '#ffffff' };
  };

  const resetToDefault = () => setCurrentWallpaper(defaultWallpapers[0]);

  const allWallpapers = [
    defaultChatWallpaper,
    ...defaultWallpapers,
    ...customImages.sort((a, b) => b.lastModified - a.lastModified)
  ];

  return {
    currentWallpaper,
    setCurrentWallpaper,
    customImages,
    defaultWallpapers,
    handleImageUpload,
    removeCustomImage,
    getPreviewStyle,
    resetToDefault,
    allWallpapers
  };
};

export const WallpaperUI = forwardRef(({ currentWallpaper: initialWallpaper, onClose, onSelect }, ref) => {
  const [showLibrary, setShowLibrary] = useState(false);
  const fileInputRef = useRef(null);
  const {
    currentWallpaper,
    setCurrentWallpaper,
    customImages,
    handleImageUpload,
    removeCustomImage,
    getPreviewStyle,
    allWallpapers
  } = useWallpaper(initialWallpaper);

  const selectFromLibrary = (wallpaper) => {
    setCurrentWallpaper(wallpaper);
    setShowLibrary(false);
  };

  const handleApply = () => {
    if (currentWallpaper) {
      onSelect(currentWallpaper);
    }
    onClose();
  };

  const handleRemoveCustomImage = (id, e) => {
    e.stopPropagation();
    removeCustomImage(id);
  };

  const handleFileChange = (e) => {
    handleImageUpload(e);
    // Reset the input to allow selecting the same file again
    e.target.value = null;
  };

  if (showLibrary) {
    return (
      <div className="imo-container">
        <div className="imo-modal" ref={ref}>
          <div className="imo-modal-header">
            <button className="imo-back-button" onClick={() => setShowLibrary(false)}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path d="M15 18L9 12L15 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
              </svg>
            </button>
            <div className="imo-modal-title">Wallpapers</div>
          </div>

          <div className="imo-library-grid">
            {wallpaperLibrary.map(wallpaper => {
              const matchingDefault = defaultWallpapers.find(w => w.id === wallpaper.id);
              return (
                <div
                  key={wallpaper.id}
                  className={`imo-library-item ${currentWallpaper?.id === wallpaper.id ? 'imo-selected' : ''}`}
                  onClick={() => selectFromLibrary(matchingDefault || wallpaper)}
                  style={getPreviewStyle(wallpaper)}
                >
                  {matchingDefault && (
                    <div className="imo-library-item-name">{matchingDefault.name}</div>
                  )}
                  {currentWallpaper?.id === wallpaper.id && (
                    <div className="imo-selection-check">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                        <path d="M20 6L9 17L4 12" stroke="white" strokeWidth="2" strokeLinecap="round"/>
                      </svg>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="imo-container">
      <div className="imo-modal" ref={ref}>
        <div className="imo-modal-header">
          <button className="imo-back-button" onClick={onClose}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path d="M15 18L9 12L15 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </button>
          <div className="imo-modal-title">Wallpaper</div>
        </div>

        <div className="imo-preview-area">
          <div 
            className="imo-preview-background"
            style={getPreviewStyle(currentWallpaper || defaultWallpapers[0])}
          >
            <div className="imo-chat-preview">
              <div className="imo-message imo-received">Hello there!</div>
              <div className="imo-message imo-sent">Hi! How are you?</div>
            </div>
          </div>
        </div>

        <div className="imo-wallpaper-selection">
          <div className="imo-wallpaper-scroll">
            {/* Modified upload button to match the second component */}
            <label className="imo-wallpaper-upload">
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                multiple
                style={{ display: 'none' }}
              />
              <div className="imo-upload-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  <path d="M12 5V19M5 12H19" stroke="#007AFF" strokeWidth="2" strokeLinecap="round"/>
                </svg>
              </div>
              <div className="imo-upload-label">Add Photo</div>
            </label>

            <button 
              className="imo-wallpaper-upload"
              onClick={() => setShowLibrary(true)}
            >
              <div className="imo-upload-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  <path d="M4 6H20M4 10H20M4 14H20M4 18H20" stroke="#007AFF" strokeWidth="2" strokeLinecap="round"/>
                </svg>
              </div>
              <div className="imo-upload-label">Library</div>
            </button>

            {allWallpapers.map(wallpaper => (
              <div
                key={wallpaper.id}
                className={`imo-wallpaper-thumbnail ${currentWallpaper?.id === wallpaper.id ? 'imo-selected' : ''}`}
                onClick={() => setCurrentWallpaper(wallpaper)}
                style={getPreviewStyle(wallpaper)}
              >
                {currentWallpaper?.id === wallpaper.id && (
                  <div className="imo-selection-check">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                      <path d="M20 6L9 17L4 12" stroke="white" strokeWidth="2" strokeLinecap="round"/>
                    </svg>
                  </div>
                )}
                {wallpaper.isCustom && (
                  <button 
                    className="imo-remove-button"
                    onClick={(e) => handleRemoveCustomImage(wallpaper.id, e)}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
                      <path d="M18 6L6 18M6 6L18 18" stroke="white" strokeWidth="2" strokeLinecap="round"/>
                    </svg>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="imo-button-group">
          <button 
            className="imo-apply-button"
            onClick={handleApply}
          >
            Apply
          </button>
        </div> 
      </div> 
    </div> 
  );
});

WallpaperUI.displayName = 'WallpaperUI';

export default WallpaperUI;