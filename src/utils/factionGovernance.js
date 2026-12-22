/*
 * Pure domain catalog & rules for Faction Cultures (15), Ideologies (6 + Sub-Ideologies),
 * and Government Types (4).
 *
 * Shared by the server API routes, economy engine, preview server, and React/Preact UI.
 * Zero DOM or database dependencies so every rule is deterministically unit-tested.
 */

export const DEFAULT_FACTION_CULTURE = 'european';
export const DEFAULT_FACTION_IDEOLOGY = 'monarchism';
export const DEFAULT_FACTION_SUB_IDEOLOGY = 'feudal_monarchy';
export const DEFAULT_FACTION_GOVERNMENT = 'monarchy';

export const MIN_DEMOCRACY_TERM_DAYS = 14;
export const MAX_DEMOCRACY_TERM_DAYS = 60;
export const DEFAULT_DEMOCRACY_TERM_DAYS = 30;

export const STANDARD_MAX_NAP_TRIBUTE = 25;
export const LIBERAL_DEMOCRACY_MAX_NAP_TRIBUTE = 45;

export const SOCIALISM_DIPLOMACY_DISCOUNT_MULTIPLIER = 0.5;
export const SOCIALISM_TAX_BONUS_PERCENT = 3;
export const DEMOCRACY_TAX_BONUS_PERCENT = 1;

export const FACTION_RANK_CODES = Object.freeze([
  'chiefdom',
  'tribe',
  'baronship',
  'princedom',
  'horde',
  'kingdom',
  'great-kingdom',
  'empire',
]);

