import React, { useEffect, useState } from 'react';

const SCENE_RULES = [
  ['greeting', /\b(greet|greeting|hello|bow|meet|good morning|good evening|thank|sorry)\b|あいさつ|こんにちは|こんばんは|おはよう|ありがとう|すみません|はじめまして/],
  ['phone', /\b(phone|call|telephone|number|message|contact)\b|電話|番号|携帯/],
  ['food', /\b(food|eat|rice|restaurant|lunch|dinner|meal|apple|bread|fish|meat)\b|食べ|ごはん|りんご|パン|魚|肉|料理/],
  ['drink', /\b(drink|tea|coffee|water|milk|juice)\b|飲み|お茶|コーヒー|水|牛乳/],
  ['time', /\b(time|clock|hour|minute|today|tomorrow|morning|evening|date)\b|時|分|今日|明日|午前|午後|何時/],
  ['travel', /\b(train|station|travel|bus|road|direction|taxi|airport|car)\b|駅|電車|バス|空港|車/],
  ['home', /\b(home|house|room|family|live|door)\b|家|部屋|家族|住む/],
  ['shopping', /\b(shop|shopping|store|buy|price|money|cash|yen)\b|買い|店|円|いくら|値段/],
  ['school', /\b(student|school|study|learn|teacher|class|university)\b|学生|先生|学校|勉強|大学/],
  ['clothing', /\b(clothes|clothing|shirt|wear|shoes|hat)\b|服|着る|靴|帽子/],
  ['animal', /\b(cat|dog|animal|bird|pet)\b|猫|犬|動物|鳥/],
  ['language', /\b(language|speak|talk|word|japanese|english)\b|日本語|英語|言葉|話す/],
  ['work', /\b(work|job|office|company|business)\b|仕事|会社|働く/],
  ['book', /\b(book|read|dictionary|page|textbook)\b|本|読む|辞書/],
  ['weather', /\b(weather|sun|rain|snow|cloud|hot|cold)\b|天気|晴れ|雨|雪|暑い|寒い/],
  ['writing', /\b(write|writing|letter|pen|pencil|paper)\b|書く|手紙|ペン|鉛筆/],
  ['place', /\b(place|building|library|hospital|bank|post office)\b|図書館|病院|銀行|郵便局/],
  ['money', /\b(money|yen|price|cost|pay)\b|お金|円|値段|払う/],
  ['person', /\b(person|people|friend|name|student|teacher|man|woman)\b|人|友達|名前|男性|女性|学生|先生/],
];

const OPENMOJI_SCENES = {
  greeting: { code: '1F44B', emoji: '👋', label: 'greeting', searchQuery: 'Japanese greeting bowing' },
  phone: { code: '1F4F1', emoji: '📱', label: 'phone', searchQuery: 'telephone mobile phone' },
  food: { code: '1F35A', emoji: '🍚', label: 'food', searchQuery: 'Japanese food meal' },
  drink: { code: '1F375', emoji: '🍵', label: 'drink', searchQuery: 'tea cup drink' },
  time: { code: '23F0', emoji: '⏰', label: 'time', searchQuery: 'clock time' },
  travel: { code: '1F68A', emoji: '🚊', label: 'travel', searchQuery: 'train station' },
  home: { code: '1F3E0', emoji: '🏠', label: 'home', searchQuery: 'house home' },
  shopping: { code: '1F6CD', emoji: '🛍️', label: 'shopping', searchQuery: 'shopping store' },
  school: { code: '1F3EB', emoji: '🏫', label: 'school', searchQuery: 'school classroom' },
  clothing: { code: '1F455', emoji: '👕', label: 'clothing', searchQuery: 'clothing shirt' },
  animal: { code: '1F431', emoji: '🐱', label: 'animal', searchQuery: 'animal pet' },
  language: { code: '1F5E3', emoji: '🗣️', label: 'language', searchQuery: 'language speaking' },
  work: { code: '1F4BC', emoji: '💼', label: 'work', searchQuery: 'office work' },
  book: { code: '1F4D6', emoji: '📖', label: 'book', searchQuery: 'book reading' },
  weather: { code: '2600', emoji: '☀️', label: 'weather', searchQuery: 'weather sky' },
  writing: { code: '1F4DD', emoji: '📝', label: 'writing', searchQuery: 'writing pen paper' },
  place: { code: '1F3E2', emoji: '🏢', label: 'place', searchQuery: 'building place' },
  money: { code: '1F4B4', emoji: '💴', label: 'money', searchQuery: 'money currency' },
  person: { code: '1F9D1', emoji: '🧑', label: 'person', searchQuery: 'person portrait' },
};

