import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import AudioButton from '../components/AudioButton';
import JpText from '../components/JpText';
import StudyBookScene from '../components/StudyBookScene';

const KANJI_TEXT = /[\u3400-\u4dbf\u4e00-\u9fff]/;

function cleanJapanese(value) {
  return String(value || '')
    .replace(/\s*[\(（][\u3040-\u309f\s・]+[\)）]/g, '')
    .trim();
}

function getRelevantExercise(card, exercises = []) {
  const targets = [card?.japanese, card?.kana_only]
    .map(value => cleanJapanese(value).replace(/[。！？?!、\s]/g, ''))
    .filter(value => value.length > 1);
  if (!targets.length) return null;

  return exercises.find(exercise => {
    const phrases = [exercise.target_phrase, exercise.target_kana]
      .map(value => cleanJapanese(value).replace(/[。！？?!、\s]/g, ''))
      .filter(Boolean);
    return phrases.some(phrase =>
      targets.some(target => phrase === target || phrase.includes(target) || target.includes(phrase))
    );
  }) || null;
}

function chapterDate(unit) {
  const value = unit?.notion_created_time
    ? { date: unit.notion_created_time, label: 'Class note' }
    : unit?.notion_last_edited_time
      ? { date: unit.notion_last_edited_time, label: 'Notion updated' }
      : unit?.created_at
        ? { date: unit.created_at, label: 'Added to library' }
        : null;
  if (!value) return null;
  const parsed = new Date(value.date);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    label: value.label,
    date: new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(parsed),
  };
}

