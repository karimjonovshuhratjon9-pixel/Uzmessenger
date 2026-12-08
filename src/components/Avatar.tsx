import React, { useState } from 'react';
import { Code2, Megaphone, Users } from 'lucide-react';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  type?: 'direct' | 'group' | 'channel';
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-xl',
};

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  isOnline,
  type = 'direct',
}) => {
  const [imgError, setImgError] = useState(false);

  const initials = (name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="relative inline-flex shrink-0">
      {src && !imgError ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover ring-1 ring-slate-200 dark:ring-white/10`}
        />
      ) : (
        <div
          className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center font-display font-semibold text-white shadow-sm ${
            type === 'channel'
              ? 'bg-gradient-to-br from-indigo-600 to-violet-700'
              : type === 'group'
                ? 'bg-gradient-to-br from-blue-600 to-indigo-600'
                : 'bg-gradient-to-br from-[#5B5CE6] to-[#7C3AED]'
          }`}
        >
          {type === 'group' ? (
            <Users className="w-5 h-5" />
          ) : type === 'channel' ? (
            name.toLowerCase().includes('dev') ? (
              <Code2 className="w-5 h-5" />
            ) : (
              <Megaphone className="w-5 h-5" />
            )
          ) : (
            initials || 'U'
          )}
        </div>
      )}

      {isOnline === true && type === 'direct' && (
        <span
          aria-label="Onlayn"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#12122c]"
        />
      )}
    </div>
  );
};
