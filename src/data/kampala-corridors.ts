import { Corridor } from '@/types/traffic';

const nowIso = () => new Date().toISOString();
const minutesAgoIso = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();

export const INITIAL_KAMPALA_CORRIDORS: Corridor[] = [
  {
    id: 'entebbe-rd',
    name: 'Entebbe Rd',
    segment: 'Zana to Clock Tower',
    direction: 'inbound',
    status: 'jammed',
    baselineStatus: 'clear',
    cause: 'Rush Hour',
    updatedAt: minutesAgoIso(6),
    center: [0.289, 32.573],
    coordinates: [
      [0.2585, 32.5625], // Zana
      [0.2735, 32.5678], // Najjanankumbi
      [0.2912, 32.5738], // Kibuye
      [0.3075, 32.5792], // Clock Tower
    ],
    bypasses: [
      {
        corridorId: 'salama-rd',
        name: 'Salama Rd',
        hint: 'Turn off at Kibuye/Zana via Salaama–Munyonyo Spur',
      },
      {
        corridorId: 'rubaga-rd',
        name: 'Rubaga Rd',
        hint: 'Divert at Kibuye–Ndeeba through Mengo',
      },
    ],
  },
  {
    id: 'rubaga-rd',
    name: 'Rubaga Rd',
    segment: 'Natete to Mengo',
    direction: 'inbound',
    status: 'clear',
    baselineStatus: 'clear',
    cause: null,
    updatedAt: nowIso(),
    center: [0.303, 32.548],
    coordinates: [
      [0.2975, 32.5332], // Natete
      [0.3012, 32.5435], // Kabusu
      [0.3048, 32.5532], // Rubaga
      [0.3078, 32.5624], // Mengo
    ],
    bypasses: [
      {
        corridorId: 'northern-bypass',
        name: 'Northern Bypass',
        hint: 'Join at Busega interchange to skirt CBD',
      },
      {
        corridorId: 'namirembe-rd',
        name: 'Namirembe Rd / Kafumbe Mukasa Rd',
        hint: 'Cut north via Bakuli–Namirembe',
      },
    ],
  },
  {
    id: 'masaka-rd',
    name: 'Masaka Rd',
    segment: 'Busega to Natete',
    direction: 'inbound',
    status: 'slow',
    baselineStatus: 'clear',
    cause: 'Roadworks',
    updatedAt: minutesAgoIso(12),
    center: [0.299, 32.522],
    coordinates: [
      [0.3015, 32.5078], // Busega
      [0.2998, 32.5205], // Kitebi / Busega edge
      [0.2975, 32.5332], // Natete
    ],
    bypasses: [
      {
        corridorId: 'northern-bypass',
        name: 'Northern Bypass',
        hint: 'Take Busega Flyover north toward Sentema/Hoima Rd',
      },
      {
        corridorId: 'rubaga-rd',
        name: 'Rubaga Rd',
        hint: 'Branch at Natete onto Rubaga–Mengo',
      },
    ],
  },
  {
    id: 'northern-bypass',
    name: 'Northern Bypass',
    segment: 'Busega to Kalerwe',
    direction: 'outbound',
    status: 'clear',
    baselineStatus: 'clear',
    cause: null,
    updatedAt: nowIso(),
    center: [0.341, 32.545],
    coordinates: [
      [0.3015, 32.5078], // Busega
      [0.3248, 32.5212], // Sentema / Namungoona
      [0.3422, 32.5398], // Nansana / Makerere West
      [0.3518, 32.5595], // Bwaise
      [0.3532, 32.5778], // Kalerwe
    ],
    bypasses: [
      {
        corridorId: 'hoima-rd',
        name: 'Hoima Rd',
        hint: 'Exit at Namungoona/Nansana toward Bakuli',
      },
      {
        corridorId: 'bombo-rd',
        name: 'Bombo Rd',
        hint: 'Exit at Kalerwe/Bwaise south into Wandegeya',
      },
    ],
  },
  {
    id: 'jinja-rd',
    name: 'Jinja Rd',
    segment: 'Spear Motors to Nakawa',
    direction: 'inbound',
    status: 'jammed',
    baselineStatus: 'clear',
    cause: 'Accident',
    updatedAt: minutesAgoIso(4),
    center: [0.328, 32.615],
    coordinates: [
      [0.3328, 32.6312], // Spear Motors / Kinawataka
      [0.3292, 32.6175], // Nakawa MUBS
      [0.3256, 32.6078], // Nakawa Market
      [0.3204, 32.5968], // Lugogo / Kololo edge
    ],
    bypasses: [
      {
        corridorId: 'kira-rd',
        name: 'Kira Rd',
        hint: 'Cut north at Nakawa–Ntinda via Bukoto–Kamwokya',
      },
      {
        corridorId: 'gaba-rd',
        name: 'Gaba Rd',
        hint: 'Use Industrial Area / Old Port Bell–Mukwano link',
      },
    ],
  },
  {
    id: 'gaba-rd',
    name: 'Gaba Rd',
    segment: 'Kansanga to Clock Tower',
    direction: 'inbound',
    status: 'slow',
    baselineStatus: 'clear',
    cause: 'Flooding',
    updatedAt: minutesAgoIso(18),
    center: [0.296, 32.594],
    coordinates: [
      [0.2812, 32.6085], // Kansanga
      [0.2918, 32.5992], // Kabalagala
      [0.3015, 32.5898], // Nsambya
      [0.3075, 32.5792], // Clock Tower
    ],
    bypasses: [
      {
        corridorId: 'salama-rd',
        name: 'Salama Rd',
        hint: 'Cross via Munyonyo–Salaama Rd before Kabalagala',
      },
      {
        corridorId: 'jinja-rd',
        name: 'Jinja Rd',
        hint: 'Use Muyenga–Kisugu–Mukwano Rd toward Kololo',
      },
    ],
  },
  {
    id: 'bombo-rd',
    name: 'Bombo Rd',
    segment: 'Kalerwe to Wandegeya',
    direction: 'inbound',
    status: 'clear',
    baselineStatus: 'clear',
    cause: null,
    updatedAt: nowIso(),
    center: [0.341, 32.574],
    coordinates: [
      [0.3532, 32.5778], // Kalerwe
      [0.3442, 32.5742], // Kubiri
      [0.3358, 32.5718], // Mulago / Makerere edge
      [0.3302, 32.5712], // Wandegeya
    ],
    bypasses: [
      {
        corridorId: 'gayaza-rd',
        name: 'Gayaza Rd',
        hint: 'Filter via Mulago–Kamwokya–Kira Rd',
      },
      {
        corridorId: 'northern-bypass',
        name: 'Northern Bypass',
        hint: 'Use Kalerwe flyover west toward Hoima Rd',
      },
    ],
  },
  {
    id: 'hoima-rd',
    name: 'Hoima Rd',
    segment: 'Nansana to Bakuli',
    direction: 'inbound',
    status: 'clear',
    baselineStatus: 'clear',
    cause: null,
    updatedAt: nowIso(),
    center: [0.334, 32.546],
    coordinates: [
      [0.3568, 32.5238], // Nansana
      [0.3425, 32.5365], // Namungoona
      [0.3282, 32.5512], // Kasubi
      [0.3175, 32.5622], // Bakuli
    ],
    bypasses: [
      {
        corridorId: 'northern-bypass',
        name: 'Northern Bypass',
        hint: 'Enter Northern Bypass at Namungoona',
      },
      {
        corridorId: 'namirembe-rd',
        name: 'Namirembe Rd / Kafumbe Mukasa Rd',
        hint: 'Continue past Bakuli via Mengo–Rubaga',
      },
    ],
  },
  {
    id: 'kira-rd',
    name: 'Kira Rd',
    segment: 'Kamwokya to Bukoto',
    direction: 'outbound',
    status: 'clear',
    baselineStatus: 'clear',
    cause: null,
    updatedAt: nowIso(),
    center: [0.341, 32.592],
    coordinates: [
      [0.3342, 32.5838], // Kamwokya
      [0.3398, 32.5902], // Acacia / Kololo North
      [0.3458, 32.5968], // Bukoto
      [0.3502, 32.6045], // Ntinda edge
    ],
    bypasses: [
      {
        corridorId: 'northern-bypass',
        name: 'Northern Bypass',
        hint: 'Join at Bukoto/Kisasi flyover',
      },
      {
        corridorId: 'gayaza-rd',
        name: 'Gayaza Rd',
        hint: 'Cut across Mawanda Rd to Mulago–Kubiri',
      },
    ],
  },
  {
    id: 'salama-rd',
    name: 'Salama Rd',
    segment: 'Munyonyo Spur to Kibuye',
    direction: 'inbound',
    status: 'clear',
    baselineStatus: 'clear',
    cause: null,
    updatedAt: nowIso(),
    center: [0.276, 32.584],
    coordinates: [
      [0.2562, 32.6022], // Munyonyo Spur
      [0.2685, 32.5912], // Salaama
      [0.2812, 32.5815], // Makindye edge
      [0.2912, 32.5738], // Kibuye
    ],
    bypasses: [
      {
        corridorId: 'gaba-rd',
        name: 'Gaba Rd',
        hint: 'Branch at Salaama toward Kansanga–Kabalagala',
      },
      {
        corridorId: 'entebbe-rd',
        name: 'Entebbe Rd',
        hint: 'Use Southern Bypass / Zana link',
      },
    ],
  },
  {
    id: 'gayaza-rd',
    name: 'Gayaza Rd',
    segment: 'Kalerwe to Kubiri',
    direction: 'inbound',
    status: 'slow',
    baselineStatus: 'clear',
    cause: 'Checkpoint',
    updatedAt: minutesAgoIso(9),
    center: [0.351, 32.581],
    coordinates: [
      [0.3622, 32.5872], // Mpererwe / Gayaza approach
      [0.3532, 32.5778], // Kalerwe
      [0.3442, 32.5742], // Kubiri
    ],
    bypasses: [
      {
        corridorId: 'kira-rd',
        name: 'Kira Rd',
        hint: 'Turn east at Kalerwe onto Northern Bypass to Bukoto',
      },
      {
        corridorId: 'bombo-rd',
        name: 'Bombo Rd',
        hint: 'Keep left at Kalerwe roundabout via Bwaise',
      },
    ],
  },
  {
    id: 'namirembe-rd',
    name: 'Namirembe Rd / Kafumbe Mukasa Rd',
    segment: 'Bakuli to CBD',
    direction: 'inbound',
    status: 'jammed',
    baselineStatus: 'clear',
    cause: 'VIP Convoy',
    updatedAt: minutesAgoIso(3),
    center: [0.314, 32.569],
    coordinates: [
      [0.3175, 32.5622], // Bakuli
      [0.3142, 32.5678], // Namirembe
      [0.3112, 32.5734], // Kafumbe Mukasa
      [0.3102, 32.5785], // CBD / Kikuubo edge
    ],
    bypasses: [
      {
        corridorId: 'rubaga-rd',
        name: 'Rubaga Rd',
        hint: 'Detour south via Mengo–Rubaga Rd',
      },
      {
        corridorId: 'hoima-rd',
        name: 'Hoima Rd',
        hint: 'Use Makerere Hill Rd–Wandegeya from Bakuli',
      },
    ],
  },
];