export const FACTION_CULTURES = Object.freeze([
  {
    id: 'european',
    name: 'European',
    shortLabel: 'European',
    tagline: 'Feudal courts, chivalric orders, and continental crowns.',
    portraitUrl: '/assets/factions/european_prince.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'fleur_crown',
    theme: {
      accent: '#3b82f6',
      accentStrong: '#1d4ed8',
      accentSoft: 'rgba(59, 130, 246, 0.14)',
      border: 'rgba(96, 165, 250, 0.42)',
      headerBg: 'linear-gradient(135deg, #102042 0%, #1e3a8a 58%, #273c75 100%)',
      surfaceTint: 'rgba(30, 58, 138, 0.08)',
      gold: '#e5c07b',
    },
    ranks: {
      chiefdom: 'Hamlet',
      tribe: 'Barony',
      baronship: 'County',
      princedom: 'Principality',
      horde: 'Grand Duchy',
      kingdom: 'Kingdom',
      'great-kingdom': 'High Kingdom',
      empire: 'Imperium',
    },
    roles: {
      owner: 'Sovereign',
      leader: 'Chancellor',
      deputy: 'Marshal',
      officer: 'Baron',
      member: 'Citizen',
    },
  },
  {
    id: 'anglo_saxon',
    name: 'Anglo-Saxon',
    shortLabel: 'Anglo-Saxon',
    tagline: 'Crown realms, earldoms, and maritime parliaments.',
    portraitUrl: '/assets/factions/anglo_lion_king.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'crowned_lion',
    theme: {
      accent: '#dc2626',
      accentStrong: '#991b1b',
      accentSoft: 'rgba(220, 38, 38, 0.14)',
      border: 'rgba(239, 68, 68, 0.42)',
      headerBg: 'linear-gradient(135deg, #3b0d14 0%, #7f1d1d 55%, #991b1b 100%)',
      surfaceTint: 'rgba(153, 27, 27, 0.08)',
      gold: '#f5c451',
    },
    ranks: {
      chiefdom: 'Shire',
      tribe: 'Thegnship',
      baronship: 'Earldom',
      princedom: 'Dukedom',
      horde: 'Commonwealth',
      kingdom: 'Kingdom',
      'great-kingdom': 'United Crown',
      empire: 'Imperial Crown',
    },
    roles: {
      owner: 'Monarch',
      leader: 'Lord Chancellor',
      deputy: 'Earl',
      officer: 'Thegn',
      member: 'Freeman',
    },
  },
  {
    id: 'hungarian',
    name: 'Hungarian',
    shortLabel: 'Hungarian',
    tagline: 'Carpathian horsemen, apostolic crowns, and fortress voivodes.',
    portraitUrl: '/assets/factions/hungarian_king.jpg',
    portraitPosition: '50% 22%',
    emblemId: 'apostolic_cross',
    theme: {
      accent: '#15803d',
      accentStrong: '#166534',
      accentSoft: 'rgba(21, 128, 61, 0.15)',
      border: 'rgba(74, 222, 128, 0.36)',
      headerBg: 'linear-gradient(135deg, #2b0f12 0%, #7f1d1d 48%, #14532d 100%)',
      surfaceTint: 'rgba(21, 128, 61, 0.08)',
      gold: '#eab308',
    },
    ranks: {
      chiefdom: 'Nemzetség',
      tribe: 'Törzs',
      baronship: 'Ispánság',
      princedom: 'Fejedelemség',
      horde: 'Vajdaság',
      kingdom: 'Királyság',
      'great-kingdom': 'Apostoli Királyság',
      empire: 'Birodalom',
    },
    roles: {
      owner: 'Király',
      leader: 'Nádor',
      deputy: 'Vajda',
      officer: 'Ispán',
      member: 'Vitéz',
    },
  },
  {
    id: 'french',
    name: 'French',
    shortLabel: 'French',
    tagline: 'Imperial eagles, grand marshals, and gilded Parisian courts.',
    portraitUrl: '/assets/factions/french_napoleon.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'imperial_eagle',
    theme: {
      accent: '#2563eb',
      accentStrong: '#1e40af',
      accentSoft: 'rgba(37, 99, 235, 0.16)',
      border: 'rgba(212, 175, 55, 0.5)',
      headerBg: 'linear-gradient(135deg, #0b1636 0%, #172f6e 60%, #1d3d8f 100%)',
      surfaceTint: 'rgba(23, 47, 110, 0.09)',
      gold: '#d4af37',
    },
    ranks: {
      chiefdom: 'Seigneurie',
      tribe: 'Châtellenie',
      baronship: 'Comté',
      princedom: 'Duché',
      horde: 'Consulat',
      kingdom: 'Royaume',
      'great-kingdom': 'Grand Royaume',
      empire: 'Empire Français',
    },
    roles: {
      owner: 'Empereur',
      leader: 'Maréchal',
      deputy: 'Duc',
      officer: 'Capitaine',
      member: 'Citoyen',
    },
  },
  {
    id: 'german',
    name: 'German',
    shortLabel: 'German',
    tagline: 'Electoral princedoms, iron eagles, and imperial diets.',
    portraitUrl: '/assets/factions/imperial_eagle_emperor.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'double_eagle',
    theme: {
      accent: '#d97706',
      accentStrong: '#b45309',
      accentSoft: 'rgba(217, 119, 6, 0.15)',
      border: 'rgba(245, 158, 11, 0.48)',
      headerBg: 'linear-gradient(135deg, #111318 0%, #1f2430 55%, #3d2c0f 100%)',
      surfaceTint: 'rgba(217, 119, 6, 0.08)',
      gold: '#f59e0b',
    },
    ranks: {
      chiefdom: 'Mark',
      tribe: 'Grafschaft',
      baronship: 'Landgrafschaft',
      princedom: 'Fürstentum',
      horde: 'Kurfürstentum',
      kingdom: 'Königreich',
      'great-kingdom': 'Großreich',
      empire: 'Kaiserreich',
    },
    roles: {
      owner: 'Kaiser',
      leader: 'Kanzler',
      deputy: 'Kurfürst',
      officer: 'Graf',
      member: 'Bürger',
    },
  },
  {
    id: 'latinx',
    name: 'Latinx',
    shortLabel: 'Latinx',
    tagline: 'Sunburst republics, cabildos, and Andean-Atlantic banners.',
    portraitUrl: '/assets/factions/latinx_liberator.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'sol_de_mayo',
    theme: {
      accent: '#ea580c',
      accentStrong: '#c2410c',
      accentSoft: 'rgba(234, 88, 12, 0.15)',
      border: 'rgba(251, 146, 60, 0.45)',
      headerBg: 'linear-gradient(135deg, #431407 0%, #9a3412 58%, #0f4c5c 100%)',
      surfaceTint: 'rgba(234, 88, 12, 0.08)',
      gold: '#fbbf24',
    },
    ranks: {
      chiefdom: 'Pueblo',
      tribe: 'Cabildo',
      baronship: 'Capitanía',
      princedom: 'Virreinato',
      horde: 'Confederación',
      kingdom: 'Reino',
      'great-kingdom': 'Gran Mancomunidad',
      empire: 'Imperio Austral',
    },
    roles: {
      owner: 'Caudillo',
      leader: 'Comandante',
      deputy: 'Intendente',
      officer: 'Capitán',
      member: 'Compañero',
    },
  },
  {
    id: 'slavic',
    name: 'Slavic',
    shortLabel: 'Slavic',
    tagline: 'Boyar assemblies, kremlin citadels, and northern crowns.',
    portraitUrl: '/assets/factions/slavic_tsar.jpg',
    portraitPosition: '50% 20%',
    emblemId: 'slavic_star',
    theme: {
      accent: '#0284c7',
      accentStrong: '#0369a1',
      accentSoft: 'rgba(2, 132, 199, 0.15)',
      border: 'rgba(56, 189, 248, 0.42)',
      headerBg: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 55%, #4c1d24 100%)',
      surfaceTint: 'rgba(2, 132, 199, 0.08)',
      gold: '#e2b757',
    },
    ranks: {
      chiefdom: 'Obshchina',
      tribe: 'Volost',
      baronship: 'Boyardom',
      princedom: 'Knyazhestvo',
      horde: 'Voivodeship',
      kingdom: 'Tsardom',
      'great-kingdom': 'Great Tsardom',
      empire: 'Imperiya',
    },
    roles: {
      owner: 'Tsar',
      leader: 'Knyaz',
      deputy: 'Boyar',
      officer: 'Voevoda',
      member: 'Druzhinnik',
    },
  },
  {
    id: 'islamic',
    name: 'Islamic',
    shortLabel: 'Islamic',
    tagline: 'Scholars of the crescent, emirates, and house of wisdom.',
    portraitUrl: '/assets/factions/islamic_caliph.jpg',
    portraitPosition: '50% 22%',
    emblemId: 'crescent_star',
    theme: {
      accent: '#059669',
      accentStrong: '#047857',
      accentSoft: 'rgba(5, 150, 105, 0.15)',
      border: 'rgba(52, 211, 153, 0.42)',
      headerBg: 'linear-gradient(135deg, #052e16 0%, #065f46 58%, #0f4c3a 100%)',
      surfaceTint: 'rgba(5, 150, 105, 0.08)',
      gold: '#f0c44d',
    },
    ranks: {
      chiefdom: 'Qabila',
      tribe: 'Sheikhdom',
      baronship: 'Wilayah',
      princedom: 'Emirate',
      horde: 'Mamlukate',
      kingdom: 'Sultanate',
      'great-kingdom': 'High Sultanate',
      empire: 'Caliphate',
    },
    roles: {
      owner: 'Caliph',
      leader: 'Grand Vizier',
      deputy: 'Emir',
      officer: 'Qadi',
      member: 'Mujahid',
    },
  },
  {
    id: 'ottoman',
    name: 'Ottoman',
    shortLabel: 'Ottoman',
    tagline: 'Sublime Porte, imperial domes, and crimson tughra banners.',
    portraitUrl: '/assets/factions/ottoman_sultan.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'ottoman_crescent',
    theme: {
      accent: '#e11d48',
      accentStrong: '#be123c',
      accentSoft: 'rgba(225, 29, 72, 0.15)',
      border: 'rgba(244, 63, 94, 0.45)',
      headerBg: 'linear-gradient(135deg, #3b0712 0%, #881337 56%, #7c2d12 100%)',
      surfaceTint: 'rgba(190, 18, 60, 0.09)',
      gold: '#f4c553',
    },
    ranks: {
      chiefdom: 'Oba',
      tribe: 'Beylik',
      baronship: 'Sanjak',
      princedom: 'Eyalet',
      horde: 'Pashalik',
      kingdom: 'Sultanate',
      'great-kingdom': 'Sublime Porte',
      empire: 'Devlet-i Aliyye',
    },
    roles: {
      owner: 'Padishah',
      leader: 'Sadrazam',
      deputy: 'Pasha',
      officer: 'Bey',
      member: 'Sipahi',
    },
  },
  {
    id: 'iranian',
    name: 'Iranian',
    shortLabel: 'Iranian',
    tagline: 'Turquoise domes, satrapies, and lion-and-sun dynasties.',
    portraitUrl: '/assets/factions/iranian_shah.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'persian_sun',
    theme: {
      accent: '#0891b2',
      accentStrong: '#0e7490',
      accentSoft: 'rgba(8, 145, 178, 0.16)',
      border: 'rgba(34, 211, 238, 0.44)',
      headerBg: 'linear-gradient(135deg, #083344 0%, #155e75 55%, #713f12 100%)',
      surfaceTint: 'rgba(8, 145, 178, 0.08)',
      gold: '#f5c451',
    },
    ranks: {
      chiefdom: 'Dehistan',
      tribe: 'Ostan',
      baronship: 'Marzbanate',
      princedom: 'Satrapy',
      horde: 'Atabegate',
      kingdom: 'Shahdom',
      'great-kingdom': 'High Shahdom',
      empire: 'Shahanshahate',
    },
    roles: {
      owner: 'Shahanshah',
      leader: 'Vazir-e Azam',
      deputy: 'Satrap',
      officer: 'Sardar',
      member: 'Sarbaz',
    },
  },
  {
    id: 'central_asian_turkic',
    name: 'Central Asian Turkic',
    shortLabel: 'Central Asian Turkic',
    tagline: 'Eternal blue sky, steppe banners, and kurultai riders.',
    portraitUrl: '/assets/factions/turkic_khagan.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'steppe_tamga',
    theme: {
      accent: '#0ea5e9',
      accentStrong: '#0284c7',
      accentSoft: 'rgba(14, 165, 233, 0.16)',
      border: 'rgba(56, 189, 248, 0.48)',
      headerBg: 'linear-gradient(135deg, #0c2340 0%, #0369a1 56%, #854d0e 100%)',
      surfaceTint: 'rgba(14, 165, 233, 0.08)',
      gold: '#fbbf24',
    },
    ranks: {
      chiefdom: 'Aul',
      tribe: 'Boy',
      baronship: 'Il',
      princedom: 'Ulus',
      horde: 'Orda',
      kingdom: 'Khanate',
      'great-kingdom': 'Great Khanate',
      empire: 'Khaganate',
    },
    roles: {
      owner: 'Khagan',
      leader: 'Yabgu',
      deputy: 'Tegin',
      officer: 'Noyan',
      member: 'Alp',
    },
  },
  {
    id: 'chinese',
    name: 'Chinese',
    shortLabel: 'Chinese',
    tagline: 'Jade seals, dragon banners, and the Mandate of Heaven.',
    portraitUrl: '/assets/factions/east_asian_emperor.jpg',
    portraitPosition: '50% 16%',
    emblemId: 'jade_dragon',
    theme: {
      accent: '#dc2626',
      accentStrong: '#b91c1c',
      accentSoft: 'rgba(220, 38, 38, 0.16)',
      border: 'rgba(234, 179, 8, 0.55)',
      headerBg: 'linear-gradient(135deg, #450a0a 0%, #991b1b 52%, #854d0e 100%)',
      surfaceTint: 'rgba(185, 28, 28, 0.08)',
      gold: '#facc15',
    },
    ranks: {
      chiefdom: 'Xian',
      tribe: 'Jun',
      baronship: 'Commandery',
      princedom: 'Vassal State',
      horde: 'Protectorate',
      kingdom: 'Wangguo',
      'great-kingdom': 'Middle Kingdom',
      empire: 'Celestial Empire',
    },
    roles: {
      owner: 'Huangdi',
      leader: 'Zaixiang',
      deputy: 'Wang',
      officer: 'Mandarin',
      member: 'Retainer',
    },
  },
  {
    id: 'far_eastern',
    name: 'Far Eastern',
    shortLabel: 'Far Eastern',
    tagline: 'Island citadels, shogunate clans, and crimson lacquer crests.',
    portraitUrl: '/assets/factions/far_eastern_shogun.jpg',
    portraitPosition: '50% 22%',
    emblemId: 'rising_mon',
    theme: {
      accent: '#7c3aed',
      accentStrong: '#6d28d9',
      accentSoft: 'rgba(124, 58, 237, 0.15)',
      border: 'rgba(196, 181, 253, 0.44)',
      headerBg: 'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 54%, #9f1239 100%)',
      surfaceTint: 'rgba(109, 40, 217, 0.08)',
      gold: '#f5d061',
    },
    ranks: {
      chiefdom: 'Mura',
      tribe: 'Clan',
      baronship: 'Domain',
      princedom: 'Daimyate',
      horde: 'Bakufu',
      kingdom: 'Shogunate',
      'great-kingdom': 'Grand Shogunate',
      empire: 'Imperial Realm',
    },
    roles: {
      owner: 'Shogun',
      leader: 'Karo',
      deputy: 'Daimyo',
      officer: 'Hatamoto',
      member: 'Samurai',
    },
  },
  {
    id: 'indian',
    name: 'Indian',
    shortLabel: 'Indian',
    tagline: 'Saffron standards, chakra wheels, and golden princely courts.',
    portraitUrl: '/assets/factions/indian_maharaja.jpg',
    portraitPosition: '50% 20%',
    emblemId: 'dharma_chakra',
    theme: {
      accent: '#f59e0b',
      accentStrong: '#d97706',
      accentSoft: 'rgba(245, 158, 11, 0.16)',
      border: 'rgba(251, 191, 36, 0.5)',
      headerBg: 'linear-gradient(135deg, #451a03 0%, #b45309 52%, #7c2d12 100%)',
      surfaceTint: 'rgba(217, 119, 6, 0.09)',
      gold: '#fde047',
    },
    ranks: {
      chiefdom: 'Grama',
      tribe: 'Janapada',
      baronship: 'Thikana',
      princedom: 'Rajasthani',
      horde: 'Mahajanapada',
      kingdom: 'Rajya',
      'great-kingdom': 'Maharajya',
      empire: 'Samrajya',
    },
    roles: {
      owner: 'Maharajadhiraja',
      leader: 'Peshwa',
      deputy: 'Raja',
      officer: 'Senapati',
      member: 'Kshatriya',
    },
  },
  {
    id: 'native_american',
    name: 'Native American',
    shortLabel: 'Native American',
    tagline: 'Great councils, confederacies, and sun-carved stone citadels.',
    portraitUrl: '/assets/factions/native_american_chief.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'sun_feather',
    theme: {
      accent: '#0d9488',
      accentStrong: '#0f766e',
      accentSoft: 'rgba(13, 148, 136, 0.16)',
      border: 'rgba(45, 212, 191, 0.45)',
      headerBg: 'linear-gradient(135deg, #134e4a 0%, #0f766e 52%, #9a3412 100%)',
      surfaceTint: 'rgba(13, 148, 136, 0.08)',
      gold: '#fbbf24',
    },
    ranks: {
      chiefdom: 'Band',
      tribe: 'Tribe',
      baronship: 'Clan Council',
      princedom: 'Caciquedom',
      horde: 'Great League',
      kingdom: 'Confederacy',
      'great-kingdom': 'High Confederacy',
      empire: 'Tawantinsuyu',
    },
    roles: {
      owner: 'Great Chief',
      leader: 'Sachem',
      deputy: 'War Chief',
      officer: 'Elder',
      member: 'Brave',
    },
  },
  {
    id: 'armenian',
    name: 'Armenian',
    shortLabel: 'Armenian',
    tagline: 'Highland citadels beneath Mount Ararat, royal nakharar houses, and carved stone monasteries.',
    portraitUrl: '/assets/factions/armenian_king.jpg',
    bannerUrl: '/assets/factions/armenian_banner.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'armenian_eternity',
    theme: {
      accent: '#d9483b',
      accentStrong: '#9f1d22',
      accentSoft: 'rgba(217, 72, 59, 0.16)',
      border: 'rgba(242, 168, 75, 0.48)',
      headerBg: 'linear-gradient(135deg, rgba(127, 29, 29, 0.84) 0%, rgba(30, 58, 138, 0.78) 54%, rgba(194, 106, 26, 0.80) 100%), url("/assets/factions/armenian_banner.jpg") center / cover no-repeat',
      surfaceTint: 'rgba(217, 72, 59, 0.08)',
      gold: '#f59e0b',
    },
    ranks: {
      chiefdom: 'Gyugh',
      tribe: 'Gavar',
      baronship: 'Nakhararutyun',
      princedom: 'Ishkhanutyun',
      horde: 'Sparapetutyun',
      kingdom: 'Tagavorutyun',
      'great-kingdom': 'Mets Hayk',
      empire: 'Haykakan Kaysrutyun',
    },
    roles: {
      owner: 'Tagavor',
      leader: 'Sparapet',
      deputy: 'Ishkhan',
      officer: 'Nakharar',
      member: 'Azat',
    },
  },
]);

