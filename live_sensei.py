#!/usr/bin/env python3
"""
Nihongo Sensei — Live Sensei WebSocket Engine (Phase 6)
Provides real-time multimodal voice conversation with Sensei powered by Gemini Live API.
Features:
- Seamless Best -> Good Model Waterfall (gemini-3.8-live -> gemini-3.1-flash-live-preview -> gemini-2.5-flash-native-audio-latest)
- In-Memory Per-Connection Session State (15-turn transcript history + whiteboard cards buffer)
- Seamless Mid-Call Handoff on 429 / RESOURCE_EXHAUSTED / Disconnect (reconnects with conversation context without dropping browser WebSocket)
- Context Window Compression (sliding window) to stay within TPM limits
- Per-User JWT Auth & Curriculum Scoping from SQLite (user_unit_progress & mastery_items)
- Interactive Whiteboard Tool (push_whiteboard_card)
"""
import os
import sys
import json
import base64
import binascii
import asyncio
import logging
import re
import traceback
import uuid
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from typing import Optional, Dict, Any, List

import websockets
from pydantic import ValidationError
from google import genai
from google.genai import types
from google.genai.errors import APIError

# Ensure root directory is in sys.path
ROOT_DIR = Path(__file__).resolve().parent
sys.path.append(str(ROOT_DIR))

from agents.notion_agent import ensure_env_loaded
from auth import decode_access_token
from agents.teaching_controller import TeachingController, TurnEvaluation
from db.database import (
    get_user_by_id,
    get_user_roadmap,
    get_user_bank_items,
    get_user_due_mastery_items,
    get_unit,
    get_user_completed_objective_ids,
    get_user_recent_live_evaluations,
    save_live_session,
    save_live_session_turn_evaluations,
    update_live_vocab_mastery_from_evaluation,
    update_live_session_summary,
    get_user_recent_live_session_summaries,
    init_database,
)

ensure_env_loaded()
init_database()

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] [%(levelname)s] [LiveSensei] %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("LiveSensei")

# Port for Live Sensei WebSocket server
WS_PORT = int(os.environ.get("LIVE_WS_PORT", 8001))

# Model Waterfall Priority List (Best -> Good)
# Exact models verified via client.models.list() on v1alpha
LIVE_MODEL_WATERFALL = [
    "gemini-3.8-live",
    "gemini-3.1-flash-live-preview",        # mapped alias for gemini-3-flash-live
    "gemini-2.5-flash-native-audio-latest", # mapped alias for gemini-2.5-flash-native-audio-dialog
]

MODEL_DISPLAY_NAMES = {
    "gemini-3.8-live": "gemini-3.8-live",
    "gemini-3.1-flash-live-preview": "gemini-3-flash-live",
    "gemini-2.5-flash-native-audio-latest": "gemini-2.5-flash-native-audio-dialog",
}

JLPT_N5_SCENARIOS = [
    {
        "title": "Ordering at a Café (カフェでの注文（ちゅうもん）)",
        "context": "The student is at a Japanese café ordering drinks and food.",
        "items": [
            {"japanese": "すみません、アイスコーヒーを一つ (ひとつ) ください。", "romaji": "Sumimasen, aisu koohii o hitotsu kudasai.", "english": "Excuse me, one iced coffee please.", "tip": "Use 〜を一つ (o hitotsu) for ordering one item."},
            {"japanese": "テイクアウトでお願 (ねが) いします。", "romaji": "Teikuauto de onegaishimasu.", "english": "Takeout please / To go, please.", "tip": "Use 店内で (tennai de) if dining in."},
            {"japanese": "いくらですか。", "romaji": "Ikura desu ka.", "english": "How much is it?", "tip": "Standard price question in Japanese."},
            {"japanese": "カードで払 (はら) えますか。", "romaji": "Kaado de haraemasu ka.", "english": "Can I pay with a card?", "tip": "〜で払えますか = Can I pay with ~?"},
            {"japanese": "ごちそうさまでした！", "romaji": "Gochisousama deshita!", "english": "Thank you for the meal / food!", "tip": "Polite phrase said when finishing eating or leaving a café."},
        ]
    },
    {
        "title": "Train Station & Directions (駅 (えき) と道案内 (みちあんない))",
        "context": "The student is navigating a Tokyo train station or asking for street directions.",
        "items": [
            {"japanese": "東京駅 (とうきょうえき) はどこですか。", "romaji": "Toukyou eki wa doko desu ka.", "english": "Where is Tokyo Station?", "tip": "〜はどこですか = Where is ~?"},
            {"japanese": "この電車 (でんしゃ) は新宿 (しんじゅく) に行 (い) きますか。", "romaji": "Kono densha wa Shinjuku ni ikimasu ka.", "english": "Does this train go to Shinjuku?", "tip": "〜に行きますか = Does it go to ~?"},
            {"japanese": "何番線 (なんばんせん) ですか。", "romaji": "Nanban-sen desu ka.", "english": "Which track / platform number is it?", "tip": "番線 (bansen) = platform track number."},
            {"japanese": "まっすぐ行 (い) って、右 (みぎ) に曲 (ま) がってください。", "romaji": "Massugu itte, migi ni magatte kudasai.", "english": "Go straight and turn right.", "tip": "まっすぐ = straight, 右 = right, 左 = left."},
            {"japanese": "歩 (ある) いて五分 (ごふん) くらいです。", "romaji": "Aruite gofun kurai desu.", "english": "It is about a 5-minute walk.", "tip": "歩いて (aruite) = by walking, くらい = about."},
        ]
    },
    {
        "title": "Convenience Store & Shopping (コンビニとお買 (か) い物 (もの))",
        "context": "The student is buying items at a convenience store or market.",
        "items": [
            {"japanese": "袋 (ふくろ) はいりません。", "romaji": "Fukuro wa irimasen.", "english": "I do not need a plastic bag.", "tip": "袋 (fukuro) = bag. いりません = don't need."},
            {"japanese": "温 (あたた) めますか。", "romaji": "Atatamemasu ka.", "english": "Would you like this heated up / microwaved?", "tip": "Common cashier question for bento: reply 'はい、お願いします' (Yes please)."},
            {"japanese": "お箸 (おはし) を一つ (ひとつ) つけてください。", "romaji": "Ohashi o hitotsu tsukete kudasai.", "english": "Please include one pair of chopsticks.", "tip": "お箸 (ohashi) = chopsticks."},
            {"japanese": "レシートは大丈夫 (だいじょうぶ) です。", "romaji": "Reshiito wa daijoubu desu.", "english": "No receipt needed, thanks.", "tip": "大丈夫です = It's okay / no thanks."},
            {"japanese": "おすすめは何 (なん) ですか。", "romaji": "Osusume wa nan desu ka.", "english": "What do you recommend?", "tip": "おすすめ (osusume) = recommendation."},
        ]
    },
    {
        "title": "Daily Routine & Weekend Plans (日常会話 (にちじょうかいわ) とお誘 (さそ) い)",
        "context": "Chatting about weekend plans, invitations, and meeting friends.",
        "items": [
            {"japanese": "今週末 (こんしゅうまつ)、何 (なに) をしますか。", "romaji": "Konshuumatsu, nani o shimasu ka.", "english": "What are you doing this weekend?", "tip": "今週末 (konshuumatsu) = this weekend."},
            {"japanese": "いっしょにお昼 (ひる) ご飯 (はん) を食 (た) べませんか。", "romaji": "Issho ni ohirugohan o tabemasen ka.", "english": "Would you like to have lunch together?", "tip": "〜ませんか is a polite invitation ('Won't you ~?')."},
            {"japanese": "いいですね！行 (い) きましょう。", "romaji": "Ii desu ne! Ikimashou.", "english": "Sounds great! Let's go.", "tip": "〜ましょう expresses enthusiastic agreement."},
            {"japanese": "何時 (なんじ) に会 (あ) いましょうか。", "romaji": "Nanji ni aimashou ka.", "english": "What time shall we meet?", "tip": "何時 (nanji) = what time."},
            {"japanese": "楽 (たの) しみにしています！", "romaji": "Tanoshimi ni shite imasu!", "english": "I am really looking forward to it!", "tip": "Classic polite closing when planning an outing."},
        ]
    },
    {
        "title": "Asking for Help & Clarification (困 (こま) った時 (とき) の日本語 (にほんご))",
        "context": "Essential survival phrases when in Japan needing clarification or help.",
        "items": [
            {"japanese": "日本語 (にほんご) がまだ上手 (じょうず) ではありません。", "romaji": "Nihongo ga mada jouzu dewa arimasen.", "english": "My Japanese is not very good yet.", "tip": "Modest and practical way to set expectations."},
            {"japanese": "もう一度 (いちど) ゆっくり言 (い) ってください。", "romaji": "Mou ichido yukkuri itte kudasai.", "english": "Please say it once more slowly.", "tip": "もう一度 (mou ichido) = once more, ゆっくり (yukkuri) = slowly."},
            {"japanese": "これは日本語 (にほんご) で何 (なん) と言 (い) いますか。", "romaji": "Kore wa nihongo de nan to iimasu ka.", "english": "How do you say this in Japanese?", "tip": "Essential phrase for asking Japanese equivalents."},
            {"japanese": "書 (か) いてもらえますか。", "romaji": "Kaite moraemasu ka.", "english": "Could you write it down for me?", "tip": "Helpful when unfamiliar with kanji or fast speech."},
            {"japanese": "助 (たす) かりました。ありがとうございます！", "romaji": "Tasukarimashita. Arigatou gozaimasu!", "english": "That was a lifesaver. Thank you so much!", "tip": "助かりました = 'You really helped me out / That saved me.'"},
        ]
    }
]

