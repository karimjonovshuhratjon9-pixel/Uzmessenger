import type { UzbekistanRegionId } from '../types/messenger.ts';

export interface UzbekistanRegionSpec {
  id: UzbekistanRegionId;
  name: string;
  landmark: string;
  description: string;
  kind: 'standard' | 'image' | 'illustration';
  imageUrl?: string;
  accentStops: [string, string];
  lightTint: string;
  darkTint: string;
}

export const UZBEKISTAN_REGIONS: UzbekistanRegionSpec[] = [
  {
    id: 'standard',
    name: 'Standart',
    landmark: 'Neytral neon fon',
    description: 'Toza va sokin UzMessenger standart bezagi',
    kind: 'standard',
    accentStops: ['#5578FF', '#9B79F7'],
    lightTint: 'from-[#ECEFF7] via-[#F5F6FA] to-[#E9EDF6]',
    darkTint: 'from-[#0d0e28] via-[#0a0a1e] to-[#151238]',
  },
  {
    id: 'toshkent_shahar',
    name: 'Toshkent shahri',
    landmark: 'Hazrati Imom va poytaxt manzarasi',
    description: 'Zamonaviy Toshkent silueti va Hazrati Imom gumbazlari',
    kind: 'image',
    imageUrl: '/src/assets/images/tashkent_skyline_light_1796724149456.jpg',
    accentStops: ['#5578FF', '#7B8BFF'],
    lightTint: 'from-[#E8EEFF] via-[#F5F7FC] to-[#EAE8FB]',
    darkTint: 'from-[#101438] via-[#0c0d26] to-[#1a143e]',
  },
  {
    id: 'samarqand',
    name: 'Samarqand viloyati',
    landmark: 'Registon va Shohi Zinda',
    description: 'Registon maydoni va moviy naqshinkor madrasalar',
    kind: 'image',
    imageUrl: '/src/assets/images/samarkand_twilight_sidebar_1796724149242.jpg',
    accentStops: ['#4C6FFF', '#9B79F7'],
    lightTint: 'from-[#E5ECFF] via-[#F2F5FC] to-[#ECE8FB]',
    darkTint: 'from-[#10123a] via-[#0c0c27] to-[#1c1340]',
  },
  {
    id: 'buxoro',
    name: 'Buxoro viloyati',
    landmark: 'Ark qalʼasi va Minorai Kalon',
    description: 'Minorai Kalon va koʻhna Ark devorlarining oqshom yogʻdusi',
    kind: 'image',
    imageUrl: '/src/assets/images/region_buxoro_ark_1796751521938.jpg',
    accentStops: ['#5578FF', '#8E72F5'],
    lightTint: 'from-[#EAEEFC] via-[#F5F6FA] to-[#EEEAFA]',
    darkTint: 'from-[#121536] via-[#0c0d24] to-[#1a153a]',
  },
  {
    id: 'xorazm',
    name: 'Xorazm viloyati',
    landmark: 'Ichan qalʼa va Kalta Minor',
    description: 'Xiva qalʼasi va firuzarang Kalta Minor minorasi',
    kind: 'image',
    imageUrl: '/src/assets/images/region_xorazm_ichan_1796751521474.jpg',
    accentStops: ['#3E8BFF', '#9B79F7'],
    lightTint: 'from-[#E5EFFB] via-[#F4F7FC] to-[#EDE9FA]',
    darkTint: 'from-[#0e1938] via-[#0b0e26] to-[#18143c]',
  },
  {
    id: 'fargona',
    name: 'Fargʻona viloyati',
    landmark: 'Xudoyorxon saroyi va Margʻilon',
    description: 'Qoʻqon saroyining naqshinkor peshtoqi va bogʻlari',
    kind: 'image',
    imageUrl: '/src/assets/images/region_fargona_saroy_1796751521971.jpg',
    accentStops: ['#5B74FF', '#9B79F7'],
    lightTint: 'from-[#E9EEFC] via-[#F5F6FA] to-[#ECE8FA]',
    darkTint: 'from-[#131438] via-[#0b0c24] to-[#1e143e]',
  },
  {
    id: 'qashqadaryo',
    name: 'Qashqadaryo viloyati',
    landmark: 'Oqsaroy va Shahrisabz',
    description: 'Shahrisabz Oqsaroy peshtoqi va Hisor tizmasi etaklari',
    kind: 'image',
    imageUrl: '/src/assets/images/region_qashqadaryo_oqsaroy_1796751522033.jpg',
    accentStops: ['#5578FF', '#8B6FF0'],
    lightTint: 'from-[#E7ECFB] via-[#F5F6FA] to-[#ECE9FA]',
    darkTint: 'from-[#101434] via-[#0b0c22] to-[#191439]',
  },
  {
    id: 'toshkent_vil',
    name: 'Toshkent viloyati',
    landmark: 'Chimyon, Chorvoq va Amirsoy',
    description: 'Chotqol togʻ tizmasi va zumrad Chorvoq suvlari',
    kind: 'image',
    imageUrl: '/src/assets/images/region_toshkent_chimgan_1796751521496.jpg',
    accentStops: ['#4E7FFF', '#7D82F7'],
    lightTint: 'from-[#E4EEFC] via-[#F3F6FB] to-[#EAEBFB]',
    darkTint: 'from-[#0d193a] via-[#0b0e26] to-[#16173d]',
  },
  {
    id: 'qoraqalpogiston',
    name: 'Qoraqalpogʻiston Respublikasi',
    landmark: 'Moʻynoq va Savitskiy muzeyi',
    description: 'Moʻynoq kengliklari va Nukus madaniy ufqlari',
    kind: 'image',
    imageUrl: '/src/assets/images/region_qoraqalpogiston_moynoq_1796751523281.jpg',
    accentStops: ['#5578FF', '#9B79F7'],
    lightTint: 'from-[#E9EEFC] via-[#F5F6FA] to-[#ECE8F9]',
    darkTint: 'from-[#111538] via-[#0b0c24] to-[#1a143a]',
  },
  {
    id: 'andijon',
    name: 'Andijon viloyati',
    landmark: 'Bobur bogʻi va Andijon',
    description: 'Bogʻi Bobur shiyponlari va yashil adirlar manzarasi',
    kind: 'illustration',
    accentStops: ['#5578FF', '#9B79F7'],
    lightTint: 'from-[#E7EDFC] via-[#F4F6FB] to-[#ECE8FA]',
    darkTint: 'from-[#101438] via-[#0a0c24] to-[#19133d]',
  },
  {
    id: 'jizzax',
    name: 'Jizzax viloyati',
    landmark: 'Zomin togʻlari',
    description: 'Zomin archazorlari, togʻ choʻqqilari va salqin shabada',
    kind: 'illustration',
    accentStops: ['#4A7DFF', '#8E79F7'],
    lightTint: 'from-[#E5EEFC] via-[#F4F7FC] to-[#EBEAF9]',
    darkTint: 'from-[#0e1738] via-[#0a0c24] to-[#17163c]',
  },
  {
    id: 'namangan',
    name: 'Namangan viloyati',
    landmark: 'Axsikent va Namangan bogʻlari',
    description: 'Qadimiy Axsikent qalʼasi va gullar shahri bogʻlari',
    kind: 'illustration',
    accentStops: ['#5C78FF', '#9B79F7'],
    lightTint: 'from-[#EAEFFC] via-[#F5F6FA] to-[#EEE8FA]',
    darkTint: 'from-[#12143a] via-[#0b0c26] to-[#1d1440]',
  },
  {
    id: 'navoiy',
    name: 'Navoiy viloyati',
    landmark: 'Sarmishsoy va tarixiy yodgorliklar',
    description: 'Sarmishsoy darasi qoyalari va Nurota togʻ tizmasi',
    kind: 'illustration',
    accentStops: ['#5578FF', '#8776F5'],
    lightTint: 'from-[#E8EEFB] via-[#F5F6FA] to-[#ECEAF9]',
    darkTint: 'from-[#101436] via-[#0b0c24] to-[#18153b]',
  },
  {
    id: 'sirdaryo',
    name: 'Sirdaryo viloyati',
    landmark: 'Sirdaryo tabiati va maskanlari',
    description: 'Keng Sirdaryo mavjlari va sokin choʻl ufqlari',
    kind: 'illustration',
    accentStops: ['#4E84FF', '#9179F7'],
    lightTint: 'from-[#E5EFFC] via-[#F4F7FC] to-[#ECEAF9]',
    darkTint: 'from-[#0e183a] via-[#0a0d26] to-[#17163e]',
  },
  {
    id: 'surxondaryo',
    name: 'Surxondaryo viloyati',
    landmark: 'Fayoztepa va qadimiy Termiz',
    description: 'Fayoztepa meʼmoriy gumbazi va Boysun togʻ silsilasi',
    kind: 'illustration',
    accentStops: ['#5E76FF', '#9B79F7'],
    lightTint: 'from-[#EAEFFB] via-[#F5F6FA] to-[#EEE9FA]',
    darkTint: 'from-[#131438] via-[#0b0c24] to-[#1c143d]',
  },
];

export const REGION_MAP: Record<UzbekistanRegionId, UzbekistanRegionSpec> =
  UZBEKISTAN_REGIONS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<UzbekistanRegionId, UzbekistanRegionSpec>,
  );

export function getRegionSpec(regionId?: string | null): UzbekistanRegionSpec {
  if (regionId && regionId in REGION_MAP) {
    return REGION_MAP[regionId as UzbekistanRegionId];
  }
  return REGION_MAP.standard;
}

const preloadedUrls = new Set<string>();

export function preloadRegionAsset(regionId?: string | null): void {
  const spec = getRegionSpec(regionId);
  if (!spec.imageUrl || preloadedUrls.has(spec.imageUrl) || typeof Image === 'undefined') return;
  preloadedUrls.add(spec.imageUrl);
  const img = new Image();
  img.src = spec.imageUrl;
}
