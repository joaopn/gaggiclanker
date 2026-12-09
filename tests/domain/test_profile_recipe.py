"""The recipe numbers read out of a profile document.

Over the real fixtures, because the shapes that matter are the ones the firmware
and the published profiles actually use: a single volumetric stop, a staircase
of growing stops, `pumped` targets that are water rather than coffee, and the
utility profiles that stop on nothing at all.
"""

from __future__ import annotations

import json
from typing import Any

import pytest

from gaggiclanker.domain.profile_recipe import (
    ProfileRecipe,
    WeightStop,
    WeightStopRefusal,
    max_volumetric_target_g,
    profile_recipe,
    stop_is_ratio,
    weight_stop,
    weight_stop_refusal,
)
from tests.domain.helpers import PROFILE_FIXTURES


def _load(name: str) -> dict[str, Any]:
    document: dict[str, Any] = json.loads((PROFILE_FIXTURES / f"{name}.json").read_text())
    return document


@pytest.mark.parametrize(
    ("name", "temperature_c", "target_yield_g"),
    [
        ("firmware-9bar", 93.0, 36.0),
        # Every `pumped` 100 is water through the pump; only the volumetric 38 is the cup.
        ("firmware-adapt", 93.0, 38.0),
        # A staircase of stops at 6, 14, 26 and 36 g: the shot ends at the largest.
        ("docs-cremina-lever", 89.0, 36.0),
        ("docs-medium-18g", 93.0, 36.0),
        ("firmware-lever", 86.5, 36.0),
        ("firmware-lmleva", 89.0, 36.0),
        ("mcp-automatic-pro-18g", 91.0, 36.0),
        # The utility profiles heat the group but stop on nothing: no yield.
        ("firmware-flush", 93.0, None),
        ("docs-backflush", 93.0, None),
    ],
)
def test_the_fixtures(name: str, temperature_c: float, target_yield_g: float | None) -> None:
    assert profile_recipe(_load(name)) == ProfileRecipe(
        temperature_c=temperature_c, target_yield_g=target_yield_g
    )


def test_a_zero_temperature_is_the_firmware_saying_not_set() -> None:
    document = _load("firmware-9bar")
    document["temperature"] = 0
    assert profile_recipe(document).temperature_c is None


def test_a_zero_volumetric_stop_is_no_yield() -> None:
    phases = [{"targets": [{"type": "volumetric", "value": 0}, {"type": "pumped", "value": 90}]}]
    assert max_volumetric_target_g(phases) is None


def test_nothing_to_read_is_nothing_stated() -> None:
    assert profile_recipe(None) == ProfileRecipe()
    assert profile_recipe({}) == ProfileRecipe()
    # Malformed shapes are read past rather than raised on: the list row must
    # render for a version whatever its document looks like.
    assert profile_recipe({"temperature": True, "phases": "nope"}) == ProfileRecipe()
    assert max_volumetric_target_g([None, {"targets": [None, {"type": "volumetric"}]}]) is None


def test_the_same_document_gives_the_same_numbers_whatever_the_phase_order() -> None:
    document = _load("docs-cremina-lever")
    reordered = {**document, "phases": list(reversed(document["phases"]))}
    assert profile_recipe(document) == profile_recipe(reordered)


# ── the ratio target (firmware 1.10) ─────────────────────────────────


def test_a_ratio_target_is_the_dose_times_the_ratio() -> None:
    phases = [{"targets": [{"type": "ratio", "value": 2.0}]}]
    assert max_volumetric_target_g(phases, 18) == 36.0
    document = _load("firmware-9bar")
    document["dose"] = 18
    document["phases"][0]["targets"] = [{"type": "ratio", "operator": "gte", "value": 2.5}]
    assert profile_recipe(document).target_yield_g == 45.0


