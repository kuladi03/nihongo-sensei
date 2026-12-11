import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import SvgIcon from './SvgIcon';

const SCENE_RULES = [
  ['greeting', /\b(greet|greeting|hello|bow|meet|good morning|good evening|thank|sorry)\b|あいさつ|こんにちは|こんばんは|おはよう|ありがとう|すみません|はじめまして/],
  ['phone', /\b(phone|call|telephone|number|message|contact)\b|電話|番号|携帯/],
  ['time', /\b(time|clock|hour|minute|today|tomorrow|morning|evening|date|number)\b|時|分|今日|明日|午前|午後|何時/],
  ['food', /\b(food|eat|drink|tea|coffee|water|rice|restaurant|lunch|dinner|meal)\b|食べ|飲み|お茶|ごはん|コーヒー/],
  ['school', /\b(student|school|study|learn|write|read|teacher|class)\b|学生|先生|学校|勉強/],
  ['travel', /\b(train|station|travel|bus|road|direction|taxi|airport)\b|駅|電車|バス|空港/],
  ['home', /\b(home|house|room|family|live|door)\b|家|部屋|家族|住む/],
  ['shopping', /\b(shop|shopping|store|buy|price|money|cash|yen)\b|買い|店|円|いくら/],
];

function getSceneType(card) {
  const text = [
    card?.svg_keyword,
    card?.english,
    card?.marathi,
    card?.japanese,
  ].filter(Boolean).join(' ').toLowerCase();
  const rule = SCENE_RULES.find(([, pattern]) => pattern.test(text));
  return rule?.[0] || 'everyday';
}

function hasSpecificStoredIllustration(markup) {
  return typeof markup === 'string'
    && /<svg[\s>]/i.test(markup)
    && !/M4 19\.5A2\.5/.test(markup);
}

