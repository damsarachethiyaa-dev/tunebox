import type React from 'react';

/** Makes a non-button element (a card, a row) work with the keyboard as well as the mouse */
export function pressable(onPress: (e: React.SyntheticEvent) => void, label?: string) {
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    onClick: (e: React.MouseEvent) => {
      // The second half of a double click: it would pause the song the first half just started
      if (e.detail > 1) return e.stopPropagation();
      onPress(e);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      onPress(e);
    },
  };
}
