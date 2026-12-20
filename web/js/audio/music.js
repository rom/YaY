// YaY – Yet another Yatzi · procedural background music
//
// 44 tracks: 0..39 = levels 1..40 (9,19,29,39 = boss themes), 40 menu,
// 41 demo, 42 victory loop, 43 finale. Each track is a hand-tuned spec
// (key, tempo, progressions, instruments, groove) fed to the Composer,
// which generates endless, varying sections. A lookahead scheduler plays
// them on the AudioContext clock.

import { audio, clamp } from './engine.js';
import { InstrumentBank, CHANNEL_DEFAULTS, DRUMS } from './instruments.js';
import { Composer } from './composer.js';

// keys
const C = 0, Db = 1, D = 2, Eb = 3, E = 4, F = 5, Gb = 6, G = 7, Ab = 8, A = 9, Bb = 10, B = 11;

const BLUES12 = 'I7 | IV7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | V7';

/* eslint-disable max-len */
export const SPECS = [
  // ---------------------------------------------------------------- livingroom (cosy acoustic / folk)
  { n: { en: 'Sunday Slippers', sv: 'Söndagstofflor' }, style: 'folk', bpm: 96, key: G, progA: 'I | IV | I | V | I | IV | vi V | I', progB: 'vi | IV | I | V | vi | IV | ii | V7', comp: ['nylon', 'pick'], bass: ['upright', 'folk'], drums: 'folk', perc: 'tamb', lead: 'whistle', lead2: 'clarinet', density: 1.1, grace: true, glide: true },
  { n: { en: 'Fireside Waltz', sv: 'Brasavalsen' }, style: 'waltz', bpm: 138, meter: 3, key: D, progA: 'I | vi | ii | V7 | I | IV | ii:2 V7:1 | I', progB: 'IV | iv | I | VI7 | ii | V7 | I | I', comp: ['piano', 'waltz'], bass: ['upright', 'waltz'], drums: 'waltz', perc: 'shaker3', pad: ['strings'], lead: 'accordion', lead2: 'violin', cells: 'lyrical', density: 1.1 },
  { n: { en: "Grandma's Cardigan", sv: 'Mormors kofta' }, style: 'folk-pop', bpm: 104, key: C, progA: 'I | iii | IV | I | vi | IV | ii | V', progB: 'IV | V | iii | vi | IV | V | I | I', comp: ['steel', 'strum'], bass: ['upright', 'folk'], drums: 'folk', perc: 'claps', lead: 'musicbox', lead2: 'violin', density: 1.3 },
  { n: { en: 'Rainy Afternoon', sv: 'Regnig eftermiddag' }, style: 'piano ballad', bpm: 74, key: F, progA: 'Imaj7 | iii7 | vi7 | IVmaj7 | ii7 | V7sus4 | Imaj7 | V7sus4', progB: 'IVmaj7 | iii7 | ii7 | Imaj7 | bVIImaj7 | IVmaj7 | ii7 | V7', comp: ['piano', 'balladComp'], pad: ['strings'], padAlways: true, bass: ['upright', 'ballad'], drums: 'ballad', lead: 'clarinet', lead2: 'piano', cells: 'lyrical', density: 0.9, fx: 'rain', jazzy: true },
  { n: { en: 'Board Game Night', sv: 'Spelkväll' }, style: 'country bounce', bpm: 124, key: A, progA: 'I | IV | I | V7 | I | IV | V7 | I', progB: 'IV | IV | I | I | II7 | II7 | V7 | V7', comp: ['steel', 'strum'], comp2: ['banjo', 'pick'], bass: ['upright', 'folk'], drums: 'train', perc: 'tamb', lead: 'violin', lead2: 'harmonica', density: 1.4, grace: true },
  // ---------------------------------------------------------------- cafe (bossa nova / jazz café)
  { n: { en: 'Café au Lait', sv: 'Café au lait' }, style: 'bossa nova', bpm: 132, key: F, progA: 'Imaj7 | Imaj7 | II7 | II7 | ii7 | bII7 | Imaj7 | bII7', progB: 'IVmaj7 | IVmaj7 | iv7 | bVII7 | iii7 | VI7 | ii7 | V7', comp: ['nylon', 'bossa'], comp2: ['ep', 'epHold'], bass: ['upright', 'bossa'], drums: 'bossa', perc: 'congas', lead: 'flute', lead2: 'vibes', jazzy: true, swing16: 0.15, cells: 'sixteenth', density: 0.9 },
  { n: { en: 'Cinnamon Bun Samba', sv: 'Kanelbullesamba' }, style: 'samba', bpm: 104, key: Bb, progA: 'I6 | VI7 | ii7 | V7 | iii7 | VI7 | ii7 V7 | I6', progB: 'ii7 | V7 | Imaj7 | VI7 | ii7 | V7 | iii7 VI7 | ii7 V7', comp: ['steel', 'samba'], bass: ['upright', 'samba'], drums: 'samba', perc: 'bongos', lead: 'marimba', lead2: 'flute', cells: 'sixteenth', density: 1.4, jazzy: true },
  { n: { en: 'Espresso Swing', sv: 'Espressoswing' }, style: 'gypsy jazz', bpm: 184, key: D, progA: 'i6 | i6 | iv6 | iv6 | V7 | V7 | i6 | i6', progB: 'iv6 | iv6 | i6 | i6 | bVI7 | V7 | i6 | V7', comp: ['jazzgtr', 'pompe'], bass: ['upright', 'walk2'], drums: 'gypsy', lead: 'violin', lead2: 'jazzgtr', swing: 0.55, cells: 'swing', density: 1.5, chromatic: true },
  { n: { en: 'Window Seat', sv: 'Fönsterplatsen' }, style: 'bossa ballad', bpm: 92, key: Eb, progA: 'Imaj9 | IVmaj7 | iii7 | VI7b9 | ii9 | V7 | Imaj7 | bVII7', progB: 'iv7 | bVII7 | Imaj7 | vi7 | ii7 | V7sus4 | Imaj9 | V7', comp: ['ep', 'epHold'], comp2: ['nylon', 'bossa'], bass: ['upright', 'bossa'], drums: 'bossa', perc: 'shaker', lead: 'sax', lead2: 'ep', jazzy: true, cells: 'lyrical', density: 1.0, swing16: 0.1 },
  { n: { en: 'Duel at the Café', sv: 'Duell på kaféet' }, style: 'boss · noir tango', bpm: 118, key: A, boss: true, progA: 'i | V7 | V7 | i | iv | i | V7b9 | i', progB: 'bVI | V7 | i | i | iv | i | iio | V7b9', comp: ['piano', 'marcato'], comp2: ['stringsMarc', 'marcato'], comp2Always: true, bass: ['upright', 'tango'], drums: 'tango', perc: 'timpRoll', lead: 'bandoneon', lead2: 'violin', cells: 'sixteenth', density: 1.4, form: ['intro', 'A', 'B', 'A', 'solo', 'B', 'A', 'break'], introDrums: 'main' },
  // ---------------------------------------------------------------- garden (pastoral / folk, birdsong)
  { n: { en: 'Morning Dew', sv: 'Morgondagg' }, style: 'pastoral', bpm: 84, key: D, progA: 'I | V | vi | IV | I | V | IV | I', progB: 'IV | V | iii | vi | ii | V | Isus4 | I', comp: ['harp', 'harpArp'], pad: ['strings'], padAlways: true, bass: ['upright', 'ballad'], perc: 'shaker', lead: 'flute', lead2: 'oboe', cells: 'lyrical', density: 1.0, fx: 'birds', grace: true },
  { n: { en: 'Bumblebee Polka', sv: 'Humlepolka' }, style: 'polka', bpm: 124, meter: 2, key: G, progA: 'I | I | V7 | V7 | V7 | V7 | I | I', progB: 'IV | IV | I | I | V7 | V7 | I | I', comp: ['accordion', 'polka'], bass: ['tuba', 'polka'], drums: 'polka', perc: 'tamb2', lead: 'clarinet', lead2: 'trumpet', density: 1.7, fx: 'birds', grace: true },
  { n: { en: 'Midsummer Meadow', sv: 'Midsommaräng' }, style: 'swedish polska', bpm: 112, meter: 3, key: A, progA: 'i | iv | i | V | i | bVII | iv:2 V:1 | i', progB: 'bIII | bVII | i | V | bVI | bVII | V | i', comp: ['nylon', 'polska'], pad: ['organSoft'], bass: ['upright', 'polska'], drums: 'polska', perc: 'shaker3', lead: 'violin', lead2: 'flute', cells: 'sixteenth', density: 1.5, grace: true, fx: 'birds' },
  { n: { en: 'Apple Blossom', sv: 'Äppelblom' }, style: 'pastoral 6/8', bpm: 64, meter: 2, key: C, progA: 'I | vi | IV | V | I | iii | IV | V', progB: 'vi | iii | IV | I | ii | V | I | I', comp: ['nylon', 'arp6'], pad: ['strings'], bass: ['upright', 'sixeight'], drums: 'sixeight', perc: 'shaker6', lead: 'oboe', lead2: 'clarinet', cells: 'triplet', density: 0.9, fx: 'birds' },
  { n: { en: 'Garden Party', sv: 'Trädgårdsfest' }, style: 'sunny folk-pop', bpm: 116, key: E, progA: 'I | V | vi | iii | IV | I | IV | V', progB: 'IV | V | I | vi | IV | V | I | I', comp: ['steel', 'strum'], comp2: ['glock', 'offbeat'], bass: ['ebass', 'pop8'], drums: 'gardenpop', perc: 'tamb', lead: 'piccolo', lead2: 'violin', density: 1.3, fx: 'birds' },
  // ---------------------------------------------------------------- bar (blues / rock)
  { n: { en: 'Neon Blues', sv: 'Neonblues' }, style: 'slow 12/8 blues', bpm: 62, key: G, progA: BLUES12, comp: ['organ', 'organHold'], comp2: ['piano', 'bluesPiano'], bass: ['ebass', 'slowblues'], drums: 'blues12', perc: 'ride12', lead: 'harmonica', lead2: 'distgtr', swing: 1, cells: 'triplet', scale: 'blues', bends: true, density: 1.1, form: ['intro', 'A', 'A', 'solo', 'A', 'break'] },
  { n: { en: 'Last Call Shuffle', sv: 'Sista beställningen' }, style: 'texas shuffle', bpm: 118, key: A, progA: 'I7 | I7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | I7', comp: ['piano', 'bluesPiano'], comp2: ['organ', 'organShuffle'], bass: ['upright', 'boogie'], drums: 'shuffle', perc: 'tamb', lead: 'sax', lead2: 'distgtr', swing: 1, cells: 'swing', scale: 'blues', bends: true, density: 1.3, form: ['intro', 'A', 'A', 'solo', 'A', 'solo', 'break'] },
  { n: { en: 'Jukebox Rock', sv: 'Jukeboxrock' }, style: "rock'n'roll", bpm: 166, key: E, progA: 'I | I | I | I | IV | IV | I | I | V | IV | I | V', comp: ['piano', 'boogiePiano'], comp2: ['mutegtr', 'offbeat'], bass: ['ebass', 'boogie'], drums: 'rocknroll', perc: 'claps', lead: 'sax', lead2: 'piano', scale: 'blues', density: 1.5, form: ['intro', 'A', 'A', 'solo', 'A', 'solo', 'A', 'break'] },
  { n: { en: 'Smoky Room', sv: 'Rökigt rum' }, style: 'minor jazz blues', bpm: 92, key: C, progA: 'i7 | iv7 | i7 | i7 | iv7 | iv7 | i7 | i7 | bVI7 | V7 | i7 | V7', comp: ['ep', 'jazzComp'], bass: ['upright', 'walking'], drums: 'minorblues', perc: 'snaps12', lead: 'muted', lead2: 'jazzgtr', swing: 1, cells: 'swing', chromatic: true, jazzy: true, density: 1.1, form: ['intro', 'A', 'A', 'solo', 'solo', 'A', 'break'] },
  { n: { en: 'Showdown at the Bar', sv: 'Uppgörelse i baren' }, style: 'boss · heavy blues-rock', bpm: 100, key: E, boss: true, progA: 'i5 | i5 | i5 | i5 | iv5 | iv5 | i5 | i5 | bVI5 | V5 | i5 | V5', comp: ['distgtr', 'power'], comp2: ['organRock', 'organHold'], comp2Always: true, pad: ['choir'], bass: ['ebass', 'rockRiff'], drums: 'rockBoss', perc: 'toms', lead: 'distgtr', lead2: 'organRock', scale: 'blues', bends: true, density: 1.3, form: ['intro', 'A', 'A', 'solo', 'A', 'break'], introDrums: 'main' },
  // ---------------------------------------------------------------- lounge (smooth jazz / downtempo)
  { n: { en: 'Velvet Chair', sv: 'Sammetsfåtöljen' }, style: 'downtempo', bpm: 84, key: D, progA: 'i9 | iv9 | bVIImaj7 | bIIImaj7 | bVImaj7 | iim7b5 | V7#9 | i9', progB: 'bVImaj7 | bVII | i9 | i9 | iv9 | bVII7 | bIIImaj7 | V7#9', comp: ['ep', 'epHold'], pad: ['synthpad'], bass: ['subbass', 'downtempo'], drums: 'downtempo', perc: 'shaker', lead: 'sax', lead2: 'ep', swing16: 0.35, fx: 'vinyl', jazzy: true, cells: 'sixteenth', density: 0.8, layback: 0.02 },
  { n: { en: 'Midnight Martini', sv: 'Midnattsmartini' }, style: 'smooth jazz', bpm: 96, key: Ab, progA: 'IVmaj7 | iii7 | ii7 | Imaj7 | IVmaj7 | iii7 | vi7 | V7sus4', progB: 'ii9 | V13 | Imaj9 | VI7b9 | ii9 | V13 | iii7 VI7 | ii7 V7', comp: ['ep', 'jazzComp'], pad: ['strings'], bass: ['ebass', 'smooth'], drums: 'smooth', perc: 'shaker', lead: 'vibes', lead2: 'flute', jazzy: true, swing16: 0.2, cells: 'sixteenth', density: 1.0 },
  { n: { en: 'Low Lights', sv: 'Dämpad belysning' }, style: 'trip-hop', bpm: 76, key: B, progA: 'i7 | bVImaj7 | iv7 | V7', progB: 'bIIImaj7 | bVII | bVImaj7 | V7', comp: ['strings', 'pad'], comp2: ['piano', 'chordHits'], comp2Always: true, bass: ['subbass', 'downtempo'], drums: 'triphop', perc: 'hat16', lead: 'flute', lead2: 'piano', swing16: 0.25, fx: 'vinyl', cells: 'lyrical', density: 0.8 },
  { n: { en: 'Cocktail Hour', sv: 'Cocktailtimmen' }, style: 'exotica cha-cha', bpm: 116, key: F, progA: 'Imaj7 | vi7 | ii7 | V7', progB: 'IVmaj7 | iv7 | iii7 | VI7 | ii7 | V7 | I6 | V7', comp: ['organSoft', 'chacha'], comp2: ['vibes', 'offbeat'], bass: ['upright', 'chacha'], drums: 'chacha', perc: 'bongos', lead: 'vibes', lead2: 'muted', jazzy: true, density: 1.2 },
  { n: { en: 'Silk Road', sv: 'Sidenvägen' }, style: 'nu-jazz broken beat', bpm: 100, key: E, progA: 'Imaj9 | IVmaj9 | Imaj9 | IVmaj9 | vi9 | ii9 | IVmaj9 | V7sus4', progB: 'iii7 | vi9 | ii9 | V13 | IVmaj7 | iv6 | iii7 | bIIImaj7', comp: ['ep', 'chordHits'], pad: ['strings'], bass: ['ebass', 'smooth'], drums: 'brokenbeat', perc: 'shaker', lead: 'piano', lead2: 'flute', swing16: 0.3, jazzy: true, cells: 'sixteenth', density: 1.1 },
  // ---------------------------------------------------------------- club (house / disco)
  { n: { en: 'Disco Dice', sv: 'Discotärningar' }, style: 'disco', bpm: 118, key: A, progA: 'i7 | i7 | iv7 | iv7 | bVImaj7 | bVII7 | i7 | V7', progB: 'bVImaj7 | bVII | i7 | i7 | bVImaj7 | bVII | V7 | V7', comp: ['mutegtr', 'discoGtr'], comp2: ['strings', 'pad'], pad: ['brass', 'brassHits'], bass: ['ebass', 'disco'], drums: 'disco', perc: 'congas', lead: 'synthlead', lead2: 'trumpet', cells: 'sixteenth', density: 1.1, introDrums: 'main' },
  { n: { en: 'Deep Roll', sv: 'Djupt kast' }, style: 'deep house', bpm: 122, key: F, progA: 'i9 | bIIImaj7 | iv9 | v9', comp: ['organ', 'stabs'], comp2: ['ep', 'epHold'], pad: ['synthpad'], bass: ['synthbass', 'deep'], drums: 'deephouse', perc: 'congas', lead: 'synthpluck', lead2: 'flute', swing16: 0.25, cells: 'sixteenth', density: 0.8 },
  { n: { en: 'Glitter Ball', sv: 'Glitterkula' }, style: 'french house', bpm: 124, key: C, progA: 'IVmaj7 | V | iii7 | vi7', progB: 'ii7 | iii7 | IVmaj7 | V', comp: ['synthpluck', 'arpSynth'], comp2: ['clav', 'funkClav'], pad: ['synthpad'], bass: ['synthbass', 'house'], drums: 'house', perc: 'claps', lead: 'synthlead', lead2: 'vibes', cells: 'sixteenth', density: 1.0 },
  { n: { en: 'Strobe Hearts', sv: 'Stroboskophjärtan' }, style: 'piano house', bpm: 126, key: Bb, progA: 'vi | IV | I | V', progB: 'IV | V | iii | vi | ii | V | I | I', comp: ['piano', 'stabs'], pad: ['strings'], bass: ['synthbass', 'house'], drums: 'house', perc: 'tamb', lead: 'piano', lead2: 'synthlead', cells: 'sixteenth', density: 1.1, introDrums: 'main' },
  { n: { en: 'Bass Drop Showdown', sv: 'Basdroppsduellen' }, style: 'boss · dark techno', bpm: 132, key: Gb, boss: true, progA: 'i | i | i | i | bVI | bVI | bVII | V', comp: ['brass', 'stabs'], pad: ['choir'], bass: ['acid', 'acid'], drums: 'techno', perc: 'timpRoll', lead: 'synthlead', lead2: 'synthpluck', cells: 'sixteenth', density: 1.0, introDrums: 'main' },
  // ---------------------------------------------------------------- terrace (latin / summer)
  { n: { en: 'Sunset Salsa', sv: 'Solnedgångssalsa' }, style: 'salsa', bpm: 176, key: D, progA: 'i | iv | V7 | iv', progB: 'bVII | bIII | bVI | V7', comp: ['piano', 'montuno'], pad: ['brass', 'brassHits'], bass: ['upright', 'tumbao'], drums: 'salsa', perc: 'cowbell', lead: 'trumpet', lead2: 'flute', density: 1.2 },
  { n: { en: 'Cumbia del Mar', sv: 'Havscumbia' }, style: 'cumbia', bpm: 96, key: E, progA: 'i | iv | V7 | i', progB: 'bVII | bIII | V7 | i', comp: ['nylon', 'offbeat'], bass: ['ebass', 'cumbia'], drums: 'cumbia', perc: 'guiro', lead: 'accordion', lead2: 'clarinet', density: 1.3, fx: 'waves', cells: 'sixteenth' },
  { n: { en: 'Lemonade', sv: 'Lemonad' }, style: 'summer bossa-pop', bpm: 112, key: A, progA: 'Imaj7 | ii7 | iii7 | IVmaj7 | Imaj7 | vi7 | ii7 | V7', progB: 'IVmaj7 | V | iii7 | vi7 | ii7 | V7sus4 | I | I', comp: ['nylon', 'calypsoStrum'], comp2: ['marimba', 'offbeat'], bass: ['ebass', 'bossa'], drums: 'bossa', perc: 'congas', lead: 'kalimba', lead2: 'trumpet', density: 1.2, fx: 'waves', cells: 'sixteenth' },
  { n: { en: 'Beach Mambo', sv: 'Strandmambo' }, style: 'mambo', bpm: 124, key: G, progA: 'I6 | V7 | V7 | I6 | IV6 | I6 | V7 | I6', progB: 'ii7 | V7 | I6 | VI7 | ii7 | V7 | I6 | I6', comp: ['piano', 'montuno'], pad: ['brass', 'brassHits'], bass: ['upright', 'tumbao'], drums: 'mambo', perc: 'bongos', lead: 'sax', lead2: 'trumpet', answer: 'brass', density: 1.3 },
  { n: { en: 'Calypso Breeze', sv: 'Calypsobris' }, style: 'calypso', bpm: 116, key: D, progA: 'I | IV | V7 | I | I | IV | V7 | I', progB: 'ii7 | V7 | I | VI7 | ii7 | V7 | I | I', comp: ['steel', 'calypsoStrum'], bass: ['ebass', 'calypso'], drums: 'calypso', perc: 'cowbell', lead: 'steelpan', lead2: 'trumpet', density: 1.4, fx: 'waves', cells: 'sixteenth' },
  // ---------------------------------------------------------------- casino (swing / big band)
  { n: { en: 'High Roller', sv: 'Storspelaren' }, style: 'medium swing', bpm: 160, key: Bb, progA: 'I6 | vi7 | ii7 | V7 | iii7 | VI7 | ii7 | V7', progB: 'III7 | III7 | VI7 | VI7 | II7 | II7 | V7 | V7', comp: ['piano', 'jazzComp'], comp2: ['jazzgtr', 'freddie'], pad: ['brass', 'brassHits'], bass: ['upright', 'walking'], drums: 'swing', lead: 'sax', lead2: 'trumpet', swing: 0.62, cells: 'swing', jazzy: true, chromatic: true, density: 1.2 },
  { n: { en: 'Lucky Seven', sv: 'Lyckosjuan' }, style: 'jump swing', bpm: 176, key: F, progA: 'I7 | IV7 | I7 | v7 I7 | IV7 | #ivo7 | I7 | VI7 | ii7 | V7 | I7 VI7 | ii7 V7', comp: ['piano', 'jazzComp'], comp2: ['jazzgtr', 'freddie'], pad: ['saxsect', 'brassHits'], bass: ['upright', 'walking'], drums: 'swing', perc: 'snaps12', lead: 'clarinet', lead2: 'vibes', swing: 0.6, cells: 'swing', jazzy: true, chromatic: true, density: 1.4, form: ['intro', 'A', 'A', 'solo', 'A', 'solo', 'A', 'break'] },
  { n: { en: 'Snake Eyes', sv: 'Ormögon' }, style: 'cool minor swing', bpm: 132, key: G, progA: 'i7 | i7 | iv7 | iv7 | iim7b5 | V7b9 | i7 | V7b9', progB: 'bIIImaj7 | bVImaj7 | iim7b5 | V7b9 | i7 | iv7 | iim7b5 | V7b9', comp: ['vibes', 'jazzComp'], bass: ['upright', 'walking'], drums: 'jazzBrush', perc: 'snaps12', lead: 'muted', lead2: 'vibes', swing: 0.6, cells: 'swing', jazzy: true, chromatic: true, density: 1.1 },
  { n: { en: 'Jackpot Jump', sv: 'Jackpotthopp' }, style: 'up-tempo big band', bpm: 208, key: Eb, progA: 'I6 | VI7 | ii7 | V7 | I6 | VI7 | ii7 | V7', progB: 'III7 | III7 | VI7 | VI7 | II7 | II7 | V7 | V7', comp: ['piano', 'jazzComp'], comp2: ['jazzgtr', 'freddie'], pad: ['brass', 'brassHits'], bass: ['upright', 'walking'], drums: 'swing', lead: 'trumpet', lead2: 'sax', answer: 'saxsect', swing: 0.5, cells: 'swing', jazzy: true, density: 1.3 },
  { n: { en: 'The Final Roll', sv: 'Det sista kastet' }, style: 'boss · tom-tom big band', bpm: 196, key: D, boss: true, progA: 'i6 | i6 | i6 | i6 | iv6 | iv6 | i6 | i6 | bVI7 | V7 | i6 | V7', comp: ['brass', 'brassHits'], pad: ['saxsect', 'pad'], bass: ['upright', 'walking'], drums: 'bigbandBoss', perc: 'timpRoll', lead: 'clarinet', lead2: 'trumpet', swing: 0.5, cells: 'swing', scale: 'blues', density: 1.4, introDrums: 'main', form: ['intro', 'A', 'A', 'solo', 'A', 'break'] },
  // ---------------------------------------------------------------- specials
  { n: { en: 'YaY Theme', sv: 'YaY-temat' }, style: 'jazzy pop theme', bpm: 108, key: F, progA: 'Imaj7 | vi7 | ii7 | V7 | iii7 | VI7 | ii7 | V7', progB: 'IVmaj7 | iv6 | iii7 | VI7 | ii7 | V7 | Imaj7 | V7sus4', comp: ['ep', 'jazzComp'], comp2: ['nylon', 'bossa'], pad: ['strings'], bass: ['ebass', 'smooth'], drums: 'menu', perc: 'shaker', lead: 'vibes', lead2: 'flute', jazzy: true, swing16: 0.2, cells: 'sixteenth', density: 1.0 },
  { n: { en: 'Demo Groove', sv: 'Demogroove' }, style: 'funk', bpm: 106, key: E, progA: 'i7 | i7 | IV9 | IV9', progB: 'bVImaj7 | V7#9 | i7 | IV9', comp: ['clav', 'funkClav'], comp2: ['mutegtr', 'discoGtr'], pad: ['brass', 'brassHits'], bass: ['ebass', 'funk'], drums: 'funk', perc: 'congas', lead: 'organ', lead2: 'sax', swing16: 0.15, cells: 'sixteenth', density: 1.1, introDrums: 'main' },
  { n: { en: 'Victory Lap', sv: 'Segervarvet' }, style: 'victory loop', bpm: 128, key: D, progA: 'I | IV | vi | V', progB: 'IV | V | iii | vi | IV | V | I | I', comp: ['piano', 'popPiano'], comp2: ['strings', 'pad'], comp2Always: true, pad: ['brass', 'brassHits'], bass: ['ebass', 'pop8'], drums: 'victory', perc: 'claps', lead: 'trumpet', lead2: 'glock', density: 1.2, form: ['A', 'B', 'A', 'B'], formLoopFrom: 0, introDrums: 'main' },
  { n: { en: 'Grand Finale', sv: 'Stora finalen' }, style: 'orchestral anthem', bpm: 92, key: C, progA: 'I | V | vi | iii | IV | I | IV | V', progB: 'vi | IV | I | V | vi | IV | ii | V', comp: ['strings', 'pad'], comp2: ['harp', 'harpArp'], comp2Always: true, pad: ['choir'], bass: ['upright', 'orchestral'], drums: 'orchestral', perc: 'timpRoll', lead: 'brass', lead2: 'violin', cells: 'lyrical', density: 1.0, lift: 2, padAlways: true },
];
/* eslint-enable max-len */

