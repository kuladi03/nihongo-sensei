import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import JpText from '../components/JpText';
import SvgIcon from '../components/SvgIcon';
import AudioButton from '../components/AudioButton';
import {
  ArrowLeft,
  Dumbbell,
  AlertTriangle,
  Eye,
  SkipForward,
  X,
  CheckCircle2,
  HelpCircle,
  Headphones,
  ChevronDown,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { getSentenceBreakdown } from '../utils/studyBreakdown';

export default function WeakGymView() {
  const { dueItems, fetchDueItems, setActiveView, showToast, gradeReviewItem } = useApp();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isRevealed, setIsRevealed] = useState(false);
  const [showSkipConfirm, setShowSkipConfirm] = useState(false);
  const [gradingFeedback, setGradingFeedback] = useState(null); // 'again' | 'hard' | 'good' | 'easy'
  const [studyMode, setStudyMode] = useState('standard');
  const [selectedPreset, setSelectedPreset] = useState('full');
  const [completedIds, setCompletedIds] = useState(() => new Set());
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const sessionKey = 'nihongo-weak-gym-session';

  useEffect(() => {
    fetchDueItems();
  }, [fetchDueItems]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(sessionKey) || 'null');
      if (saved) {
        setCurrentIndex(saved.currentIndex || 0);
        setStudyMode(saved.studyMode || 'standard');
        setSelectedPreset(saved.selectedPreset || 'full');
        setCompletedIds(new Set(saved.completedIds || []));
      }
    } catch {}
  }, []);

  useEffect(() => {
    localStorage.setItem(sessionKey, JSON.stringify({
      currentIndex,
      studyMode,
      selectedPreset,
      completedIds: Array.from(completedIds),
      updatedAt: Date.now(),
    }));
  }, [currentIndex, studyMode, selectedPreset, completedIds]);

  const cards = selectedPreset === 'warmup'
    ? [...dueItems]
        .sort((a, b) => (b.wrong_count || 0) - (a.wrong_count || 0))
        .slice(0, 12)
    : dueItems;
  const currentItem = cards[currentIndex];
  const totalItems = cards.length;

  const handleGrade = async (quality) => {
    if (!currentItem) return;

    const feedbackTypes = { 1: 'again', 3: 'hard', 4: 'good', 5: 'easy' };
    setGradingFeedback(feedbackTypes[quality] || 'good');
    setCompletedIds(prev => new Set(prev).add(String(currentItem.id)));
    setBreakdownOpen(false);

    try {
      await gradeReviewItem(currentItem.id, quality);

      setTimeout(() => {
        setGradingFeedback(null);
        setIsRevealed(false);
        setShowSkipConfirm(false);

        if (currentIndex < totalItems - 1) {
          setCurrentIndex(prev => prev + 1);
        } else {
          showToast("🎉 Weak words review complete!", "success");
          fetchDueItems();
        }
      }, 300);
    } catch (err) {
      setGradingFeedback(null);
      showToast(err.message || "Error updating mastery score.", "error");
    }
  };

  const handleConfirmedSkip = () => {
    // Gated Skip applies a low-quality grade (q=1) penalty so weak words aren't bypassed freely
    handleGrade(1);
    showToast("Word skipped with review penalty (q=1).", "info");
  };

  // Keyboard navigation & shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.target?.isContentEditable) return;

      if (!isRevealed) {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          setIsRevealed(true);
        }
      } else {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          handleGrade(4);
        } else if (e.key === '1') {
          e.preventDefault();
          handleGrade(1);
        } else if (e.key === '2' || e.key === '3') {
          e.preventDefault();
          handleGrade(3);
        } else if (e.key === '4') {
          e.preventDefault();
          handleGrade(4);
        } else if (e.key === '5') {
          e.preventDefault();
          handleGrade(5);
        } else if (e.key === 'b' || e.key === 'B') {
          e.preventDefault();
          setBreakdownOpen(prev => !prev);
        }
      }
      if (e.key === 'a' || e.key === 'A' || e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('nihongo-replay-audio'));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRevealed, currentItem]);

  if (!currentItem || currentIndex >= totalItems) {
    return (
      <div className="max-w-md mx-auto py-16 px-4 text-center">
        <div className="w-20 h-20 mx-auto rounded-3xl bg-[#EDF5EF] border border-[#C5DEC9] flex items-center justify-center text-4xl mb-4 shadow-sm">
          💪
        </div>
        <h2 className="text-2xl font-black text-stone-900 mb-2">Memory Bank is Strong!</h2>
        <p className="text-stone-600 text-sm mb-6 max-w-sm mx-auto">
          You currently have no weak or due words in your SM-2 spaced repetition queue.
        </p>
        <button
          onClick={() => setActiveView('roadmap')}
          className="px-6 py-3 rounded-2xl bg-[#2B4C7E] hover:bg-[#1E3A63] text-white font-semibold shadow-md transition-all cursor-pointer"
        >
          Back to Chapter Index
        </button>
      </div>
    );
  }

  // Clean Japanese prompt: strip nested parenthetical kana
  const cleanJapanese = String(currentItem.japanese || currentItem.kana_only || '')
    .replace(/\s*[\(（][\u3040-\u309f\s・]+[\)）]/g, '')
    .trim();
  const kanjiPrompt = /[\u3400-\u9fff]/.test(cleanJapanese);

  const trapText = currentItem.pronunciation_tip || currentItem.trap_note || currentItem.phonetic_trap;

  return (
    <div className="max-w-xl mx-auto py-8 px-4 flex flex-col min-h-[85vh] justify-between">
      {/* Header */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <button
            onClick={() => setActiveView('roadmap')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E5E0D8] text-stone-700 hover:text-stone-900 hover:bg-[#F5F3EF] text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <ArrowLeft size={16} /> Chapter Index
          </button>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D94E34]">
            <Dumbbell size={16} /> Weak Words Gym
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-white border border-[#E5E0D8] text-xs font-mono font-bold text-stone-700 shadow-xs">
            {currentIndex + 1} / {totalItems}
          </div>
        </div>

        {/* Animated Progress Bar */}
        <div className="w-full h-2 bg-[#F5F3EF] rounded-full overflow-hidden border border-[#E5E0D8] mb-6">
          <motion.div
            className="h-full bg-gradient-to-r from-[#D94E34] to-amber-500 rounded-full"
            initial={false}
            animate={{ width: `${((currentIndex + 1) / totalItems) * 100}%` }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
          />
        </div>
        <div className="grid grid-cols-3 gap-2 mb-3" aria-label="Weak words session preset">
          {[
            ['warmup', '5-Min Warmup'],
            ['full', 'Full Review'],
            ['listening', 'Listening Focus'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setSelectedPreset(value === 'listening' ? 'full' : value);
                setStudyMode(value === 'listening' ? 'listening' : 'standard');
                setCurrentIndex(0);
                setIsRevealed(false);
              }}
              className={`px-2 py-2 rounded-xl border text-[11px] font-bold ${
                (value === 'listening' ? studyMode === 'listening' : selectedPreset === value)
                  ? 'bg-[#D94E34] border-[#D94E34] text-white'
                  : 'bg-white border-[#E5E0D8] text-stone-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2 mb-4 overflow-x-auto" aria-label="Weak words study mode">
          {[
            ['standard', 'Standard Recall'],
            ['cloze', 'Context Cloze'],
            ['listening', 'Listening First'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setStudyMode(value)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold whitespace-nowrap ${
                studyMode === value
                  ? 'bg-[#D94E34] border-[#D94E34] text-white'
                  : 'bg-white border-[#E5E0D8] text-stone-600'
              }`}
            >
              {value === 'listening' && <Headphones size={13} className="inline mr-1" />}
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Flashcard with Motion & Hidden Readings on Front */}
      <div className="my-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentIndex}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              x: gradingFeedback === 'again' ? [0, -8, 8, -4, 4, 0] : 0,
            }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ duration: 0.25 }}
            className={`bg-white border rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col items-center text-center relative overflow-hidden transition-colors ${
              gradingFeedback === 'good' || gradingFeedback === 'easy'
                ? 'border-[#4A7C59] ring-2 ring-[#4A7C59]/20'
                : gradingFeedback === 'again'
                ? 'border-[#D94E34] ring-2 ring-[#D94E34]/20'
                : 'border-[#E5E0D8]'
            }`}
          >
            {/* Badge & Sized Seal/SVG */}
            <div className="w-full flex items-center justify-between mb-4">
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-[#FDF2EF] text-[#D94E34] border border-[#F5C6BC]">
                Mistakes: {currentItem.wrong_count || 0}
              </span>

              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F5F3EF] text-stone-600 border border-[#E5E0D8]">
                  {currentItem.item_type || 'VOCAB'}
                </span>

                <div className="w-14 h-14 p-1 rounded-2xl bg-[#F5F3EF] border border-[#E5E0D8] flex items-center justify-center shadow-xs">
                  <SvgIcon
                    svgMarkup={isRevealed ? currentItem.svg_markup : null}
                    itemType={currentItem.item_type}
                    japanese={isRevealed ? cleanJapanese : ''}
                    kanaOnly={isRevealed ? currentItem.kana_only : ''}
                    english={isRevealed ? currentItem.english || currentItem.english_meaning : ''}
                    className="w-12 h-12"
                  />
                </div>
              </div>
            </div>

            {/* Prompt Area */}
            {!isRevealed ? (
              /* FRONT: Pure Japanese Prompt (Readings & Romaji completely hidden for true active recall) */
              studyMode === 'cloze' ? (
                <div className="my-6 w-full rounded-2xl bg-[#F0F4F8] border border-[#D0DEEC] p-5 space-y-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#2B4C7E]">Fill in the missing Japanese</div>
                  <div className="font-japanese text-2xl font-bold text-stone-900">[ ___ ]</div>
                  <div className="text-sm text-stone-700">
                    {currentItem.english || currentItem.english_meaning || 'Recall the missing word'}
                  </div>
                  {(currentItem.marathi || currentItem.marathi_meaning) && (
                    <div className="text-sm font-marathi text-[#233E2B]">
                      मराठी: {currentItem.marathi || currentItem.marathi_meaning}
                    </div>
                  )}
                </div>
              ) : studyMode === 'listening' ? (
                <div className="my-6 w-full rounded-2xl bg-[#F5F3EF] border border-[#E5E0D8] p-6 space-y-3">
                  <Headphones size={26} className="mx-auto text-[#D94E34]" />
                  <div className="text-sm font-bold text-stone-800">Listen before looking</div>
                  <AudioButton audioPath={currentItem.audio_path} size="lg" showSlowToggle={true} label="Play Audio" autoPlay={studyMode === 'listening'} />
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#E5E0D8] text-xs font-semibold text-stone-600">
                    Japanese script is hidden
                  </div>
                </div>
              ) : (
                <div className="my-6 space-y-3">
                  {kanjiPrompt ? (
                    <div className="font-japanese font-black text-4xl sm:text-5xl text-stone-900 tracking-tight leading-snug">
                      {cleanJapanese}
                    </div>
                  ) : (
                    <div className="py-2 text-sm font-bold uppercase tracking-wider text-stone-500">
                      Recall the word
                    </div>
                  )}
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5F3EF] border border-[#E5E0D8] text-xs font-semibold text-stone-600 select-none">
                    <HelpCircle size={13} className="text-stone-500" />
                    <span>Reading & Meaning Hidden</span>
                  </div>
                </div>
              )
            ) : (
              /* REVEALED: Full JpText + Readings + Audio (Zero duplicate kana sub-lines) */
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="my-3 space-y-3"
              >
                <JpText
                  japanese={cleanJapanese}
                  romaji={currentItem.romaji}
                  kana={currentItem.kana_only}
                  size="3xl"
                />

                <div className="pt-2">
                  <AudioButton audioPath={currentItem.audio_path} size="lg" showSlowToggle={true} label="Audio" />
                </div>
              </motion.div>
            )}

            {/* Reveal Answer Toggle vs Expanded Nuance */}
            {!isRevealed ? (
              <div className="w-full mt-4 space-y-3">
                <button
                  type="button"
                  onClick={() => setIsRevealed(true)}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#2B4C7E] to-[#1E3A63] hover:from-[#1E3A63] hover:to-[#162B4A] text-white font-bold text-sm shadow-md hover:shadow-lg transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye size={18} />
                  <span>Show Reading & Meaning</span>
                  <span className="hidden sm:inline text-xs font-mono opacity-60 ml-1 px-1.5 py-0.5 rounded bg-white/10">
                    Space
                  </span>
                </button>

                {/* Gated Skip Trigger */}
                <div className="text-center pt-1">
                  {!showSkipConfirm ? (
                    <button
                      type="button"
                      onClick={() => setShowSkipConfirm(true)}
                      className="text-xs font-semibold text-stone-600 hover:text-stone-800 inline-flex items-center gap-1 transition-colors"
                    >
                      <SkipForward size={13} /> Skip this word...
                    </button>
                  ) : (
                    /* Explicit Confirmation Dialog preventing effortless skipping */
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="p-3.5 rounded-2xl bg-[#FDF2EF] border border-[#F5C6BC] text-left space-y-2 shadow-xs"
                    >
                      <div className="text-xs font-bold text-[#9A2E1A] flex items-center justify-between">
                        <span>Skip with review penalty?</span>
                        <button
                          type="button"
                          onClick={() => setShowSkipConfirm(false)}
                          className="text-stone-400 hover:text-stone-600"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      <p className="text-[11px] text-[#9A2E1A]/90 leading-relaxed font-medium">
                        Skipping marks this item as unremembered (q=1) and resets your SM-2 streak for this word.
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleConfirmedSkip}
                          className="px-3 py-1.5 rounded-xl bg-[#D94E34] hover:bg-[#B93D26] text-white font-bold text-xs shadow-xs"
                        >
                          Yes, Skip (Penalty)
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSkipConfirm(false)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E0D8] text-stone-700 font-semibold text-xs hover:bg-[#F5F3EF]"
                        >
                          Cancel
                        </button>
                      </div>
                    </motion.div>
                  )}
                </div>
              </div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="w-full pt-4 border-t border-[#E5E0D8] space-y-3 text-center"
              >
                <div className="text-xl font-black text-stone-900 tracking-tight">
                  {currentItem.english || currentItem.english_meaning}
                </div>

                {(currentItem.marathi || currentItem.marathi_meaning) && (
                  <div className="text-sm font-semibold text-[#233E2B] font-marathi tracking-wide leading-relaxed">
                    मराठी: {currentItem.marathi || currentItem.marathi_meaning}
                  </div>
                )}

                {trapText && (
                  <div className="p-3.5 rounded-2xl bg-[#FDF2EF] border border-[#F5C6BC] text-left flex items-start gap-2.5 shadow-xs">
                    <AlertTriangle size={16} className="text-[#D94E34] flex-shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold text-[#9A2E1A] uppercase tracking-wider mb-0.5">
                        Phonetic Trap Alert
                      </div>
                      <div className="text-sm text-[#7F2415] font-marathi font-semibold leading-7 tracking-wide">
                        {trapText}
                      </div>
                    </div>
                  </div>
                )}
                {getSentenceBreakdown(
                  cleanJapanese,
                  currentItem.english || currentItem.english_meaning,
                  currentItem.marathi || currentItem.marathi_meaning,
                  trapText
                ) && (
                  <div className="w-full rounded-2xl border border-[#E5E0D8] overflow-hidden text-left">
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
                      <div className="p-4 space-y-3 bg-white">
                        {(() => {
                          const breakdown = getSentenceBreakdown(
                            cleanJapanese,
                            currentItem.english || currentItem.english_meaning,
                            currentItem.marathi || currentItem.marathi_meaning,
                            trapText
                          );
                          return (
                            <>
                              <div className="flex flex-wrap gap-2">
                                {breakdown.chunks.map((chunk, index) => (
                                  <div key={`${chunk.text}-${index}`} className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E5E0D8]">
                                    <div className="font-japanese font-bold text-stone-900">{chunk.text}</div>
                                    <div className="text-xs text-stone-600 mt-1">{chunk.meaning}</div>
                                  </div>
                                ))}
                              </div>
                              <div className="text-sm p-3 rounded-xl bg-[#F0F4F8] border border-[#D0DEEC]">
                                <span className="text-[10px] font-bold uppercase text-[#2B4C7E] mr-2">Register</span>
                                {breakdown.register}
                              </div>
                              {(breakdown.marathi || breakdown.trap) && (
                                <div className="text-sm p-3 rounded-xl bg-[#FDF2EF] border border-[#F5C6BC] text-[#7F2415] font-marathi leading-7">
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
              </motion.div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* SM-2 Grading Buttons (High-contrast, keyboard-guided) */}
      <div className="mt-6">
        {isRevealed ? (
          <div>
            <div className="grid grid-cols-4 gap-2">
              <button
                onClick={() => handleGrade(1)}
                className="py-3 px-2 rounded-2xl bg-[#FDF2EF] hover:bg-[#FCE5E0] border border-[#F5C6BC] text-[#9A2E1A] text-xs font-bold transition-all active:scale-95 shadow-xs flex flex-col items-center gap-0.5 cursor-pointer"
                title="Forgot completely (q=1)"
              >
                <span>Again</span>
                <span className="text-[10px] font-mono opacity-60">1</span>
              </button>
              <button
                onClick={() => handleGrade(3)}
                className="py-3 px-2 rounded-2xl bg-[#FCF8ED] hover:bg-[#F9ECC9] border border-[#F2DEAF] text-[#936D1C] text-xs font-bold transition-all active:scale-95 shadow-xs flex flex-col items-center gap-0.5 cursor-pointer"
                title="Struggled to recall (q=3)"
              >
                <span>Hard</span>
                <span className="text-[10px] font-mono opacity-60">2/3</span>
              </button>
              <button
                onClick={() => handleGrade(4)}
                className="py-3 px-2 rounded-2xl bg-[#EDF5EF] hover:bg-[#D1E7D6] border border-[#C5DEC9] text-[#233E2B] text-xs font-bold transition-all active:scale-95 shadow-xs flex flex-col items-center gap-0.5 cursor-pointer"
                title="Good recall (q=4)"
              >
                <span>Good</span>
                <span className="text-[10px] font-mono opacity-60">4</span>
              </button>
              <button
                onClick={() => handleGrade(5)}
                className="py-3 px-2 rounded-2xl bg-[#4A7C59] hover:bg-[#355940] text-white text-xs font-bold transition-all active:scale-95 shadow-sm flex flex-col items-center gap-0.5 cursor-pointer"
                title="Instant effortless recall (q=5)"
              >
                <span>Easy</span>
                <span className="text-[10px] font-mono opacity-80">5</span>
              </button>
            </div>
            <div className="text-center text-[11px] text-stone-600 font-medium mt-2.5">
              Grade your recall to update SM-2 memory intervals (Keys: [1] Again, [3] Hard, [4] Good, [5] Easy).
            </div>
          </div>
        ) : (
          <div className="text-center text-xs text-stone-600 font-medium">
            Test yourself mentally first, then tap reveal to grade your recall.
          </div>
        )}
      </div>
    </div>
  );
}