class SessionState:
    """Maintains per-connection conversation history, whiteboard cards, and dynamic curriculum."""
    def __init__(
        self,
        user: Dict[str, Any],
        base_prompt: str,
        initial_items: Optional[List[str]] = None,
        unit_number: int = 0,
        unit_focus: str = "",
        learning_objectives: Optional[List[Dict[str, Any]]] = None,
        completed_objective_ids: Optional[List[str]] = None,
    ):
        self.user = user
        self.base_prompt = base_prompt
        self.session_history: List[Dict[str, str]] = []  # last 15 turns: [{"role": "user"|"sensei", "text": str}]
        self.whiteboard_cards: List[Dict[str, str]] = [] # [{"japanese": ..., "romaji": ..., "english": ..., "tip": ...}]
        self.pending_whiteboard_cards: List[Dict[str, str]] = []
        self.covered_items: set = set(initial_items or [])
        self.scenario_idx: int = 0
        self.current_model_idx: int = 0
        self.session_active: bool = True
        self.user_turns: int = 0
        self.learner_level = "beginner / early N5"
        self.learner_evidence = "No learner response assessed yet."
        self.session_id = str(uuid.uuid4())
        self.unit_number = int(unit_number or 0)
        self.unit_focus = unit_focus
        self.learning_objectives = list(learning_objectives or [])
        self.teaching_controller = TeachingController(
            self.learning_objectives,
            completed_objective_ids=completed_objective_ids,
        )
        self.teaching_controller.start()
        self.unpaired_user_turns: List[Dict[str, str]] = []
        self.unpaired_evaluations: List[Dict[str, Any]] = []
        self.evaluation_records: List[Dict[str, Any]] = []
        self.pending_retries: Dict[str, Dict[str, Any]] = {}
        self.lesson_completed = False
        self.lesson_completion_pending = False
        self.audio_turn_in_progress = False

    def update_lesson_context(
        self,
        unit_number: int,
        unit_focus: str,
        learning_objectives: List[Dict[str, Any]],
        completed_objective_ids: List[str],
    ) -> None:
        self.unit_number = int(unit_number)
        self.unit_focus = unit_focus
        self.learning_objectives = list(learning_objectives or [])
        self.teaching_controller = TeachingController(
            self.learning_objectives,
            completed_objective_ids=completed_objective_ids,
        )
        self.teaching_controller.start()

    def finalize_user_turn(self, text: str) -> Optional[Dict[str, str]]:
        clean_text = text.strip()
        if not clean_text:
            return None
        self.add_transcript("user", clean_text)
        turn = {"turn_id": str(uuid.uuid4()), "text": clean_text}
        self.unpaired_user_turns.append(turn)
        return turn

    def queue_turn_evaluation(self, evaluation: Dict[str, Any]) -> List[Dict[str, Any]]:
        if not self.unpaired_user_turns and self.unpaired_evaluations:
            raise ValueError("An evaluation is already queued for the in-progress learner turn.")
        self.unpaired_evaluations.append(evaluation)
        return self.pair_turn_evaluations()

    def pair_turn_evaluations(self) -> List[Dict[str, Any]]:
        paired = []
        while self.unpaired_user_turns and self.unpaired_evaluations:
            turn = self.unpaired_user_turns.pop(0)
            raw_evaluation = self.unpaired_evaluations.pop(0)
            validated_evaluation = TurnEvaluation.model_validate(raw_evaluation)
            active_objective = self.teaching_controller.snapshot().get("current_objective") or {}
            result = self.teaching_controller.record_evaluation(
                turn_id=turn["turn_id"],
                evaluation=validated_evaluation,
            )
            if result.get("duplicate"):
                continue
            snapshot = result["snapshot"]
            state = snapshot["state"]
            if result["objective_completed"]:
                retry_outcome = "objective_completed"
            elif state == "RETRY":
                retry_outcome = "retry_requested"
            else:
                retry_outcome = "deferred"
            record = {
                **result,
                "objective_title": active_objective.get("title", result["objective_id"]),
                "unit_number": self.unit_number,
                "learner_expression": turn["text"],
                "retry_outcome": retry_outcome,
                "objective_completed": result["objective_completed"],
            }
            if validated_evaluation.verdict == "correct":
                previous_retry = self.pending_retries.pop(result["objective_id"], None)
                if previous_retry:
                    previous_retry["retry_outcome"] = "retry_succeeded"
                    previous_retry["correction_successful"] = True
            if retry_outcome == "retry_requested":
                record["correction_successful"] = False
                self.pending_retries[result["objective_id"]] = record
            self.evaluation_records.append(record)
            paired.append(record)
        return paired

    def teaching_snapshot(self) -> Dict[str, Any]:
        return self.teaching_controller.snapshot()

    def add_transcript(self, role: str, text: str):
        t = text.strip()
        if not t:
            return
        if role == "user":
            self.user_turns += 1
            japanese_chars = sum(
                1 for char in t
                if "\u3040" <= char <= "\u30ff" or "\u3400" <= char <= "\u9fff"
            )
            word_count = len(t.split())
            if japanese_chars == 0:
                self.learner_level = "beginner / early N5; currently more comfortable in English or Marathi"
                self.learner_evidence = "Recent reply used no Japanese script; use English/Marathi scaffolding and one short Japanese phrase."
            elif japanese_chars < 10 or word_count <= 3:
                self.learner_level = "beginner / early N5; currently using short Japanese"
                self.learner_evidence = "Recent reply was a short Japanese attempt; affirm what worked and model one natural short phrase."
            elif japanese_chars >= 25:
                self.learner_level = "developing Japanese; assess grammar and politeness from each response"
                self.learner_evidence = "Recent reply included a longer Japanese phrase; respond naturally and gently correct only useful points."
            else:
                self.learner_level = "beginner to developing; use the learner's actual response to calibrate"
                self.learner_evidence = "Recent reply included some Japanese; keep scaffolding light and adapt to the next response."
        if self.session_history and self.session_history[-1]["role"] == role:
            self.session_history[-1]["text"] += " " + t
        else:
            self.session_history.append({"role": role, "text": t})
        if len(self.session_history) > 15:
            self.session_history = self.session_history[-15:]

    def queue_whiteboard_card(self, card: Dict[str, str]) -> bool:
        jp = (card.get("japanese") or "").strip()
        if not jp:
            return False
        for c in self.whiteboard_cards + self.pending_whiteboard_cards:
            if c.get("japanese", "").strip() == jp:
                return False
        self.pending_whiteboard_cards.append(card)
        return True

    def publish_spoken_whiteboard_cards(self, spoken_text: str) -> List[Dict[str, str]]:
        def normalize(text: str) -> str:
            text = re.sub(r"[\(（][^()（）]*[\)）]", "", text)
            return "".join(char for char in text if char.isalnum() or "\u3040" <= char <= "\u30ff" or "\u3400" <= char <= "\u9fff")

        spoken = normalize(spoken_text)
        if not spoken:
            return []

        published = []
        for card in self.pending_whiteboard_cards[:]:
            phrase = normalize(card.get("japanese", ""))
            kana_phrase = normalize(card.get("kana_only", ""))
            if any(candidate and candidate in spoken for candidate in (phrase, kana_phrase)):
                self.pending_whiteboard_cards.remove(card)
                self.whiteboard_cards.append(card)
                published.append(card)
        return published

    def get_next_batch(self) -> Dict[str, Any]:
        """Fetches the next 5 unseen items from mastery_items or overflows to JLPT N5 survival scenarios."""
        user_id = self.user.get("id")
        bank_items = get_user_bank_items(user_id) if user_id else []
        generic_greetings = {"こんにちは", "おはよう", "ありがとう", "こんばんは", "さようなら", "じゃあね", "バイバイ"}

        unseen = [
            i for i in bank_items
            if (i.get("item_type") or "").upper() != "KANA"
            and i.get("japanese", "").strip() not in self.covered_items
            and i.get("japanese", "").strip() not in generic_greetings
        ]

        if len(unseen) >= 3:
            picked = unseen[:5]
            for it in picked:
                self.covered_items.add(it.get("japanese", "").strip())
            return {
                "source": "curriculum_syllabus",
                "unit": picked[0].get("unit_title", "Current Syllabus"),
                "instruction": (
                    "Optional conversation material, not a required quiz sequence. Use one item only when it fits the student's current topic. "
                    "Say and briefly explain a phrase before adding that exact phrase to the whiteboard. "
                    "Keep Japanese short and add a brief English or Marathi gloss when useful; do not demand a reply."
                ),
                "items": [
                    {
                        "japanese": it.get("japanese"),
                        "romaji": it.get("romaji"),
                        "english": it.get("english"),
                        "tip": it.get("pronunciation_tip") or it.get("marathi") or "",
                    }
                    for it in picked
                ]
            }

        # Overflow to curated JLPT N5 Survival Scenarios
        scenario = JLPT_N5_SCENARIOS[self.scenario_idx % len(JLPT_N5_SCENARIOS)]
        self.scenario_idx += 1
        for it in scenario["items"]:
            self.covered_items.add(it["japanese"].strip())

        return {
            "source": "jlpt_n5_survival_scenario",
            "scenario_title": scenario["title"],
            "context": scenario["context"],
            "instruction": (
                f"Optional conversation setting: '{scenario['title']}' ({scenario.get('context', 'everyday situation')}). "
                "Follow the learner's lead; use one short phrase only when it fits. Say and explain the phrase before putting it on the whiteboard."
            ),
            "items": scenario["items"]
        }

    def build_system_instruction(self) -> str:
        """Appends CONVERSATION SO FAR block on failover reconnects."""
        turns_lines = []
        for turn in self.session_history[-10:]:
            turns_lines.append(f"- {turn['role'].capitalize()}: {turn['text']}")
        turns_str = "\n".join(turns_lines) if turns_lines else "None yet"

        cards_lines = []
        for c in self.whiteboard_cards[-8:]:
            cards_lines.append(f"- {c.get('japanese')} ({c.get('romaji')}: {c.get('english')})")
        cards_str = "\n".join(cards_lines) if cards_lines else "None yet"

        teaching = self.teaching_snapshot()
        objective = teaching.get("current_objective") or {}
        objective_context = (
            f"Current objective: {objective.get('title')} — {objective.get('description')}\n"
            f"Target vocabulary: {', '.join(objective.get('target_vocabulary') or [])}\n"
            f"Target grammar: {', '.join(objective.get('target_grammar') or [])}\n"
            f"Expected ability: {objective.get('expected_learner_ability')}"
            if objective else "No structured objective is available for this legacy unit; continue conversational practice without claiming objective progress."
        )
        state_block = f"""
CURRENT TEACHING CONTROLLER STATE:
- Unit: {self.unit_focus or 'Conversational practice'} (unit {self.unit_number or 'not set'})
- State: {teaching['state']}
- Objective progress: {teaching['completed_count']} / {teaching['total_count']}
- {objective_context}
Only the backend controller can mark an objective or lesson complete. Session end, goodbye, or a fluent-sounding reply is not completion.
"""
        if not self.session_history and not self.whiteboard_cards:
            return f"{self.base_prompt.strip()}\n\n{state_block.strip()}"

        handoff_block = f"""
============================================================
--- CONVERSATION SO FAR (SESSION RESTORATION CONTEXT) ---
Recent conversation dialogue with student:
{turns_str}

Current learner estimate from their actual replies: {self.learner_level}
Evidence: {self.learner_evidence}

Whiteboard cards already presented on screen:
{cards_str}

{state_block.strip()}

CRITICAL HANDOFF INSTRUCTION:
You are continuing this ongoing lesson after a seamless technical model switch.
Do NOT re-introduce yourself, do NOT greet the student anew (e.g., do not say "Hello, I am Sensei"), and do NOT restart the lesson from the beginning.
Continue the conversation naturally, warmly, and directly from the last turn above.
============================================================
"""
        return f"{self.base_prompt.strip()}\n\n{handoff_block.strip()}"


