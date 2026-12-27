import React, { useEffect, useRef, useState } from 'react';
import { useApp, type Route } from '../context/AppContext';
import { useAlerts } from '../data/alerts';
import { useEscape } from '../hooks/useEscape';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { usePresence } from '../hooks/usePresence';
import { AlertsPanel } from './Alerts';
import { Avatar } from './Avatar';
import {
  BellFilledIcon,
  BellIcon,
  BrowseFilledIcon,
  BrowseOutlineIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  HomeFilledIcon,
  HomeOutlineIcon,
  InfoIcon,
  PersonIcon,
  SearchIcon,
  SettingsGearIcon,
  TuneBoxMark,
} from './Icons';

const MENU: { label: string; route: Route; icon: React.FC<{ size?: number }> }[] = [
  { label: 'Profile', route: { page: 'profile' }, icon: PersonIcon },
  { label: "What's new", route: { page: 'whats-new' }, icon: BellIcon },
  { label: 'Settings', route: { page: 'preferences' }, icon: SettingsGearIcon },
  { label: 'About and privacy', route: { page: 'about' }, icon: InfoIcon },
];

export const TopNav: React.FC = () => {
  const { isPlaying, route, navigate, goBack, goForward, canGoBack, canGoForward, searchQuery, setSearchQuery, displayName } =
    useApp();
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState<'menu' | 'alerts' | null>(null);
  const menu = usePresence(open === 'menu', 140);
  const alerts = usePresence(open === 'alerts', 160);
  const unread = useAlerts().filter((a) => !a.read).length;
  const isSmall = useMediaQuery('(max-width: 860px)');
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const onSearch = route.page === 'search';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  useEscape(open !== null, () => setOpen(null));

  return (
    <header className="top-nav">
      <div className="top-nav-left">
        <button className="brand-logo-btn" aria-label="TuneBox home" title="TuneBox" onClick={() => navigate({ page: 'home' })}>
          <TuneBoxMark size={34} playing={isPlaying} />
          <span className="brand-word-subtle">TuneBox</span>
        </button>
        <div className="history-nav-btns">
          <button className="history-btn" aria-label="Go back" disabled={!canGoBack} onClick={goBack}>
            <ChevronLeftIcon size={16} />
          </button>
          <button className="history-btn" aria-label="Go forward" disabled={!canGoForward} onClick={goForward}>
            <ChevronRightIcon size={16} />
          </button>
        </div>
      </div>

      <div className="top-nav-center">
        <button
          className={`home-circle-btn ${route.page === 'home' ? 'active' : ''}`}
          aria-label="Home"
          title="Home"
          onClick={() => navigate({ page: 'home' })}
        >
          {route.page === 'home' ? <HomeFilledIcon size={22} /> : <HomeOutlineIcon size={22} />}
        </button>
        <div className="search-bar-wrap">
          <form
            className={`search-form ${focused ? 'focused' : ''}`}
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              navigate({ page: 'search' });
              inputRef.current?.blur();
            }}
          >
            <span className="search-icon-lead">
              <SearchIcon size={22} />
            </span>
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="search"
              className="search-input"
              placeholder={isSmall ? 'Search' : 'What do you want to play?'}
              aria-label="Search songs, artists and playlists"
              value={searchQuery}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={(e) => e.key === 'Escape' && inputRef.current?.blur()}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!onSearch) navigate({ page: 'search' });
              }}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery('');
                  inputRef.current?.focus();
                }}
              >
                <CloseIcon size={16} />
              </button>
            )}
            <span className="search-divider" />
            <button
              type="button"
              className={`browse-icon-btn ${onSearch ? 'active' : ''}`}
              aria-label="Browse genres"
              title="Browse genres"
              onClick={() => {
                setSearchQuery('');
                navigate({ page: 'search' });
              }}
            >
              {onSearch ? <BrowseFilledIcon size={22} /> : <BrowseOutlineIcon size={22} />}
            </button>
          </form>
        </div>
      </div>

      <div className="top-nav-right" ref={menuRef}>
        <button
          className={`nav-icon-btn bell ${open === 'alerts' || route.page === 'whats-new' ? 'active' : ''}`}
          aria-label={unread > 0 ? `Alerts, ${unread} new` : 'Alerts'}
          title="Alerts"
          aria-haspopup="dialog"
          aria-expanded={open === 'alerts'}
          onClick={() => {
            // No room beside the video on a phone, so there it is a page
            if (isSmall) navigate({ page: 'whats-new' });
            else setOpen((now) => (now === 'alerts' ? null : 'alerts'));
          }}
        >
          {open === 'alerts' ? <BellFilledIcon size={20} /> : <BellIcon size={20} />}
          {unread > 0 && (
            <span className="bell-count" key={unread}>
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
        <button
          className="avatar-ring-btn"
          aria-label={`Menu for ${displayName}`}
          aria-haspopup="menu"
          aria-expanded={open === 'menu'}
          title={displayName}
          onClick={() => setOpen((now) => (now === 'menu' ? null : 'menu'))}
        >
          <Avatar className="avatar-inner" />
        </button>
        {alerts.shown && (
          <div className={`alerts-pop ${alerts.closing ? 'closing' : ''}`}>
            <AlertsPanel onClose={() => setOpen(null)} />
          </div>
        )}
        {menu.shown && (
          <div className={`account-menu ${menu.closing ? 'closing' : ''}`} role="menu">
            <div className="account-who">
              <Avatar />
              <span>
                <strong>{displayName}</strong>
                On this device
              </span>
            </div>
            {MENU.map(({ label, route: to, icon: Glyph }) => (
              <button
                key={label}
                role="menuitem"
                className="account-menu-item"
                onClick={() => {
                  setOpen(null);
                  navigate(to);
                }}
              >
                <Glyph size={18} />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
};