SPECS.forEach((s, i) => { s.seed = 1009 * (i + 1) + 17; s.index = i; });

/** Public track list (contract): {name:{en,sv}, style, bpm} + extra info. */
export const TRACKS = SPECS.map((s, i) => ({
  name: s.n, style: s.style, bpm: s.bpm,
  scene: i < 40 ? ['livingroom', 'cafe', 'garden', 'bar', 'lounge', 'club', 'terrace', 'casino'][Math.floor(i / 5)] : null,
  boss: !!s.boss, level: i < 40 ? i + 1 : null,
}));
export const TRACK_MENU = 40, TRACK_DEMO = 41, TRACK_VICTORY = 42, TRACK_FINALE = 43;

// ---------------------------------------------------------------------------

const ROLE_GAIN = { drums: 0.9, perc: 0.55, bass: 1.0, comp: 0.62, comp2: 0.5, pad: 0.5, lead: 0.7, fx: 0.7 };

class Song {
  constructor(player, index, start, fadeIn) {
    const eng = player.engine;
    const ctx = eng.ctx;
    this.player = player;
    this.ctx = ctx;
    this.index = index;
    this.spec = SPECS[index];
    this.spb = 60 / this.spec.bpm;
    this.composer = new Composer(this.spec, this.spec.seed);
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.setValueAtTime(0, start);
    this.out.gain.linearRampToValueAtTime(this.spec.gain || 1, start + Math.max(0.02, fadeIn));
    this.out.connect(eng.musicIn);
    this.roles = {};
    for (const r of Object.keys(ROLE_GAIN)) { const g = ctx.createGain(); g.gain.value = ROLE_GAIN[r]; g.connect(this.out); this.roles[r] = g; }
    this.channels = new Map();
    this.lfos = [];
    this.stopped = false;
    this.secStart = start + 0.05;
    this.section = null;
    this.nextSection = null;
    this.evIdx = 0;
    this.setIntensity(player.intensity, true);
    this._advance(true);
  }