const SPECIFIC_ILLUSTRATIONS = [
  [/\bapple\b|りんご/, { code: '1F34E', emoji: '🍎', label: 'apple', searchQuery: 'apple fruit' }],
  [/\bcoffee\b|コーヒー/, { code: '2615', emoji: '☕', label: 'coffee', searchQuery: 'coffee cup' }],
  [/\bwater\b|水/, { code: '1F4A7', emoji: '💧', label: 'water', searchQuery: 'drinking water' }],
  [/\btrain\b|電車/, { code: '1F686', emoji: '🚆', label: 'train', searchQuery: 'train railway' }],
  [/\bbus\b|バス/, { code: '1F68C', emoji: '🚌', label: 'bus', searchQuery: 'bus vehicle' }],
  [/\bcat\b|猫/, { code: '1F431', emoji: '🐱', label: 'cat', searchQuery: 'cat animal' }],
  [/\bdog\b|犬/, { code: '1F436', emoji: '🐶', label: 'dog', searchQuery: 'dog animal' }],
  [/\bfamily\b|家族/, { code: '1F46A', emoji: '👪', label: 'family', searchQuery: 'family people' }],
  [/\bflower\b|花/, { code: '1F338', emoji: '🌸', label: 'flower', searchQuery: 'flower plant' }],
  [/\btree\b|木/, { code: '1F333', emoji: '🌳', label: 'tree', searchQuery: 'tree plant' }],
  [/\bcomputer\b|コンピューター/, { code: '1F4BB', emoji: '💻', label: 'computer', searchQuery: 'computer laptop' }],
];

function getIllustration(card) {
  const searchText = String(card?.english || card?.japanese || '').toLowerCase();
  const specific = SPECIFIC_ILLUSTRATIONS.find(([pattern]) => pattern.test(searchText));
  if (specific) return specific[1];
  const matchedScene = SCENE_RULES.find(([, pattern]) => pattern.test(searchText));
  return OPENMOJI_SCENES[matchedScene?.[0]] || null;
}

const COMMONS_LOOKUP_CACHE = new Map();

function plainTextFromHtml(value) {
  const parsed = new DOMParser().parseFromString(value || '', 'text/html');
  return (parsed.body.textContent || '').replace(/\s+/g, ' ').trim();
}

function fetchCommonsIllustration(keyword) {
  const normalizedKeyword = String(keyword || '').trim().slice(0, 100);
  if (!normalizedKeyword) return Promise.resolve(null);
  const cacheKey = normalizedKeyword.toLowerCase();
  if (COMMONS_LOOKUP_CACHE.has(cacheKey)) return COMMONS_LOOKUP_CACHE.get(cacheKey);

  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `filetype:bitmap ${normalizedKeyword}`,
    gsrnamespace: '6',
    gsrlimit: '5',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '640',
    format: 'json',
    origin: '*',
  });
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4500);
  const lookup = fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { signal: controller.signal })
    .then(response => {
      if (!response.ok) throw new Error(`Wikimedia returned ${response.status}`);
      return response.json();
    })
    .then(data => {
      const pages = Object.values(data?.query?.pages || {});
      const targetTerms = normalizedKeyword.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
      const ignoredTerms = new Set(['a', 'an', 'the', 'to', 'of', 'for', 'in', 'on', 'and', 'is', 'are', 'what', 'how', 'word', 'phrase', 'sentence', 'lesson', 'class']);
      const requiredTerms = new Set(targetTerms.filter(term => term.length > 2 && !ignoredTerms.has(term)));
      if (requiredTerms.length === 0) return null;

      for (const page of pages) {
        const info = page.imageinfo?.[0];
        const metadata = info?.extmetadata || {};
        const searchableMetadata = [
          page.title,
          metadata.ImageDescription?.value,
          metadata.ObjectName?.value,
          metadata.Categories?.value,
        ].map(plainTextFromHtml).join(' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
        const metadataTerms = new Set(searchableMetadata);
        if (![...requiredTerms].some(term => metadataTerms.has(term))) continue;

        const license = plainTextFromHtml(metadata.LicenseShortName?.value);
        const normalizedLicense = license.toLowerCase();
        const isPermissiveCc = normalizedLicense === 'cc by'
          || normalizedLicense.startsWith('cc by ')
          || normalizedLicense.startsWith('cc by-sa ');
        if (!(
          isPermissiveCc
          || normalizedLicense.startsWith('cc0')
          || normalizedLicense.includes('public domain')
        )) continue;

        const title = String(page.title || '').replace(/^File:/, '');
        const artist = plainTextFromHtml(metadata.Artist?.value);
        const attribution = [title, artist, license].filter(Boolean).join(' · ');
        const url = info.thumburl || info.url;
        if (url && info.descriptionurl) {
          return {
            url,
            sourceUrl: info.descriptionurl,
            attribution,
          };
        }
      }
      return null;
    })
    .catch(() => null)
    .finally(() => window.clearTimeout(timeout));
  COMMONS_LOOKUP_CACHE.set(cacheKey, lookup);
  return lookup;
}