export const FACTION_IDEOLOGIES = Object.freeze([
  {
    id: 'monarchism',
    name: 'Monarchism',
    isDefault: true,
    tagline: 'Crown legitimacy rooted in dynasty, realm tradition, and noble hierarchy.',
    portraitUrl: '/assets/factions/ideology_monarchism.jpg',
    portraitPosition: '50% 20%',
    emblemId: 'crown',
    accent: '#eab308',
    allowedGovernments: ['monarchy'],
    defaultGovernment: 'monarchy',
    modifiers: [
      'Default sovereign ideology with culture-specific crown traditions.',
      'Adopts Monarchy governance with standard taxation and succession.',
    ],
    subIdeologies: [
      { id: 'feudal_monarchy', name: 'Feudal Monarchy', cultureHint: 'european', description: 'Vassal oaths, baronial estates, and chivalric fealty.' },
      { id: 'absolute_monarchy', name: 'Absolute Monarchy', cultureHint: 'french', description: 'Centralized royal sovereignty invested directly in the Crown.' },
      { id: 'constitutional_monarchy', name: 'Constitutional Monarchy', cultureHint: 'anglo_saxon', description: 'Crown majesty balanced by charter, peers, and parliament.' },
      { id: 'elective_monarchy', name: 'Apostolic & Elective Monarchy', cultureHint: 'hungarian', description: 'Royal crown confirmed by the diet of magnates and estates.' },
      { id: 'imperial_monarchy', name: 'Imperial Kaiserreich', cultureHint: 'german', description: 'Federated princely realm unified beneath an imperial eagle.' },
      { id: 'viceroyalty_monarchy', name: 'Viceroyal Crown', cultureHint: 'latinx', description: 'Transoceanic crown authority governed through regional viceroys.' },
      { id: 'tsardom', name: 'Tsardom', cultureHint: 'slavic', description: 'Autocratic imperial realm anchored in boyar and crown service.' },
      { id: 'caliphate', name: 'Caliphate', cultureHint: 'islamic', description: 'Sacred dynastic stewardship uniting emirates under one banner.' },
      { id: 'sultanate', name: 'Sultanate', cultureHint: 'ottoman', description: 'Imperial Sublime Porte uniting provinces beneath the Padishah.' },
      { id: 'shahdom', name: 'Shahdom', cultureHint: 'iranian', description: 'King of Kings presiding over ancient satrapies and royal courts.' },
      { id: 'khanate', name: 'Khanate', cultureHint: 'central_asian_turkic', description: 'Steppe sovereignty ratified by banner lords and the kurultai.' },
      { id: 'celestial_empire', name: 'Celestial Empire', cultureHint: 'chinese', description: 'Mandate of Heaven exercised through imperial examination halls.' },
      { id: 'shogunate', name: 'Shogunate', cultureHint: 'far_eastern', description: 'Military regency coordinating daimyo clans under the imperial court.' },
      { id: 'maharajadhiraja', name: 'Raj / Maharajadhiraja', cultureHint: 'indian', description: 'Great King of Kings presiding over federated princely realms.' },
      { id: 'chieftaincy', name: 'Paramount Chieftaincy', cultureHint: 'native_american', description: 'Hereditary paramount leadership guided by ancestral councils.' },
      { id: 'armenian_kingdom', name: 'Armenian Kingdom', cultureHint: 'armenian', description: 'Bagratid and Artaxiad highland crown uniting royal nakharar houses beneath Mount Ararat.' },
    ],
  },
  {
    id: 'democracy',
    name: 'Democracy',
    isDefault: false,
    tagline: 'Popular mandate, constitutional charters, and elected leadership.',
    portraitUrl: '/assets/factions/democracy_republic.jpg',
    portraitPosition: '50% 16%',
    emblemId: 'olive_sun',
    accent: '#38bdf8',
    allowedGovernments: ['democracy'],
    defaultGovernment: 'democracy',
    modifiers: [
      'Exclusive to Democracy government (elected leaders on 2-week to 2-month terms).',
      'Liberal sub-ideologies can demand up to 45 coins/day in NAP tribute.',
    ],
    subIdeologies: [
      { id: 'kemalism', name: 'Kemalism', description: 'Modernizing civic republic founded on sovereignty of the nation and reform.', isLiberal: false },
      { id: 'liberal_democracy', name: 'Liberal Democracy', description: 'Free-market constitutional republic. Unlocks up to 45 coins/day NAP tribute.', isLiberal: true },
      { id: 'classical_liberalism', name: 'Classical Liberalism', description: 'Commercial liberty and treaty leverage. Unlocks up to 45 coins/day NAP tribute.', isLiberal: true },
      { id: 'market_liberalism', name: 'Market Liberal Democracy', description: 'Trade-driven democratic bloc. Unlocks up to 45 coins/day NAP tribute.', isLiberal: true },
      { id: 'social_democracy', name: 'Social Democracy', description: 'Parliamentary welfare state balancing civic markets and labor rights.', isLiberal: false },
      { id: 'parliamentary_republic', name: 'Parliamentary Republic', description: 'Cabinet accountability led by an elected faction assembly.', isLiberal: false },
      { id: 'presidential_republic', name: 'Presidential Republic', description: 'Directly elected executive serving fixed constitutional terms.', isLiberal: false },
      { id: 'christian_democracy', name: 'Christian Democracy', description: 'Communitarian civic tradition grounded in social solidarity.', isLiberal: false },
      { id: 'conservative_democracy', name: 'Conservative Democracy', description: 'Institutional continuity, prudent governance, and ordered liberty.', isLiberal: false },
      { id: 'civic_republicanism', name: 'Civic Republicanism', description: 'Active citizen participation and balanced public institutions.', isLiberal: false },
    ],
  },
  {
    id: 'communism',
    name: 'Communism',
    isDefault: false,
    tagline: 'Revolutionary vanguardism, collective property, and proletarian solidarity.',
    portraitUrl: '/assets/factions/communism_lenin.jpg',
    portraitPosition: '50% 14%',
    emblemId: 'gear_wheat',
    accent: '#ef4444',
    allowedGovernments: ['commune'],
    defaultGovernment: 'commune',
    modifiers: [
      'Exclusive to Commune government (tax-free collective rule).',
      'NAP "Collectivize" clause: seizes 50% of enemy treasury + 50% of top 2 richest enemy players (25% Commune treasury, 75% split to members).',
    ],
    subIdeologies: [
      { id: 'marxism_leninism', name: 'Marxism-Leninism', description: 'Disciplined vanguard organization and planned collective industry.' },
      { id: 'trotskyism', name: 'Trotskyism', description: 'Permanent international revolution and militant workers’ committees.' },
      { id: 'maoism', name: 'Maoism', description: 'Mass-line mobilization anchored in protracted frontier campaigns.' },
      { id: 'council_communism', name: 'Council Communism', description: 'Direct factory and builder councils replacing centralized bureaucracy.' },
      { id: 'titoism', name: 'Titoism', description: 'Self-managed worker communes with non-aligned foreign diplomacy.' },
      { id: 'eurocommunism', name: 'Eurocommunism', description: 'Pluralist transition toward socialist collective institutions.' },
      { id: 'left_communism', name: 'Left Communism', description: 'Anti-parliamentary revolutionary purity and strict class autonomy.' },
      { id: 'juche', name: 'Juche', description: 'Absolute self-reliance in defense, treasury, and canvas mobilization.' },
      { id: 'luxemburgism', name: 'Luxemburgism', description: 'Spontaneous mass strike solidarity and democratic revolutionary councils.' },
    ],
  },
  {
    id: 'socialism',
    name: 'Socialism',
    isDefault: false,
    tagline: 'Cooperative unions, organized labor, and shared public wealth.',
    portraitUrl: '/assets/factions/ideology_socialism.jpg',
    portraitPosition: '50% 16%',
    emblemId: 'rose_gear',
    accent: '#f43f5e',
    allowedGovernments: ['democracy'],
    defaultGovernment: 'democracy',
    modifiers: [
      'Exclusive to Democracy government (elected leaders with stacked tax authority).',
      '50% lower cost to found a Union (15 coins) and declare War (45 coins).',
      '+3% higher daily tax rate across both Faction taxes and Union daily dues.',
    ],
    subIdeologies: [
      { id: 'democratic_socialism', name: 'Democratic Socialism', description: 'Public ownership and cooperative economics under democratic oversight.' },
      { id: 'syndicalism', name: 'Syndicalism', description: 'Federated pixel guilds and militant trade unions directing production.' },
      { id: 'market_socialism', name: 'Market Socialism', description: 'Worker-owned enterprises competing within a cooperative treasury.' },
      { id: 'agrarian_socialism', name: 'Agrarian Socialism', description: 'Territorial commons and frontier communes cultivating shared lands.' },
      { id: 'guild_socialism', name: 'Guild Socialism', description: 'Autonomous artisan guilds managing canvas craftsmanship and trade.' },
      { id: 'reformist_socialism', name: 'Fabian / Reformist Socialism', description: 'Gradualist institutional reform expanding collective public budgets.' },
      { id: 'eco_socialism', name: 'Eco-Socialism', description: 'Sustainable commons protecting shared territories from exploitation.' },
      { id: 'libertarian_socialism', name: 'Libertarian Socialism', description: 'Decentralized federations balancing worker autonomy and solidarity.' },
    ],
  },
  {
    id: 'anarchism',
    name: 'Anarchism',
    isDefault: false,
    tagline: 'No masters, free communes, and direct-action confederations.',
    portraitUrl: '/assets/factions/ideology_anarchism.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'circle_a',
    accent: '#fb923c',
    allowedGovernments: ['commune'],
    defaultGovernment: 'commune',
    modifiers: [
      'Exclusive to Commune government (0% taxation).',
      'NAP "Plunder" clause: seizes 10% of every opposing faction member’s gold and distributes it among Anarchist members.',
    ],
    subIdeologies: [
      { id: 'anarcho_communism', name: 'Anarcho-Communism', description: 'Free communes sharing all spoils by mutual aid without taxation.' },
      { id: 'anarcho_syndicalism', name: 'Anarcho-Syndicalism', description: 'Direct-action unions organizing collective raids and mutual defense.' },
      { id: 'mutualism', name: 'Mutualism', description: 'Reciprocal free exchange and federated artisans without state rulers.' },
      { id: 'individualist_anarchism', name: 'Individualist Anarchism', description: 'Sovereign free individuals allied strictly by voluntary pact.' },
      { id: 'green_anarchism', name: 'Green Anarchism', description: 'Autonomous bioregional communes dismantling centralized hierarchies.' },
      { id: 'insurrectionary_anarchism', name: 'Insurrectionary Anarchism', description: 'Informal affinity bands striking swiftly against rival treasuries.' },
      { id: 'platformism', name: 'Platformism', description: 'Tightly coordinated anarchist federation with tactical unity.' },
    ],
  },
  {
    id: 'fascism',
    name: 'Fascism',
    isDefault: false,
    tagline: 'Iron discipline, militarized command, and uncompromising state supremacy.',
    portraitUrl: '/assets/factions/tyranny_autocrat.jpg',
    portraitPosition: '50% 15%',
    emblemId: 'iron_bastion',
    accent: '#b91c1c',
    allowedGovernments: ['tyranny'],
    defaultGovernment: 'tyranny',
    modifiers: [
      'Exclusive to Tyranny government (faction leadership can never be transferred).',
      'NAP "Treasury Confiscation" clause: seizes 50% of the opposing faction’s treasury.',
    ],
    subIdeologies: [
      { id: 'classical_fascism', name: 'Classical Fascism', description: 'Total state mobilization subordinating all banners to the supreme command.' },
      { id: 'national_syndicalism', name: 'National Syndicalism', description: 'Militarized producer syndicates aligned under nationalist command.' },
      { id: 'falangism', name: 'Falangism', description: 'Rigid hierarchical order fused with militant territorial expansion.' },
      { id: 'corporatism', name: 'State Corporatism', description: 'Regimented state-directed guilds funding continuous war readiness.' },
      { id: 'ultranationalist_militarism', name: 'Ultranationalist Militarism', description: 'Supreme martial doctrine prioritizing conquest and war reparations.' },
      { id: 'clerical_fascism', name: 'Clerical Fascism', description: 'Authoritarian creed binding traditional hierarchy to iron state power.' },
      { id: 'integralism', name: 'Integralism', description: 'Organic authoritarian unity demanding absolute loyalty to the leader.' },
    ],
  },
]);