function SceneIllustration({ type, reducedMotion }) {
  const floatAnimation = reducedMotion ? {} : {
    y: [0, -5, 0],
    transition: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' },
  };
  const sparkleAnimation = reducedMotion ? {} : {
    scale: [0.85, 1.15, 0.85],
    opacity: [0.55, 1, 0.55],
    transition: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' },
  };

  if (type === 'greeting') {
    return (
      <>
        <motion.g animate={reducedMotion ? undefined : {
          rotate: [0, 3, 0],
          transition: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' },
        }} style={{ transformOrigin: '270px 179px' }}>
          <circle cx="266" cy="106" r="25" fill="#F4D6A0" />
          <path d="M241 105c2-20 14-32 28-32 15 0 25 12 27 32" fill="#2B4C7E" />
          <path d="M233 206c4-48 15-72 34-72 20 0 32 24 36 72" fill="#D94E34" />
          <path d="M242 154c-17 8-27 21-31 38m79-38c12 7 19 18 21 32" fill="none" stroke="#F4D6A0" strokeWidth="12" strokeLinecap="round" />
          <path d="M252 111h2m23 0h2m-21 12c6 4 12 4 18 0" fill="none" stroke="#573B2C" strokeWidth="3" strokeLinecap="round" />
          <path d="M250 202v32m34-32v32" stroke="#2B4C7E" strokeWidth="11" strokeLinecap="round" />
        </motion.g>
        <motion.g animate={floatAnimation}>
          <circle cx="137" cy="112" r="24" fill="#F4D6A0" />
          <path d="M113 111c2-20 13-31 27-31 15 0 25 12 27 31" fill="#4A7C59" />
          <path d="M102 207c4-46 17-70 35-70 20 0 31 24 35 70" fill="#E5B85C" />
          <path d="M112 156c-11 7-20 19-24 34m82-34c12 6 19 17 21 31" fill="none" stroke="#F4D6A0" strokeWidth="11" strokeLinecap="round" />
          <path d="M120 117h2m24 0h2m-21 12c6 4 12 4 18 0" fill="none" stroke="#573B2C" strokeWidth="3" strokeLinecap="round" />
          <path d="M120 202v32m34-32v32" stroke="#4A7C59" strokeWidth="11" strokeLinecap="round" />
        </motion.g>
        <path d="M180 64c0-13 11-22 26-22h40c15 0 25 9 25 22 0 12-9 20-21 22v13l-15-12h-29c-15 0-26-9-26-23Z" fill="#FFFFFF" stroke="#8DA4B9" strokeWidth="3" />
        <circle cx="207" cy="64" r="3" fill="#4A7C59" />
        <circle cx="221" cy="64" r="3" fill="#4A7C59" />
        <circle cx="235" cy="64" r="3" fill="#4A7C59" />
        <motion.g animate={sparkleAnimation}>
          <path d="m85 83 5 13 13 5-13 5-5 13-5-13-13-5 13-5 5-13Z" fill="#E5B85C" />
          <circle cx="329" cy="81" r="7" fill="#4A7C59" />
        </motion.g>
      </>
    );
  }

  if (type === 'time') {
    return (
      <>
        <motion.g animate={floatAnimation} style={{ transformOrigin: '200px 125px' }}>
          <circle cx="200" cy="126" r="77" fill="#FFFDF8" stroke="#2B4C7E" strokeWidth="7" />
          <circle cx="200" cy="126" r="63" fill="#F0F4F8" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hour) => {
            const angle = (hour * Math.PI) / 6;
            const x1 = 200 + Math.sin(angle) * 51;
            const y1 = 126 - Math.cos(angle) * 51;
            const x2 = 200 + Math.sin(angle) * 57;
            const y2 = 126 - Math.cos(angle) * 57;
            return <line key={hour} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#8DA4B9" strokeWidth="3" strokeLinecap="round" />;
          })}
          <path d="M200 126V82M200 126l34 19" fill="none" stroke="#2B4C7E" strokeWidth="7" strokeLinecap="round" />
          <circle cx="200" cy="126" r="7" fill="#D94E34" />
        </motion.g>
        <motion.g animate={sparkleAnimation}>
          <path d="m88 76 5 13 13 5-13 5-5 13-5-13-13-5 13-5 5-13Z" fill="#E5B85C" />
          <circle cx="307" cy="92" r="7" fill="#D94E34" />
        </motion.g>
        <rect x="123" y="221" width="154" height="27" rx="13" fill="#DDE8F2" />
      </>
    );
  }

  if (type === 'food') {
    return (
      <>
        <motion.g animate={floatAnimation}>
          <ellipse cx="198" cy="215" rx="103" ry="20" fill="#D8CBB7" opacity=".55" />
          <path d="M115 171c7 45 34 68 83 68s76-23 84-68H115Z" fill="#FFFFFF" stroke="#2B4C7E" strokeWidth="5" />
          <path d="M129 176c13 20 38 31 69 31s57-11 70-31" fill="none" stroke="#D94E34" strokeWidth="5" />
          <path d="M147 158c8-20 27-32 51-32s43 12 51 32" fill="#F4D6A0" stroke="#936D1C" strokeWidth="4" />
          <path d="M165 143c8-7 20-10 33-10s25 3 34 10" fill="none" stroke="#4A7C59" strokeWidth="5" strokeLinecap="round" />
          <path d="M197 126c0-9 9-12 9-21" fill="none" stroke="#8AA9C4" strokeWidth="4" strokeLinecap="round" />
        </motion.g>
        <motion.g animate={sparkleAnimation}>
          <circle cx="87" cy="118" r="8" fill="#E5B85C" />
          <path d="m305 88 5 12 12 5-12 5-5 12-5-12-12-5 12-5 5-12Z" fill="#D94E34" />
        </motion.g>
      </>
    );
  }

  if (type === 'phone') {
    return (
      <>
        <motion.g animate={floatAnimation}>
          <rect x="147" y="73" width="104" height="168" rx="20" fill="#2B4C7E" />
          <rect x="156" y="85" width="86" height="138" rx="12" fill="#EAF2F8" />
          <circle cx="199" cy="232" r="5" fill="#DDE8F2" />
          <path d="M170 125c0-9 8-16 18-16h28c10 0 18 7 18 16 0 8-5 14-13 16v12l-15-11h-18c-10 0-18-7-18-17Z" fill="#FFFFFF" stroke="#8DA4B9" strokeWidth="3" />
          <circle cx="188" cy="126" r="3" fill="#4A7C59" />
          <circle cx="199" cy="126" r="3" fill="#4A7C59" />
          <circle cx="210" cy="126" r="3" fill="#4A7C59" />
        </motion.g>
        <motion.g animate={sparkleAnimation}>
          <path d="m94 90 5 13 13 5-13 5-5 13-5-13-13-5 13-5 5-13Z" fill="#E5B85C" />
          <circle cx="295" cy="178" r="9" fill="#D94E34" />
        </motion.g>
      </>
    );
  }

  if (type === 'school') {
    return (
      <>
        <motion.g animate={floatAnimation}>
          <path d="m75 132 124-75 126 75v93H75v-93Z" fill="#F2DCA9" stroke="#936D1C" strokeWidth="5" strokeLinejoin="round" />
          <path d="m61 134 138-84 139 84" fill="none" stroke="#D94E34" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="102" y="151" width="72" height="53" rx="7" fill="#DDE8F2" stroke="#2B4C7E" strokeWidth="4" />
          <rect x="225" y="151" width="72" height="53" rx="7" fill="#DDE8F2" stroke="#2B4C7E" strokeWidth="4" />
          <path d="M182 225v-45c0-12 8-20 18-20s18 8 18 20v45" fill="#4A7C59" stroke="#233E2B" strokeWidth="4" />
          <circle cx="199" cy="173" r="9" fill="#F4D6A0" />
          <path d="M193 225v-23h13v23" fill="#E5B85C" />
        </motion.g>
        <motion.g animate={sparkleAnimation}>
          <path d="m91 79 4 10 10 4-10 4-4 10-4-10-10-4 10-4 4-10Z" fill="#FFFFFF" />
          <circle cx="312" cy="93" r="7" fill="#FFFFFF" />
        </motion.g>
      </>
    );
  }

  if (type === 'travel') {
    return (
      <>
        <motion.g animate={floatAnimation}>
          <rect x="92" y="95" width="216" height="118" rx="27" fill="#FFFFFF" stroke="#2B4C7E" strokeWidth="6" />
          <path d="M95 158h210v30c0 14-11 25-25 25H120c-14 0-25-11-25-25v-30Z" fill="#DDE8F2" />
          <path d="M103 157h196" stroke="#D94E34" strokeWidth="10" />
          {[130, 180, 230, 280].map((x) => (
            <rect key={x} x={x - 15} y="112" width="31" height="34" rx="7" fill="#B9D2E5" />
          ))}
          <circle cx="143" cy="217" r="14" fill="#2B4C7E" />
          <circle cx="256" cy="217" r="14" fill="#2B4C7E" />
          <path d="M63 238h274" stroke="#8DA4B9" strokeWidth="6" strokeLinecap="round" />
        </motion.g>
        <motion.g animate={sparkleAnimation}>
          <circle cx="88" cy="83" r="8" fill="#E5B85C" />
          <path d="m307 72 4 11 11 4-11 4-4 11-4-11-11-4 11-4 4-11Z" fill="#4A7C59" />
        </motion.g>
      </>
    );
  }

  if (type === 'home') {
    return (
      <>
        <motion.g animate={floatAnimation}>
          <path d="m78 139 121-87 122 87v92H78v-92Z" fill="#FFFDF8" stroke="#936D1C" strokeWidth="5" strokeLinejoin="round" />
          <path d="m62 141 137-100 139 100" fill="none" stroke="#D94E34" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="112" y="154" width="58" height="47" rx="5" fill="#DDE8F2" stroke="#2B4C7E" strokeWidth="4" />
          <path d="M190 230v-69c0-16 12-28 28-28s28 12 28 28v69" fill="#F2DCA9" stroke="#936D1C" strokeWidth="4" />
          <circle cx="230" cy="194" r="4" fill="#D94E34" />
          <path d="M102 229h199" stroke="#4A7C59" strokeWidth="7" strokeLinecap="round" />
        </motion.g>
        <motion.g animate={sparkleAnimation}>
          <circle cx="94" cy="83" r="8" fill="#E5B85C" />
          <path d="m305 82 5 12 12 5-12 5-5 12-5-12-12-5 12-5 5-12Z" fill="#4A7C59" />
        </motion.g>
      </>
    );
  }

  if (type === 'shopping') {
    return (
      <>
        <motion.g animate={floatAnimation}>
          <path d="M119 102h162l-13 139H132l-13-139Z" fill="#FFFDF8" stroke="#2B4C7E" strokeWidth="6" strokeLinejoin="round" />
          <path d="M159 109V87c0-23 15-38 41-38s41 15 41 38v22" fill="none" stroke="#4A7C59" strokeWidth="9" strokeLinecap="round" />
          <path d="M169 159h62" stroke="#D94E34" strokeWidth="8" strokeLinecap="round" />
          <circle cx="200" cy="197" r="20" fill="#F2DCA9" stroke="#936D1C" strokeWidth="4" />
          <path d="M200 184v26m-8-19c0-6 16-6 16 0s-16 6-16 12 16 6 16 0" fill="none" stroke="#936D1C" strokeWidth="3" strokeLinecap="round" />
        </motion.g>
        <motion.g animate={sparkleAnimation}>
          <path d="m88 85 5 13 13 5-13 5-5 13-5-13-13-5 13-5 5-13Z" fill="#E5B85C" />
          <circle cx="306" cy="104" r="8" fill="#D94E34" />
        </motion.g>
      </>
    );
  }

  return (
    <>
      <motion.g animate={floatAnimation}>
        <ellipse cx="198" cy="235" rx="115" ry="18" fill="#D8CBB7" opacity=".5" />
        <circle cx="196" cy="111" r="55" fill="#F4D6A0" />
        <path d="M164 109c0-21 14-36 33-36 18 0 34 15 34 36v9h-67v-9Z" fill="#2B4C7E" />
        <path d="M134 222c5-53 28-80 63-80 35 0 58 27 64 80H134Z" fill="#D94E34" />
        <path d="M147 180c-22 5-41 19-53 42M244 181c21 5 38 19 50 40" fill="none" stroke="#F4D6A0" strokeWidth="13" strokeLinecap="round" />
        <path d="M181 116h3m23 0h3m-22 17c7 5 14 5 21 0" fill="none" stroke="#573B2C" strokeWidth="4" strokeLinecap="round" />
      </motion.g>
      <motion.g animate={sparkleAnimation}>
        <path d="m84 98 5 13 13 5-13 5-5 13-5-13-13-5 13-5 5-13Z" fill="#E5B85C" />
        <circle cx="304" cy="104" r="9" fill="#4A7C59" />
        <circle cx="288" cy="72" r="5" fill="#D94E34" />
      </motion.g>
    </>
  );
}

