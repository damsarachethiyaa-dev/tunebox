import React from 'react';
import { useApp } from '../context/AppContext';
import { HomeFilledIcon, HomeOutlineIcon, LibraryBooksIcon, SearchIcon, HeartFilledIcon } from './Icons';

/** Bottom navigation, shown on phones only */
export const MobileTabs: React.FC = () => {
  const { route, navigate, mobileLibraryOpen, setMobileLibraryOpen, setRightPanelMode } = useApp();
  const at = (page: string) => !mobileLibraryOpen && route.page === page;
  const go = (page: 'home' | 'search' | 'liked') => () => navigate({ page });

  return (
    <nav className="mobile-tabs" aria-label="Main">
      <button className={at('home') ? 'active' : ''} aria-current={at('home') ? 'page' : undefined} onClick={go('home')}>
        {at('home') ? <HomeFilledIcon size={24} /> : <HomeOutlineIcon size={24} />}
        <span>Home</span>
      </button>
      <button className={at('search') ? 'active' : ''} aria-current={at('search') ? 'page' : undefined} onClick={go('search')}>
        <SearchIcon size={24} />
        <span>Search</span>
      </button>
      <button className={at('liked') ? 'active' : ''} aria-current={at('liked') ? 'page' : undefined} onClick={go('liked')}>
        <HeartFilledIcon size={24} />
        <span>Liked</span>
      </button>
      <button
        className={mobileLibraryOpen ? 'active' : ''}
        aria-expanded={mobileLibraryOpen}
        onClick={() => {
          setRightPanelMode('hidden');
          setMobileLibraryOpen(!mobileLibraryOpen);
        }}
      >
        <LibraryBooksIcon size={24} />
        <span>Library</span>
      </button>
    </nav>
  );
};
