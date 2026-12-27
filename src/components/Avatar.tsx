import React from 'react';
import { useApp } from '../context/AppContext';

/** Their photo, or the first letter of their name */
export const Avatar: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { photo, displayName } = useApp();
  return <span className={`avatar ${className}`}>{photo ? <img src={photo} alt="" /> : displayName.charAt(0).toUpperCase()}</span>;
};
