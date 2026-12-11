import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  Check,
  MessageCircle,
  Play,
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
  const entryRefs = useRef([]);
  const pendingResumeIndex = useRef(null);
  const pages = activeUnit?.study_cards || [];
  const exercises = activeUnit?.exercises || [];
  const keyPatterns = pages
    .filter(card => ['GRAMMAR', 'PHRASE'].includes(String(card.item_type || '').toUpperCase()))
    .slice(0, 4);
  const soundNotes = pages
    .filter(card => card.pronunciation_tip || card.trap_note || card.phonetic_trap)
    .slice(0, 3);
  const previewExercise = useMemo(
    () => getRelevantExercise(pages[0], exercises),
    [pages, exercises]
  );
  const sessionKey = activeUnit?.unit_number
    ? `nihongo-study-session:${activeUnit.unit_number}`
    : null;
  const date = chapterDate(activeUnit);

  useEffect(() => {
    if (!sessionKey) {
      setSavedResume(null);
      setLoadedSessionKey(null);
      return;
    }
    setPageIndex(0);
    setReadPageIds(new Set());
    setShowCover(true);
    entryRefs.current = [];
    pendingResumeIndex.current = null;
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

  useEffect(() => {
    if (showCover) return undefined;
    let frameId;
    const updateReadingPosition = () => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => {
        const readingLine = window.innerHeight * 0.42;
        let nextIndex = 0;
        let nearestDistance = Infinity;
        entryRefs.current.forEach((entry, index) => {
          if (!entry) return;
          const bounds = entry.getBoundingClientRect();
          const distance = readingLine < bounds.top
            ? bounds.top - readingLine
            : readingLine > bounds.bottom
              ? readingLine - bounds.bottom
              : 0;
          if (distance < nearestDistance) {
            nearestDistance = distance;
            nextIndex = index;
          }
        });
        const current = pages[nextIndex];
        if (!current) return;
        setPageIndex(previous => previous === nextIndex ? previous : nextIndex);
        const id = String(current.id || current.japanese || current.kana_only || nextIndex);
        setReadPageIds(previous => previous.has(id) ? previous : new Set(previous).add(id));
      });
    };

    window.addEventListener('scroll', updateReadingPosition, { passive: true });
    updateReadingPosition();
    return () => {
      window.removeEventListener('scroll', updateReadingPosition);
      window.cancelAnimationFrame(frameId);
    };
  }, [showCover, pages]);

  useEffect(() => {
    if (showCover || pendingResumeIndex.current === null) return undefined;
    const index = pendingResumeIndex.current;
    pendingResumeIndex.current = null;
    const timeout = window.setTimeout(() => {
      entryRefs.current[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
    return () => window.clearTimeout(timeout);
  }, [showCover, pages.length]);

  const startReading = () => {
    if (savedResume && sessionKey) localStorage.removeItem(sessionKey);
    setPageIndex(0);
    setReadPageIds(new Set());
    setSavedResume(null);
    pendingResumeIndex.current = 0;
    setShowCover(false);
  };

  const resumeReading = () => {
    const index = Math.max(0, Math.min((savedResume?.currentIndex || 0), pages.length - 1));
    setPageIndex(index);
    setReadPageIds(new Set(savedResume?.completedIds || []));
    pendingResumeIndex.current = index;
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
                      Pick up near entry {Math.min((savedResume.currentIndex || 0) + 1, pages.length)}
                      {savedResume.completedIds?.length ? ` · ${savedResume.completedIds.length} entries visited` : ''}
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
                context={previewExercise?.prompt || activeUnit?.focus_summary}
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
            <div className="text-xs text-stone-500">Reading entry {pageIndex + 1} of {pages.length}</div>
          </div>
        </div>

        <div className="mb-5 h-2 overflow-hidden rounded-full border border-[#E5E0D8] bg-white">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-[#2B4C7E] via-[#4A7C59] to-[#E5B85C]"
            animate={{ width: `${((pageIndex + 1) / pages.length) * 100}%` }}
            transition={{ type: 'spring', stiffness: 160, damping: 24 }}
          />
        </div>

        <article className="overflow-hidden rounded-[2rem] border border-[#E5E0D8] bg-[#FFFDF8] shadow-[0_16px_50px_rgba(74,61,44,0.08)]">
          <header className="border-b border-[#EAE4DA] bg-white/80 p-5 sm:p-8">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#2B4C7E]">Chapter reading</div>
            <h1 className="mt-2 font-japanese text-2xl font-black text-stone-900 sm:text-3xl">
              {activeUnit?.unit_title || activeUnit?.title || 'Japanese lesson'}
            </h1>
            {activeUnit?.focus_summary && (
              <p className="mt-3 max-w-3xl text-sm leading-7 text-stone-600">{activeUnit.focus_summary}</p>
            )}
          </header>

          {pages.map((entry, index) => {
            const entryJapanese = cleanJapanese(entry.japanese || entry.kana_only);
            const entryEnglish = entry.english || entry.english_meaning || '';
            const entryMarathi = entry.marathi || entry.marathi_meaning || '';
            const exercise = getRelevantExercise(entry, exercises);
            const action = exercise?.prompt || entry.example_sentence || entry.example || '';
            const explanation = exercise?.explanation || entry.pronunciation_tip || entry.trap_note || '';
            const entryId = String(entry.id || entry.japanese || entry.kana_only || index);
            const entryRead = readPageIds.has(entryId);

            return (
              <section
                key={`${entryId}-${index}`}
                ref={element => { entryRefs.current[index] = element; }}
                id={`chapter-entry-${index}`}
                className={`scroll-mt-24 border-b border-[#EAE4DA] last:border-b-0 ${
                  index % 2 === 0 ? 'bg-[#FFFDF8]' : 'bg-[#FCFAF5]'
                }`}
              >
                <div className="grid lg:grid-cols-[0.95fr_1.05fr]">
                  <div className="bg-[#F8F3E8]/80 p-4 sm:p-6">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-stone-500">
                        {String(index + 1).padStart(2, '0')} · {entry.item_type || 'Word study'}
                      </span>
                      {entryRead && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#4A7C59]">
                          <Check size={12} /> Read
                        </span>
                      )}
                    </div>
                    <StudyBookScene card={entry} context={action} className="min-h-[230px]" />
                    <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-white/75 px-3 py-2.5">
                      <span className="text-xs text-stone-600">Listen to this expression</span>
                      <AudioButton audioPath={entry.audio_path} size="sm" showSlowToggle label="Listen" />
                    </div>
                  </div>

                  <div className="p-5 sm:p-7 lg:p-8">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-[#2B4C7E]">
                        Word and meaning
                      </h2>
                      <span className="h-px flex-1 bg-[#EAE4DA]" />
                    </div>
                    <StudyLines
                      card={entry}
                      japanese={entryJapanese}
                      english={entryEnglish}
                      marathi={entryMarathi}
                    />

                    {action ? (
                      <div className="mt-5 border-t border-[#EAE4DA] pt-4">
                        <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2B4C7E]">
                          Conversation scene from your notes
                        </div>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          <div className="rounded-xl bg-[#F0F4F8] p-3">
                            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500">Situation</div>
                            <p className="mt-1 text-sm font-semibold leading-6 text-stone-800">{action}</p>
                          </div>
                          <div className="rounded-xl bg-[#EDF5EF] p-3">
                            <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#233E2B]">Useful Japanese line</div>
                            {exercise?.target_phrase ? (
                              <JpText
                                japanese={cleanJapanese(exercise.target_phrase)}
                                kana={exercise.target_kana}
                                romaji={exercise.target_romaji || ''}
                                size="lg"
                                align="left"
                                className="mt-2"
                              />
                            ) : (
                              <div className="mt-2 font-japanese text-lg font-bold text-stone-900">{entryJapanese}</div>
                            )}
                            {entryEnglish && <p className="mt-2 text-xs text-stone-600">{entryEnglish}</p>}
                          </div>
                        </div>
                        {explanation && (
                          <p className="mt-3 text-xs leading-6 text-stone-600">{explanation}</p>
                        )}
                      </div>
                    ) : (
                      <div className="mt-5 border-t border-[#EAE4DA] pt-4">
                        <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#233E2B]">
                          Note from class
                        </div>
                        <p className="mt-2 text-xs leading-6 text-stone-600">
                          {explanation || activeUnit?.focus_summary || 'Look at the illustration, say the Japanese aloud, then connect it to the meaning.'}
                        </p>
                      </div>
                    )}

                    {entry.pronunciation_tip && action && (
                      <div className="mt-4 rounded-xl border border-[#F5C6BC] bg-[#FDF2EF] px-4 py-3">
                        <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9A2E1A]">Sound note</div>
                        <p className="mt-1 font-marathi text-sm leading-6 text-[#7F2415]">{entry.pronunciation_tip}</p>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </article>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E0D8] bg-white p-4">
          <div className="text-xs text-stone-500">
            {date ? `${date.label}: ${date.date} · ` : ''}Your reading position saves automatically.
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openUnit(activeUnit.unit_number, 'exercises')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#D0DEEC] bg-white px-4 py-2.5 text-sm font-bold text-[#2B4C7E]"
            >
              <Play size={15} /> Chapter drills
            </button>
            <button
              type="button"
              onClick={() => setActiveView('live')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#C5DEC9] bg-[#EDF5EF] px-4 py-2.5 text-sm font-bold text-[#233E2B]"
            >
              <MessageCircle size={15} /> Practice conversation
            </button>
            <button
              type="button"
              onClick={() => {
                const finishedReading = {
                  currentIndex: pageIndex,
                  selectedPreset: 'book',
                  studyMode: 'book',
                  completedIds: Array.from(readPageIds),
                  updatedAt: Date.now(),
                };
                if (sessionKey) localStorage.setItem(sessionKey, JSON.stringify(finishedReading));
                setSavedResume(finishedReading);
                window.scrollTo({ top: 0, behavior: 'smooth' });
                setShowCover(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#4A7C59] px-4 py-2.5 text-sm font-bold text-white"
            >
              Finish reading <Check size={16} />
            </button>
          </div>
        </div>
        <div className="mt-4 text-center text-[11px] text-stone-500">
          All chapter sections stay together as you read.
        </div>
      </div>
    </MotionConfig>
  );
}
