import { useState } from 'react';

/** Side of the round avatar in px. Fixed, so a row never changes height when an image arrives. */
export const AVATAR_SIZE = 20;

type AvatarProps = {
  /** The snoovatar image URL, or null when the player has none or it is not known. */
  url: string | null;
};

/**
 * A small round player image shown before a username. It is decorative (the name is already
 * text), so it has no alt text. A neutral circle stands in when there is no URL or the image
 * fails to load.
 */
export const Avatar = ({ url }: AvatarProps) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const shape = 'shrink-0 rounded-full';
  const style = { width: AVATAR_SIZE, height: AVATAR_SIZE };
  if (url === null || url === failedUrl) {
    return (
      <span aria-hidden="true" className={`${shape} bg-line`} style={style} />
    );
  }
  return (
    <img
      src={url}
      alt=""
      width={AVATAR_SIZE}
      height={AVATAR_SIZE}
      loading="lazy"
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setFailedUrl(url)}
      className={`${shape} bg-line object-cover`}
      style={style}
    />
  );
};
