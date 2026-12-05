import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import JpText from '../components/JpText';
import SvgIcon from '../components/SvgIcon';
import AudioButton from '../components/AudioButton';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  AlertTriangle,
  ArrowLeft,
  Eye,
  CheckCircle2,
  Sparkles,
  Headphones,
  BookOpen,
  MessageCircle,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getSentenceBreakdown } from '../utils/studyBreakdown';

export default function StudyDeckView() {
  const { activeUnit, dueItems, setActiveView, openUnit, gradeReviewItem, progressSyncState } = useApp();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealedSet, setRevealedSet] = useState(() => new Set());
  const [engagedSet, setEngagedSet] = useState(() => new Set());
  const [justRevealed, setJustRevealed] = useState(false);
  const [showOverview, setShowOverview] = useState(true);
  const [studyMode, setStudyMode] = useState('standard');
  const [selectedPreset, setSelectedPreset] = useState('full');
  const [completedIds, setCompletedIds] = useState(() => new Set());
  const [savedResume, setSavedResume] = useState(null);
  const [breakdownOpen, setBreakdownOpen] = useState(false);

  const allCards = activeUnit?.study_cards || [];
  const dueIds = new Set((dueItems || []).map(item => String(item.id)));
  const cards = selectedPreset === 'warmup'
    ? [...allCards]
        .sort((a, b) => {
          const aDue = dueIds.has(String(a.id)) ? 1 : 0;
          const bDue = dueIds.has(String(b.id)) ? 1 : 0;
          const aTrap = a.pronunciation_tip || a.trap_note || a.phonetic_trap ? 1 : 0;
          const bTrap = b.pronunciation_tip || b.trap_note || b.phonetic_trap ? 1 : 0;
          return (bDue + bTrap) - (aDue + aTrap);
        })
        .slice(0, 12)
    : allCards;
  const currentCard = cards[currentIndex] || {};
  const totalCards = cards.length;
  const isRevealed = revealedSet.has(currentIndex);
  const isEngaged = engagedSet.has(currentIndex);
  const sessionKey = activeUnit?.unit_number
    ? `nihongo-study-session:${activeUnit.unit_number}`
    : null;

  useEffect(() => {
    if (!sessionKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(sessionKey) || 'null');
      if (saved) setSavedResume(saved);
    } catch {
      setSavedResume(null);
    }
  }, [sessionKey]);

  useEffect(() => {
    if (!sessionKey || showOverview) return;
    const state = {
      currentIndex,
      studyMode,
      selectedPreset,
      completedIds: Array.from(completedIds),
      updatedAt: Date.now(),
    };
    localStorage.setItem(sessionKey, JSON.stringify(state));
  }, [sessionKey, currentIndex, studyMode, selectedPreset, completedIds, showOverview]);

  const cardId = currentCard.id || currentCard.japanese || currentCard.kana_only;

  const goNext = () => {
    if (isEngaged && currentIndex < totalCards - 1) {
      setCompletedIds(prev => new Set(prev).add(String(cardId)));
      setBreakdownOpen(false);
      setCurrentIndex(prev => prev + 1);
    }
  };

  const gradeAndAdvance = (quality) => {
    if (!isRevealed) return;
    setCompletedIds(prev => new Set(prev).add(String(cardId)));
    setEngagedSet(prev => new Set(prev).add(currentIndex));
    setBreakdownOpen(false);
    if (currentCard.id) {
      void gradeReviewItem(currentCard.id, quality);
    }
    if (currentIndex < totalCards - 1) {
      setCurrentIndex(prev => prev + 1);
    }
  };

  const goPrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1);
    }
  };

  const revealCurrent = () => {
    setRevealedSet(prev => new Set(prev).add(currentIndex));
    setEngagedSet(prev => new Set(prev).add(currentIndex));
    setJustRevealed(true);
    setTimeout(() => setJustRevealed(false), 500);
  };

  // Keyboard navigation & space-to-reveal
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.target?.isContentEditable) return;

      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (!isRevealed) {
          revealCurrent();
        } else {
          gradeAndAdvance(4);
        }
      } else if (e.key === '1') {
        e.preventDefault();
        if (isRevealed) gradeAndAdvance(1);
      } else if (e.key === 'a' || e.key === 'A' || e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('nihongo-replay-audio'));
      } else if (e.key === 'b' || e.key === 'B') {
        if (isRevealed) {
          e.preventDefault();
          setBreakdownOpen(prev => !prev);
        }
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRevealed, isEngaged, currentIndex, totalCards]);

  if (totalCards === 0) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center px-4">
        <h2 className="text-xl font-bold text-stone-900 mb-2">No Study Cards in this Unit</h2>
        <button
          onClick={() => setActiveView('roadmap')}
          className="mt-4 px-4 py-2 rounded-xl bg-[#F5F3EF] text-stone-700 border border-[#E5E0D8] hover:bg-[#EAE6DF]"
        >
          Return to Roadmap
        </button>
      </div>
    );
  }

  // Clean Japanese text: strip nested parenthetical kana so JpText doesn't repeat it
  const cleanJapanese = String(currentCard.japanese || currentCard.kana_only || '')
    .replace(/\s*[\(（][\u3040-\u309f\s・]+[\)）]/g, '')
    .trim();

  const trapText = currentCard.pronunciation_tip || currentCard.trap_note || currentCard.phonetic_trap;
  const focusSummary = activeUnit?.focus_summary || activeUnit?.summary || '';
  const grammarCards = cards.filter(card =>
    ['GRAMMAR', 'PHRASE'].includes(String(card.item_type || '').toUpperCase())
  );
  const trapCards = cards.filter(card =>
    card.pronunciation_tip || card.trap_note || card.phonetic_trap
  );

  const clozeExample = (() => {
    const targets = [cleanJapanese, currentCard.kana_only, currentCard.romaji]
      .map(value => String(value || '').trim())
      .filter(Boolean);
    const candidates = (activeUnit?.exercises || [])
      .flatMap(exercise => [
        exercise.target_phrase,
        exercise.correct_answer,
        exercise.correct_answer_upgraded,
        exercise.prompt,
      ])
      .filter(Boolean);

    const example = candidates.find(candidate =>
      targets.some(target => String(candidate).includes(target))
    );
    if (!example) return null;
    let masked = String(example);
    targets.sort((a, b) => b.length - a.length).forEach(target => {
      masked = masked.replace(target, '[ ___ ]');
    });
    return masked;
  })();

  const practiceInConversation = () => {
    setActiveView('live');
  };

  if (showOverview) {
    return (
      <div className="max-w-3xl mx-auto py-8 px-4">
        <div className="flex items-center justify-between mb-5">
          <button
            onClick={() => setActiveView('roadmap')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E5E0D8] text-stone-700 text-xs font-semibold"
          >
            <ArrowLeft size={16} /> Chapter Index
          </button>
          <span className="text-xs font-bold uppercase tracking-wider text-[#2B4C7E]">
            Unit {activeUnit?.unit_number?.toString().padStart(2, '0')} • Learn in Context
          </span>
        </div>

        <div className="bg-white border border-[#E5E0D8] rounded-3xl p-6 sm:p-8 shadow-sm">
          {savedResume && (
            <div className="mb-5 p-4 rounded-2xl bg-[#EDF5EF] border border-[#C5DEC9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-[#233E2B]">Resume your chapter session?</div>
                <div className="text-xs text-stone-600 mt-0.5">
                  Continue from card {(savedResume.currentIndex || 0) + 1}
                  {savedResume.completedIds?.length ? ` · ${savedResume.completedIds.length} completed` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCurrentIndex(savedResume.currentIndex || 0);
                  setStudyMode(savedResume.studyMode || 'standard');
                  setSelectedPreset(savedResume.selectedPreset || 'full');
                  setCompletedIds(new Set(savedResume.completedIds || []));
                  setShowOverview(false);
                }}
                className="px-4 py-2 rounded-xl bg-[#4A7C59] text-white text-xs font-bold"
              >
                Resume
              </button>
            </div>
          )}

          <div className="mb-6">
            <div className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">Session preset</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                ['warmup', '5-Min Warmup', 'Due + weak + traps · 12 cards'],
                ['full', 'Full Chapter', 'Every chapter item'],
                ['listening', 'Listening Focus', 'Audio first · script hidden'],
              ].map(([value, label, detail]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setSelectedPreset(value === 'listening' ? 'full' : value);
                    setStudyMode(value === 'listening' ? 'listening' : 'standard');
                  }}
                  className={`p-3 rounded-2xl border text-left transition-colors ${
                    (value === 'listening' ? studyMode === 'listening' : selectedPreset === value)
                      ? 'bg-[#2B4C7E] border-[#2B4C7E] text-white'
                      : 'bg-white border-[#E5E0D8] text-stone-700 hover:bg-[#F5F3EF]'
                  }`}
                >
                  <div className="text-sm font-bold">{label}</div>
                  <div className={`text-[11px] mt-1 ${value === 'listening' && studyMode === 'listening' ? 'text-white/70' : 'text-stone-500'}`}>{detail}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EDF5EF] text-[#233E2B] border border-[#C5DEC9] text-xs font-bold uppercase tracking-wider mb-4">
            <BookOpen size={13} /> Chapter Summary & Pattern Notes
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-stone-900 mb-3">
            {activeUnit?.unit_title || activeUnit?.title || 'Study this chapter in context'}
          </h1>
          {focusSummary ? (
            <p className="text-sm sm:text-base text-stone-700 leading-7 border-l-4 border-[#4A7C59] pl-4 mb-6">
              {focusSummary}
            </p>
          ) : (
            <p className="text-sm text-stone-600 mb-6">Review the chapter patterns before recalling the cards.</p>
          )}

          {grammarCards.length > 0 && (
            <section className="mb-6">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#2B4C7E] mb-3">Key patterns</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {grammarCards.slice(0, 6).map((card, index) => (
                  <div key={`${card.japanese}-${index}`} className="rounded-2xl bg-[#F0F4F8] border border-[#D0DEEC] p-4">
                    <div className="font-japanese font-bold text-lg text-stone-900">{card.japanese}</div>
                    <div className="text-xs text-stone-600 mt-1">{card.romaji}</div>
                    <div className="text-sm text-stone-700 mt-2">{card.english || card.english_meaning}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {trapCards.length > 0 && (
            <section className="mb-6">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#9A2E1A] mb-3">Marathi phonetic traps</h2>
              <div className="space-y-2">
                {trapCards.slice(0, 4).map((card, index) => (
                  <div key={`${card.japanese}-${index}`} className="rounded-2xl bg-[#FDF2EF] border border-[#F5C6BC] p-4 flex gap-3">
                    <AlertTriangle size={18} className="text-[#D94E34] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-japanese font-bold text-stone-900">{card.japanese}</div>
                      <div className="text-sm text-[#7F2415] font-marathi leading-6 mt-1">
                        {card.pronunciation_tip || card.trap_note || card.phonetic_trap}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <button
              onClick={() => {
                if (savedResume) {
                  localStorage.removeItem(sessionKey);
                  setSavedResume(null);
                }
                setCurrentIndex(0);
                setRevealedSet(new Set());
                setEngagedSet(new Set());
                setCompletedIds(new Set());
                setBreakdownOpen(false);
                setShowOverview(false);
              }}
              className="px-5 py-3.5 rounded-2xl bg-[#2B4C7E] hover:bg-[#1E3A63] text-white font-bold flex items-center justify-center gap-2"
            >
              <Sparkles size={18} /> Begin Study Cards
            </button>
            <button
              onClick={practiceInConversation}
              className="px-5 py-3.5 rounded-2xl bg-white border border-[#4A7C59] text-[#233E2B] font-bold flex items-center justify-center gap-2 hover:bg-[#EDF5EF]"
            >
              <MessageCircle size={18} /> Practice in Conversation
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto py-8 px-4 flex flex-col min-h-[85vh] justify-between">
      {/* Deck Top Navigation */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <button
            onClick={() => setActiveView('roadmap')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E5E0D8] text-stone-700 hover:text-stone-900 hover:bg-[#F5F3EF] text-xs font-semibold transition-colors shadow-xs"
          >
            <ArrowLeft size={16} /> Chapter Index
          </button>
          <div className="text-xs font-bold uppercase tracking-wider text-[#2B4C7E]">
            Unit {activeUnit?.unit_number?.toString().padStart(2, '0')} • Study Deck
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E0D8] text-xs font-mono font-bold text-stone-700 shadow-xs">
            {currentIndex + 1} / {totalCards}
          </div>
        </div>

        {/* Animated Progress Bar */}
        <div className="w-full h-2 bg-[#F5F3EF] rounded-full overflow-hidden border border-[#E5E0D8] mb-6">
          <motion.div
            className="h-full bg-gradient-to-r from-[#2B4C7E] via-[#4A7C59] to-emerald-400 rounded-full"
            initial={false}
            animate={{ width: `${((currentIndex + 1) / totalCards) * 100}%` }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
          />
        </div>
        {progressSyncState !== 'idle' && (
          <div className={`mb-3 text-[11px] font-semibold flex items-center gap-1.5 ${
            progressSyncState === 'error' ? 'text-[#9A2E1A]' : 'text-stone-500'
          }`}>
            {progressSyncState === 'syncing' ? (
              <><RefreshCw size={12} className="animate-spin" /> Syncing progress</>
            ) : progressSyncState === 'synced' ? 'Progress saved' : 'Progress sync failed'}
          </div>
        )}
        <div className="flex gap-2 mb-4 overflow-x-auto" aria-label="Study mode">
          {[
            ['standard', 'Standard Recall'],
            ['cloze', 'Context Cloze'],
            ['listening', 'Listening First'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setStudyMode(value)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors ${
                studyMode === value
                  ? 'bg-[#2B4C7E] border-[#2B4C7E] text-white'
                  : 'bg-white border-[#E5E0D8] text-stone-600 hover:bg-[#F5F3EF]'
              }`}
            >
              {value === 'listening' && <Headphones size={13} className="inline mr-1" />}
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Interactive Study Card */}
      <div className="my-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentIndex}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className={`relative bg-white border rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col items-center text-center overflow-hidden transition-colors ${
              justRevealed ? 'border-[#4A7C59] ring-2 ring-[#4A7C59]/20' : 'border-[#E5E0D8]'
            }`}
          >
            {/* Top Category Tag & Contextual Seal/SVG Icon */}
            <div className="w-full flex items-center justify-between mb-5">
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-[#F5F3EF] text-[#2B4C7E] border border-[#E5E0D8]">
                {currentCard.item_type || 'VOCAB'}
              </span>

              {/* Status Badge */}
              <div className="flex items-center gap-2">
                {isRevealed && (
                  <motion.span
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#EDF5EF] text-[#233E2B] border border-[#C5DEC9]"
                  >
                    <CheckCircle2 size={11} className="text-[#4A7C59]" /> Reviewed
                  </motion.span>
                )}
                {/* Styled Kana Stamp or Sized Hanko SVG */}
                <div className="w-16 h-16 p-1 rounded-2xl bg-[#F5F3EF] border border-[#E5E0D8] flex items-center justify-center shadow-xs">
                  <SvgIcon
                    svgMarkup={currentCard.svg_markup}
                    itemType={currentCard.item_type}
                    japanese={cleanJapanese}
                    kanaOnly={currentCard.kana_only}
                    english={currentCard.english || currentCard.english_meaning}
                    className="w-14 h-14"
                  />
                </div>
              </div>
            </div>

            {/* Active Recall Prompt */}
            {studyMode === 'cloze' ? (
              <div className="my-5 w-full rounded-2xl bg-[#F0F4F8] border border-[#D0DEEC] p-5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#2B4C7E] mb-3">Fill in the missing Japanese</div>
                <div className="font-japanese text-xl sm:text-2xl font-bold leading-9 text-stone-900">
                  {clozeExample || `${cleanJapanese} — [ ___ ]`}
                </div>
                {isRevealed && (
                  <div className="mt-4 pt-4 border-t border-[#D0DEEC]">
                    <JpText
                      japanese={cleanJapanese}
                      romaji={currentCard.romaji}
                      kana={currentCard.kana_only}
                      size="2xl"
                    />
                  </div>
                )}
                <div className="text-sm text-stone-600 mt-3">
                  English: {currentCard.english || currentCard.english_meaning || 'Recall the missing word'}
                  {(currentCard.marathi || currentCard.marathi_meaning) && (
                    <span className="block font-marathi mt-1">
                      मराठी: {currentCard.marathi || currentCard.marathi_meaning}
                    </span>
                  )}
                </div>
              </div>
            ) : studyMode === 'listening' && !isRevealed ? (
              <div className="my-6 w-full rounded-2xl bg-[#F5F3EF] border border-[#E5E0D8] p-6">
                <Headphones size={26} className="mx-auto text-[#2B4C7E] mb-3" />
                <div className="text-sm font-bold text-stone-800">Listen before looking</div>
                <div className="text-xs text-stone-500 mt-1">Japanese script is hidden until reveal</div>
              </div>
            ) : (
              <div className="my-4">
                <JpText
                  japanese={cleanJapanese}
                  romaji={currentCard.romaji}
                  kana={currentCard.kana_only}
                  size="3xl"
                />
              </div>
            )}

            {/* Audio Button with Slow Toggle */}
            <div className="mt-2 mb-4">
              <AudioButton
                audioPath={currentCard.audio_path}
                size="lg"
                showSlowToggle={true}
                label="Listen"
                autoPlay={studyMode === 'listening'}
                onInteraction={() => setEngagedSet(prev => new Set(prev).add(currentIndex))}
              />
            </div>

            {/* Engagement Pacing: Reveal State vs Hidden Prompt */}
            {!isRevealed ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="w-full pt-4 border-t border-[#E5E0D8] flex flex-col items-center"
              >
                <button
                  type="button"
                  onClick={revealCurrent}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#2B4C7E] to-[#1E3A63] hover:from-[#1E3A63] hover:to-[#162B4A] text-white font-bold text-sm shadow-md hover:shadow-lg transition-all active:scale-[0.98] flex items-center justify-center gap-2 group cursor-pointer"
                >
                  <Eye size={18} className="group-hover:scale-110 transition-transform" />
                  <span>Reveal Meaning & Marathi Nuance</span>
                  <span className="hidden sm:inline text-xs font-mono opacity-60 ml-1 px-1.5 py-0.5 rounded bg-white/10">
                    Space
                  </span>
                </button>
                <p className="text-[11px] text-stone-600 mt-2 font-medium">
                  Test your recall first before unlocking the full meaning breakdown.
                </p>
              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="w-full pt-4 border-t border-[#E5E0D8] space-y-3"
              >
                {/* Meaning Section: English & Marathi */}
                <div className="space-y-1.5">
                  <div className="text-xl font-black text-stone-900 tracking-tight">
                    {currentCard.english || currentCard.english_meaning}
                  </div>
                  {(currentCard.marathi || currentCard.marathi_meaning) && (
                    <div className="text-sm font-semibold text-[#233E2B] font-marathi tracking-wide leading-relaxed">
                      मराठी: {currentCard.marathi || currentCard.marathi_meaning}
                    </div>
                  )}
                </div>

                {/* Phonetic Trap Banner (High contrast Vermilion with enhanced spacing) */}
                {trapText && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="w-full mt-4 p-3.5 rounded-2xl bg-[#FDF2EF] border border-[#F5C6BC] text-left flex items-start gap-3 shadow-xs"
                  >
                    <AlertTriangle size={18} className="text-[#D94E34] flex-shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold text-[#9A2E1A] uppercase tracking-wider mb-1">
                        Phonetic Nuance & Marathi Trap Alert
                      </div>
                      <div className="text-sm text-[#7F2415] font-semibold leading-7 tracking-wide font-marathi">
                        {trapText}
                      </div>
                    </div>
                  </motion.div>
                )}

                {getSentenceBreakdown(
                  cleanJapanese,
                  currentCard.english || currentCard.english_meaning,
                  currentCard.marathi || currentCard.marathi_meaning,
                  trapText
                ) && (
                  <div className="w-full mt-3 rounded-2xl border border-[#E5E0D8] overflow-hidden text-left">
                    <button
                      type="button"
                      onClick={() => setBreakdownOpen(prev => !prev)}
                      className="w-full px-4 py-3 bg-[#F5F3EF] flex items-center justify-between text-sm font-bold text-stone-700"
                    >
                      <span>Breakdown</span>
                      <span className="flex items-center gap-1 text-[10px] font-mono opacity-70">
                        [B] <ChevronDown size={14} className={breakdownOpen ? 'rotate-180' : ''} />
                      </span>
                    </button>
                    {breakdownOpen && (
                      <div className="p-4 space-y-4 bg-white">
                        {(() => {
                          const breakdown = getSentenceBreakdown(
                            cleanJapanese,
                            currentCard.english || currentCard.english_meaning,
                            currentCard.marathi || currentCard.marathi_meaning,
                            trapText
                          );
                          return (
                            <>
                              <div className="flex flex-wrap gap-2">
                                {breakdown.chunks.map((chunk, index) => (
                                  <div key={`${chunk.text}-${index}`} className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E5E0D8]">
                                    <div className="font-japanese font-bold text-stone-900 text-base">{chunk.text}</div>
                                    <div className="text-xs text-stone-600 mt-1">{chunk.meaning}</div>
                                  </div>
                                ))}
                              </div>
                              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                                <div className="p-3 rounded-xl bg-[#F0F4F8] border border-[#D0DEEC]">
                                  <div className="text-[10px] font-bold uppercase text-[#2B4C7E] mb-1">Register</div>
                                  {breakdown.register}
                                </div>
                                <div className="p-3 rounded-xl bg-[#EDF5EF] border border-[#C5DEC9]">
                                  <div className="text-[10px] font-bold uppercase text-[#233E2B] mb-1">Meaning</div>
                                  {breakdown.english}
                                </div>
                              </div>
                              {(breakdown.marathi || breakdown.trap) && (
                                <div className="p-3 rounded-xl bg-[#FDF2EF] border border-[#F5C6BC] text-sm text-[#7F2415] font-marathi leading-7">
                                  मराठी: {breakdown.marathi || breakdown.trap}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => gradeAndAdvance(1)}
                    className="py-3 rounded-2xl bg-[#FDF2EF] border border-[#F5C6BC] text-[#9A2E1A] text-sm font-bold"
                  >
                    Need Practice <span className="font-mono opacity-60 ml-1">[1]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => gradeAndAdvance(4)}
                    className="py-3 rounded-2xl bg-[#4A7C59] border border-[#355940] text-white text-sm font-bold"
                  >
                    Got It <span className="font-mono opacity-80 ml-1">[Space]</span>
                  </button>
                </div>
              </motion.div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom Navigation & CTA */}
      <div className="mt-6 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goPrev}
          disabled={currentIndex === 0}
          className="flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-white hover:bg-[#F5F3EF] disabled:opacity-40 text-stone-700 font-bold border border-[#E5E0D8] shadow-xs transition-colors cursor-pointer"
        >
          <ChevronLeft size={18} /> Prev
        </button>

        <button
          type="button"
          onClick={() => {
            if (activeUnit?.unit_number) {
              openUnit(activeUnit.unit_number, 'exercises');
            } else {
              setActiveView('exercises');
            }
          }}
          className="flex items-center gap-2 px-4 sm:px-5 py-3 rounded-2xl bg-[#2B4C7E] hover:bg-[#1E3A63] text-white font-semibold shadow-md active:scale-95 transition-all cursor-pointer"
        >
          <Play size={18} className="fill-white ml-0.5" />
          <span>Drills</span>
        </button>

        <button
          type="button"
          onClick={practiceInConversation}
          className="flex items-center gap-2 px-4 sm:px-5 py-3 rounded-2xl bg-white border border-[#4A7C59] text-[#233E2B] font-semibold hover:bg-[#EDF5EF] shadow-xs transition-all cursor-pointer"
        >
          <MessageCircle size={18} />
          <span className="hidden sm:inline">Practice in Conversation</span>
          <span className="sm:hidden">Live</span>
        </button>

        <button
          type="button"
          onClick={goNext}
          disabled={!isEngaged || currentIndex === totalCards - 1}
          className={`flex items-center gap-1.5 px-4 py-3 rounded-2xl font-bold border shadow-xs transition-all ${
            !isEngaged
              ? 'bg-stone-100 border-[#E5E0D8] text-stone-400 cursor-not-allowed'
              : 'bg-white hover:bg-[#F5F3EF] border-[#E5E0D8] text-stone-700 disabled:opacity-40 cursor-pointer'
          }`}
          title={!isEngaged ? 'Reveal the meaning or interact with pronunciation before advancing' : 'Next Card'}
        >
          <span>{isEngaged ? 'Next' : 'Engage first'}</span>
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}
