export interface UzSticker {
  id: string;
  label: string;
  emoji: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
}

export const UZ_STICKERS: UzSticker[] = [
  {
    id: 'salom',
    label: 'Salom!',
    emoji: '👋',
    bgFrom: '#5578FF',
    bgTo: '#38BDF8',
    accent: '#E0F2FE',
  },
  {
    id: 'rahmat',
    label: 'Rahmat!',
    emoji: '🙏',
    bgFrom: '#10B981',
    bgTo: '#0EA5E9',
    accent: '#D1FAE5',
  },
  {
    id: 'zor',
    label: 'Zoʻr!',
    emoji: '🔥',
    bgFrom: '#F59E0B',
    bgTo: '#EF4444',
    accent: '#FEF3C7',
  },
  {
    id: 'ajoyib',
    label: 'Ajoyib!',
    emoji: '🚀',
    bgFrom: '#7C3AED',
    bgTo: '#5578FF',
    accent: '#EDE9FE',
  },
  {
    id: 'choy',
    label: 'Choy ichamizmi?',
    emoji: '🫖',
    bgFrom: '#0EA5E9',
    bgTo: '#10B981',
    accent: '#CCFBF1',
  },
  {
    id: 'kutyapman',
    label: 'Kutyapman...',
    emoji: '⏳',
    bgFrom: '#6366F1',
    bgTo: '#9B79F7',
    accent: '#E0E7FF',
  },
  {
    id: 'tabrik',
    label: 'Tabriklayman!',
    emoji: '🎉',
    bgFrom: '#EC4899',
    bgTo: '#8B5CF6',
    accent: '#FCE7F3',
  },
  {
    id: 'xop',
    label: 'Xoʻp boʻladi',
    emoji: '👌',
    bgFrom: '#2563EB',
    bgTo: '#06B6D4',
    accent: '#DBEAFE',
  },
  {
    id: 'omad',
    label: 'Omad!',
    emoji: '⭐',
    bgFrom: '#F97316',
    bgTo: '#F59E0B',
    accent: '#FFEDD5',
  },
  {
    id: 'qoyil',
    label: 'Qoyil!',
    emoji: '👏',
    bgFrom: '#8B5CF6',
    bgTo: '#3B82F6',
    accent: '#EDE9FE',
  },
  {
    id: 'samarqand',
    label: 'Samarqand',
    emoji: '🕌',
    bgFrom: '#0284C7',
    bgTo: '#6366F1',
    accent: '#E0F2FE',
  },
  {
    id: 'yaxshi',
    label: 'Hammasi yaxshi',
    emoji: '😊',
    bgFrom: '#14B8A6',
    bgTo: '#3B82F6',
    accent: '#CCFBF1',
  },
];

export function parseStickerBody(raw: string): UzSticker | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.id) {
      const found = UZ_STICKERS.find((s) => s.id === parsed.id);
      if (found) return found;
    }
    if (parsed?.label && parsed?.emoji) {
      return {
        id: String(parsed.id || 'custom'),
        label: String(parsed.label),
        emoji: String(parsed.emoji),
        bgFrom: String(parsed.bgFrom || '#5578FF'),
        bgTo: String(parsed.bgTo || '#9B79F7'),
        accent: '#E0E7FF',
      };
    }
  } catch {}
  return null;
}
