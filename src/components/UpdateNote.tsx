import React, { useState } from 'react';
import { isPutOff, putOff, useUpdate } from '../data/update';
import { CloseIcon } from './Icons';

/** At the top of the home page, once per new version */
export const UpdateNote: React.FC = () => {
  const update = useUpdate();
  const [, redraw] = useState(0);
  if (!update || isPutOff(update.version)) return null;
  return (
    <div className="update-note" role="status">
      <span>
        <strong>TuneBox {update.version} is here.</strong> Your songs and settings stay.
      </span>
      <a className="key-save" href={update.url} target="_blank" rel="noreferrer">
        Download
      </a>
      <button
        className="update-later"
        aria-label="Not now"
        title="Not now"
        onClick={() => {
          putOff(update.version);
          redraw((n) => n + 1);
        }}
      >
        <CloseIcon size={14} />
      </button>
    </div>
  );
};