export const FACTION_GOVERNMENTS = Object.freeze([
  {
    id: 'monarchy',
    name: 'Monarchy',
    isDefault: true,
    tagline: 'Sovereign founder-led governance with traditional succession and taxation.',
    portraitUrl: '/assets/factions/ideology_monarchism.jpg',
    portraitPosition: '50% 20%',
    emblemId: 'crown',
    accent: '#eab308',
    rules: [
      'Exclusive to Monarchism factions.',
      'Standard leadership transfer and rank-based daily taxation.',
    ],
  },
  {
    id: 'democracy',
    name: 'Democracy',
    isDefault: false,
    tagline: 'Periodic faction elections with constitutional term limits and +1% tax authority.',
    portraitUrl: '/assets/factions/democracy_republic.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'olive_sun',
    accent: '#38bdf8',
    rules: [
      'After the founder’s initial term, the Faction Leader is chosen by member elections.',
      'Term length configurable between 2 weeks (14 days) and 2 months (60 days).',
      '+1% higher maximum daily faction tax rate.',
    ],
  },
  {
    id: 'commune',
    name: 'Commune',
    isDefault: false,
    tagline: 'Egalitarian tax-free collective available to Communism and Anarchism.',
    portraitUrl: '/assets/factions/communism_lenin.jpg',
    portraitPosition: '50% 18%',
    emblemId: 'gear_wheat',
    accent: '#f97316',
    rules: [
      'Available to Communism and Anarchism factions.',
      'Cannot collect faction income or wealth taxes (0% enforced).',
    ],
  },
  {
    id: 'tyranny',
    name: 'Tyranny',
    isDefault: false,
    tagline: 'Absolute autocratic rule exclusive to Fascism where command never passes hands.',
    portraitUrl: '/assets/factions/tyranny_autocrat.jpg',
    portraitPosition: '50% 15%',
    emblemId: 'iron_bastion',
    accent: '#dc2626',
    rules: [
      'Exclusive to Fascism factions.',
      'Faction leadership cannot be transferred to another player.',
    ],
  },
]);

