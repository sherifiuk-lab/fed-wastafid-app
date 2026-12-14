/**
 * «إذاعاتي»: 50 free live radio stations, picked from the open radio-browser.info directory on
 * 14 Dec 2026 (all answered its daily check; https only, so they play inside the app). Order:
 * Quran, news, Egyptian, tarab, hits, sport, calm and children.
 */
export type RadioGroup = 'quran' | 'news' | 'egypt' | 'tarab' | 'hits' | 'sport' | 'calm';

export interface Station {
  id: string;
  group: RadioGroup;
  name: string;
  url: string;
}

export const GROUPS: RadioGroup[] = ['quran', 'news', 'egypt', 'tarab', 'hits', 'sport', 'calm'];

export const GROUP_ICON: Record<RadioGroup, string> = {
  quran: '📖',
  news: '📰',
  egypt: '🇪🇬',
  tarab: '🎻',
  hits: '🎶',
  sport: '⚽',
  calm: '🌙',
};

export const STATIONS: Station[] = [
  {
    id: 's01',
    group: 'quran',
    name: 'إذاعة القرآن الكريم من القاهرة',
    url: 'https://stream.radiojar.com/8s5u5tpdtwzuv',
  },
  {
    id: 's02',
    group: 'quran',
    name: 'مشاري العفاسي',
    url: 'https://qurango.net/radio/mishary_alafasi',
  },
  {
    id: 's03',
    group: 'quran',
    name: 'الشيخ مصطفى إسماعيل',
    url: 'https://qurango.net/radio/mustafa_ismail',
  },
  {
    id: 's04',
    group: 'quran',
    name: 'الشيخ عبد الباسط عبد الصمد',
    url: 'https://radio.mp3islam.com/listen/abdulbasit/radio.mp3',
  },
  {
    id: 's05',
    group: 'quran',
    name: 'الشيخ محمد صديق المنشاوي',
    url: 'https://radio.mp3islam.com/listen/minshawi/radio.mp3',
  },
  {
    id: 's06',
    group: 'quran',
    name: 'ياسر الدوسري',
    url: 'https://qurango.net/radio/yasser_aldosari',
  },
  {
    id: 's07',
    group: 'quran',
    name: 'عبد الرحمن السديس',
    url: 'https://radio.mp3islam.com/listen/sudais/radio.mp3',
  },
  {
    id: 's08',
    group: 'quran',
    name: 'ماهر المعيقلي',
    url: 'https://radio.mp3islam.com/listen/maher/radio.mp3',
  },
  {
    id: 's09',
    group: 'quran',
    name: 'تراتيل قصيرة متميزة',
    url: 'https://qurango.net/radio/tarateel',
  },
  { id: 's10', group: 'quran', name: 'آيات السكينة', url: 'https://qurango.net/radio/sakeenah' },
  {
    id: 's11',
    group: 'quran',
    name: 'أذكار الصباح',
    url: 'https://qurango.net/radio/athkar_sabah',
  },
  { id: 's12', group: 'quran', name: 'قراءات متنوعة', url: 'https://qurango.net/radio/mix' },
  {
    id: 's13',
    group: 'news',
    name: 'مونت كارلو الدولية',
    url: 'https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3',
  },
  {
    id: 's14',
    group: 'news',
    name: 'بي بي سي عربي',
    url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio',
  },
  {
    id: 's15',
    group: 'news',
    name: 'راديو العربي',
    url: 'https://l3.itworkscdn.net/alarabyradiolive/alarabyradio_audio/icecast.audio',
  },
  {
    id: 's16',
    group: 'news',
    name: 'الأخبار كل ٥ دقايق',
    url: 'https://replaynewsar.ice.infomaniak.ch/replaynewsar-128.mp3',
  },
  {
    id: 's17',
    group: 'news',
    name: 'صوت لبنان',
    url: 'https://l3.itworkscdn.net/itwaudio/9054/stream',
  },
  { id: 's18', group: 'egypt', name: 'نجوم إف إم', url: 'https://stream.zeno.fm/qb1zvsykm98uv' },
  {
    id: 's19',
    group: 'egypt',
    name: 'راديو ٩٠٩٠',
    url: 'https://9090streaming.mobtada.com/9090FMEGYPT',
  },
  {
    id: 's20',
    group: 'egypt',
    name: 'ميكس إف إم ٨٧٫٨',
    url: 'https://stream.zeno.fm/na3vpvn10qruv',
  },
  { id: 's21', group: 'egypt', name: 'راديو هيتس ٨٨٫٢', url: 'https://radiohits882.radioca.st/;' },
  {
    id: 's22',
    group: 'egypt',
    name: 'أون سبورت إف إم',
    url: 'https://carina.streamerr.co:2020/stream/OnSportFM',
  },
  {
    id: 's23',
    group: 'egypt',
    name: '٩٠s إف إم',
    url: 'https://eu1.fastcast4u.com/proxy/prontofm?mp=/1',
  },
  {
    id: 's24',
    group: 'egypt',
    name: 'راديو عمرو دياب',
    url: 'https://stream.zeno.fm/xa4yhh4k838uv',
  },
  { id: 's25', group: 'egypt', name: 'إليسا إف إم', url: 'https://stream.zeno.fm/v7n499m8ckhvv' },
  { id: 's26', group: 'egypt', name: 'دراما إذاعية', url: 'https://stream.zeno.fm/egynebf171zuv' },
  { id: 's27', group: 'tarab', name: 'موزاييك طرب', url: 'https://radio.mosaiquefm.net/mosatarab' },
  { id: 's28', group: 'tarab', name: 'موزاييك جولد', url: 'https://radio.mosaiquefm.net/mosagold' },
  { id: 's29', group: 'tarab', name: 'فيروز', url: 'https://stream.zeno.fm/zv3e5wykprhvv' },
  {
    id: 's30',
    group: 'tarab',
    name: 'مدينة إف إم طرب',
    url: 'https://medinatarab.ice.infomaniak.ch/medinatarab-128.mp3',
  },
  {
    id: 's31',
    group: 'tarab',
    name: 'ميدي ١ طرب',
    url: 'https://cdn.live.easybroadcast.io/medi1radio/Tarab',
  },
  { id: 's32', group: 'tarab', name: 'راديو فن', url: 'https://stream.zeno.fm/76e9f1gsduhvv' },
  {
    id: 's33',
    group: 'tarab',
    name: 'راديو فنون طرابلس',
    url: 'https://stream.zeno.fm/z9wfrdpmgg0uv',
  },
  { id: 's34', group: 'tarab', name: 'صوت الغد طرب', url: 'https://sawtelghad.org:7007/;' },
  { id: 's35', group: 'hits', name: 'ديوان إف إم', url: 'https://streaming.diwanfm.net/stream' },
  { id: 's36', group: 'hits', name: 'موزاييك إف إم', url: 'https://radio.mosaiquefm.net/mosalive' },
  { id: 's37', group: 'hits', name: 'هيت راديو', url: 'https://stream.zeno.fm/une3a02mb' },
  {
    id: 's38',
    group: 'hits',
    name: 'أصوات إف إم',
    url: 'https://broadcast.ice.infomaniak.ch/aswat-high.mp3',
  },
  {
    id: 's39',
    group: 'hits',
    name: 'مزاج إف إم',
    url: 'https://mazajfm.ice.infomaniak.ch/mazajfm-192.mp3',
  },
  {
    id: 's40',
    group: 'hits',
    name: 'فيرجن راديو لبنان',
    url: 'https://stream.zeno.fm/dwxw3p9vea0uv',
  },
  {
    id: 's41',
    group: 'hits',
    name: 'سومر إف إم',
    url: 'https://l3.itworkscdn.net/itwaudio/9012/stream',
  },
  {
    id: 's42',
    group: 'hits',
    name: 'صوت الغد',
    url: 'https://l3.itworkscdn.net/itwaudio/9030/stream/',
  },
  {
    id: 's43',
    group: 'hits',
    name: 'جوهرة إف إم',
    url: 'https://streaming2.toutech.net/jawharafm',
  },
  {
    id: 's44',
    group: 'hits',
    name: 'ألف ألف إف إم',
    url: 'https://alifalifjobs.com/radio/8000/AlifAlifLive.mp3',
  },
  {
    id: 's45',
    group: 'hits',
    name: 'حياة إف إم',
    url: 'https://dc1.serverse.com/proxy/kjxwtpdt/stream',
  },
  {
    id: 's46',
    group: 'sport',
    name: 'راديو مارس',
    url: 'https://radiomars.ice.infomaniak.ch/radiomars-128.mp3',
  },
  {
    id: 's47',
    group: 'calm',
    name: 'راديو جنجر للأطفال',
    url: 'https://arabkidsradio.art/radio/8000/radio.mp3',
  },
  {
    id: 's48',
    group: 'calm',
    name: 'موسيقى كلاسيك هادية',
    url: 'https://streaming.exclusive.radio/uber/easyclassical/icecast.audio',
  },
  {
    id: 's49',
    group: 'calm',
    name: 'موسيقى للنوم والاسترخاء',
    url: 'https://streaming.positivity.radio/pr/sleeprelax/icecast.audio',
  },
  {
    id: 's50',
    group: 'calm',
    name: 'راديو ريلاكس',
    url: 'https://online.radiorelax.ua/RadioRelax_Int_HD',
  },
];

/** A station other than `notId`, picked at random: a different one each time «إذاعاتي» opens. */
export function randomStation(notId?: string | null, rand: () => number = Math.random): Station {
  const pool = STATIONS.filter((s) => s.id !== notId);
  return pool[Math.floor(rand() * pool.length)] ?? (STATIONS[0] as Station);
}
