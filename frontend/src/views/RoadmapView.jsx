import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import BentoDrawer from '../components/BentoDrawer';
import {
  Play,
  BookOpen,
  Trophy,
  Sparkles,
  Dumbbell,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

function formatChapterDate(unit) {
  const dateValue = unit.notion_created_time
    ? { value: unit.notion_created_time, label: 'Class note' }
    : unit.notion_last_edited_time
      ? { value: unit.notion_last_edited_time, label: 'Notion updated' }
      : unit.created_at
        ? { value: unit.created_at, label: 'Added' }
        : null;
  if (!dateValue) return null;
  const date = new Date(dateValue.value);
  if (Number.isNaN(date.getTime())) return null;
  return `${dateValue.label} · ${new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)}`;
}

function getClassTimestamp(unit) {
  const candidates = [unit.notion_created_time, unit.created_at, unit.notion_last_edited_time];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const timestamp = new Date(candidate).getTime();
    if (Number.isFinite(timestamp)) return timestamp;
  }
  return Number.POSITIVE_INFINITY;
}

export default function RoadmapView() {
  const { roadmap, openUnit, dueItems, bankItems, vocabCount, learnedKanaCount, setActiveView } = useApp();
  const [selectedUnit, setSelectedUnit] = useState(null);

  // Fallback if roadmap is empty
  if (!roadmap || roadmap.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] text-center px-4">
        <div className="w-20 h-20 rounded-3xl bg-white border border-[#E5E0D8] flex items-center justify-center text-4xl mb-4 shadow-sm">
          🌸
        </div>
        <h2 className="text-2xl font-black text-stone-900 mb-2">No Units Found Yet</h2>
        <p className="text-stone-600 max-w-md text-sm mb-6 leading-relaxed">
          Connect your Notion Hub page and sync your daily class notes using the "Sync Notion" button above.
        </p>
      </div>
    );
  }

  const units = [...roadmap]
    .filter((unit) => unit.unit_type !== 'BOSS_5')
    .sort((a, b) =>
      getClassTimestamp(a) - getClassTimestamp(b)
      || a.unit_number - b.unit_number
    );
  const bossUnits = roadmap.filter((unit) => unit.unit_type === 'BOSS_5');
  const unitBlocks = [];
  for (let index = 0; index < units.length; index += 5) {
    unitBlocks.push(units.slice(index, index + 5));
  }

  const completedCount = roadmap.filter((u) => u.is_completed && u.unit_type !== 'BOSS_5').length;
  const bossTarget = 5;
  const cappedCompletedCount = Math.min(bossTarget, completedCount);
  const bossProgress = Math.round((cappedCompletedCount / bossTarget) * 100);

  return (
    <div className="py-8 px-4 sm:px-6">
      {/* Chapter index and Sensei sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Chapter / Unit Index */}
        <div className="lg:col-span-7 xl:col-span-8">
          {/* Header */}
          <div className="mb-10 text-center sm:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EDF5EF] border border-[#C5DEC9] text-[#233E2B] text-xs font-bold uppercase tracking-wider mb-2">
              <Sparkles size={13} /> Class Notes · Chapter Index
            </div>
            <h1 className="text-3xl font-extrabold text-stone-900 tracking-tight font-japanese">
              学習の章 <span className="text-stone-500 font-sans text-xl font-normal block sm:inline sm:ml-2">Chapter Index</span>
            </h1>
            <p className="text-stone-600 text-sm mt-1 max-w-xl">
              Each numbered unit is one synced Notion class note, with checkpoints after every five units.
            </p>
          </div>

          <div className="space-y-7">
            {unitBlocks.map((block, blockIndex) => {
              const checkpointNumber = (blockIndex + 1) * 5;
              const checkpoint = bossUnits.find((unit) => Number(unit.unit_number) === checkpointNumber)
                || bossUnits[blockIndex];
              const masteredInBlock = block.filter((unit) => unit.is_completed).length;

              return (
                <React.Fragment key={`block-${blockIndex}`}>
                  <section aria-label={`Classes ${blockIndex * 5 + 1} to ${blockIndex * 5 + block.length}, oldest first`}>
                    <div className="flex items-center gap-3 mb-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
                        Classes {String(blockIndex * 5 + 1).padStart(2, '0')}–{String(blockIndex * 5 + block.length).padStart(2, '0')} · oldest first
                      </span>
                      <div className="h-px flex-1 bg-[#E5E0D8]" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {block.map((unit, indexInBlock) => {
                        const isCompleted = Boolean(unit.is_completed);
                        const chapterDate = formatChapterDate(unit);
                        const classNumber = blockIndex * 5 + indexInBlock + 1;
                        let savedSession = null;
                        try {
                          savedSession = JSON.parse(localStorage.getItem(`nihongo-study-session:${unit.unit_number}`) || 'null');
                        } catch {}
                        const unitItems = (bankItems || []).filter((item) => Number(item.unit_number) === Number(unit.unit_number));
                        const kana = [...new Set(unitItems
                          .filter((item) => (item.item_type || '').toUpperCase() === 'KANA')
                          .map((item) => item.kana_only || item.kana || item.japanese)
                          .filter(Boolean))].slice(0, 5);
                        const topics = [...new Set(unitItems
                          .filter((item) => (item.item_type || '').toUpperCase() !== 'KANA')
                          .map((item) => item.english || item.english_meaning)
                          .filter(Boolean))].slice(0, 3);

                        return (
                          <article
                            key={unit.id}
                            className={`rounded-2xl bg-white border p-4 shadow-sm transition-all hover:border-[#2B4C7E] hover:shadow-md ${
                              isCompleted ? 'border-[#C5DEC9]' : 'border-[#E5E0D8]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <span className={`text-xs font-bold uppercase tracking-wider ${isCompleted ? 'text-[#4A7C59]' : 'text-[#2B4C7E]'}`}>
                                  Class {classNumber.toString().padStart(2, '0')} · Unit {unit.unit_number.toString().padStart(2, '0')}
                                </span>
                                <h3 className="mt-1 text-base font-bold text-stone-900 leading-snug">
                                  {unit.title.replace(/^(Unit|Class)\s+\d+:\s*/i, '')}
                                </h3>
                              </div>
                              <span className={`shrink-0 px-2 py-1 rounded-lg text-[11px] font-bold border ${
                                isCompleted
                                  ? 'bg-[#EDF5EF] text-[#233E2B] border-[#C5DEC9]'
                                  : 'bg-[#F0F4F8] text-[#2B4C7E] border-[#D0DEEC]'
                              }`}>
                              {isCompleted ? 'Mastered' : 'Open chapter'}
                              </span>
                            </div>
                            {chapterDate && (
                              <p className="mt-1.5 text-[11px] font-medium text-stone-500">{chapterDate}</p>
                            )}

                            {(topics.length > 0 || kana.length > 0) && (
                              <div className="mt-3 space-y-2 text-xs">
                                {topics.length > 0 && (
                                  <p className="text-stone-600 leading-relaxed">
                                    <span className="font-semibold text-stone-800">Topics:</span> {topics.join(' · ')}
                                  </p>
                                )}
                                {kana.length > 0 && (
                                  <p className="font-japanese text-stone-600">
                                    <span className="font-sans font-semibold text-stone-800">Kana:</span> {kana.join('　')}
                                  </p>
                                )}
                              </div>
                            )}

                            <div className="mt-4 pt-3 border-t border-[#E5E0D8] flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => openUnit(unit.unit_number, 'study_deck')}
                                className="px-3 py-1.5 rounded-lg bg-[#F0F4F8] hover:bg-[#DDE8F2] border border-[#D0DEEC] text-[#2B4C7E] text-xs font-semibold flex items-center gap-1.5"
                              >
                                <BookOpen size={13} /> {savedSession ? 'Resume Reading' : 'Read Chapter'}
                              </button>
                              {savedSession && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    localStorage.removeItem(`nihongo-study-session:${unit.unit_number}`);
                                    openUnit(unit.unit_number, 'study_deck');
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#F5F3EF] border border-[#E5E0D8] text-stone-600 text-xs font-semibold flex items-center gap-1.5"
                                >
                                  <RotateCcw size={13} /> Start Over
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedUnit(unit)}
                                className="px-3 py-1.5 rounded-lg bg-[#FDF2EF] hover:bg-[#FCE5E0] border border-[#F5C6BC] text-[#9A2E1A] text-xs font-semibold flex items-center gap-1.5"
                              >
                                <AlertCircle size={13} /> Traps
                              </button>
                              <button
                                type="button"
                                onClick={() => openUnit(unit.unit_number, 'exercises')}
                                className="px-3 py-1.5 rounded-lg bg-[#2B4C7E] hover:bg-[#1E3A63] text-white text-xs font-semibold flex items-center gap-1.5"
                              >
                                <Play size={12} /> Drills
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>

                  {block.length === 5 && (
                    <div className="rounded-2xl border border-[#F2DEAF] bg-[#FCF8ED] p-4 sm:p-5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Trophy size={18} className="text-[#C9972C]" />
                          <div>
                            <h3 className="text-sm font-bold text-stone-900">5-Unit Boss Checkpoint</h3>
                            <p className="text-xs text-stone-600 mt-0.5">
                              Optional cumulative review: phonetic/time rules and cross-unit mastery.
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-bold text-[#936D1C]">
                          {masteredInBlock} / 5 mastered
                        </span>
                      </div>
                      {checkpoint && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => openUnit(checkpoint.unit_number, 'study_deck')}
                            className="px-3 py-1.5 rounded-lg bg-[#936D1C] hover:bg-[#765716] text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <Trophy size={13} /> Open Checkpoint
                          </button>
                          <button
                            type="button"
                            onClick={() => openUnit(checkpoint.unit_number, 'exercises')}
                            className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#F9ECC9] border border-[#F2DEAF] text-[#765716] text-xs font-semibold flex items-center gap-1.5"
                          >
                            <Play size={12} /> Boss Drills
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Right Column: Sticky Sensei Sidebar (4-5 cols on lg) */}
        <aside className="lg:col-span-5 xl:col-span-4 space-y-5 lg:sticky lg:top-24">
          {/* Sensei Marathi Phonetic Guide Widget */}
          <div className="p-5 rounded-3xl bg-white border border-[#E5E0D8] shadow-sm">
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-8 h-8 rounded-xl bg-[#FDF2EF] border border-[#F5C6BC] text-[#D94E34] flex items-center justify-center font-bold text-sm">
                क
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-900">Sensei's Marathi Insight</h3>
                <span className="text-[11px] text-stone-500">Phonetic Traps in Your Notes</span>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-stone-700 leading-relaxed">
              <div className="p-3 rounded-2xl bg-[#FDF2EF] border border-[#F5C6BC]">
                <span className="font-bold text-[#9A2E1A] block mb-0.5">Unaspirated 'क' vs 'ख'</span>
                <span>
                  Japanese <strong>か/き/く/け/こ</strong> are soft and unaspirated, matching Marathi <strong>क</strong>, never aspirated <strong>ख</strong>.
                </span>
              </div>

              <div className="p-3 rounded-2xl bg-[#F5F3EF] border border-[#E5E0D8]">
                <span className="font-bold text-[#2B4C7E] block mb-0.5">Particle 'は' Pronounced 'wa'</span>
                <span>
                  In greetings like <strong>こんにちは</strong> and <strong>こんばんは</strong>, the final <strong>は</strong> is the topic particle and always read as <em>wa</em>.
                </span>
              </div>
            </div>
          </div>

          {/* Due Reviews / Weak Words Gym Widget */}
          <div className="p-5 rounded-3xl bg-white border border-[#E5E0D8] shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Dumbbell size={18} className="text-[#D94E34]" />
                <h3 className="text-sm font-bold text-stone-900">Weak Words Gym</h3>
              </div>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#FDF2EF] text-[#D94E34] border border-[#F5C6BC]">
                {dueItems?.length || 0} due
              </span>
            </div>

            <p className="text-xs text-stone-600 mb-4 leading-relaxed">
              Target items with low retention scores using SM-2 spaced repetition to keep your recall sharp.
            </p>

            <button
              type="button"
              onClick={() => setActiveView('weak_gym')}
              className="w-full py-2.5 px-4 rounded-2xl bg-[#2B4C7E] hover:bg-[#1E3A63] text-white font-semibold text-xs shadow-sm transition-all flex items-center justify-center gap-2"
            >
              <Dumbbell size={14} /> Start Review Session
            </button>
          </div>

          {/* 5-Unit Boss Checkpoint Widget */}
          <div className="p-5 rounded-3xl bg-white border border-[#E5E0D8] shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Trophy size={18} className="text-[#C9972C]" />
                <h3 className="text-sm font-bold text-stone-900">Boss Checkpoint</h3>
              </div>
              <span className="text-xs font-extrabold text-[#936D1C]">
                {cappedCompletedCount} / {bossTarget} Units
              </span>
            </div>

            <p className="text-xs text-stone-500 mb-3">
              Unlocks every 5 units. Cumulative review testing cross-unit mastery and phonetic/time rules.
            </p>

            <div className="w-full h-2.5 bg-[#F5F3EF] rounded-full overflow-hidden border border-[#E5E0D8]">
              <div
                className="h-full bg-gradient-to-r from-[#C9972C] to-amber-400 transition-all duration-500 rounded-full"
                style={{ width: `${bossProgress}%` }}
              />
            </div>
          </div>

          {/* Kana Chart Quick Access */}
          <div className="p-5 rounded-3xl bg-white border border-[#E5E0D8] shadow-sm flex items-center justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="w-4 h-4 rounded text-[10px] font-japanese font-black flex items-center justify-center bg-[#4A7C59] text-white">
                  あ
                </span>
                <span className="text-xs font-bold text-stone-900">Kana Chart</span>
              </div>
              <span className="text-[11px] text-stone-500 block mt-0.5">
                {Math.min(46, learnedKanaCount || 0)} / 46 Gojūon learned
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('kana')}
              className="px-3 py-1.5 rounded-xl bg-[#EDF5EF] hover:bg-[#DDF0E1] border border-[#C5DEC9] text-xs font-semibold text-[#233E2B] transition-colors"
            >
              Open Chart →
            </button>
          </div>

          {/* Vocab Bank Quick Access */}
          <div className="p-5 rounded-3xl bg-white border border-[#E5E0D8] shadow-sm flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-stone-900 block">Vocab & Grammar Bank</span>
              <span className="text-[11px] text-stone-500">
                {vocabCount ?? (bankItems?.length || 0)} master items indexed
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('bank')}
              className="px-3 py-1.5 rounded-xl bg-[#F5F3EF] hover:bg-[#EAE6DF] border border-[#E5E0D8] text-xs font-semibold text-[#2B4C7E] transition-colors"
            >
              Open Bank →
            </button>
          </div>
        </aside>
      </div>

      {/* Slide-over BentoDrawer for Selected Unit */}
      <AnimatePresence>
        {selectedUnit && (
          <BentoDrawer
            unit={selectedUnit}
            onClose={() => setSelectedUnit(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