export const CULTURE_BY_ID = Object.freeze(
  Object.fromEntries(FACTION_CULTURES.map((c) => [c.id, c])),
);

export const IDEOLOGY_BY_ID = Object.freeze(
  Object.fromEntries(FACTION_IDEOLOGIES.map((i) => [i.id, i])),
);

export const GOVERNMENT_BY_ID = Object.freeze(
  Object.fromEntries(FACTION_GOVERNMENTS.map((g) => [g.id, g])),
);

export function getCultureById(cultureId) {
  const key = String(cultureId || '').trim().toLowerCase();
  return CULTURE_BY_ID[key] || CULTURE_BY_ID[DEFAULT_FACTION_CULTURE];
}

export function getIdeologyById(ideologyId) {
  const key = String(ideologyId || '').trim().toLowerCase();
  return IDEOLOGY_BY_ID[key] || IDEOLOGY_BY_ID[DEFAULT_FACTION_IDEOLOGY];
}

export function getSubIdeologyById(ideologyId, subIdeologyId) {
  const ideology = getIdeologyById(ideologyId);
  const key = String(subIdeologyId || '').trim().toLowerCase();
  return ideology.subIdeologies.find((sub) => sub.id === key) || null;
}

export function getDefaultSubIdeologyFor(ideologyId, cultureId = DEFAULT_FACTION_CULTURE) {
  const ideology = getIdeologyById(ideologyId);
  if (ideology.id === 'monarchism' && cultureId) {
    const hinted = ideology.subIdeologies.find((sub) => sub.cultureHint === cultureId);
    if (hinted) return hinted;
  }
  return ideology.subIdeologies[0];
}