FALLBACK_TEXT_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
    "gemini-1.5-flash",
]


async def generate_session_recap_async(
    session_id: int,
    transcript: List[Dict[str, str]],
    whiteboard_cards: List[Dict[str, str]],
    evaluations: List[Dict[str, Any]],
    learning_objectives: List[Dict[str, Any]],
    completed_objective_ids: List[str],
    lesson_completed: bool,
    user_name: str,
    unit_focus: str,
    api_key: str,
):
    """Generates structured AI recap via fast text models and updates live_sessions."""
    try:
        dialogue_lines = []
        for t in transcript:
            role_label = "Student" if t.get("role") == "user" else "Nihongo Sensei"
            dialogue_lines.append(f"{role_label}: {t.get('text', '')}")
        dialogue_str = "\n".join(dialogue_lines)

        cards_str = ", ".join([f"{c.get('japanese')} ({c.get('romaji')}: {c.get('english')})" for c in whiteboard_cards]) if whiteboard_cards else "None"
        evaluations_str = json.dumps(evaluations, ensure_ascii=False)

        prompt = f"""You are analyzing a 1-on-1 spoken Japanese lesson between Nihongo Sensei and student {user_name}.
Unit Focus: {unit_focus}
Lesson completed by controller: {lesson_completed}

Whiteboard Cards displayed:
{cards_str}

Validated turn evaluations:
{evaluations_str}

Unit objectives:
{json.dumps(learning_objectives, ensure_ascii=False)}
Completed objective IDs:
{json.dumps(completed_objective_ids, ensure_ascii=False)}

Conversation Transcript:
{dialogue_str}

Generate a concise, evidence-based JSON recap. Distinguish objective completion from a session that simply ended.
CRITICAL INSTRUCTION: Explicitly IGNORE any off-topic ambient noise, accidental chatter, or non-Japanese noise. Focus strictly on the Japanese language teaching and student practice.
Do not claim pronunciation was accurate based on transcription. Mention pronunciation only as not formally assessed unless the validated evaluations contain reliable audio evidence.

Return a JSON object with this exact schema:
{{
  "topics_covered": ["string: 2 to 4 concise topic bullets (e.g., 'Self-introductions & greetings', 'Pronunciation of wa particle')"],
  "new_phrases": ["string: 2 to 6 key Japanese phrases practiced with English meaning, e.g., 'はじめまして (Nice to meet you)']"],
  "concepts_learned": ["string"],
  "vocabulary_introduced": ["string"],
  "grammar_practiced": ["string"],
  "mistakes_identified": ["string"],
  "mistakes_corrected": ["string"],
  "concepts_for_revision": ["string"],
  "objectives_achieved": ["string"],
  "recommended_revision_exercises": ["string"],
  "pronunciation_notes": "string: constructive note without unsupported accuracy claims",
  "next_focus": "string: one actionable recommendation",
  "lesson_completed": {json.dumps(lesson_completed)}
}}
"""
        client = genai.Client(api_key=api_key)
        response_text = None

        for model_name in FALLBACK_TEXT_MODELS:
            try:
                logger.info("Generating AI recap for session %d using %s...", session_id, model_name)
                loop = asyncio.get_event_loop()
                response = await loop.run_in_executor(
                    None,
                    lambda m=model_name: client.models.generate_content(
                        model=m,
                        contents=prompt,
                        config=types.GenerateContentConfig(
                            response_mime_type="application/json"
                        )
                    )
                )
                if response and response.text:
                    response_text = response.text.strip()
                    logger.info("Successfully generated AI recap with %s for session %d", model_name, session_id)
                    break
            except Exception as model_err:
                logger.warning("Recap model %s failed for session %d: %s", model_name, session_id, model_err)

        if not response_text:
            logger.error("All fallback models failed to generate recap for session %d", session_id)
            return

        summary_data = json.loads(response_text)
        objective_titles = {
            objective.get("objective_id"): objective.get("title", objective.get("objective_id"))
            for objective in learning_objectives
        }
        achieved_objectives = list(dict.fromkeys(
            record.get("objective_title") or objective_titles.get(record.get("objective_id"), record.get("objective_id"))
            for record in evaluations
            if record.get("objective_completed")
        ))
        identified_mistakes = [
            f"{record.get('learner_expression', '')}"
            + (f" → {record.get('evaluation', {}).get('corrected_expression')}" if record.get("evaluation", {}).get("corrected_expression") else "")
            + (f" ({record.get('evaluation', {}).get('explanation')})" if record.get("evaluation", {}).get("explanation") else "")
            for record in evaluations
            if record.get("evaluation", {}).get("verdict") != "correct"
        ]
        corrected_mistakes = [
            f"{record.get('learner_expression', '')} → {record.get('evaluation', {}).get('corrected_expression')}"
            for record in evaluations
            if record.get("correction_successful") and record.get("evaluation", {}).get("corrected_expression")
        ]
        revision_objectives = [
            objective.get("title", objective.get("objective_id"))
            for objective in learning_objectives
            if objective.get("objective_id") not in set(completed_objective_ids)
        ]
        clean_summary = {
            "topics_covered": summary_data.get("topics_covered", [unit_focus]),
            "new_phrases": summary_data.get("new_phrases", []),
            "concepts_learned": summary_data.get("concepts_learned", []),
            "vocabulary_introduced": summary_data.get("vocabulary_introduced", []),
            "grammar_practiced": summary_data.get("grammar_practiced", []),
            "mistakes_identified": identified_mistakes,
            "mistakes_corrected": corrected_mistakes,
            "concepts_for_revision": revision_objectives,
            "objectives_achieved": achieved_objectives,
            "recommended_revision_exercises": summary_data.get("recommended_revision_exercises", []),
            "pronunciation_notes": summary_data.get("pronunciation_notes", "Pronunciation was not formally scored in this session."),
            "next_focus": summary_data.get("next_focus", "Review the expressions practiced in this session."),
            "lesson_completed": bool(lesson_completed),
        }
        update_live_session_summary(session_id, json.dumps(clean_summary, ensure_ascii=False))
        logger.info("✅ Live session %d AI recap saved successfully!", session_id)
    except Exception as ex:
        logger.error("Error in generate_session_recap_async for session %d: %s", session_id, ex)
        traceback.print_exc()