  setIntensity(x, instant) {
    const t = this.ctx.currentTime;
    const set = (r, v) => { const p = this.roles[r].gain; if (instant) p.value = v; else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.setTargetAtTime(v, t, 0.8); } };
    set('perc', ROLE_GAIN.perc * clamp(x * 1.6 - 0.25, 0, 1));
    set('pad', ROLE_GAIN.pad * (0.6 + 0.5 * x));
    set('drums', ROLE_GAIN.drums * (0.85 + 0.2 * x));
    set('comp2', ROLE_GAIN.comp2 * (0.55 + 0.6 * x));
  }

  _channel(ev) {
    const role = ev.r;
    const isDrum = ev.i === 'drum';
    const key = role + ':' + (isDrum ? ev.n : ev.i);
    let ch = this.channels.get(key);
    if (ch) return ch.input;
    const ctx = this.ctx;
    const def = isDrum ? { pan: (DRUMS[ev.n] && DRUMS[ev.n].pan) || 0, verb: ['kick', 'kickHouse', 'kickDeep', 'kickSoft', 'surdo', 'cajon'].includes(ev.n) ? 0.02 : ev.n === 'timp' ? 0.3 : 0.12 } : (CHANNEL_DEFAULTS[ev.i] || { pan: 0, verb: 0.2 });
    const verbScale = this.spec.verb ?? 1;
    const input = ctx.createGain();
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    let head = input;
    if (def.fx === 'leslie') {
      const dl = ctx.createDelay(0.05); dl.delayTime.value = 0.004;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 6.3;
      const lg = ctx.createGain(); lg.gain.value = 0.0007; lfo.connect(lg); lg.connect(dl.delayTime);
      const trem = ctx.createGain(); trem.gain.value = 0.85;
      const tg = ctx.createGain(); tg.gain.value = 0.15; lfo.connect(tg); tg.connect(trem.gain);
      input.connect(dl); dl.connect(trem); head = trem;
      lfo.start(); this.lfos.push(lfo);
    }
    if (pan) {
      pan.pan.value = clamp(def.pan || 0, -1, 1);
      if (def.fx === 'autopan') {
        const lfo = ctx.createOscillator(); lfo.frequency.value = (this.spec.bpm / 60) / 4;
        const lg = ctx.createGain(); lg.gain.value = 0.35; lfo.connect(lg); lg.connect(pan.pan);
        lfo.start(); this.lfos.push(lfo);
      }
      head.connect(pan); head = pan;
    }
    const roleOut = this.roles[role] || this.roles.comp;
    head.connect(roleOut);
    const send = ctx.createGain();
    send.gain.value = (def.verb || 0) * verbScale;
    head.connect(send); send.connect(this.player.engine.musicVerbIn);
    if (def.fx === 'delay') { // tempo-synced dotted-eighth echo
      const dl = ctx.createDelay(2); dl.delayTime.value = this.spb * 0.75;
      const fb = ctx.createGain(); fb.gain.value = 0.32;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800;
      const wet = ctx.createGain(); wet.gain.value = 0.3;
      head.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(wet); wet.connect(roleOut);
    }
    ch = { input };
    this.channels.set(key, ch);
    return input;
  }

  _advance(first) {
    if (this.section) this.secStart += this.section.beats * this.spb;
    this.section = this.nextSection || this.composer.next(this.player.intensity);
    this.nextSection = null;
    this.evIdx = 0;
    const bank = this.player.bank;
    if (first) {
      // render what is needed for the first seconds right away, queue the rest
      const horizon = 2.5 / this.spb;
      for (const ev of this.section.events) if (ev.b < horizon) bank.warm(ev);
    }
    this.player.queueWarm(this.section.events);
  }

  schedule(until, now) {
    if (this.stopped) return;
    let guard = 0;
    while (guard++ < 4000) {
      const evs = this.section.events;
      if (this.evIdx >= evs.length) {
        const end = this.secStart + this.section.beats * this.spb;
        if (end - 0.5 < until && !this.nextSection) {
          this.nextSection = this.composer.next(this.player.intensity);
          this.player.queueWarm(this.nextSection.events);
        }
        if (end < until) { this._advance(false); continue; }
        // pre-compose the next section early so its buffers can warm up
        if (!this.nextSection && end - until < 4) { this.nextSection = this.composer.next(this.player.intensity); this.player.queueWarm(this.nextSection.events); }
        break;
      }
      const ev = evs[this.evIdx];
      const t = this.secStart + ev.b * this.spb;
      if (t >= until) break;
      this.evIdx++;
      if (t < now - 0.02) continue; // too late (timer starvation) – skip rather than flam
      try { this.player.bank.play(ev, t, Math.max(0.03, ev.d * this.spb), this._channel(ev)); }
      catch (e) { if (!this.player._warned) { this.player._warned = true; console.warn('[audio] note failed', ev, e); } }
    }
  }

  fadeOut(fade) {
    const t = this.ctx.currentTime;
    const g = this.out.gain;
    try { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + Math.max(0.02, fade)); } catch (e) { g.value = 0; }
    this.stopAt = t + Math.max(0.02, fade);
  }

  dispose() {
    this.stopped = true;
    for (const l of this.lfos) { try { l.stop(); } catch (e) { /* */ } }
    try { this.out.disconnect(); } catch (e) { /* */ }
  }
}