export function getGovernmentById(governmentType) {
  const key = String(governmentType || '').trim().toLowerCase();
  return GOVERNMENT_BY_ID[key] || GOVERNMENT_BY_ID[DEFAULT_FACTION_GOVERNMENT];
}

export function getAllowedGovernmentsForIdeology(ideologyId) {
  const ideology = getIdeologyById(ideologyId);
  return ideology.allowedGovernments.slice();
}

export function getDefaultGovernmentForIdeology(ideologyId) {
  const ideology = getIdeologyById(ideologyId);
  if (ideology.defaultGovernment && ideology.allowedGovernments.includes(ideology.defaultGovernment)) {
    return ideology.defaultGovernment;
  }
  return ideology.allowedGovernments[0] || DEFAULT_FACTION_GOVERNMENT;
}

export function clampElectionTermDays(days) {
  const num = Number(days);
  if (!Number.isFinite(num)) return DEFAULT_DEMOCRACY_TERM_DAYS;
  return Math.max(MIN_DEMOCRACY_TERM_DAYS, Math.min(MAX_DEMOCRACY_TERM_DAYS, Math.round(num)));
}

/**
 * Validates and normalizes a complete Faction Culture / Ideology / Sub-Ideology / Government selection.
 * Used on both client wizard validation and server faction creation.
 */
export function validateFactionGovernanceSelection(input = {}) {
  const cultureKey = String(input.culture || DEFAULT_FACTION_CULTURE).trim().toLowerCase();
  const culture = CULTURE_BY_ID[cultureKey];
  if (!culture) {
    return { ok: false, error: 'Select a valid faction culture.' };
  }

  const ideologyKey = String(input.ideology || DEFAULT_FACTION_IDEOLOGY).trim().toLowerCase();
  const ideology = IDEOLOGY_BY_ID[ideologyKey];
  if (!ideology) {
    return { ok: false, error: 'Select a valid faction ideology.' };
  }

  const rawSub = String(input.subIdeology || '').trim().toLowerCase();
  const subIdeology = ideology.subIdeologies.find((s) => s.id === rawSub) || null;
  if (!subIdeology) {
    return {
      ok: false,
      error: `Select a valid sub-ideology for ${ideology.name}.`,
    };
  }

  const rawGov = String(input.governmentType || ideology.defaultGovernment || DEFAULT_FACTION_GOVERNMENT)
    .trim()
    .toLowerCase();
  const government = GOVERNMENT_BY_ID[rawGov];
  if (!government) {
    return { ok: false, error: 'Select a valid government type.' };
  }
  if (!ideology.allowedGovernments.includes(government.id)) {
    const allowedLabels = ideology.allowedGovernments
      .map((gid) => GOVERNMENT_BY_ID[gid]?.name || gid)
      .join(' or ');
    return {
      ok: false,
      error: `${ideology.name} factions can only adopt ${allowedLabels} government.`,
    };
  }

  let electionTermDays = DEFAULT_DEMOCRACY_TERM_DAYS;
  if (government.id === 'democracy' && input.electionTermDays !== undefined && input.electionTermDays !== null && input.electionTermDays !== '') {
    const parsedDays = Number(input.electionTermDays);
    if (!Number.isFinite(parsedDays) || parsedDays < MIN_DEMOCRACY_TERM_DAYS || parsedDays > MAX_DEMOCRACY_TERM_DAYS) {
      return {
        ok: false,
        error: `Democratic election terms must be between ${MIN_DEMOCRACY_TERM_DAYS} days (2 weeks) and ${MAX_DEMOCRACY_TERM_DAYS} days (2 months).`,
      };
    }
    electionTermDays = Math.round(parsedDays);
  }

  return {
    ok: true,
    value: {
      culture: culture.id,
      ideology: ideology.id,
      subIdeology: subIdeology.id,
      governmentType: government.id,
      electionTermDays,
    },
  };
}

/**
 * Localizes a faction tier/rank code (e.g., 'chiefdom', 'kingdom', 'empire') for a culture.
 */
export function getLocalizedFactionRankTitle(cultureId, rankCode, fallbackTitle = 'Chiefdom') {
  const culture = getCultureById(cultureId);
  const code = String(rankCode || '').trim().toLowerCase();
  if (code && culture.ranks[code]) {
    return culture.ranks[code];
  }
  return fallbackTitle || culture.ranks.chiefdom || 'Chiefdom';
}

/**
 * Localizes internal faction role titles (SQL roles + legacy powerlevel names) for a culture.
 */
export function getLocalizedFactionRoleTitle(cultureId, roleKey) {
  const culture = getCultureById(cultureId);
  const key = String(roleKey || 'member').trim().toLowerCase();
  if (culture.roles[key]) return culture.roles[key];
  if (key === 'sovereign') return culture.roles.owner;
  if (key === 'magistrate') return culture.roles.leader;
  if (key === 'noble') return culture.roles.officer;
  if (key === 'peasant') return culture.roles.member;
  return culture.roles.member;
}

/**
 * Returns CSS custom properties object to theme public and private faction menus.
 */
export function getCultureThemeStyle(cultureId) {
  const culture = getCultureById(cultureId);
  return {
    '--fc-accent': culture.theme.accent,
    '--fc-accent-strong': culture.theme.accentStrong,
    '--fc-accent-soft': culture.theme.accentSoft,
    '--fc-border': culture.theme.border,
    '--fc-header-bg': culture.theme.headerBg,
    '--fc-surface-tint': culture.theme.surfaceTint,
    '--fc-gold': culture.theme.gold,
  };
}

/**
 * Returns whether a faction's ideology + sub-ideology is a Liberal Democracy variant.
 */
export function isLiberalDemocracy(ideologyId, subIdeologyId) {
  const ideology = getIdeologyById(ideologyId);
  if (ideology.id !== 'democracy') return false;
  const sub = getSubIdeologyById(ideology.id, subIdeologyId);
  return Boolean(sub && sub.isLiberal);
}

/**
 * Computes the maximum daily NAP tribute a proposing faction can demand.
 * Liberal Democratic sub-ideologies can demand up to 45 coins/day; all others cap at 25 coins/day.
 */
export function getMaxNapTributePerDay({ ideology, subIdeology } = {}) {
  return isLiberalDemocracy(ideology, subIdeology)
    ? LIBERAL_DEMOCRACY_MAX_NAP_TRIBUTE
    : STANDARD_MAX_NAP_TRIBUTE;
}

/**
 * Returns special ideology-exclusive NAP clause types available to a proposing faction.
 */
export function getAllowedNapSpecialClauses(ideologyId) {
  const id = String(ideologyId || '').trim().toLowerCase();
  if (id === 'communism') return ['collectivize'];
  if (id === 'anarchism') return ['plunder'];
  if (id === 'fascism') return ['treasury_confiscation'];
  return [];
}

/**
 * Computes effective maximum faction daily income tax rate:
 * - Commune government: strictly 0% (cannot collect taxes)
 * - Base rank cap + Socialism (+3%) + Democracy government (+1%)
 */
export function getEffectiveFactionMaxTaxRate({
  baseMaxTaxRate = 3,
  ideology = DEFAULT_FACTION_IDEOLOGY,
  governmentType = DEFAULT_FACTION_GOVERNMENT,
} = {}) {
  const gov = String(governmentType || DEFAULT_FACTION_GOVERNMENT).trim().toLowerCase();
  if (gov === 'commune') return 0;

  let bonus = 0;
  if (String(ideology || '').trim().toLowerCase() === 'socialism') {
    bonus += SOCIALISM_TAX_BONUS_PERCENT;
  }
  if (gov === 'democracy') {
    bonus += DEMOCRACY_TAX_BONUS_PERCENT;
  }
  const base = Math.max(0, Number(baseMaxTaxRate) || 0);
  return Math.min(100, base + bonus);
}