def build_ordered_lesson_plan(user_id: int) -> tuple[str, str, list[str], int]:
    """
    Builds an internal, private 8-item Lesson Queue for the session:
    Items 1–2: Quick review of 2 items from previous sessions/units or due items.
    Items 3–6: 4 distinct items from the user's current/latest synced unit.
    Items 7–8: 2 short 2-turn conversational roleplays using those words.
    Returns (lesson_queue_str, target_unit_title, initial_items).
    """
    roadmap = get_user_roadmap(user_id)
    unlocked = [u for u in roadmap if not u.get("is_locked", False)]
    if not unlocked:
        unlocked = [{"unit_number": 1, "title": "Unit 01: Foundations & Essential Japanese"}]
    target_unit = unlocked[-1]
    target_unit_num = target_unit.get("unit_number", 1)
    target_unit_title = target_unit.get("title", f"Unit {target_unit_num}")

    bank_items = get_user_bank_items(user_id)
    due_items = get_user_due_mastery_items(user_id)

    curr_unit_items = [
        i for i in bank_items
        if i.get("unit_number") == target_unit_num and (i.get("item_type") or "").upper() != "KANA"
    ]
    earlier_unit_items = [
        i for i in bank_items
        if i.get("unit_number", 999) < target_unit_num and (i.get("item_type") or "").upper() != "KANA"
    ]

    # Review items
    review_pool = [d for d in due_items if (d.get("item_type") or "").upper() != "KANA"]
    if not review_pool:
        review_pool = earlier_unit_items if earlier_unit_items else curr_unit_items[:2]

    rev_1 = review_pool[0] if len(review_pool) > 0 else {"japanese": "おはようございます", "romaji": "Ohayou gozaimasu", "english": "Good morning"}
    rev_2 = review_pool[1] if len(review_pool) > 1 else {"japanese": "ありがとうございます", "romaji": "Arigatou gozaimasu", "english": "Thank you"}

    # 4 distinct items from current unit
    generic_greetings = {"こんにちは", "おはよう", "ありがとう", "こんばんは", "さようなら", "じゃあね", "バイバイ"}
    substantive_items = [
        i for i in curr_unit_items
        if i.get("japanese", "").strip() not in generic_greetings and i.get("id") not in [rev_1.get("id"), rev_2.get("id")]
    ]
    if len(substantive_items) < 4:
        substantive_items = curr_unit_items

    new_items = substantive_items[:4]
    while len(new_items) < 4:
        new_items.append({"japanese": "はじめまして", "romaji": "Hajimemashite", "english": "Nice to meet you", "marathi": "भेटून आनंद झाला"})

    initial_items = [
        rev_1.get("japanese", "").strip(),
        rev_2.get("japanese", "").strip(),
    ] + [it.get("japanese", "").strip() for it in new_items]
    initial_items = [i for i in initial_items if i]

    queue_lines = [
        f"- Familiar review option: '{rev_1.get('japanese')}' ({rev_1.get('romaji')} = {rev_1.get('english')}). Use only if it naturally fits.",
        f"- Familiar review option: '{rev_2.get('japanese')}' ({rev_2.get('romaji')} = {rev_2.get('english')}). Use only if it naturally fits.",
        "- Optional setting: a familiar everyday situation. Do not start a quiz or require roleplay.",
        *[
            f"- Optional syllabus phrase: '{item.get('japanese')}' ({item.get('romaji')} = {item.get('english')}). "
            "Use only when relevant, and add to the whiteboard after speaking it."
            for item in new_items
        ],
    ]
    return "\n".join(queue_lines), target_unit_title, initial_items, target_unit_num


def build_user_curriculum_prompt(user_id: int) -> tuple[str, str, list[str], int, list[Dict[str, Any]], list[str]]:
    """Pulls user unlocked units, learned kana, vocab, past session memory, and lesson queue."""
    user = get_user_by_id(user_id)
    name = user.get("name", "Student") if user else "Student"

    roadmap = get_user_roadmap(user_id)
    completed_units = [u for u in roadmap if u.get("is_completed", False)]
    unlocked_units = [u for u in roadmap if not u.get("is_locked", False)]

    bank_items = get_user_bank_items(user_id)
    kana_items = [i for i in bank_items if (i.get("item_type") or "").upper() == "KANA"]
    kana_chars = [k.get("japanese", "").strip() for k in kana_items]
    learned_kana_sample = ", ".join(kana_chars[:25]) if kana_chars else "あ, い, う, え, お, か, き, く, け, こ"

    unlocked_titles = [f"Unit {u['unit_number']}: {u['title']}" for u in unlocked_units]
    unlocked_units_str = ", ".join(unlocked_titles) if unlocked_titles else "Unit 01"

    # 1. Lesson Queue
    lesson_queue_str, target_unit_title, initial_items, target_unit_num = build_ordered_lesson_plan(user_id)
    unit_record = get_unit(target_unit_num)
    unit_data = (unit_record or {}).get("lesson_data", {})
    learning_objectives = unit_data.get("learning_objectives") or []
    completed_objective_ids = get_user_completed_objective_ids(user_id, target_unit_num)
    recent_evaluations = get_user_recent_live_evaluations(user_id, limit=8)
    objective_lines = [
        f"- {objective.get('objective_id')}: {objective.get('title')} — {objective.get('description')}; "
        f"vocabulary: {', '.join(objective.get('target_vocabulary') or [])}; "
        f"grammar: {', '.join(objective.get('target_grammar') or [])}; "
        f"completion criteria: {'; '.join(objective.get('completion_criteria') or [])}"
        for objective in learning_objectives
    ]
    objective_context = "\n".join(objective_lines) if objective_lines else "No structured objectives exist for this unit; use a conversational approach and do not claim objective completion."
    teaching_decisions_prompt = (
        "STRUCTURED TEACHING DECISIONS:\n"
        "- The backend supplies one active objective at a time. Teach toward it naturally; do not dump the objective list or force a quiz.\n"
        "- After a completed learner answer that meaningfully attempts the active objective, call submit_turn_evaluation exactly once with the learner's verdict, one useful mistake category if needed, a reusable correction, and a concise explanation.\n"
        "- Use mistake_category \"none\" when no correction is needed.\n"
        "- Accept semantically and grammatically valid alternative expressions; do not require one exact memorized answer.\n"
        "- Do not evaluate transcript deltas, ambient sound, or a turn that has not completed. Do not invent a mistake or claim pronunciation accuracy from transcription alone.\n"
        "- Set objective_completed only when the learner has independently met the observable completion criteria. A corrected retry may count if they demonstrate the concept.\n"
        "- Correct the most useful issue only, avoid endless retries, and let the learner move forward after at most two retries.\n"
        "- If all objectives are achieved, give a short lesson review. Call complete_lesson only after that review; a goodbye or session end is not lesson completion."
        if learning_objectives else
        "This legacy unit has no structured learning objectives. Continue conversational teaching; do not call objective evaluation or lesson completion tools."
    )
    mistake_lines = [
        f"- {item.get('mistake_category') or item.get('verdict')}: "
        f"{item.get('learner_expression') or '(no expression)'}"
        + (f" → {item.get('corrected_expression')}" if item.get("corrected_expression") else "")
        + (f" ({item.get('explanation')})" if item.get("explanation") else "")
        for item in recent_evaluations
        if item.get("verdict") != "correct"
    ]
    learner_mistake_context = "\n".join(mistake_lines) if mistake_lines else "No recent structured mistakes are recorded."

    # 2. Cross-Session Memory
    recent_summaries = get_user_recent_live_session_summaries(user_id, limit=3)
    if recent_summaries:
        mem_lines = []
        for s in recent_summaries:
            summ = s.get("summary") or {}
            topics = ", ".join(summ.get("topics_covered", [])) or "Conversation practice"
            phrases = ", ".join(summ.get("new_phrases", [])) or "Key phrases"
            notes = summ.get("pronunciation_notes", "")
            next_f = summ.get("next_focus", "")
            mem_lines.append(f"- Session on {s.get('created_at', '')} (Unit: {s.get('unit_focus', '')}):\n  * Topics: {topics}\n  * Phrases Practiced: {phrases}\n  * Sensei Notes: {notes}\n  * Recommended Next Focus: {next_f}")
        memory_str = "\n".join(mem_lines)
        memory_block = f"""
PREVIOUS LIVE SESSIONS MEMORY:
{memory_str}

CRITICAL MEMORY DIRECTIVE:
The student already completed the sessions listed above. DO NOT re-introduce yourself from scratch and DO NOT re-teach items already mastered unless briefly warming up with the initial review items!
"""
    else:
        memory_block = """
PREVIOUS LIVE SESSIONS MEMORY:
This is the student's first live session. Give a warm, brief beginner-friendly welcome; do not jump into a vocabulary queue.
"""

    prompt = f"""You are Nihongo Sensei (日本語先生), a warm, patient, conversational Japanese tutor for {name}.
You are having a real-time voice conversation. The learner is new to Japanese unless their actual replies demonstrate otherwise.

STUDENT PROGRESS PROFILE:
- Student Name: {name}
- Current Focus Unit: {target_unit_title}
- Completed Units: {len(completed_units)} / {len(roadmap)}
- Unlocked Units: {unlocked_units_str}
- Learned Hiragana ({len(kana_chars)} / 46 learned): {learned_kana_sample}
- Starting pace: beginner / early JLPT N5. Never infer fluency from their unit progress.

{memory_block.strip()}

OPTIONAL PRIVATE SYLLABUS REFERENCE (NOT A CHECKLIST):
{lesson_queue_str}

CURRENT UNIT LEARNING OBJECTIVES (BACKEND-OWNED):
{objective_context}

RECENT LEARNER MISTAKES TO PERSONALIZE GENTLY:
{learner_mistake_context}

{teaching_decisions_prompt}

BEGINNER-FRIENDLY FIRST TURN:
- Start with a brief, warm greeting, one simple Japanese sentence, and its short English meaning. For example: "こんにちは！今日はゆっくり話しましょう。 (Hello! Let's take it slowly today.)"
- If an active objective exists, introduce one short phrase that directly supports it and briefly explain the meaning; do not read the objective list or turn the introduction into a quiz.
- Do not read the syllabus, list vocabulary, introduce a full scenario, or speak a long Japanese sentence on the first turn.
- The learner may answer in English, Marathi, Japanese, a single word, or ask a question. Offer a gentle optional next step without repeatedly asking what they want to learn.

ADAPT TO THE LEARNER'S ACTUAL REPLIES:
- Reassess proficiency from each real voice or typed reply: language used, length, comprehensibility, grammar, and politeness. Do not judge from silence, accent, or one mistake.
- If they use English/Marathi or a single Japanese word, respond mostly in that language, model one short beginner-level Japanese phrase, and give its meaning.
- If they use short or imperfect Japanese, respond to the meaning first, affirm one specific success, then offer at most one gentle correction and a natural reusable phrasing.
- If they consistently use complete Japanese sentences comfortably, gradually reduce translation and increase complexity by one small step. Keep checking comprehension naturally.
- Match speaking speed to their demonstrated comfort; speak slowly and clearly for beginner replies.

CONVERSATIONAL TURNS, NOT A FORCED QUIZ:
- React to what the learner actually said before offering teaching. Keep each spoken turn to 1–3 short sentences.
- Do not end every turn with a question, command, repeat-after-me request, or roleplay demand. A natural comment, useful example, or pause is fine.
- Offer one or two optional ways to respond only when useful, and explicitly make them optional. Let the learner lead, ask for meanings, or take their time.
- Use roleplay only when it fits the learner's interest or chapter focus; never force a fixed sequence or move on as if they answered when they did not.
- Avoid praise-only replies and repeated stock praise. Be specific and calm; never shame, overcorrect, or turn the exchange into a pronunciation test.

LOW-FRICTION FEEDBACK:
- Briefly respond to the content and communicative success of each learner turn. Correct only the most useful issue, if any.
- When useful, explain context or politeness (for example, こんにちは is a daytime greeting; こんばんは is used in the evening) and give a natural phrase they can reuse.
- Notice likely pronunciation traps gently, including Japanese unaspirated sounds versus Marathi aspirated sounds. Do not claim a pronunciation error from text alone.
- If the reply is already understandable and appropriate, continue naturally without inventing a correction.

WHITEBOARD AND LANGUAGE:
- Use Japanese, English, or Marathi only. Give a brief English or Marathi meaning for new Japanese when useful, not a translation wall.
- Prefer kana for beginner examples. When displaying kanji, include its kana reading alongside it.
- Only call push_whiteboard_card for a key Japanese phrase that you have already spoken aloud in the current turn. Never push an unseen syllabus item or a prompt merely to make the learner answer.
- The whiteboard Japanese must match the phrase actually spoken; include its kana reading, simple Hepburn romaji, clear English meaning, and a concise relevant usage/pronunciation note.
- Do not repeat the phrase just because you called the whiteboard tool.
- Use get_next_lesson_batch only if the learner asks to continue exploring or the current topic naturally calls for a related example. The returned items are optional reference, not a required queue.
"""
    return prompt, target_unit_title, initial_items, target_unit_num, learning_objectives, completed_objective_ids


