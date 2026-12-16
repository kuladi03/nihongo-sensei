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

function getMatchingCard(exercise, cards = []) {
  const targets = [exercise?.target_phrase, exercise?.target_kana]
    .map(value => cleanJapanese(value).replace(/[。！？?!、\s]/g, ''))
    .filter(value => value.length > 1);
  if (!targets.length) return null;

  return cards.find(card => {
    const phrases = [card.japanese, card.kana_only]
      .map(value => cleanJapanese(value).replace(/[。！？?!、\s]/g, ''))
      .filter(Boolean);
    return phrases.some(phrase =>
      targets.some(target => phrase === target || phrase.includes(target) || target.includes(phrase))
    );
  }) || null;
}

function SectionHeading({ number, eyebrow, title, description }) {
  return (
    <div className="mb-5 flex items-start gap-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2B4C7E] text-sm font-black text-white">
        {number}
      </span>
      <div>
        <div className="text-[10px] font-bold uppercase tracking-[0.17em] text-[#4A7C59]">{eyebrow}</div>
        <h2 className="mt-1 text-xl font-black text-stone-900 sm:text-2xl">{title}</h2>
        {description && <p className="mt-1 max-w-3xl text-sm leading-6 text-stone-600">{description}</p>}
      </div>
    </div>
  );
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

export default function StudyBookView() {
  const { activeUnit, setActiveView, openUnit } = useApp();
  const [sectionIndex, setSectionIndex] = useState(0);
  const [readSectionIds, setReadSectionIds] = useState(() => new Set());
  const [showCover, setShowCover] = useState(true);
  const [savedResume, setSavedResume] = useState(null);
  const [loadedSessionKey, setLoadedSessionKey] = useState(null);
  const sectionRefs = useRef({});
  const pendingResumeIndex = useRef(null);
  const pages = activeUnit?.study_cards || [];
  const exercises = activeUnit?.exercises || [];
  const dialogueExercises = useMemo(() => {
    const roleplay = exercises.filter(exercise =>
      ['SITUATIONAL_CHOICE', 'SPEAKING_CHECK'].includes(String(exercise.type || '').toUpperCase())
      && (exercise.target_phrase || exercise.target_kana)
    );
    return (roleplay.length ? roleplay : exercises.filter(exercise => exercise.target_phrase || exercise.target_kana))
      .slice(0, 4);
  }, [exercises]);
  const grammarEntries = pages.filter(card => ['GRAMMAR', 'PHRASE'].includes(String(card.item_type || '').toUpperCase()));
  const vocabularyEntries = pages.filter(card => !['GRAMMAR', 'PHRASE'].includes(String(card.item_type || '').toUpperCase()));
  const practiceExercises = exercises;
  const keyPatterns = pages
    .filter(card => ['GRAMMAR', 'PHRASE'].includes(String(card.item_type || '').toUpperCase()))
    .slice(0, 4);
  const soundNotes = pages
    .filter(card => card.pronunciation_tip || card.trap_note || card.phonetic_trap)
  const previewExercise = useMemo(
    () => dialogueExercises[0] || getRelevantExercise(pages[0], exercises),
    [dialogueExercises, pages, exercises]
  );
  const previewCard = useMemo(
    () => getMatchingCard(previewExercise, pages) || (previewExercise ? null : pages[0]),
    [previewExercise, pages]
  );
  const readingSections = useMemo(() => [
    { id: 'overview', label: 'Chapter notes' },
    ...(dialogueExercises.length ? [{ id: 'conversation', label: 'Conversation' }] : []),
    ...(grammarEntries.length ? [{ id: 'patterns', label: 'Patterns' }] : []),
    ...(vocabularyEntries.length ? [{ id: 'vocabulary', label: 'Vocabulary' }] : []),
    ...(practiceExercises.length ? [{ id: 'questions', label: 'Questions and answers' }] : []),
    ...(soundNotes.length ? [{ id: 'sound-notes', label: 'Pronunciation notes' }] : []),
    ...(activeUnit?.learning_objectives?.length ? [{ id: 'objectives', label: 'Learning goals' }] : []),
  ], [
    activeUnit?.learning_objectives?.length,
    dialogueExercises.length,
    grammarEntries.length,
    practiceExercises.length,
    soundNotes.length,
    vocabularyEntries.length,
  ]);
  const sectionNumber = id => readingSections.findIndex(section => section.id === id) + 1;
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
    setSectionIndex(0);
    setReadSectionIds(new Set());
    setShowCover(true);
    sectionRefs.current = {};
    pendingResumeIndex.current = null;
    try {
      const saved = JSON.parse(localStorage.getItem(sessionKey) || 'null');
      setSavedResume(saved?.layoutVersion === 2 ? saved : null);
    } catch {
      setSavedResume(null);
    }
    setLoadedSessionKey(sessionKey);
  }, [sessionKey]);

  useEffect(() => {
    if (!sessionKey || showCover || loadedSessionKey !== sessionKey) return;
    localStorage.setItem(sessionKey, JSON.stringify({
      layoutVersion: 2,
      currentIndex: sectionIndex,
      selectedPreset: 'book',
      studyMode: 'book',
      completedIds: Array.from(readSectionIds),
      updatedAt: Date.now(),
    }));
  }, [sessionKey, sectionIndex, readSectionIds, showCover, loadedSessionKey]);

  useEffect(() => {
    if (showCover) return undefined;
    let frameId;
    const updateReadingPosition = () => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => {
        const readingLine = window.innerHeight * 0.42;
        let nextIndex = 0;
        let nearestDistance = Infinity;
        readingSections.forEach((section, index) => {
          const element = sectionRefs.current[section.id];
          if (!element) return;
          const bounds = element.getBoundingClientRect();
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
        const current = readingSections[nextIndex];
        if (!current) return;
        setSectionIndex(previous => previous === nextIndex ? previous : nextIndex);
        setReadSectionIds(previous => previous.has(current.id) ? previous : new Set(previous).add(current.id));
      });
    };

    window.addEventListener('scroll', updateReadingPosition, { passive: true });
    updateReadingPosition();
    return () => {
      window.removeEventListener('scroll', updateReadingPosition);
      window.cancelAnimationFrame(frameId);
    };
  }, [showCover, readingSections]);

  useEffect(() => {
    if (showCover || pendingResumeIndex.current === null) return undefined;
    const index = pendingResumeIndex.current;
    pendingResumeIndex.current = null;
    const section = readingSections[index];
    const timeout = window.setTimeout(() => {
      if (section) sectionRefs.current[section.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
    return () => window.clearTimeout(timeout);
  }, [showCover, readingSections]);

  const startReading = () => {
    if (sessionKey) localStorage.removeItem(sessionKey);
    setSectionIndex(0);
    setReadSectionIds(new Set());
    setSavedResume(null);
    pendingResumeIndex.current = 0;
    setShowCover(false);
  };

  const resumeReading = () => {
    const index = Math.max(0, Math.min((savedResume?.currentIndex || 0), readingSections.length - 1));
    setSectionIndex(index);
    setReadSectionIds(new Set(savedResume?.completedIds || []));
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
                {activeUnit?.focus_summary || activeUnit?.summary || 'Read the lesson in context: start with a conversation, notice the patterns, then practise with questions and answers.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-stone-600">
                <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">{vocabularyEntries.length} vocabulary entries</span>
                <span className="rounded-full bg-white px-3 py-1.5 shadow-sm">{exercises.length} questions</span>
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
                      Pick up at {readingSections[savedResume.currentIndex]?.label || 'the next section'}
                      {savedResume.completedIds?.length ? ` · ${savedResume.completedIds.length} sections read` : ''}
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
                  <Sparkles size={17} /> {savedResume ? 'Start from beginning' : 'Read the chapter'}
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
                card={previewCard}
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
                    {soundNotes.slice(0, 3).map((note, index) => (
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
                  {readingSections.map(section => (
                    <span key={section.id} className="rounded-full border border-[#E5E0D8] bg-[#FFFDF8] px-3 py-1.5 text-[11px] font-semibold text-stone-700">
                      {section.label}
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
            <div className="text-xs text-stone-500">Section {sectionIndex + 1} of {readingSections.length}</div>
          </div>
        </div>

        <div className="mb-5 h-2 overflow-hidden rounded-full border border-[#E5E0D8] bg-white">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-[#2B4C7E] via-[#4A7C59] to-[#E5B85C]"
            animate={{ width: `${((sectionIndex + 1) / readingSections.length) * 100}%` }}
            transition={{ type: 'spring', stiffness: 160, damping: 24 }}
          />
        </div>

        <article className="overflow-hidden border-y border-[#D8CBB7] bg-[#FFFDF8]">
          <section
            ref={element => { sectionRefs.current.overview = element; }}
            className="scroll-mt-24 border-b border-[#EAE4DA] bg-white/80 p-5 sm:p-8"
          >
            <SectionHeading
              number={sectionNumber('overview')}
              eyebrow={`Chapter ${String(activeUnit?.unit_number || '').padStart(2, '0')} · Before you begin`}
              title={activeUnit?.unit_title || activeUnit?.title || 'Japanese lesson'}
              description={activeUnit?.focus_summary || 'Read the situation first, notice how the Japanese is built, then try the questions below.'}
            />
            {activeUnit?.learning_objectives?.length > 0 && (
              <div className="mt-6 border-l-2 border-[#4A7C59] pl-4">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[#233E2B]">By the end of this chapter</h3>
                <ul className="mt-2 grid gap-x-6 gap-y-1.5 text-sm leading-6 text-stone-700 sm:grid-cols-2">
                  {activeUnit.learning_objectives.slice(0, 4).map(objective => (
                    <li key={objective.objective_id || objective.title}>• {objective.title || objective.description}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {dialogueExercises.length > 0 && (
            <section
              ref={element => { sectionRefs.current.conversation = element; }}
              className="scroll-mt-24 border-b border-[#EAE4DA] p-5 sm:p-8"
            >
              <SectionHeading
                number={sectionNumber('conversation')}
                eyebrow="Listen · respond · reuse"
                title="Conversation in context"
                description="Use each class-note situation as a short roleplay. Read the prompt, say your reply aloud, then compare it with the suggested Japanese."
              />
              <div className="divide-y divide-[#EAE4DA]">
                {dialogueExercises.map((exercise, index) => {
                  const card = getMatchingCard(exercise, pages);
                  const japanese = exercise.target_phrase || exercise.target_kana || '';
                  const english = card?.english || card?.english_meaning || '';

                  return (
                    <div key={`${exercise.type}-${index}`} className="grid gap-5 py-6 first:pt-1 last:pb-1 md:grid-cols-[minmax(180px,.8fr)_1.2fr]">
                      <StudyBookScene
                        card={card}
                        className="min-h-[190px]"
                      />
                      <div className="flex flex-col justify-center">
                        <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-stone-500">
                          Situation {String(index + 1).padStart(2, '0')}
                        </div>
                        <p className="mt-2 text-base font-semibold leading-7 text-stone-800">{exercise.prompt}</p>
                        <div className="mt-4 border-l-2 border-[#4A7C59] pl-4">
                          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#4A7C59]">Suggested reply</div>
                          <JpText
                            japanese={cleanJapanese(japanese)}
                            kana={exercise.target_kana}
                            romaji={exercise.target_romaji || card?.romaji || ''}
                            size="lg"
                            align="left"
                            className="mt-2"
                          />
                          {english && <p className="mt-1 text-sm text-stone-600">{english}</p>}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          <AudioButton audioPath={exercise.audio_path || card?.audio_path} size="sm" showSlowToggle label="Hear the reply" />
                          {card?.marathi && <span className="font-marathi text-xs leading-5 text-[#45627A]">मराठी: {card.marathi}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {grammarEntries.length > 0 && (
            <section
              ref={element => { sectionRefs.current.patterns = element; }}
              className="scroll-mt-24 border-b border-[#EAE4DA] bg-[#FCFAF5] p-5 sm:p-8"
            >
              <SectionHeading
                number={sectionNumber('patterns')}
                eyebrow="Notice the pattern"
                title="Grammar and useful expressions"
                description="Read the pattern as a reusable sentence shape, not a word to memorize on its own."
              />
              <div className="space-y-5">
                {grammarEntries.map((pattern, index) => {
                  const example = getRelevantExercise(pattern, exercises);
                  return (
                    <div key={`${pattern.japanese}-${index}`} className="border-b border-[#EAE4DA] pb-5 last:border-0 last:pb-0">
                      <div className="grid gap-4 md:grid-cols-[minmax(180px,.8fr)_1.2fr]">
                        <div>
                          <div className="font-japanese text-2xl font-black text-stone-900">{cleanJapanese(pattern.japanese)}</div>
                          {pattern.kana_only && pattern.kana_only !== pattern.japanese && (
                            <div className="mt-1 font-japanese text-sm text-stone-600">{pattern.kana_only}</div>
                          )}
                          {pattern.romaji && <div className="mt-1 text-xs text-stone-500">{pattern.romaji}</div>}
                        </div>
                        <div>
                          <p className="text-sm leading-7 text-stone-700">{pattern.english || pattern.english_meaning || 'Pattern note from class.'}</p>
                          {(example?.target_phrase || pattern.example_sentence || pattern.example) && (
                            <div className="mt-3 border-l-2 border-[#D8CBB7] pl-4">
                              <div className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#4A7C59]">Example</div>
                              <p className="mt-1 font-japanese text-lg font-bold text-stone-900">
                                {cleanJapanese(example?.target_phrase || pattern.example_sentence || pattern.example)}
                              </p>
                              {example?.explanation && <p className="mt-1 text-xs leading-5 text-stone-600">{example.explanation}</p>}
                            </div>
                          )}
                          {(pattern.pronunciation_tip || pattern.trap_note) && (
                            <p className="mt-3 font-marathi text-sm leading-6 text-[#7F2415]">
                              {pattern.pronunciation_tip || pattern.trap_note}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {vocabularyEntries.length > 0 && (
            <section
              ref={element => { sectionRefs.current.vocabulary = element; }}
              className="scroll-mt-24 border-b border-[#EAE4DA] p-5 sm:p-8"
            >
              <SectionHeading
                number={sectionNumber('vocabulary')}
                eyebrow="Words you will use"
                title="Chapter vocabulary"
                description="A continuous glossary from your lesson notes, with the matching image, reading, and pronunciation cue where available."
              />
              <div className="divide-y divide-[#EAE4DA]">
                {vocabularyEntries.map((entry, index) => {
                  const japanese = cleanJapanese(entry.japanese || entry.kana_only);
                  const english = entry.english || entry.english_meaning || '';
                  const marathi = entry.marathi || entry.marathi_meaning || '';
                  return (
                    <div key={`${entry.id || japanese}-${index}`} className="grid gap-3 py-4 first:pt-1 last:pb-1 sm:grid-cols-[60px_minmax(0,1.2fr)_minmax(0,1fr)] sm:items-center">
                      <StudyBookScene card={entry} compact className="h-14 w-14" />
                      <div>
                        <div className="font-japanese text-xl font-black text-stone-900">{japanese}</div>
                        {entry.kana_only && entry.kana_only !== japanese && (
                          <div className="mt-0.5 font-japanese text-sm text-stone-600">{entry.kana_only}</div>
                        )}
                        {entry.romaji && <div className="mt-0.5 text-xs text-stone-500">{entry.romaji}</div>}
                      </div>
                      <div className="text-sm leading-6 text-stone-700">
                        <div>{english || 'Meaning not provided in the notes.'}</div>
                        {marathi && <div className="mt-0.5 font-marathi text-xs text-[#45627A]">मराठी: {marathi}</div>}
                        {(entry.pronunciation_tip || entry.trap_note || entry.phonetic_trap) && (
                          <div className="mt-1 font-marathi text-xs text-[#9A2E1A]">
                            {entry.pronunciation_tip || entry.trap_note || entry.phonetic_trap}
                          </div>
                        )}
                      </div>
                      <div className="sm:col-start-2 sm:col-span-2">
                        <AudioButton audioPath={entry.audio_path} size="sm" showSlowToggle label={`Listen to ${japanese}`} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {practiceExercises.length > 0 && (
            <section
              ref={element => { sectionRefs.current.questions = element; }}
              className="scroll-mt-24 border-b border-[#EAE4DA] bg-[#FCFAF5] p-5 sm:p-8"
            >
              <SectionHeading
                number={sectionNumber('questions')}
                eyebrow="Try it yourself"
                title="Questions and answers"
                description="Answer before opening the model answer. The choices and explanations come from this chapter’s curriculum."
              />
              <div className="divide-y divide-[#EAE4DA]">
                {practiceExercises.map((exercise, index) => (
                  <article key={`${exercise.type}-${index}`} className="grid gap-3 py-5 first:pt-1 last:pb-1 sm:grid-cols-[52px_1fr]">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D0DEEC] bg-white text-xs font-black text-[#2B4C7E]">
                      {String(index + 1).padStart(2, '0')}
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-stone-500">
                        {String(exercise.type || 'Question').replaceAll('_', ' ').toLowerCase()}
                        {exercise.is_revision_item ? ' · Review' : ''}
                      </div>
                      <p className="mt-1 text-sm font-semibold leading-6 text-stone-800">
                        {exercise.prompt || 'Try using this chapter’s Japanese in a sentence.'}
                      </p>
                      {Array.isArray(exercise.option_details || exercise.options)
                        && (exercise.option_details || exercise.options).length > 0 && (
                        <ol className="mt-3 grid gap-x-6 gap-y-1 text-sm leading-6 text-stone-700 sm:grid-cols-2">
                          {(exercise.option_details || exercise.options).map((option, optionIndex) => {
                            const text = typeof option === 'string' ? option : option.text;
                            return (
                              <li key={`${text}-${optionIndex}`}>
                                <span className="mr-2 font-bold text-stone-400">{String.fromCharCode(65 + optionIndex)}.</span>
                                <span className={/[\u3040-\u30ff\u3400-\u9fff]/.test(text) ? 'font-japanese' : ''}>{text}</span>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                      <details className="mt-3">
                        <summary className="w-fit cursor-pointer border-b border-[#8DA4B9] py-1 text-xs font-bold text-[#2B4C7E]">Check the answer and explanation</summary>
                        <div className="mt-3 border-l-2 border-[#D8CBB7] pl-4">
                          <div className="text-[10px] font-bold uppercase tracking-[0.13em] text-[#4A7C59]">Model answer</div>
                          <p className="mt-1 whitespace-pre-wrap font-japanese text-base font-bold leading-7 text-stone-900">
                            {exercise.correct_answer_upgraded || exercise.correct_answer || exercise.target_phrase || exercise.target_kana || 'No answer was included in these class notes.'}
                          </p>
                          {exercise.explanation && <p className="mt-2 text-sm leading-6 text-stone-600">{exercise.explanation}</p>}
                        </div>
                      </details>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {soundNotes.length > 0 && (
            <section
              ref={element => { sectionRefs.current['sound-notes'] = element; }}
              className="scroll-mt-24 border-b border-[#EAE4DA] p-5 sm:p-8"
            >
              <SectionHeading
                number={sectionNumber('sound-notes')}
                eyebrow="Listen closely"
                title="Pronunciation notes"
                description="Sound and usage reminders copied from the lesson entries."
              />
              <div className="grid gap-4 sm:grid-cols-2">
                {soundNotes.map((note, index) => (
                  <div key={`${note.id || note.japanese}-${index}`} className="border-l-2 border-[#D94E34] pl-4">
                    <div className="font-japanese text-lg font-bold text-stone-900">{cleanJapanese(note.japanese)}</div>
                    <p className="mt-1 font-marathi text-sm leading-6 text-[#7F2415]">
                      {note.pronunciation_tip || note.trap_note || note.phonetic_trap}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeUnit?.learning_objectives?.length > 0 && (
            <section
              ref={element => { sectionRefs.current.objectives = element; }}
              className="scroll-mt-24 p-5 sm:p-8"
            >
              <SectionHeading
                number={sectionNumber('objectives')}
                eyebrow="Take it with you"
                title="What you can now do"
                description="Learning goals recorded for this unit."
              />
              <ul className="divide-y divide-[#EAE4DA]">
                {activeUnit.learning_objectives.map((objective, index) => (
                  <li key={objective.objective_id || objective.title || index} className="py-3 first:pt-0 last:pb-0">
                    <h3 className="text-sm font-bold text-stone-800">{objective.title || `Goal ${index + 1}`}</h3>
                    {objective.description && <p className="mt-1 text-sm leading-6 text-stone-600">{objective.description}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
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
                  layoutVersion: 2,
                  currentIndex: sectionIndex,
                  selectedPreset: 'book',
                  studyMode: 'book',
                  completedIds: Array.from(readSectionIds),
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
          Read it like a lesson: understand the situation, notice the pattern, then practise.
          {' '}Illustrations by <a href="https://openmoji.org/" target="_blank" rel="noreferrer" className="underline underline-offset-2">OpenMoji</a> (CC BY-SA 4.0).
        </div>
      </div>
    </MotionConfig>
  );
}
