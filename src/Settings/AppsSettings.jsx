import React, { useEffect, useRef } from 'react';
import { disposeAppsPage, renderAppsPage } from './AppsPage.js';

export const AppsSettings = () => {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    renderAppsPage({ container });
    return disposeAppsPage;
  }, []);

  return <div ref={containerRef} className="settings-page-content apps-settings-content" />;
};