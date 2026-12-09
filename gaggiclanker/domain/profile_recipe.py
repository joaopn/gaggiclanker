"""The recipe numbers a profile document already states.

A GaggiMate profile carries two numbers a person would otherwise type into a
Recipe's recipe: the brew temperature, and — when a phase stops on the scale — the
weight in the cup (a ratio target counts as the dose times its ratio). Picking a profile
for a new Recipe fills those in, and the style detector reads the same yield to tell an
allongé from a short low-pressure shot.
Both read it through here, so "what yield does this profile aim for" has one
answer rather than two that could drift.

Pure and deterministic: the same document gives the same numbers, with no
dependence on the order a dict was built in.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any, Literal

__all__ = [
    "ProfileRecipe",
    "WeightStop",
    "WeightStopRefusal",
    "max_volumetric_target_g",
    "profile_recipe",
    "stop_is_ratio",
    "weight_stop",
    "weight_stop_refusal",
]

#: How far a stated number may sit from the profile's before it is a disagreement: a tenth of a
#: gram is the precision the stop itself is rounded to.
_TOLERANCE_G = 0.1


@dataclass(frozen=True, slots=True)
class ProfileRecipe:
    """What a profile says about the recipe. ``None`` means it does not say."""

    temperature_c: float | None = None
    target_yield_g: float | None = None


def _number(value: Any) -> float | None:
    # `bool` is an `int` to Python; a stray `true` is not a temperature.
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value)


def _stops(phases: Iterable[Any], dose: Any = None) -> list[tuple[float, bool]]:
    """Every weight stop across the phases in grams, each flagged ``True`` when a ratio gives it."""
    dose_g = _number(dose)
    stops: list[tuple[float, bool]] = []
    for phase in phases:
        if not isinstance(phase, Mapping):
            continue
        for target in phase.get("targets") or []:
            if not isinstance(target, Mapping):
                continue
            kind = str(target.get("type", ""))
            value = _number(target.get("value"))
            if value is None or value <= 0:
                continue
            if kind == "volumetric":
                stops.append((value, False))
            elif kind == "ratio" and dose_g is not None and dose_g > 0:
                # To a tenth of a gram, as the Profiles page shows it.
                stops.append((round(value * dose_g, 1), True))
    return stops


def max_volumetric_target_g(phases: Iterable[Any], dose: Any = None) -> float | None:
    """The largest `volumetric` stop condition across the phases, in grams.

    The largest rather than the last: a lever or a blooming profile stops each
    step at a growing weight (the Cremina profile's phases end at 6, 14, 26 and
    36 g), and the one that ends the shot is the biggest. `pumped` targets are
    water through the pump, not coffee in the cup, and are not a yield. A target
    of 0 is no target, so a profile whose only volumetric stops are 0 answers
    ``None`` rather than "a 0 g shot".

    A `ratio` target (firmware 1.10) is a volumetric one everywhere in the firmware:
    it fires on volume over the profile's dose, so it is ``ratio * dose`` grams (to a tenth), and
    only when ``dose`` is above 0 (the firmware ignores a ratio with no dose).
    """
    stops = _stops(phases, dose)
    return max(grams for grams, _ in stops) if stops else None


def stop_is_ratio(phases: Iterable[Any], dose: Any = None) -> bool:
    """Whether the stop :func:`max_volumetric_target_g` answers comes from a ratio target.

    A plain volumetric stop of the same weight wins a tie: it does not depend on the dose, so
    only a ratio target that is strictly the largest makes the dose part of the stop.
    """
    stops = _stops(phases, dose)
    if not stops:
        return False
    largest = max(grams for grams, _ in stops)
    return not any(grams == largest and not ratio for grams, ratio in stops)


def profile_recipe(profile: Mapping[str, Any] | None) -> ProfileRecipe:
    """The temperature and target yield a profile document states.

    The temperature is the profile's own `temperature` when it is above 0 — the
    firmware writes 0 for "not set", and a phase-level temperature is a local
    override rather than the brew temperature, so it is not consulted.
    """
    if not profile:
        return ProfileRecipe()
    temperature = _number(profile.get("temperature"))
    phases = profile.get("phases")
    return ProfileRecipe(
        temperature_c=temperature if temperature is not None and temperature > 0 else None,
        target_yield_g=max_volumetric_target_g(
            phases if isinstance(phases, list) else [], profile.get("dose")
        ),
    )


@dataclass(frozen=True, slots=True)
class WeightStop:
    """Where a profile stops the shot on the scale.

    ``dose_g`` is the profile's own dose when the stop is a ratio of it, and ``None`` when
    the stop is a plain weight that no dose changes.
    """

    yield_g: float
    dose_g: float | None = None


@dataclass(frozen=True, slots=True)
class WeightStopRefusal:
    """A version that disagrees with its profile: the field at fault and a sentence for a person."""

    field: Literal["target_yield_g", "dose_g"]
    message: str


def weight_stop(profile: Mapping[str, Any] | None) -> WeightStop | None:
    """The weight stop a profile document states, or ``None`` when it has none."""
    if not profile:
        return None
    phases = profile.get("phases")
    phases = phases if isinstance(phases, list) else []
    dose = profile.get("dose")
    stop = max_volumetric_target_g(phases, dose)
    if stop is None:
        return None
    return WeightStop(stop, _number(dose) if stop_is_ratio(phases, dose) else None)


def _grams(value: float) -> str:
    """A weight as people read it: 32, not 32.0; 36.5 as it is."""
    return f"{round(value, 1):g}"


def weight_stop_refusal(
    dose_g: float | None, target_yield_g: float | None, profile: Mapping[str, Any] | None
) -> WeightStopRefusal | None:
    """Whether a version's dose and yield disagree with where its profile stops the shot.

    The machine stops on the scale at the profile's stop whatever the record says, so a version
    stating another yield would be a record of a shot the machine cannot make. A yield the
    version does not state, or a dose it does not state, makes no claim and is not refused.
    When the stop is a ratio of the profile's own dose, that dose is part of the stop and the
    version's dose must be it.
    """
    stop = weight_stop(profile)
    if stop is None:
        return None
    if target_yield_g is not None and abs(target_yield_g - stop.yield_g) >= _TOLERANCE_G:
        return WeightStopRefusal(
            "target_yield_g",
            f"This version would state a yield of {_grams(target_yield_g)} g, but its profile "
            f"stops the shot at {_grams(stop.yield_g)} g: set the yield to {_grams(stop.yield_g)} "
            "g, or change the profile's stop with a profile draft.",
        )
    if stop.dose_g is not None and dose_g is not None and abs(dose_g - stop.dose_g) >= _TOLERANCE_G:
        return WeightStopRefusal(
            "dose_g",
            f"This version would state a dose of {_grams(dose_g)} g, but its profile stops the "
            f"shot at a ratio of its own {_grams(stop.dose_g)} g dose: set the dose to "
            f"{_grams(stop.dose_g)} g, or change the profile with a profile draft.",
        )
    return None
