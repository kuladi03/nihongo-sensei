"""Curriculum-aware lesson progression independent of Gemini transport."""

from enum import Enum
from typing import Any, Dict, Iterable, Mapping, Optional, Set

from pydantic import BaseModel, ConfigDict, Field, model_validator
from typing import Literal


class TeachingState(str, Enum):
    INTRODUCTION = "INTRODUCTION"
    TEACHING = "TEACHING"
    PRACTICE = "PRACTICE"
    EVALUATION = "EVALUATION"
    CORRECTION = "CORRECTION"
    RETRY = "RETRY"
    NEXT_OBJECTIVE = "NEXT_OBJECTIVE"
    LESSON_REVIEW = "LESSON_REVIEW"
    COMPLETED = "COMPLETED"


class TurnEvaluation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    verdict: Literal["correct", "incorrect", "incomplete", "contextually_incorrect"]
    mistake_category: Optional[
        Literal["grammar", "vocabulary", "conjugation", "context", "politeness", "spelling", "other"]
    ] = None
    corrected_expression: str = Field(default="", max_length=300)
    explanation: str = Field(default="", max_length=700)
    retry_recommended: bool = False
    objective_completed: bool = False

    @model_validator(mode="after")
    def validate_completion_verdict(self):
        if self.objective_completed and self.verdict != "correct":
            raise ValueError("An objective can only be completed by a correct evaluation.")
        return self