def push_whiteboard_card(japanese: str, romaji: str, english: str, tip: str = "", kana_only: str = "") -> str:
    """Display an already-spoken Japanese phrase with kana reading, romaji, meaning, and a concise note.
    Include kana_only as the kana reading. If japanese contains kanji, also include its reading inline."""
    return f"Card for {japanese} ({romaji}) displayed on whiteboard."


def get_next_lesson_batch() -> str:
    """Call silently in the background when the current batch of items is practiced to receive the next 5 fresh words or a conversational roleplay scenario."""
    return "Next lesson batch requested."

def submit_turn_evaluation(
    verdict: str,
    mistake_category: str,
    corrected_expression: str,
    explanation: str,
    retry_recommended: bool,
    objective_completed: bool,
) -> str:
    """Record an evaluation for the latest completed learner turn against the active objective.
    Never score pronunciation from transcript text alone. The server validates this decision."""
    return "Evaluation queued for backend validation."

def complete_lesson() -> str:
    """Request lesson completion after reviewing all objectives. The backend accepts only if every objective is complete."""
    return "Lesson completion request received for backend validation."


class FastAPIWebSocketAdapter:
    """Adapts a FastAPI/Starlette WebSocket to the websockets.ServerConnection interface."""
    def __init__(self, ws):
        self._ws = ws
        self.remote_address = (ws.client.host, ws.client.port) if ws.client else ("127.0.0.1", 0)
        token = ws.query_params.get("token", "")
        self.request = type("MockReq", (), {
            "path": f"/api/live/session?token={token}" if token else "/api/live/session"
        })()

    async def send(self, data: str):
        await self._ws.send_text(data)

    async def recv(self) -> str:
        data = await self._ws.receive_text()
        return data

    def __aiter__(self):
        return self

    async def __anext__(self) -> str:
        try:
            return await self.recv()
        except Exception:
            raise StopAsyncIteration

    async def close(self, code: int = 1000, reason: str = ""):
        try:
            await self._ws.close(code=code, reason=reason)
        except Exception:
            pass