/**
 * Computes effective maximum faction daily wealth tax cap:
 * - Commune government: strictly 0%
 * - Socialism: +3% bonus (if base > 0)
 */
export function getEffectiveFactionMaxWealthTaxRate({
  baseMaxWealthTaxRate = 2,
  ideology = DEFAULT_FACTION_IDEOLOGY,
  governmentType = DEFAULT_FACTION_GOVERNMENT,
} = {}) {
  const gov = String(governmentType || DEFAULT_FACTION_GOVERNMENT).trim().toLowerCase();
  if (gov === 'commune') return 0;
  const base = Math.max(0, Number(baseMaxWealthTaxRate) || 0);
  const socialismBonus = String(ideology || '').trim().toLowerCase() === 'socialism'
    ? SOCIALISM_TAX_BONUS_PERCENT
    : 0;
  return Math.min(100, base + socialismBonus);
}

/**
 * Computes effective Union daily dues percent:
 * - Standard Union: 1%
 * - Socialist Union (founder faction has Socialism ideology): 1% + 3% = 4%
 */
export function getEffectiveUnionDuesPercent({
  basePercent = 1,
  founderIdeology = DEFAULT_FACTION_IDEOLOGY,
} = {}) {
  const base = Math.max(0, Number(basePercent) || 0);
  const isSocialist = String(founderIdeology || '').trim().toLowerCase() === 'socialism';
  return base + (isSocialist ? SOCIALISM_TAX_BONUS_PERCENT : 0);
}

/**
 * Computes diplomatic action cost (Union creation, War declaration, Union war approval).
 * Socialism receives a 50% discount.
 */
export function getEffectiveDiplomaticCost(baseCost, ideologyId) {
  const base = Math.max(0, Math.floor(Number(baseCost) || 0));
  if (String(ideologyId || '').trim().toLowerCase() === 'socialism') {
    return Math.max(1, Math.floor(base * SOCIALISM_DIPLOMACY_DISCOUNT_MULTIPLIER));
  }
  return base;
}

/**
 * Checks whether faction leadership/ownership can be transferred.
 * Tyranny factions strictly forbid leadership transfer.
 */
export function canTransferFactionLeadership(governmentType) {
  const gov = String(governmentType || DEFAULT_FACTION_GOVERNMENT).trim().toLowerCase();
  if (gov === 'tyranny') {
    return {
      allowed: false,
      reason: 'Tyranny factions cannot transfer leadership to another player.',
    };
  }
  return { allowed: true, reason: null };
}

/**
 * Pure deterministic calculation for Communism's "Collectivize" NAP clause:
 * - Seizes 50% of opposing faction's treasury
 * - Seizes 50% of the gold of the opposing faction's top 2 richest players
 * - Distributes 25% of total seized pool to the Communist faction's treasury
 * - Distributes 75% of total seized pool equally among Communist faction members
 *   (any integer rounding remainder is retained by the Commune treasury so zero coins are lost).
 */
export function calculateCollectivizeTransfer({
  targetTreasury = 0,
  targetMembers = [],
  communistMemberIds = [],
} = {}) {
  const safeTreasury = Math.max(0, Math.floor(Number(targetTreasury) || 0));
  const treasurySeized = Math.floor(safeTreasury * 0.5);

  const rankedTargets = (Array.isArray(targetMembers) ? targetMembers : [])
    .map((m) => ({
      userId: Number(m.userId ?? m.uid ?? m.id),
      balance: Math.max(0, Math.floor(Number(m.balance) || 0)),
    }))
    .filter((m) => Number.isSafeInteger(m.userId) && m.userId > 0 && m.balance > 0)
    .sort((a, b) => (b.balance - a.balance) || (a.userId - b.userId))
    .slice(0, 2);

  const playerDebits = rankedTargets
    .map((m) => ({
      userId: m.userId,
      amount: Math.floor(m.balance * 0.5),
    }))
    .filter((d) => d.amount > 0);

  const playersSeizedTotal = playerDebits.reduce((sum, d) => sum + d.amount, 0);
  const totalSeized = treasurySeized + playersSeizedTotal;

  const recipients = [...new Set(
    (Array.isArray(communistMemberIds) ? communistMemberIds : [])
      .map((id) => Number(id))
      .filter((id) => Number.isSafeInteger(id) && id > 0),
  )].sort((a, b) => a - b);

  if (totalSeized <= 0) {
    return {
      treasurySeized: 0,
      playerDebits: [],
      totalSeized: 0,
      communeTreasuryShare: 0,
      memberPayouts: [],
      perMemberAmount: 0,
    };
  }

  let communeTreasuryShare = Math.floor(totalSeized * 0.25);
  const memberPool = totalSeized - communeTreasuryShare;
  let perMemberAmount = 0;
  let memberPayouts = [];

  if (recipients.length > 0 && memberPool > 0) {
    perMemberAmount = Math.floor(memberPool / recipients.length);
    const distributed = perMemberAmount * recipients.length;
    const remainder = memberPool - distributed;
    communeTreasuryShare += remainder;
    if (perMemberAmount > 0) {
      memberPayouts = recipients.map((userId) => ({ userId, amount: perMemberAmount }));
    }
  } else {
    communeTreasuryShare = totalSeized;
  }

  return {
    treasurySeized,
    playerDebits,
    totalSeized,
    communeTreasuryShare,
    memberPayouts,
    perMemberAmount,
  };
}

/**
 * Pure deterministic calculation for Anarchism's "Plunder" NAP clause:
 * - Seizes 10% of the gold of every player in the opposing faction
 * - Distributes the plundered loot equally among Anarchist faction members
 *   (any remainder coins go 1-each to the first sorted members so 100% of loot goes to members).
 */
export function calculatePlunderTransfer({
  targetMembers = [],
  anarchistMemberIds = [],
} = {}) {
  const playerDebits = (Array.isArray(targetMembers) ? targetMembers : [])
    .map((m) => ({
      userId: Number(m.userId ?? m.uid ?? m.id),
      balance: Math.max(0, Math.floor(Number(m.balance) || 0)),
    }))
    .filter((m) => Number.isSafeInteger(m.userId) && m.userId > 0 && m.balance > 0)
    .sort((a, b) => a.userId - b.userId)
    .map((m) => ({
      userId: m.userId,
      amount: Math.floor(m.balance * 0.1),
    }))
    .filter((d) => d.amount > 0);

  const totalSeized = playerDebits.reduce((sum, d) => sum + d.amount, 0);

  const recipients = [...new Set(
    (Array.isArray(anarchistMemberIds) ? anarchistMemberIds : [])
      .map((id) => Number(id))
      .filter((id) => Number.isSafeInteger(id) && id > 0),
  )].sort((a, b) => a - b);

  if (totalSeized <= 0 || recipients.length === 0) {
    return {
      playerDebits,
      totalSeized,
      memberPayouts: [],
      perMemberBase: 0,
    };
  }

  const perMemberBase = Math.floor(totalSeized / recipients.length);
  const remainder = totalSeized - (perMemberBase * recipients.length);

  const memberPayouts = recipients
    .map((userId, index) => ({
      userId,
      amount: perMemberBase + (index < remainder ? 1 : 0),
    }))
    .filter((p) => p.amount > 0);

  return {
    playerDebits,
    totalSeized,
    memberPayouts,
    perMemberBase,
  };
}