class TeachingController:
    _TRANSITIONS = {
        TeachingState.INTRODUCTION: {TeachingState.TEACHING},
        TeachingState.TEACHING: {TeachingState.PRACTICE},
        TeachingState.PRACTICE: {TeachingState.EVALUATION},
        TeachingState.EVALUATION: {
            TeachingState.CORRECTION,
            TeachingState.PRACTICE,
            TeachingState.NEXT_OBJECTIVE,
            TeachingState.LESSON_REVIEW,
        },
        TeachingState.CORRECTION: {TeachingState.RETRY},
        TeachingState.RETRY: {TeachingState.EVALUATION},
        TeachingState.NEXT_OBJECTIVE: {TeachingState.TEACHING},
        TeachingState.LESSON_REVIEW: {TeachingState.COMPLETED},
        TeachingState.COMPLETED: set(),
    }

    def __init__(
        self,
        objectives: Iterable[Mapping[str, Any]],
        completed_objective_ids: Optional[Iterable[str]] = None,
        max_retries: int = 2,
    ):
        self.objectives = [dict(objective) for objective in (objectives or ())]
        self._validate_objectives()
        objective_ids = {objective["objective_id"] for objective in self.objectives}
        self.completed_objective_ids: Set[str] = set(completed_objective_ids or ()) & objective_ids
        self.deferred_objective_ids: Set[str] = set()
        self.max_retries = max(0, int(max_retries))
        self.retry_count = 0
        self.current_objective_id = self._next_objective_id()
        self.state = (
            TeachingState.LESSON_REVIEW
            if self.objectives and self.current_objective_id is None
            else TeachingState.INTRODUCTION
        )
        self._evaluations: Dict[str, Dict[str, Any]] = {}

    def _validate_objectives(self) -> None:
        seen = set()
        for objective in self.objectives:
            objective_id = str(objective.get("objective_id") or "").strip()
            title = str(objective.get("title") or "").strip()
            if not objective_id or not title:
                raise ValueError("Each learning objective requires a non-empty objective_id and title.")
            if objective_id in seen:
                raise ValueError(f"Duplicate learning objective ID: {objective_id}")
            seen.add(objective_id)
            objective["objective_id"] = objective_id
            objective["title"] = title
            for field_name in ("target_vocabulary", "target_grammar", "completion_criteria"):
                field_value = objective.get(field_name) or []
                if isinstance(field_value, str):
                    field_value = [field_value]
                if not isinstance(field_value, list):
                    raise ValueError(f"Learning objective {objective_id} has invalid {field_name}.")
                objective[field_name] = [str(value).strip() for value in field_value if str(value).strip()]

    def _next_objective_id(self) -> Optional[str]:
        for objective in self.objectives:
            objective_id = objective["objective_id"]
            if objective_id not in self.completed_objective_ids and objective_id not in self.deferred_objective_ids:
                return objective_id
        return None

    def _transition(self, next_state: TeachingState) -> None:
        if next_state not in self._TRANSITIONS[self.state]:
            raise ValueError(f"Invalid teaching state transition: {self.state.value} -> {next_state.value}")
        self.state = next_state

    def _objective(self) -> Optional[Dict[str, Any]]:
        return next(
            (objective for objective in self.objectives
             if objective["objective_id"] == self.current_objective_id),
            None,
        )

    def snapshot(self) -> Dict[str, Any]:
        return {
            "state": self.state.value,
            "current_objective": self._objective(),
            "completed_objective_ids": sorted(self.completed_objective_ids),
            "completed_count": len(self.completed_objective_ids),
            "total_count": len(self.objectives),
            "can_complete_lesson": bool(self.objectives)
            and len(self.completed_objective_ids) == len(self.objectives)
            and self.state == TeachingState.LESSON_REVIEW,
        }

    def start(self) -> Dict[str, Any]:
        if self.objectives and self.state == TeachingState.INTRODUCTION:
            self._transition(TeachingState.TEACHING)
        return self.snapshot()

    def interrupt(self) -> Dict[str, Any]:
        """Preserve objective and retry state when audio or the teacher is interrupted."""
        return self.snapshot()

    def record_evaluation(
        self,
        turn_id: str,
        evaluation: TurnEvaluation,
    ) -> Dict[str, Any]:
        clean_turn_id = str(turn_id or "").strip()
        if not clean_turn_id:
            raise ValueError("A completed learner turn requires a turn_id.")
        if clean_turn_id in self._evaluations:
            return {**self._evaluations[clean_turn_id], "duplicate": True}
        if not self.objectives or not self.current_objective_id:
            raise ValueError("There is no active learning objective to evaluate.")

        if self.state == TeachingState.INTRODUCTION:
            self.start()
        if self.state == TeachingState.NEXT_OBJECTIVE:
            self._transition(TeachingState.TEACHING)
        if self.state == TeachingState.TEACHING:
            self._transition(TeachingState.PRACTICE)
        if self.state not in {TeachingState.PRACTICE, TeachingState.RETRY}:
            raise ValueError(f"Cannot evaluate a learner turn while in {self.state.value}.")
        if evaluation.objective_completed and evaluation.verdict != "correct":
            raise ValueError("An objective can only be completed by a correct evaluation.")

        self._transition(TeachingState.EVALUATION)
        active_objective_id = self.current_objective_id
        objective_completed = evaluation.objective_completed

        if objective_completed:
            self.completed_objective_ids.add(active_objective_id)
            self.retry_count = 0
            self.current_objective_id = self._next_objective_id()
            self._transition(
                TeachingState.NEXT_OBJECTIVE if self.current_objective_id else TeachingState.LESSON_REVIEW
            )
        elif evaluation.verdict == "correct":
            self.retry_count = 0
            self._transition(TeachingState.PRACTICE)
        elif evaluation.retry_recommended and self.retry_count < self.max_retries:
            self.retry_count += 1
            self._transition(TeachingState.CORRECTION)
            self._transition(TeachingState.RETRY)
        else:
            self.deferred_objective_ids.add(active_objective_id)
            self.current_objective_id = self._next_objective_id()
            self.retry_count = 0
            self._transition(
                TeachingState.NEXT_OBJECTIVE if self.current_objective_id else TeachingState.LESSON_REVIEW
            )

        result = {
            "turn_id": clean_turn_id,
            "objective_id": active_objective_id,
            "objective_completed": objective_completed,
            "evaluation": evaluation.model_dump(),
            "duplicate": False,
            "snapshot": self.snapshot(),
        }
        self._evaluations[clean_turn_id] = result
        return result

    def complete_lesson(self) -> Dict[str, Any]:
        if not self.objectives or len(self.completed_objective_ids) != len(self.objectives):
            raise ValueError("The lesson cannot be completed until every learning objective is achieved.")
        if self.state != TeachingState.LESSON_REVIEW:
            raise ValueError(f"The lesson cannot be completed while in {self.state.value}.")
        self._transition(TeachingState.COMPLETED)
        return self.snapshot()