/** A music player bound to one engine (live or offline context). */
export function createMusicPlayer(engine) {
  const player = {
    engine,
    bank: new InstrumentBank(engine),
    intensity: 0.5,
    current: null,
    fading: [],
    warmQ: [],
    _lastTick: 0,

    queueWarm(events) {
      for (const ev of events) if (ev.i !== 'drum' || ev.n === 'timp') this.warmQ.push(ev); else this.bank.warm(ev);
    },
    warmSome(budgetMs) {
      const t0 = performance.now();
      while (this.warmQ.length && performance.now() - t0 < budgetMs) this.bank.warm(this.warmQ.shift());
    },

    playTrack(index, { fade = 1.5, at } = {}) {
      index = Math.floor(Number(index));
      if (!(index >= 0 && index < SPECS.length)) return;
      if (this.current && this.current.index === index && !this.current.stopAt) return;
      const ctx = engine.ctx;
      const start = at != null ? at : ctx.currentTime + 0.05;
      if (this.current) { this.current.fadeOut(fade); this.fading.push(this.current); }
      this.current = new Song(this, index, start, this.current ? fade : Math.min(fade, 0.6));
    },

    stop(fade = 1) {
      if (!this.current) return;
      this.current.fadeOut(fade);
      this.fading.push(this.current);
      this.current = null;
    },

    setIntensity(x) {
      this.intensity = clamp(Number(x) || 0, 0, 1);
      if (this.current) { this.current.setIntensity(this.intensity); this.current.composer.intensity = this.intensity; }
    },

    /** Schedule everything up to `until` (seconds, context time). */
    scheduleUntil(until, now = engine.ctx.currentTime) {
      if (this.current) this.current.schedule(until, now);
      for (const s of this.fading) if (!s.stopped) s.schedule(Math.min(until, s.stopAt || until), now);
      this.fading = this.fading.filter((s) => { if (now > s.stopAt + 0.1) { s.dispose(); return false; } return true; });
    },

    tick() {
      const ctx = engine.ctx;
      if (ctx.state !== 'running') return;
      const nowMs = performance.now();
      const gap = this._lastTick ? (nowMs - this._lastTick) / 1000 : 0.025;
      this._lastTick = nowMs;
      const lookahead = clamp(0.16 + gap * 1.5, 0.16, 1.5);
      this.scheduleUntil(ctx.currentTime + lookahead, ctx.currentTime);
      this.warmSome(4);
    },
  };
  return player;
}