export default function StudyBookScene({ card, className = '', compact = false }) {
  const reducedMotion = useReducedMotion();
  const sceneType = getSceneType(card);
  const title = card?.english || card?.japanese || 'Japanese lesson scene';
  const storedIllustration = hasSpecificStoredIllustration(card?.svg_markup);

  if (compact) {
    return (
      <div
        role="img"
        aria-label={`Illustration for ${title}`}
        className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E5E0D8] bg-[#F8F3E8] p-1 ${className}`}
      >
        {storedIllustration ? (
          <SvgIcon
            svgMarkup={card.svg_markup}
            itemType={card.item_type}
            japanese={card.japanese}
            kanaOnly={card.kana_only}
            english={card.english}
            className="h-full w-full"
          />
        ) : (
          <svg viewBox="0 0 400 280" aria-hidden="true" className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
            <SceneIllustration type={sceneType} reducedMotion={reducedMotion} />
          </svg>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-[1.75rem] border border-[#E5E0D8] bg-gradient-to-br from-[#F8F3E8] via-[#EFF5F1] to-[#E8F0F6] ${className}`}>
      <div className="absolute inset-0 opacity-30" aria-hidden="true">
        <div className="absolute -left-10 -top-10 h-40 w-40 rounded-full bg-white blur-2xl" />
        <div className="absolute -right-8 bottom-0 h-36 w-36 rounded-full bg-[#F2DCA9] blur-2xl" />
      </div>
      <div className="relative px-3 pt-3">
        <svg
          viewBox="0 0 400 280"
          role="img"
          aria-label={`Illustration for ${title}`}
          className="mx-auto block w-full max-w-[500px]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path d="M0 235c58-18 105-13 155-3s93 11 140-3 72-16 105-6v57H0v-45Z" fill="#D7E5D7" />
          <circle cx="324" cy="45" r="24" fill="#F2DCA9" />
          <motion.g animate={reducedMotion ? undefined : {
            opacity: [0.45, 0.9, 0.45],
            transition: { duration: 4, repeat: Infinity, ease: 'easeInOut' },
          }}>
            <circle cx="73" cy="51" r="3" fill="#FFFFFF" />
            <circle cx="274" cy="35" r="4" fill="#FFFFFF" />
            <circle cx="350" cy="127" r="3" fill="#FFFFFF" />
          </motion.g>
          {!storedIllustration && <SceneIllustration type={sceneType} reducedMotion={reducedMotion} />}
        </svg>
        {storedIllustration && (
          <div
            role="img"
            aria-label={`Illustration for ${title}`}
            className="absolute inset-0 flex items-center justify-center px-8 pt-2"
          >
            <SvgIcon
              svgMarkup={card.svg_markup}
              itemType={card.item_type}
              japanese={card.japanese}
              kanaOnly={card.kana_only}
              english={card.english}
              className="h-40 w-40 sm:h-48 sm:w-48"
            />
          </div>
        )}
      </div>
      <div className="relative flex items-center justify-between gap-3 px-5 pb-4 pt-1">
        <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#45627A]">
          {storedIllustration ? 'From the lesson image library' : 'Picture memory'}
        </span>
        <span className="rounded-full border border-white/80 bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-stone-600">
          {card?.svg_keyword || (sceneType === 'everyday' ? 'Everyday scene' : `${sceneType} scene`)}
        </span>
      </div>
    </div>
  );
}