@pytest.mark.parametrize("dose", [None, 0, 0.0, -3, "18", True])
def test_a_ratio_target_with_no_dose_is_no_yield(dose: Any) -> None:
    """The firmware ignores a ratio with no dose to multiply, and so does the yield; a stray
    string or `true` is no dose either."""
    phases = [{"targets": [{"type": "ratio", "value": 2.0}]}]
    assert max_volumetric_target_g(phases, dose) is None


def test_a_ratio_and_a_weight_target_give_the_larger_yield() -> None:
    phases = [
        {"targets": [{"type": "volumetric", "value": 30}]},
        {"targets": [{"type": "ratio", "value": 2.0}]},
    ]
    assert max_volumetric_target_g(phases, 18) == 36.0
    assert max_volumetric_target_g(phases, 10) == 30.0
    assert max_volumetric_target_g(phases) == 30.0


def test_a_ratio_of_zero_is_no_target() -> None:
    assert max_volumetric_target_g([{"targets": [{"type": "ratio", "value": 0}]}], 18) is None


def test_the_ratio_fixtures_the_web_is_pinned_on_too() -> None:
    """`web/src/lib/profileInfo.test.tsx` reads the same two files: 2 x 18 g with the dose and
    nothing without it."""
    from tests.domain.helpers import FIXTURES

    with_dose = json.loads((FIXTURES / "ratio_profile" / "ratio-18g.json").read_text())
    without = json.loads((FIXTURES / "ratio_profile" / "ratio-no-dose.json").read_text())
    assert profile_recipe(with_dose).target_yield_g == 36.0
    assert profile_recipe(without).target_yield_g is None


def test_an_inexact_ratio_yield_is_rounded_to_a_tenth_like_the_web() -> None:
    """2.1 x 18 is 37.800000000000004 in floating point; the web's `ratioStop.ts` shows 37.8."""
    from tests.domain.helpers import FIXTURES

    document = json.loads((FIXTURES / "ratio_profile" / "ratio-2-1.json").read_text())
    assert profile_recipe(document).target_yield_g == 37.8
    assert max_volumetric_target_g(document["phases"], 18) == 37.8


def test_an_exact_tie_rounds_to_the_even_tenth_like_the_web() -> None:
    """2.5 x 14.5 is exactly 36.25: Python rounds the tie to 36.2, and the web's `ratioStop.ts`
    must say the same, not `Math.round`'s 36.3."""
    from tests.domain.helpers import FIXTURES

    document = json.loads((FIXTURES / "ratio_profile" / "ratio-tie.json").read_text())
    assert profile_recipe(document).target_yield_g == 36.2


# -- the check a version owes its profile's stop -------------------------------------------------


def _stopping(*targets: dict[str, Any], dose: float | None = None) -> dict[str, Any]:
    document: dict[str, Any] = {"phases": [{"targets": [target]} for target in targets]}
    if dose is not None:
        document["dose"] = dose
    return document


VOLUMETRIC_32 = {"type": "volumetric", "value": 32}


def test_a_yield_that_is_the_volumetric_stop_is_not_refused() -> None:
    assert weight_stop_refusal(18, 32, _stopping(VOLUMETRIC_32)) is None


def test_a_yield_that_is_not_the_volumetric_stop_is_refused_in_a_sentence() -> None:
    refusal = weight_stop_refusal(18, 27, _stopping(VOLUMETRIC_32))

    assert refusal == WeightStopRefusal(
        "target_yield_g",
        "This version would state a yield of 27 g, but its profile stops the shot at 32 g: set "
        "the yield to 32 g, or change the profile's stop with a profile draft.",
    )


def test_a_stop_with_a_tenth_is_written_as_people_read_it() -> None:
    refusal = weight_stop_refusal(None, 40, _stopping({"type": "volumetric", "value": 36.5}))

    assert refusal is not None
    assert (
        "would state a yield of 40 g, but its profile stops the shot at 36.5 g" in refusal.message
    )
    assert "set the yield to 36.5 g" in refusal.message