// ---------------------------------------------------------------------------
// Singleton API used by the game

let player = null;
let pending = null;
let timer = null;
let intensity = 0.5;

function ensurePlayer() {
  if (player || !audio.engine) return player;
  player = createMusicPlayer(audio.engine);
  player.intensity = intensity;
  timer = setInterval(() => { try { player.tick(); } catch (e) { console.warn('[audio] music tick', e); } }, 25);
  return player;
}

audio.onReady(() => {
  try {
    ensurePlayer();
    if (pending) { const p = pending; pending = null; player.playTrack(p.index, { fade: p.fade }); }
  } catch (e) { console.warn('[audio] music init', e); }
});

/** Crossfade to a track (0..43). Before audio.init() the request is remembered
 * and started as soon as audio becomes available. Never throws. */
export function playTrack(index, { fade = 1.5 } = {}) {
  try {
    if (!ensurePlayer()) { pending = { index, fade }; return; }
    player.playTrack(index, { fade });
  } catch (e) { console.warn('[audio] playTrack', e); }
}

export function stopMusic(fade = 1) {
  try { pending = null; if (player) player.stop(typeof fade === 'object' ? (fade.fade ?? 1) : fade); } catch (e) { console.warn('[audio] stopMusic', e); }
}

export function setIntensity(x) {
  intensity = clamp(Number(x) || 0, 0, 1);
  try { if (player) player.setIntensity(intensity); } catch (e) { /* ignore */ }
}

/** Index of the playing track, or -1. */
export function currentTrack() { return player && player.current ? player.current.index : (pending ? pending.index : -1); }

/** Track index for a level (1..40). */
export function trackForLevel(level) { return clamp(Math.floor(level) - 1, 0, 39); }