/**
 * Pure deterministic calculation for Fascism's NAP "Treasury Confiscation" clause:
 * - Seizes 50% of the opposing faction's treasury into the Fascist faction's treasury.
 */
export function calculateFascistConfiscation({ targetTreasury = 0 } = {}) {
  const safeTreasury = Math.max(0, Math.floor(Number(targetTreasury) || 0));
  const amount = Math.floor(safeTreasury * 0.5);
  return {
    treasurySeized: amount,
    fascistTreasuryGain: amount,
  };
}

/**
 * Evaluates democratic election status and winner selection for Democracy factions.
 */
export function evaluateDemocraticElection({
  governmentType = DEFAULT_FACTION_GOVERNMENT,
  termEndsAt = null,
  electionTermDays = DEFAULT_DEMOCRACY_TERM_DAYS,
  nowMs = Date.now(),
  votes = [],
  incumbentOwnerId = null,
} = {}) {
  const isDemocracy = String(governmentType || '').trim().toLowerCase() === 'democracy';
  const clampedTermDays = clampElectionTermDays(electionTermDays);
  if (!isDemocracy) {
    return {
      isDemocracy: false,
      termDays: clampedTermDays,
      electionDue: false,
      msRemaining: 0,
      winnerUserId: null,
      tally: [],
    };
  }

  const endMs = termEndsAt ? new Date(termEndsAt).getTime() : 0;
  const validEnd = Number.isFinite(endMs) && endMs > 0;
  const msRemaining = validEnd ? Math.max(0, endMs - nowMs) : 0;
  const electionDue = !validEnd || nowMs >= endMs;

  const counts = new Map();
  (Array.isArray(votes) ? votes : []).forEach((v) => {
    const candidateId = Number(v.candidateUserId ?? v.candidateId);
    if (Number.isSafeInteger(candidateId) && candidateId > 0) {
      counts.set(candidateId, (counts.get(candidateId) || 0) + 1);
    }
  });

  const tally = [...counts.entries()]
    .map(([candidateUserId, voteCount]) => ({ candidateUserId, voteCount }))
    .sort((a, b) => {
      if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
      // Tie-breaker: incumbent retains office if tied; otherwise lowest userId deterministically
      if (incumbentOwnerId && a.candidateUserId === Number(incumbentOwnerId)) return -1;
      if (incumbentOwnerId && b.candidateUserId === Number(incumbentOwnerId)) return 1;
      return a.candidateUserId - b.candidateUserId;
    });

  return {
    isDemocracy: true,
    termDays: clampedTermDays,
    electionDue,
    msRemaining,
    winnerUserId: tally.length > 0 ? tally[0].candidateUserId : (incumbentOwnerId ? Number(incumbentOwnerId) : null),
    tally,
  };
}

export const MAX_FACTION_IDEOLOGY_CHANGES = 1;

/**
 * Pure domain validator for a faction's once-per-lifetime culture & ideology reform.
 * Enforces:
 * - Maximum 1 reform over the entire lifetime of the faction.
 * - Valid culture (defaults to existing culture when omitted), valid ideology,
 *   mandatory valid sub-ideology, and compatible government type.
 * - Must actually change the culture, ideology, sub-ideology, or government so the
 *   one-time reform is never wasted on a no-op.
 */
export function evaluateIdeologyChangeRequest({
  currentCulture = DEFAULT_FACTION_CULTURE,
  currentIdeology = DEFAULT_FACTION_IDEOLOGY,
  currentSubIdeology = DEFAULT_FACTION_SUB_IDEOLOGY,
  currentGovernmentType = DEFAULT_FACTION_GOVERNMENT,
  ideologyChangeCount = 0,
  nextCulture,
  nextIdeology,
  nextSubIdeology,
  nextGovernmentType,
  nextElectionTermDays,
} = {}) {
  const usedChanges = Math.max(0, Number(ideologyChangeCount) || 0);
  if (usedChanges >= MAX_FACTION_IDEOLOGY_CHANGES) {
    return {
      ok: false,
      code: 'LIMIT_REACHED',
      error: 'This faction has already used its one-time lifetime culture & ideology reform.',
    };
  }

  const curCulture = getCultureById(currentCulture).id;
  const rawNextCulture = nextCulture === undefined || nextCulture === null || String(nextCulture).trim() === ''
    ? curCulture
    : String(nextCulture).trim().toLowerCase();
  const targetIdeology = String(nextIdeology || '').trim().toLowerCase();
  const targetSub = String(nextSubIdeology || '').trim().toLowerCase();
  const resolvedGovernment = String(
    nextGovernmentType || getDefaultGovernmentForIdeology(targetIdeology),
  ).trim().toLowerCase();

  const validation = validateFactionGovernanceSelection({
    culture: rawNextCulture,
    ideology: targetIdeology,
    subIdeology: targetSub,
    governmentType: resolvedGovernment,
    electionTermDays: nextElectionTermDays,
  });
  if (!validation.ok) {
    return {
      ok: false,
      code: 'INVALID_SELECTION',
      error: validation.error,
    };
  }

  const curIdeo = String(currentIdeology || DEFAULT_FACTION_IDEOLOGY).trim().toLowerCase();
  const curSub = String(currentSubIdeology || DEFAULT_FACTION_SUB_IDEOLOGY).trim().toLowerCase();
  const curGov = String(currentGovernmentType || DEFAULT_FACTION_GOVERNMENT).trim().toLowerCase();

  if (
    validation.value.culture === curCulture
    && validation.value.ideology === curIdeo
    && validation.value.subIdeology === curSub
    && validation.value.governmentType === curGov
  ) {
    return {
      ok: false,
      code: 'NO_CHANGE',
      error: 'Select a different culture, ideology, sub-ideology, or government before confirming your one-time reform.',
    };
  }

  return {
    ok: true,
    value: {
      ...validation.value,
      nextIdeologyChangeCount: usedChanges + 1,
      remainingChanges: Math.max(0, MAX_FACTION_IDEOLOGY_CHANGES - (usedChanges + 1)),
    },
  };
}

/**
 * Pure domain validator for an individual player's personal profile ideology choice.
 * Players may either clear their ideology (null/empty) or choose one of the main ideologies
 * with an optional matching sub-ideology.
 */
export function validatePlayerIdeologySelection({
  ideology,
  subIdeology,
} = {}) {
  const rawIdeology = ideology === undefined || ideology === null
    ? ''
    : String(ideology).trim().toLowerCase();
  if (!rawIdeology) {
    return {
      ok: true,
      value: {
        ideology: null,
        subIdeology: null,
      },
    };
  }

  const ideoObj = IDEOLOGY_BY_ID[rawIdeology];
  if (!ideoObj) {
    return {
      ok: false,
      error: 'Select a valid personal ideology.',
    };
  }

  const rawSub = subIdeology === undefined || subIdeology === null
    ? ''
    : String(subIdeology).trim().toLowerCase();
  if (!rawSub) {
    return {
      ok: true,
      value: {
        ideology: ideoObj.id,
        subIdeology: null,
      },
    };
  }

  const subObj = ideoObj.subIdeologies.find((sub) => sub.id === rawSub) || null;
  if (!subObj) {
    return {
      ok: false,
      error: `Select a valid sub-ideology for ${ideoObj.name}.`,
    };
  }

  return {
    ok: true,
    value: {
      ideology: ideoObj.id,
      subIdeology: subObj.id,
    },
  };
}