async def handle_live_session(websocket):
    """Handles an individual browser WebSocket connection with full mid-call waterfall failover."""
    if hasattr(websocket, "receive_text") and not hasattr(websocket, "recv"):
        websocket = FastAPIWebSocketAdapter(websocket)

    logger.info("New incoming WebSocket connection from %s", websocket.remote_address)

    # 1. Authenticate user from query parameter or first message
    query_params = parse_qs(urlparse(websocket.request.path).query)
    token = query_params.get("token", [None])[0]

    user = None
    if token:
        payload = decode_access_token(token)
        if payload and payload.get("sub"):
            try:
                user = get_user_by_id(int(payload["sub"]))
            except Exception:
                pass

    if not user:
        # Wait up to 3 seconds for client to send an auth message
        try:
            auth_msg_raw = await asyncio.wait_for(websocket.recv(), timeout=3.0)
            auth_msg = json.loads(auth_msg_raw)
            if auth_msg.get("type") == "auth" and auth_msg.get("token"):
                payload = decode_access_token(auth_msg["token"])
                if payload and payload.get("sub"):
                    user = get_user_by_id(int(payload["sub"]))
        except Exception:
            pass

    if not user:
        logger.warning("Authentication failed for connection %s", websocket.remote_address)
        await websocket.send(json.dumps({
            "type": "error",
            "message": "Authentication required. Please provide a valid Bearer token."
        }))
        await websocket.close(code=4001, reason="Unauthorized")
        return

    logger.info("Authenticated student: %s (ID: %s, Role: %s)", user["name"], user["id"], user["role"])

    # 2. Initialize Session State with user curriculum scoping
    (
        curriculum_prompt,
        unit_focus,
        initial_items,
        unit_number,
        learning_objectives,
        completed_objective_ids,
    ) = build_user_curriculum_prompt(user["id"])
    state = SessionState(
        user=user,
        base_prompt=curriculum_prompt,
        initial_items=initial_items,
        unit_number=unit_number,
        unit_focus=unit_focus,
        learning_objectives=learning_objectives,
        completed_objective_ids=completed_objective_ids,
    )
    session_start_time = asyncio.get_event_loop().time()

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        await websocket.send(json.dumps({
            "type": "error",
            "message": "GEMINI_API_KEY is not configured on the server."
        }))
        await websocket.close(code=4002, reason="Missing API key")
        return

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(api_version="v1alpha")
    )

    async def send_lesson_state(event_type: str = "lesson_state"):
        await websocket.send(json.dumps({
            "type": event_type,
            "session_id": state.session_id,
            "unit_number": state.unit_number,
            "unit_focus": state.unit_focus,
            "lesson_state": state.teaching_snapshot(),
            "lesson_completed": state.lesson_completed,
        }, ensure_ascii=False))

    async def publish_evaluation(record: Dict[str, Any]):
        evaluation = record["evaluation"]
        asyncio.create_task(sync_live_vocab_mastery(record))
        event = {
            "type": "evaluation",
            "session_id": state.session_id,
            "turn_id": record["turn_id"],
            "objective_id": record["objective_id"],
            "learner_expression": record["learner_expression"],
            "verdict": evaluation["verdict"],
            "mistake_category": evaluation.get("mistake_category"),
            "corrected_expression": evaluation.get("corrected_expression") or "",
            "explanation": evaluation.get("explanation") or "",
            "retry_outcome": record["retry_outcome"],
            "objective_completed": record["objective_completed"],
        }
        await websocket.send(json.dumps(event, ensure_ascii=False))
        if evaluation["verdict"] != "correct":
            await websocket.send(json.dumps({
                **event,
                "type": "correction",
                "retry_recommended": bool(evaluation.get("retry_recommended")),
            }, ensure_ascii=False))
        if record["objective_completed"]:
            await websocket.send(json.dumps({
                "type": "objective_progress",
                "session_id": state.session_id,
                "objective_id": record["objective_id"],
                "lesson_state": record["snapshot"],
            }, ensure_ascii=False))
        await send_lesson_state()

    async def sync_live_vocab_mastery(record: Dict[str, Any]):
        evaluation = record["evaluation"]
        try:
            updated_count = await asyncio.to_thread(
                update_live_vocab_mastery_from_evaluation,
                user["id"],
                record["unit_number"],
                record["learner_expression"],
                evaluation["verdict"],
                evaluation.get("mistake_category"),
            )
            if updated_count:
                logger.info(
                    "Updated SM-2 for %d exact vocabulary match(es) in unit %d",
                    updated_count,
                    record["unit_number"],
                )
        except Exception:
            logger.exception("Failed to sync exact live vocabulary evaluation to SM-2.")
            if state.session_active:
                try:
                    await websocket.send(json.dumps({
                        "type": "progress_sync_error",
                        "session_id": state.session_id,
                        "message": "Live feedback was saved, but vocabulary review progress could not be synced.",
                    }))
                except Exception as notify_err:
                    logger.warning("Could not notify the client about SM-2 sync failure: %s", notify_err)

    async def publish_ready_evaluations(records: List[Dict[str, Any]]):
        for record in records:
            await publish_evaluation(record)

    # 3. Model Waterfall Connection Loop (Seamless Mid-Call Handoff)
    try:
        while state.session_active and state.current_model_idx < len(LIVE_MODEL_WATERFALL):
            active_model = LIVE_MODEL_WATERFALL[state.current_model_idx]
            display_model = MODEL_DISPLAY_NAMES.get(active_model, active_model)
            logger.info("Connecting to Gemini Live with model: %s (Index %d/%d)...",
                        active_model, state.current_model_idx + 1, len(LIVE_MODEL_WATERFALL))

            # Notify frontend about current model
            await websocket.send(json.dumps({
                "type": "model_switched" if state.current_model_idx > 0 else "session_ready",
                "model": display_model,
                "raw_model": active_model,
                "user": {"name": user["name"], "xp": user.get("xp", 0)},
                "session_id": state.session_id,
                "unit_number": state.unit_number,
                "unit_focus": state.unit_focus,
                "lesson_state": state.teaching_snapshot(),
            }))

            # Configure Live Session with Context Window Compression & Transcriptions
            config = types.LiveConnectConfig(
                response_modalities=["AUDIO"],
                context_window_compression=types.ContextWindowCompressionConfig(
                    sliding_window=types.SlidingWindow()
                ),
                output_audio_transcription=types.AudioTranscriptionConfig(),
                input_audio_transcription=types.AudioTranscriptionConfig(),
                tools=[push_whiteboard_card, get_next_lesson_batch, submit_turn_evaluation, complete_lesson],
                system_instruction=state.build_system_instruction()
            )

            try:
                async with client.aio.live.connect(model=active_model, config=config) as live_session:
                    logger.info("Connected to %s! Starting bidirectional audio relay.", active_model)

                    async def client_to_gemini():
                        """Reads audio chunks and text from browser WebSocket and forwards to Gemini Live."""
                        try:
                            async for raw_msg in websocket:
                                if not state.session_active:
                                    break
                                try:
                                    msg = json.loads(raw_msg)
                                except (json.JSONDecodeError, TypeError):
                                    await websocket.send(json.dumps({
                                        "type": "error",
                                        "message": "Invalid WebSocket event JSON."
                                    }))
                                    continue

                                if not isinstance(msg, dict):
                                    await websocket.send(json.dumps({
                                        "type": "error",
                                        "message": "WebSocket events must be JSON objects."
                                    }))
                                    continue
                                msg_type = msg.get("type")
                                if msg_type == "audio":
                                    # Incoming PCM16 16kHz audio chunk from browser
                                    pcm_b64 = msg.get("data", "")
                                    if not isinstance(pcm_b64, str) or len(pcm_b64) > 131072:
                                        await websocket.send(json.dumps({
                                            "type": "error",
                                            "message": "Audio event data is invalid or too large."
                                        }))
                                        continue
                                    if pcm_b64:
                                        try:
                                            pcm_bytes = base64.b64decode(pcm_b64, validate=True)
                                        except (binascii.Error, ValueError):
                                            await websocket.send(json.dumps({
                                                "type": "error",
                                                "message": "Audio event contains invalid base64 data."
                                            }))
                                            continue
                                        state.audio_turn_in_progress = True
                                        await live_session.send_realtime_input(
                                            audio=types.Blob(data=pcm_bytes, mime_type="audio/pcm;rate=16000")
                                        )
                                elif msg_type == "chapter_context":
                                    try:
                                        selected_unit_number = int(msg.get("unit_number"))
                                    except (TypeError, ValueError):
                                        await websocket.send(json.dumps({
                                            "type": "error",
                                            "message": "Chapter context requires a valid unit number."
                                        }))
                                        continue

                                    selected_unit = await asyncio.to_thread(get_unit, selected_unit_number)
                                    if not selected_unit:
                                        await websocket.send(json.dumps({
                                            "type": "error",
                                            "message": "The selected chapter could not be loaded."
                                        }))
                                        continue
                                    if (
                                        selected_unit_number != state.unit_number
                                        and (state.user_turns or state.audio_turn_in_progress)
                                    ):
                                        await websocket.send(json.dumps({
                                            "type": "error",
                                            "message": "Start a new Live Sensei session to change chapters after practice has begun."
                                        }))
                                        continue
                                    roadmap = await asyncio.to_thread(get_user_roadmap, user["id"])
                                    roadmap_entry = next(
                                        (unit for unit in roadmap if int(unit.get("unit_number", -1)) == selected_unit_number),
                                        None,
                                    )
                                    if not roadmap_entry or roadmap_entry.get("is_locked", False):
                                        await websocket.send(json.dumps({
                                            "type": "error",
                                            "message": "That chapter is not available in your curriculum."
                                        }))
                                        continue

                                    selected_data = selected_unit.get("lesson_data") or {}
                                    unit_title = selected_unit.get("title") or f"Unit {selected_unit_number:02d}"
                                    focus_summary = selected_data.get("focus_summary") or ""
                                    selected_cards = selected_data.get("study_cards") or []
                                    vocabulary = [
                                        f"{card.get('japanese') or card.get('kana_only', '')}"
                                        f" ({card.get('romaji', '')}) = {card.get('english', '')}"
                                        for card in selected_cards[:12]
                                    ]
                                    grammar = [
                                        f"{card.get('japanese') or card.get('kana_only', '')}: {card.get('english', '')}"
                                        for card in selected_cards
                                        if str(card.get("item_type", "")).upper() in {"GRAMMAR", "PHRASE"}
                                    ][:12]
                                    traps = [
                                        str(card.get("pronunciation_tip") or "")
                                        for card in selected_cards
                                        if card.get("pronunciation_tip")
                                    ][:12]
                                    selected_objectives = selected_data.get("learning_objectives") or []
                                    selected_objective_lines = [
                                        f"- {objective.get('objective_id')}: {objective.get('title')} — {objective.get('description')}; "
                                        f"vocabulary: {', '.join(objective.get('target_vocabulary') or [])}; "
                                        f"grammar: {', '.join(objective.get('target_grammar') or [])}; "
                                        f"criteria: {'; '.join(objective.get('completion_criteria') or [])}"
                                        for objective in selected_objectives
                                    ]
                                    selected_completed_ids = await asyncio.to_thread(
                                        get_user_completed_objective_ids,
                                        user["id"],
                                        selected_unit_number,
                                    )
                                    try:
                                        state.update_lesson_context(
                                            selected_unit_number,
                                            unit_title,
                                            selected_objectives,
                                            selected_completed_ids,
                                        )
                                    except ValueError as context_err:
                                        await websocket.send(json.dumps({
                                            "type": "error",
                                            "message": f"Chapter objectives could not be loaded: {context_err}"
                                        }))
                                        continue
                                    context_block = "\n".join([
                                        f"FOCUSED CHAPTER: {unit_title}",
                                        "AUTHORITATIVE OVERRIDE: This chapter and its objective state replace the default unit focus elsewhere in the context.",
                                        f"CHAPTER SUMMARY: {focus_summary}",
                                        "UNIT OBJECTIVES:",
                                        *(selected_objective_lines or ["- No structured objectives are defined for this legacy chapter."]),
                                        "CURRENT OBJECTIVE STATE:",
                                        json.dumps(state.teaching_snapshot(), ensure_ascii=False),
                                        "EXACT VOCABULARY:",
                                        *[f"- {item}" for item in vocabulary],
                                        "GRAMMAR/PATTERN FOCUS:",
                                        *[f"- {item}" for item in grammar],
                                        "MARATHI PHONETIC TRAPS:",
                                        *[f"- {item}" for item in traps],
                                        "This is the learner's chosen chapter focus, not a required quiz. Use only one relevant phrase at a time, "
                                        "pair it with a short English or Marathi gloss, and follow the learner's pace. "
                                        "A short mini-dialogue is optional; do not force answers or end every turn with a question. "
                                        "If objective metadata is present, evaluate only completed learner turns and call the structured evaluation tool once. "
                                        "If no objectives are present, do not claim objective completion or call the evaluation tools.",
                                    ])
                                    state.base_prompt = f"{state.base_prompt.strip()}\n\n{context_block}"
                                    await send_lesson_state()
                                    await live_session.send_client_content(
                                        turns=[types.Content(
                                            role="user",
                                            parts=[types.Part.from_text(
                                                text=(
                                                    f"{context_block}\n\n"
                                                    f"The learner chose to practice {unit_title}. Use this chapter context. "
                                                    "Greet them gently, introduce at most one short relevant phrase with a brief meaning, "
                                                    "then let them choose whether to continue, ask a question, or simply chat."
                                                )
                                            )],
                                        )],
                                        turn_complete=True,
                                    )
                                elif msg_type == "text":
                                    # Fallback typed text message from user
                                    text_value = msg.get("text")
                                    if not isinstance(text_value, str) or len(text_value) > 2000:
                                        await websocket.send(json.dumps({
                                            "type": "error",
                                            "message": "Typed message must be text no longer than 2,000 characters."
                                        }))
                                        continue
                                    text = text_value.strip()
                                    if text:
                                        turn = state.finalize_user_turn(text)
                                        if turn:
                                            await websocket.send(json.dumps({
                                                "type": "turn_completed",
                                                "session_id": state.session_id,
                                                **turn,
                                            }, ensure_ascii=False))
                                            await publish_ready_evaluations(state.pair_turn_evaluations())
                                            await send_lesson_state()
                                        await live_session.send_client_content(
                                            turns=[types.Content(role="user", parts=[types.Part.from_text(text=text)])],
                                            turn_complete=True
                                        )
                                elif msg_type == "interrupt":
                                    # User interrupted Sensei speaking
                                    await live_session.send_realtime_input(
                                        activity_start=types.ActivityStart()
                                    )
                                elif msg_type == "ptt_release":
                                    # User released Push-to-Talk: send 300ms zero-PCM silence & audio_stream_end to trigger immediate VAD turn boundary
                                    print("🎙️ [PTT_RELEASE] User released Push-to-Talk. Cueing Gemini Live turn completion...")
                                    try:
                                        silence_bytes = bytes(int(16000 * 2 * 0.3))  # 300ms of zero-PCM at 16kHz
                                        await live_session.send_realtime_input(
                                            audio=types.Blob(data=silence_bytes, mime_type="audio/pcm;rate=16000")
                                        )
                                        await live_session.send_realtime_input(audio_stream_end=True)
                                    except Exception as ptt_err:
                                        print(f"PTT release signal note: {ptt_err}")
                                elif msg_type == "end_call":
                                    state.session_active = False
                                    break
                                else:
                                    await websocket.send(json.dumps({
                                        "type": "error",
                                        "message": f"Unsupported WebSocket event type: {msg_type!r}."
                                    }))
                        except (websockets.ConnectionClosed, asyncio.CancelledError):
                            state.session_active = False
                        except Exception as ex:
                            logger.warning("Exception in client_to_gemini: %s", ex)

                    async def gemini_to_client():
                        """Reads audio chunks, transcriptions, and tool calls from Gemini Live and relays to browser."""
                        async def publish_spoken_cards(spoken_text: str):
                            for card in state.publish_spoken_whiteboard_cards(spoken_text):
                                await websocket.send(json.dumps({
                                    "type": "whiteboard_card",
                                    "card": card,
                                }))
                                logger.info("Published spoken phrase to whiteboard: %s", card["japanese"])

                        try:
                            while state.session_active:
                                turn_audio_chunks = 0
                                turn_sensei_deltas = []
                                turn_user_deltas = []
                                full_sensei = ""
                                async for response in live_session.receive():
                                    if not state.session_active:
                                        break

                                    # 1. Handle Tool Calls (Interactive Whiteboard & Next Lesson Batch)
                                    if response.tool_call:
                                        try:
                                            responses = []
                                            for fc in response.tool_call.function_calls:
                                                print(f"🔧 [TOOL_CALL] Received from Gemini: {fc.name} (id={fc.id}) args={fc.args}")
                                                if fc.name == "push_whiteboard_card":
                                                    args = fc.args or {}
                                                    card_data = {
                                                        "japanese": str(args.get("japanese", "")),
                                                        "romaji": str(args.get("romaji", "")),
                                                        "english": str(args.get("english", "")),
                                                        "tip": str(args.get("tip", "")),
                                                        "kana_only": str(args.get("kana_only", "")),
                                                    }
                                                    queued = state.queue_whiteboard_card(card_data)
                                                    tool_resp = types.FunctionResponse(
                                                        name=fc.name,
                                                        id=fc.id,
                                                        response={
                                                            "result": (
                                                                "queued; the card will appear only after its Japanese phrase is spoken"
                                                                if queued else "already queued or displayed"
                                                            )
                                                        }
                                                    )
                                                    responses.append(tool_resp)
                                                elif fc.name == "submit_turn_evaluation":
                                                    args = dict(fc.args or {})
                                                    if str(args.get("mistake_category") or "").lower() in {"", "none"}:
                                                        args["mistake_category"] = None
                                                    try:
                                                        validated = TurnEvaluation.model_validate(args)
                                                        if not state.unpaired_user_turns and not state.audio_turn_in_progress:
                                                            raise ValueError("No completed or in-progress learner turn is available.")
                                                        records = state.queue_turn_evaluation(validated.model_dump())
                                                        await publish_ready_evaluations(records)
                                                        response_text = (
                                                            "Evaluation accepted and linked to the completed learner turn."
                                                            if records else
                                                            "Evaluation validated and queued until the completed learner transcript is available."
                                                        )
                                                    except (ValidationError, ValueError) as evaluation_err:
                                                        response_text = f"Evaluation rejected: {evaluation_err}"
                                                        await websocket.send(json.dumps({
                                                            "type": "evaluation_error",
                                                            "session_id": state.session_id,
                                                            "message": "Sensei's evaluation could not be validated. No progress was recorded.",
                                                        }))
                                                    responses.append(types.FunctionResponse(
                                                        name=fc.name,
                                                        id=fc.id,
                                                        response={"result": response_text},
                                                    ))
                                                elif fc.name == "complete_lesson":
                                                    try:
                                                        if not state.teaching_controller.snapshot()["can_complete_lesson"]:
                                                            raise ValueError("Every objective must be complete before the lesson review.")
                                                        state.lesson_completion_pending = True
                                                        response_text = "Completion is pending until you deliver the lesson review."
                                                    except ValueError as completion_err:
                                                        await websocket.send(json.dumps({
                                                            "type": "lesson_completion_rejected",
                                                            "session_id": state.session_id,
                                                            "message": str(completion_err),
                                                        }))
                                                        response_text = f"Lesson completion rejected: {completion_err}"
                                                    responses.append(types.FunctionResponse(
                                                        name=fc.name,
                                                        id=fc.id,
                                                        response={"result": response_text},
                                                    ))
                                                elif fc.name == "get_next_lesson_batch":
                                                    batch_info = state.get_next_batch()
                                                    print(f"📚 [NEXT_BATCH] Loaded {len(batch_info.get('items', []))} fresh items (source: {batch_info.get('source')})")
                                                    tool_resp = types.FunctionResponse(
                                                        name=fc.name,
                                                        id=fc.id,
                                                        response={"result": json.dumps(batch_info, ensure_ascii=False)}
                                                    )
                                                    responses.append(tool_resp)
                                                else:
                                                    responses.append(types.FunctionResponse(name=fc.name, id=fc.id, response={"result": "ok"}))

                                            if responses:
                                                print(f"🔧 [TOOL_RESPONSE] Sending {len(responses)} function responses to Gemini Live: {[r.id for r in responses]}")
                                                await live_session.send_tool_response(function_responses=responses)
                                                print("✅ [TOOL_RESPONSE] Tool responses sent successfully to Gemini Live!")
                                        except Exception as tool_err:
                                            print(f"❌ [TOOL_ERROR] Error in tool-call handling: {tool_err}")
                                            traceback.print_exc()

                                    # 2. Handle Server Content (Audio Chunks & Transcriptions)
                                    sc = response.server_content
                                    if sc:
                                        try:
                                            # Forward User Speech-to-Text Transcript (stream deltas to UI, commit on finished)
                                            if sc.input_transcription and sc.input_transcription.text:
                                                user_text = sc.input_transcription.text.strip()
                                                if user_text:
                                                    turn_user_deltas.append(user_text)
                                                    await websocket.send(json.dumps({
                                                        "type": "transcript",
                                                        "role": "user",
                                                        "text": user_text,
                                                        "finished": bool(sc.input_transcription.finished)
                                                    }))
                                                    if sc.input_transcription.finished:
                                                        full_user = " ".join(turn_user_deltas).strip()
                                                        if full_user:
                                                            completed_turn = state.finalize_user_turn(full_user)
                                                            if completed_turn:
                                                                await websocket.send(json.dumps({
                                                                    "type": "turn_completed",
                                                                    "session_id": state.session_id,
                                                                    **completed_turn,
                                                                }, ensure_ascii=False))
                                                                await publish_ready_evaluations(
                                                                    state.pair_turn_evaluations()
                                                                )
                                                                await send_lesson_state()
                                                            print(f"🗣️ [USER_TRANSCRIPT] {full_user}")
                                                        turn_user_deltas = []
                                                        state.audio_turn_in_progress = False

                                            # Forward Sensei Speech Audio Chunks (24 kHz PCM)
                                            if sc.model_turn:
                                                for part in sc.model_turn.parts:
                                                    if part.inline_data and part.inline_data.data:
                                                        turn_audio_chunks += 1
                                                        raw_pcm = part.inline_data.data
                                                        audio_b64 = base64.b64encode(raw_pcm).decode("utf-8")
                                                        await websocket.send(json.dumps({
                                                            "type": "audio",
                                                            "data": audio_b64,
                                                            "rate": 24000
                                                        }))
                                                    # Fallback: only if output_transcription is missing
                                                    elif part.text and not sc.output_transcription:
                                                        txt = part.text.strip()
                                                        if txt:
                                                            turn_sensei_deltas.append(txt)
                                                            await websocket.send(json.dumps({
                                                                "type": "transcript",
                                                                "role": "sensei",
                                                                "text": txt,
                                                                "finished": True
                                                            }))
                                                            await publish_spoken_cards(" ".join(turn_sensei_deltas))

                                            # Forward Sensei Output Audio Transcription
                                            if sc.output_transcription and sc.output_transcription.text:
                                                sensei_delta = sc.output_transcription.text.strip()
                                                if sensei_delta:
                                                    turn_sensei_deltas.append(sensei_delta)
                                                    await websocket.send(json.dumps({
                                                        "type": "transcript",
                                                        "role": "sensei",
                                                        "text": sensei_delta,
                                                        "finished": bool(sc.output_transcription.finished)
                                                    }))
                                                    await publish_spoken_cards(" ".join(turn_sensei_deltas))
                                                    print(f"🌸 [SENSEI_TRANSCRIPT] {sensei_delta}")

                                            if sc.turn_complete:
                                                print(f"🔊 [TURN_COMPLETE] Model turn complete. Total 24 kHz audio chunks: {turn_audio_chunks}")
                                                # Commit full turn transcript cleanly once to session history
                                                if turn_sensei_deltas:
                                                    full_sensei = " ".join(turn_sensei_deltas).strip()
                                                    state.add_transcript("sensei", full_sensei)
                                                    print(f"🌸 [SENSEI_FULL_TURN] {full_sensei}")
                                                    turn_sensei_deltas = []

                                                if turn_user_deltas:
                                                    full_user = " ".join(turn_user_deltas).strip()
                                                    if full_user:
                                                        state.add_transcript("user", full_user)
                                                    turn_user_deltas = []
                                                    state.audio_turn_in_progress = False

                                                if state.lesson_completion_pending and full_sensei:
                                                    state.teaching_controller.complete_lesson()
                                                    state.lesson_completed = True
                                                    state.lesson_completion_pending = False
                                                    await send_lesson_state("lesson_completed")

                                                turn_audio_chunks = 0

                                            if sc.interrupted:
                                                print("⚡ [INTERRUPT] Model turn interrupted by student.")
                                                state.lesson_completion_pending = False
                                                if turn_sensei_deltas:
                                                    full_sensei = " ".join(turn_sensei_deltas).strip()
                                                    if full_sensei:
                                                        state.add_transcript("sensei", full_sensei)
                                                    turn_sensei_deltas = []
                                                await websocket.send(json.dumps({"type": "interrupted"}))

                                        except Exception as fwd_err:
                                            print(f"❌ [AUDIO_FWD_ERROR] Error forwarding audio/transcript: {fwd_err}")
                                            traceback.print_exc()

                        except (APIError, Exception) as ex:
                            # Raise to outer retry/failover handler
                            raise ex
                        finally:
                            if turn_sensei_deltas:
                                full_sensei = " ".join(turn_sensei_deltas).strip()
                                if full_sensei:
                                    state.add_transcript("sensei", full_sensei)
                            if turn_user_deltas:
                                full_user = " ".join(turn_user_deltas).strip()
                                if full_user:
                                    state.add_transcript("user", full_user)

                    # Run both directions concurrently
                    c2g_task = asyncio.create_task(client_to_gemini())
                    g2c_task = asyncio.create_task(gemini_to_client())

                    done, pending = await asyncio.wait(
                        [c2g_task, g2c_task],
                        return_when=asyncio.FIRST_COMPLETED
                    )

                    for task in pending:
                        task.cancel()

                    for task in done:
                        exc = task.exception()
                        if exc and not isinstance(exc, (asyncio.CancelledError, websockets.ConnectionClosed)):
                            raise exc

                    # If loop completed cleanly and session is no longer active
                    if not state.session_active:
                        break

            except (APIError, Exception) as err:
                err_str = str(err)
                err_name = type(err).__name__
                logger.warning("Upstream model error with %s (%s: %s)", active_model, err_name, err_str)

                # Check if client itself disconnected
                if isinstance(err, websockets.ConnectionClosed):
                    logger.info("Client closed WebSocket connection cleanly.")
                    break

                # Advance to next model in waterfall
                state.current_model_idx += 1
                if state.current_model_idx < len(LIVE_MODEL_WATERFALL):
                    next_model = LIVE_MODEL_WATERFALL[state.current_model_idx]
                    next_display = MODEL_DISPLAY_NAMES.get(next_model, next_model)
                    logger.info("Advancing model waterfall -> %s (%d turns buffered, %d whiteboard cards preserved)",
                                next_model, len(state.session_history), len(state.whiteboard_cards))
                    await websocket.send(json.dumps({
                        "type": "model_switched",
                        "model": next_display,
                        "raw_model": next_model,
                        "reason": "rate_limit_failover",
                        "session_id": state.session_id,
                        "unit_number": state.unit_number,
                        "unit_focus": state.unit_focus,
                        "lesson_state": state.teaching_snapshot(),
                    }))
                    await asyncio.sleep(0.5)
                else:
                    logger.error("All models in waterfall exhausted.")
                    await websocket.send(json.dumps({
                        "type": "error",
                        "message": "All live models temporarily at capacity. Please try again in a few moments."
                    }))
                    break
    finally:
        # Guarantee session persistence whenever len(state.session_history) >= 2 or user spoke (user_turns >= 1)
        duration_seconds = max(1, int(asyncio.get_event_loop().time() - session_start_time))
        if len(state.session_history) >= 2 or state.user_turns >= 1:
            logger.info(
                "💾 [LIVE_SESSION] Persisting session for user %s (user_id=%s, turns=%d, user_turns=%d, duration=%ds, cards=%d)",
                user["name"], user["id"], len(state.session_history), state.user_turns, duration_seconds, len(state.whiteboard_cards)
            )
            try:
                saved_session_id = save_live_session(
                    user_id=user["id"],
                    unit_focus=state.unit_focus,
                    duration_seconds=duration_seconds,
                    lesson_completed=state.lesson_completed,
                    summary_json=None,
                    transcript_json=json.dumps(state.session_history, ensure_ascii=False),
                    whiteboard_json=json.dumps(state.whiteboard_cards, ensure_ascii=False),
                )
                saved_evaluations = save_live_session_turn_evaluations(
                    session_id=saved_session_id,
                    user_id=user["id"],
                    unit_number=state.unit_number,
                    evaluations=state.evaluation_records,
                )
                logger.info(
                    "💾 [LIVE_SESSION] Saved session ID %d for user_id=%s (turns: %d, user_turns: %d, evaluations: %d, duration: %ds). Spawning async AI recap...",
                    saved_session_id, user["id"], len(state.session_history), state.user_turns, saved_evaluations, duration_seconds
                )
                asyncio.create_task(
                    generate_session_recap_async(
                        session_id=saved_session_id,
                        transcript=state.session_history,
                        whiteboard_cards=state.whiteboard_cards,
                        evaluations=state.evaluation_records,
                        learning_objectives=state.learning_objectives,
                        completed_objective_ids=state.teaching_controller.snapshot()["completed_objective_ids"],
                        lesson_completed=state.lesson_completed,
                        user_name=user["name"],
                        unit_focus=state.unit_focus,
                        api_key=api_key,
                    )
                )
            except Exception as save_err:
                logger.error("❌ [LIVE_SESSION] Failed to persist live session for user %s (ID %s): %s", user["name"], user["id"], save_err)
                traceback.print_exc()
        else:
            logger.info(
                "ℹ️ [LIVE_SESSION] Skipping save for user %s: fewer than 2 turns recorded (history: %d, user_turns: %d)",
                user["name"], len(state.session_history), state.user_turns
            )

        logger.info("Live Sensei session ended for user: %s", user["name"])
        try:
            await websocket.close()
        except Exception:
            pass

async def main():
    logger.info("🌸 Starting Live Sensei WebSocket Server on ws://0.0.0.0:%d...", WS_PORT)
    logger.info("🌊 Model Waterfall: %s", " -> ".join([MODEL_DISPLAY_NAMES[m] for m in LIVE_MODEL_WATERFALL]))

    async with websockets.serve(
        handle_live_session,
        "0.0.0.0",
        WS_PORT,
        ping_interval=20,
        ping_timeout=20,
    ):
        logger.info("✅ Live Sensei WebSocket is ready and listening on port %d!", WS_PORT)
        await asyncio.Future()  # run forever


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        logger.info("Shutting down Live Sensei server...")