def test_a_dose_is_not_part_of_a_volumetric_stop() -> None:
    assert weight_stop_refusal(25, 32, _stopping(VOLUMETRIC_32)) is None


@pytest.mark.parametrize(
    ("stated", "refused"), [(32.09, False), (31.91, False), (32.1, True), (31.9, True)]
)
def test_a_tenth_of_a_gram_is_the_line(stated: float, refused: bool) -> None:
    assert (weight_stop_refusal(None, stated, _stopping(VOLUMETRIC_32)) is not None) is refused


def test_no_stop_means_no_check() -> None:
    pumped = {"type": "pumped", "value": 100}
    assert weight_stop_refusal(18, 27, _stopping(pumped)) is None
    assert weight_stop_refusal(18, 27, {"phases": []}) is None
    assert weight_stop_refusal(18, 27, None) is None


def test_a_version_that_states_no_yield_or_no_dose_makes_no_claim_to_disagree() -> None:
    assert weight_stop_refusal(18, None, _stopping(VOLUMETRIC_32)) is None
    ratio = _stopping({"type": "ratio", "value": 2}, dose=18)
    assert weight_stop_refusal(None, 36, ratio) is None
    assert weight_stop_refusal(None, None, ratio) is None


def test_the_largest_of_several_volumetric_stops_decides() -> None:
    staircase = _stopping(
        {"type": "volumetric", "value": 6},
        {"type": "volumetric", "value": 32},
        {"type": "volumetric", "value": 14},
    )

    assert weight_stop_refusal(None, 32, staircase) is None
    refusal = weight_stop_refusal(None, 14, staircase)
    assert refusal is not None and refusal.field == "target_yield_g"
    assert "stops the shot at 32 g" in refusal.message


def test_a_ratio_stop_is_the_ratio_times_the_profiles_own_dose() -> None:
    ratio = _stopping({"type": "ratio", "value": 2}, dose=18)

    assert weight_stop(ratio) == WeightStop(36.0, 18.0)
    assert weight_stop_refusal(18, 36, ratio) is None
    refusal = weight_stop_refusal(18, 40, ratio)
    assert refusal is not None and refusal.field == "target_yield_g"


def test_a_ratio_stop_also_pins_the_dose() -> None:
    ratio = _stopping({"type": "ratio", "value": 2}, dose=18)

    refusal = weight_stop_refusal(20, 36, ratio)

    assert refusal == WeightStopRefusal(
        "dose_g",
        "This version would state a dose of 20 g, but its profile stops the shot at a ratio of "
        "its own 18 g dose: set the dose to 18 g, or change the profile with a profile draft.",
    )
    assert weight_stop_refusal(18.05, 36, ratio) is None


def test_a_ratio_with_no_dose_is_no_stop() -> None:
    assert weight_stop(_stopping({"type": "ratio", "value": 2})) is None
    assert weight_stop(_stopping({"type": "ratio", "value": 2}, dose=0)) is None


def test_a_larger_volumetric_stop_beats_a_ratio_one_and_frees_the_dose() -> None:
    both = _stopping({"type": "ratio", "value": 2}, {"type": "volumetric", "value": 50}, dose=18)

    assert stop_is_ratio(both["phases"], 18) is False
    assert weight_stop(both) == WeightStop(50.0, None)
    assert weight_stop_refusal(25, 50, both) is None


def test_a_ratio_stop_larger_than_the_volumetric_ones_decides_and_pins_the_dose() -> None:
    both = _stopping({"type": "ratio", "value": 3}, {"type": "volumetric", "value": 40}, dose=18)

    assert stop_is_ratio(both["phases"], 18) is True
    assert weight_stop(both) == WeightStop(54.0, 18.0)


def test_a_volumetric_stop_of_the_same_weight_wins_a_tie_with_a_ratio_one() -> None:
    tie = _stopping({"type": "ratio", "value": 2}, {"type": "volumetric", "value": 36}, dose=18)

    assert stop_is_ratio(tie["phases"], 18) is False