export default function StudyBookScene({ card, className = '', compact = false }) {
  const [imageFailed, setImageFailed] = useState(false);
  const [useFallbackImage, setUseFallbackImage] = useState(false);
  const [commonsImage, setCommonsImage] = useState(null);
  const title = card?.english || card?.japanese || 'Japanese lesson';
  const illustration = getIllustration(card);
  const searchKeyword = card?.english || card?.japanese || '';
  const hasMatchingStoredImage = card?.illustration_url
    && card?.illustration_subject?.trim().toLowerCase() === searchKeyword.trim().toLowerCase();
  const imageData = hasMatchingStoredImage
    ? {
        url: card.illustration_url,
        sourceUrl: card.illustration_source_url,
        attribution: card.illustration_attribution,
      }
    : commonsImage;
  const fallbackUrl = illustration
    ? `https://openmoji.org/data/color/svg/${illustration.code}.svg`
    : null;
  const imageUrl = !useFallbackImage && imageData?.url
    ? imageData.url
    : fallbackUrl;

  useEffect(() => {
    setImageFailed(false);
    setUseFallbackImage(false);
  }, [imageData?.url, fallbackUrl]);

  useEffect(() => {
    let active = true;
    if (hasMatchingStoredImage || !illustration?.searchQuery) {
      setCommonsImage(null);
      return () => { active = false; };
    }

    setCommonsImage(null);
    fetchCommonsIllustration(illustration.searchQuery).then(image => {
      if (active) setCommonsImage(image);
    });
    return () => { active = false; };
  }, [hasMatchingStoredImage, illustration?.searchQuery]);

  const handleImageError = () => {
    if (imageData?.url && !useFallbackImage) {
      setUseFallbackImage(true);
      return;
    }
    setImageFailed(true);
  };

  if (!illustration && !imageData?.url) {
    return (
      <figure className={`flex min-w-0 flex-col items-center justify-center text-center ${className}`}>
        <span className="text-sm text-stone-400">No matching illustration for this phrase yet.</span>
      </figure>
    );
  }

  return (
    <figure className={`flex min-w-0 flex-col items-center justify-center ${className}`}>
      <div className={`flex items-center justify-center ${compact ? 'h-full w-full' : 'min-h-36 w-full flex-1 py-3'}`}>
        {imageFailed ? (
          <span className={compact ? 'text-3xl' : 'text-7xl sm:text-8xl'} aria-hidden="true">
            {illustration?.emoji || '🖼️'}
          </span>
        ) : imageUrl ? (
          <img
            src={imageUrl}
            alt={`${illustration?.label || title} illustration for ${title}`}
            loading="lazy"
            decoding="async"
            onError={handleImageError}
            className={compact ? 'h-10 w-10 object-contain' : 'h-28 w-28 object-contain sm:h-36 sm:w-36'}
          />
        ) : <span className="text-sm text-stone-400">No matching image found.</span>}
      </div>
      {!compact && (
        <figcaption className="max-w-full pb-2 text-center">
          <span className="block text-xs font-semibold text-stone-600">{title}</span>
        </figcaption>
      )}
      <figcaption className={`max-w-full text-center ${compact ? 'w-16 break-words text-[6px] leading-tight' : 'pb-2 text-[9px]'}`}>
        <a
          href={!useFallbackImage && imageData?.sourceUrl ? imageData.sourceUrl : 'https://openmoji.org/'}
          target="_blank"
          rel="noreferrer"
          title={!useFallbackImage && imageData?.attribution ? imageData.attribution : 'OpenMoji · CC BY-SA 4.0'}
          className="text-stone-400 underline decoration-stone-300 underline-offset-2"
        >
          {!useFallbackImage && imageData?.attribution
            ? imageData.attribution
            : 'OpenMoji · CC BY-SA 4.0'}
        </a>
      </figcaption>
    </figure>
  );
}
