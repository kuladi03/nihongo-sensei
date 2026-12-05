import React from 'react';

/**
 * Renders either:
 * 1. An Iconify vector SVG if available
 * 2. An illustrated Kana character scene
 * 3. A contextual vector scene for vocabulary, phrases, numbers, and time
 */
export default function SvgIcon({
  svgMarkup,
  itemType = "",
  japanese = "",
  kanaOnly = "",
  english = "",
  className = "w-12 h-12",
  fallback = null
}) {
  const rawJp = (japanese || kanaOnly || "").trim();
  const type = (itemType || "").toUpperCase();

  // 1. If Kana character (1-2 characters)
  const isKanaChar = type === 'KANA' || (rawJp && /^[\u3040-\u30ff]{1,2}$/.test(rawJp));
  if (isKanaChar && rawJp) {
    return (
      <svg
        viewBox="0 0 96 72"
        role="img"
        aria-label={`Kana ${rawJp}`}
        className={`flex-shrink-0 rounded-xl transition-transform duration-300 hover:scale-105 ${className}`}
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="96" height="72" rx="14" fill="#F0F4F8" />
        <circle cx="48" cy="36" r="28" fill="#fff" stroke="#D0DEEC" strokeWidth="2" />
        <path d="M10 18h10M76 54h10" stroke="#C5DEC9" strokeWidth="3" strokeLinecap="round" />
        <text x="48" y="51" textAnchor="middle" fill="#2B4C7E" fontSize="39" fontWeight="800" fontFamily="serif">{rawJp}</text>
      </svg>
    );
  }

  // 2. If SVG markup exists
  if (svgMarkup) {
    return (
      <div
        className={`inline-flex items-center justify-center overflow-hidden flex-shrink-0 transition-transform hover:scale-105 [&>svg]:w-full [&>svg]:h-full [&>svg]:block ${className}`}
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />
    );
  }

  const sceneText = `${type} ${english}`.toLowerCase();
  const scene = type.includes('GREET') || type === 'PHRASE' || /greet|hello|good morning|good evening|thank/.test(sceneText)
    ? 'greeting'
    : type.includes('NUMBER') || type.includes('TIME') || /\b(number|clock|time|hour|minute|today|tomorrow|one|two|three|four|five|six|seven|eight|nine|ten|o'clock)\b/.test(sceneText)
    ? 'time'
    : 'everyday';
  const sceneLabel = scene === 'greeting' ? 'Greeting scene' : scene === 'time' ? 'Numbers and time scene' : 'Everyday vocabulary scene';

  return (
    <svg
      viewBox="0 0 96 72"
      role="img"
      aria-label={sceneLabel}
      className={`flex-shrink-0 rounded-xl transition-transform duration-300 hover:scale-105 ${className}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="96" height="72" rx="14" fill={scene === 'greeting' ? '#EDF5EF' : scene === 'time' ? '#F0F4F8' : '#FCF8ED'} />
      {scene === 'greeting' ? (
        <>
          <circle cx="72" cy="18" r="8" fill="#F2DEAF" />
          <path d="M12 48c0-10 8-18 18-18h14c8 0 14 6 14 14s-6 14-14 14H29l-10 7v-9a16 16 0 0 1-7-8Z" fill="#fff" stroke="#C5DEC9" strokeWidth="2" />
          <path d="M53 20h19c7 0 12 5 12 11 0 5-3 9-8 11v7l-8-6h-5" fill="#DDE8F2" stroke="#B9C9D8" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="27" cy="45" r="2" fill="#4A7C59" /><circle cx="37" cy="45" r="2" fill="#4A7C59" /><circle cx="47" cy="45" r="2" fill="#4A7C59" />
        </>
      ) : scene === 'time' ? (
        <>
          <circle cx="48" cy="36" r="24" fill="#fff" stroke="#B9C9D8" strokeWidth="3" />
          <path d="M48 20v17l12 8" fill="none" stroke="#2B4C7E" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="48" cy="36" r="3" fill="#D94E34" />
          <path d="M20 17h8M68 55h8" stroke="#4A7C59" strokeWidth="3" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="73" cy="17" r="8" fill="#F2DEAF" />
          <path d="m15 38 22-18 22 18v22H15V38Z" fill="#fff" stroke="#D8CBB7" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M31 60V44h13v16M59 48h16v12H59z" fill="#DDE8F2" stroke="#B9C9D8" strokeWidth="2" />
          <path d="M9 61h78" stroke="#C5DEC9" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
      <path d="M9 67h78" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
