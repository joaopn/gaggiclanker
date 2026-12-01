"""Read a coffee's fields out of text pasted from a roaster's page.

The Beans page's new-coffee form can be filled from a product page the person
copied. This is the one model call behind that: text in, the form's fields out,
and nothing stored here. The person checks the form and saves it as they would a
coffee typed by hand, which is why the answer is a model of its own rather than a
`BeanWrite`: every field is optional (a field the text does not settle stays
empty) and `notes` is left out, since a roaster's page says nothing of the
person's own notes.

The type aliases are the bean model's own, so a value the form could not save
cannot come back from here either.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from gaggiclanker.db.repos.beans import BeanScale
from gaggiclanker.domain.vocab import Process, RoastLevel
from gaggiclanker.infra.errors import ServiceUnavailable
from gaggiclanker.llm.prompts import PromptService
from gaggiclanker.llm.service import LlmService
from gaggiclanker.llm.types import LlmRequest, Ok

__all__ = ["BEAN_FROM_TEXT_PROMPT", "BeanFromText", "bean_from_text"]

BEAN_FROM_TEXT_PROMPT = "bean_from_text"


class BeanFromText(BaseModel):
    """The fields of a bean the model found grounds for in the pasted text."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=200)
    roaster: str | None = Field(default=None, max_length=200)
    origin: str | None = Field(default=None, max_length=200)
    process: Process | None = None
    roast_level: RoastLevel | None = None
    decaf: bool = False
    acidity: BeanScale | None = None
    intensity: BeanScale | None = None
    sweetness: BeanScale | None = None
    description: str = Field(default="", max_length=2000)


async def bean_from_text(llm: LlmService, prompts: PromptService, text: str) -> BeanFromText:
    """Ask the model for the bean's fields. A reply that is not usable raises.

    The pasted text stays out of the error's `details`: they are echoed to the
    client and never carry what was submitted.
    """
    rendered = await prompts.load(BEAN_FROM_TEXT_PROMPT, {"text": text})
    result = await llm.call_json(
        LlmRequest(
            messages=rendered.messages(),
            output_model=BeanFromText,
            purpose="default",
            label="bean from text",
            prompt_name=BEAN_FROM_TEXT_PROMPT,
            prompt_version=rendered.version,
        )
    )
    if not isinstance(result, Ok):
        raise ServiceUnavailable(
            f"The model could not read the text: {result.code}: {result.message}",
            details={"code": result.code},
        )
    return result.data