function StudyLines({ card, japanese, english, marathi }) {
  const hasKanji = KANJI_TEXT.test(japanese);
  const inlineReading = String(card.japanese || '').match(/[\(（]([\u3040-\u309f\s・]+)[\)）]/);
  const kana = String(card.kana_only || inlineReading?.[1] || '').trim();
  const romaji = String(card.romaji || '').trim();
  const rows = hasKanji
    ? [
        { label: 'Kanji', value: japanese, jp: true, emphasis: true },
        { label: 'Kana reading', value: kana && kana !== japanese ? kana : 'Reading not in these notes', jp: true },
        { label: 'Romaji', value: romaji || 'Not provided' },
        { label: 'Meaning', value: english || marathi || 'Meaning not provided' },
      ]
    : [
        { label: 'Japanese', value: japanese || kana, jp: true, emphasis: true },
        ...(kana && kana !== japanese ? [{ label: 'Kana reading', value: kana, jp: true }] : []),
        { label: 'Romaji', value: romaji || 'Not provided' },
        { label: 'Meaning', value: english || marathi || 'Meaning not provided' },
      ];

  return (
    <dl className="divide-y divide-[#EAE4DA]">
      {rows.map((row, index) => (
        <div key={`${row.label}-${index}`} className="grid grid-cols-[7.5rem_1fr] gap-3 py-3 first:pt-0 last:pb-0">
          <dt className="pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-stone-500">{row.label}</dt>
          <dd className={`${row.jp ? 'font-japanese' : ''} ${
            row.emphasis ? 'text-2xl sm:text-3xl font-black text-stone-900' : 'text-sm sm:text-base font-semibold text-stone-700'
          } leading-relaxed`}>
            {row.value}
            {row.label === 'Meaning' && marathi && english && (
              <span className="mt-1 block font-marathi text-sm font-medium leading-6 text-[#45627A]">
                मराठी: {marathi}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function StudyBookView() {
  const { activeUnit, setActiveView, openUnit } = useApp();
  const [pageIndex, setPageIndex] = useState(0);
  const [readPageIds, setReadPageIds] = useState(() => new Set());
  const [showCover, setShowCover] = useState(true);
  const [savedResume, setSavedResume] = useState(null);
  const [loadedSessionKey, setLoadedSessionKey] = useState(null);
  const pages = activeUnit?.study_cards || [];
  const exercises = activeUnit?.exercises || [];
  const keyPatterns = pages
    .filter(card => ['GRAMMAR', 'PHRASE'].includes(String(card.item_type || '').toUpperCase()))
    .slice(0, 4);
  const soundNotes = pages
    .filter(card => card.pronunciation_tip || card.trap_note || card.phonetic_trap)
    .slice(0, 3);
  const page = pages[pageIndex] || {};
  const japanese = cleanJapanese(page.japanese || page.kana_only);
  const english = page.english || page.english_meaning || '';
  const marathi = page.marathi || page.marathi_meaning || '';
  const matchedExercise = useMemo(
    () => getRelevantExercise(page, exercises),
    [page, exercises]
  );
  const noteAction = matchedExercise?.prompt || page.example_sentence || page.example || '';
  const noteExplanation = matchedExercise?.explanation || page.pronunciation_tip || page.trap_note || '';
  const pageId = String(page.id || page.japanese || page.kana_only || pageIndex);
  const sessionKey = activeUnit?.unit_number
    ? `nihongo-study-session:${activeUnit.unit_number}`
    : null;
  const date = chapterDate(activeUnit);
  const isCurrentPageRead = readPageIds.has(pageId);

  useEffect(() => {
    if (!sessionKey) {
      setSavedResume(null);
      setLoadedSessionKey(null);
      return;
    }
    setPageIndex(0);
    setReadPageIds(new Set());
    setShowCover(true);
    try {
      const saved = JSON.parse(localStorage.getItem(sessionKey) || 'null');
      setSavedResume(saved);
    } catch {
      setSavedResume(null);
    }
    setLoadedSessionKey(sessionKey);
  }, [sessionKey]);

  useEffect(() => {
    if (!sessionKey || showCover || loadedSessionKey !== sessionKey) return;
    localStorage.setItem(sessionKey, JSON.stringify({
      currentIndex: pageIndex,
      selectedPreset: 'book',
      studyMode: 'book',
      completedIds: Array.from(readPageIds),
      updatedAt: Date.now(),
    }));
  }, [sessionKey, pageIndex, readPageIds, showCover, loadedSessionKey]);

  const markCurrentRead = () => {
    setReadPageIds(previous => new Set(previous).add(pageId));
  };

  const goToPage = (index) => {
    if (pageIndex >= 0 && pageIndex < pages.length) markCurrentRead();
    setPageIndex(Math.max(0, Math.min(pages.length - 1, index)));
  };

  const startReading = () => {
    if (savedResume && sessionKey) localStorage.removeItem(sessionKey);
    setPageIndex(0);
    setReadPageIds(new Set());
    setSavedResume(null);
    setShowCover(false);
  };

  const resumeReading = () => {
    setPageIndex(Math.max(0, Math.min((savedResume?.currentIndex || 0), pages.length - 1)));
    setReadPageIds(new Set(savedResume?.completedIds || []));
    setShowCover(false);
  };

  if (!pages.length) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <BookOpen size={36} className="mx-auto mb-3 text-[#2B4C7E]" />
        <h2 className="text-xl font-bold text-stone-900">No chapter pages yet</h2>
        <p className="mt-2 text-sm text-stone-600">Sync this chapter’s Notion notes to build its illustrated lesson.</p>
        <button
          type="button"
          onClick={() => setActiveView('roadmap')}
          className="mt-5 rounded-xl border border-[#E5E0D8] bg-white px-4 py-2 text-sm font-semibold text-stone-700"
        >
          Return to Chapter Index
        </button>
      </div>
    );
  }

  if (showCover) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8">
        <button
          type="button"
          onClick={() => setActiveView('roadmap')}
          className="mb-5 inline-flex items-center gap-2 rounded-xl border border-[#E5E0D8] bg-white px-3 py-2 text-xs font-semibold text-stone-700"
        >
          <ArrowLeft size={15} /> Chapter Index
        </button>
        <div className="overflow-hidden rounded-[2rem] border border-[#E5E0D8] bg-[#FFFDF8] shadow-sm">
          <div className="grid lg:grid-cols-[1.05fr_.95fr]">
            <div className="p-6 sm:p-9">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#D0DEEC] bg-[#F0F4F8] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#2B4C7E]">
                <BookOpen size={13} /> Illustrated chapter
              </div>
              <h1 className="mt-5 font-japanese text-3xl font-black leading-tight text-stone-900 sm:text-4xl">
                {activeUnit?.unit_title || activeUnit?.title || 'Japanese lesson'}
              </h1>
              <p className="mt-4 border-l-4 border-[#4A7C59] pl-4 text-sm leading-7 text-stone-700 sm:text-base">
                {activeUnit?.focus_summary || activeUnit?.summary || 'Learn each expression through a visual scene, its reading, and examples from your class notes.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-stone-600">
                <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">{pages.length} lesson entries</span>
                {date && (
                  <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">
                    {date.label}: {date.date}
                  </span>
                )}
              </div>

              {savedResume && (
                <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-[#C5DEC9] bg-[#EDF5EF] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-bold text-[#233E2B]">Continue your chapter?</div>
                    <div className="mt-0.5 text-xs text-stone-600">
                      Pick up at page {Math.min((savedResume.currentIndex || 0) + 1, pages.length)}
                      {savedResume.completedIds?.length ? ` · ${savedResume.completedIds.length} pages visited` : ''}
                    </div>
                  </div>
                  <button type="button" onClick={resumeReading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4A7C59] px-4 py-2.5 text-xs font-bold text-white">
                    <BookOpen size={14} /> Resume reading
                  </button>
                </div>
              )}

              <div className="mt-7 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={startReading}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#2B4C7E] px-5 py-3.5 text-sm font-bold text-white transition-colors hover:bg-[#1E3A63]"
                >
                  <Sparkles size={17} /> {savedResume ? 'Start from beginning' : 'Open the chapter'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('live')}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#4A7C59] bg-white px-5 py-3.5 text-sm font-bold text-[#233E2B] transition-colors hover:bg-[#EDF5EF]"
                >
                  <MessageCircle size={17} /> Talk through this chapter
                </button>
              </div>
            </div>
            <div className="border-t border-[#EAE4DA] bg-[#F8F3E8] p-5 sm:p-8 lg:border-l lg:border-t-0">
              <StudyBookScene
                card={pages[0]}
                context={matchedExercise?.prompt || activeUnit?.focus_summary}
                className="h-full min-h-[260px]"
              />
              {keyPatterns.length > 0 && (
                <section className="mt-4 rounded-2xl border border-[#D0DEEC] bg-white/85 p-4">
                  <h2 className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2B4C7E]">Chapter patterns</h2>
                  <div className="mt-3 space-y-3">
                    {keyPatterns.map((pattern, index) => (
                      <div key={`${pattern.japanese}-${index}`} className="border-t border-[#EAE4DA] pt-3 first:border-0 first:pt-0">
                        <div className="font-japanese text-base font-bold text-stone-900">{cleanJapanese(pattern.japanese)}</div>
                        <div className="mt-1 text-xs leading-5 text-stone-600">{pattern.english || pattern.english_meaning}</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {soundNotes.length > 0 && (
                <section className="mt-4 rounded-2xl border border-[#F5C6BC] bg-[#FDF2EF] p-4">
                  <h2 className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9A2E1A]">Sound notes from class</h2>
                  <div className="mt-3 space-y-2">
                    {soundNotes.map((note, index) => (
                      <p key={`${note.japanese}-${index}`} className="border-t border-[#F5C6BC] pt-2 first:border-0 first:pt-0 font-marathi text-xs leading-6 text-[#7F2415]">
                        <strong className="font-japanese">{cleanJapanese(note.japanese)} · </strong>
                        {note.pronunciation_tip || note.trap_note || note.phonetic_trap}
                      </p>
                    ))}
                  </div>
                </section>
              )}
              <div className="mt-5 rounded-2xl border border-white bg-white/80 p-4">
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-stone-500">What’s inside</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {['Picture memory', 'Book-style reading', 'Class-note scenes', 'Native audio'].map(item => (
                    <span key={item} className="rounded-full border border-[#E5E0D8] bg-[#FFFDF8] px-3 py-1.5 text-[11px] font-semibold text-stone-700">
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowCover(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E5E0D8] bg-white px-3 py-2 text-xs font-semibold text-stone-700"
          >
            <ArrowLeft size={15} /> Chapter cover
          </button>
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2B4C7E]">
              {activeUnit?.unit_number ? `Chapter ${String(activeUnit.unit_number).padStart(2, '0')}` : 'Chapter'}
            </div>
            <div className="text-xs text-stone-500">Page {pageIndex + 1} of {pages.length}</div>
          </div>
        </div>

        <div className="mb-5 h-2 overflow-hidden rounded-full border border-[#E5E0D8] bg-white">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-[#2B4C7E] via-[#4A7C59] to-[#E5B85C]"
            animate={{ width: `${((pageIndex + 1) / pages.length) * 100}%` }}
            transition={{ type: 'spring', stiffness: 160, damping: 24 }}
          />
        </div>

        <AnimatePresence mode="wait">
          <motion.article
            key={pageId}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="overflow-hidden rounded-[2rem] border border-[#E5E0D8] bg-[#FFFDF8] shadow-[0_16px_50px_rgba(74,61,44,0.08)]"
          >
            <div className="grid lg:grid-cols-[1.05fr_.95fr]">
              <section className="bg-[#F8F3E8] p-4 sm:p-7">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <span className="rounded-full border border-[#D0DEEC] bg-white/80 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#2B4C7E]">
                    {page.item_type || 'Word study'}
                  </span>
                  {isCurrentPageRead && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF5EF] px-2.5 py-1 text-[10px] font-bold text-[#233E2B]">
                      <Check size={12} /> Page visited
                    </span>
                  )}
                </div>
                <StudyBookScene card={page} context={noteAction} className="min-h-[265px]" />
                <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-white bg-white/85 p-4">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-stone-500">Listen and picture it</div>
                    <div className="mt-1 text-xs text-stone-600">Hear the phrase while looking at the scene.</div>
                  </div>
                  <AudioButton
                    audioPath={page.audio_path}
                    size="md"
                    showSlowToggle
                    label="Listen"
                  />
                </div>
              </section>

              <section className="p-5 sm:p-8 lg:p-9">
                <div className="mb-5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-stone-500">
                  <span>Word study</span>
                  <span className="h-px flex-1 bg-[#EAE4DA]" />
                </div>
                <div className="rounded-2xl border border-[#EAE4DA] bg-white p-4 sm:p-5">
                  <StudyLines card={page} japanese={japanese} english={english} marathi={marathi} />
                </div>

                {noteAction ? (
                  <div className="mt-5 rounded-2xl border border-[#D0DEEC] bg-[#F0F4F8] p-4 sm:p-5">
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2B4C7E]">
                      Conversation scene from your notes
                    </div>
                    <div className="mt-3 rounded-xl border border-white bg-white/70 p-3">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500">Situation</div>
                      <p className="mt-1 text-sm font-semibold leading-6 text-stone-800">{noteAction}</p>
                    </div>
                    {matchedExercise?.target_phrase && (
                      <div className="mt-3 rounded-xl border border-[#C5DEC9] bg-[#EDF5EF] p-3">
                        <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#233E2B]">Useful Japanese line</div>
                        <JpText
                          japanese={cleanJapanese(matchedExercise.target_phrase)}
                          kana={matchedExercise.target_kana}
                          romaji={matchedExercise.target_romaji || ''}
                          size="lg"
                          align="left"
                          className="mt-2"
                        />
                        {english && <p className="mt-2 text-xs text-stone-600">{english}</p>}
                      </div>
                    )}
                    {noteExplanation && (
                      <p className="mt-3 border-t border-[#D0DEEC] pt-3 text-xs leading-6 text-stone-600">
                        {noteExplanation}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 rounded-2xl border border-[#C5DEC9] bg-[#EDF5EF] p-4">
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#233E2B]">From your class notes</div>
                    <p className="mt-2 text-xs leading-6 text-stone-700">
                      {noteExplanation || activeUnit?.focus_summary || 'Look at the illustration, say the Japanese aloud, then connect it to the meaning.'}
                    </p>
                  </div>
                )}

                {page.pronunciation_tip && noteAction && (
                  <div className="mt-4 rounded-xl border border-[#F5C6BC] bg-[#FDF2EF] px-4 py-3">
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9A2E1A]">Sound note</div>
                    <p className="mt-1 font-marathi text-sm leading-6 text-[#7F2415]">{page.pronunciation_tip}</p>
                  </div>
                )}
              </section>
            </div>
          </motion.article>
        </AnimatePresence>

        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => goToPage(pageIndex - 1)}
            disabled={pageIndex === 0}
            className="inline-flex items-center gap-1 rounded-xl border border-[#E5E0D8] bg-white px-4 py-3 text-sm font-bold text-stone-700 disabled:opacity-40"
          >
            <ChevronLeft size={17} /> Previous page
          </button>
          {pageIndex < pages.length - 1 ? (
            <button
              type="button"
              onClick={() => goToPage(pageIndex + 1)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2B4C7E] px-5 py-3 text-sm font-bold text-white hover:bg-[#1E3A63]"
            >
              Next page <ChevronRight size={17} />
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openUnit(activeUnit.unit_number, 'exercises')}
                className="inline-flex items-center gap-2 rounded-xl border border-[#D0DEEC] bg-white px-4 py-3 text-sm font-bold text-[#2B4C7E]"
              >
                <Play size={15} /> Chapter drills
              </button>
              <button
                type="button"
                onClick={() => {
                  const completedPages = new Set(readPageIds).add(pageId);
                  setReadPageIds(completedPages);
                  if (sessionKey) {
                    localStorage.setItem(sessionKey, JSON.stringify({
                      currentIndex: pageIndex,
                      selectedPreset: 'book',
                      studyMode: 'book',
                      completedIds: Array.from(completedPages),
                      updatedAt: Date.now(),
                    }));
                  }
                  setShowCover(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#4A7C59] px-4 py-3 text-sm font-bold text-white"
              >
                Finish reading <Check size={16} />
              </button>
            </div>
          )}
        </div>
        <div className="mt-4 text-center text-[11px] text-stone-500">
          {date ? `${date.label}: ${date.date} · ` : ''}Reading progress saves on this device.
        </div>
      </div>
    </MotionConfig>
  );
}
