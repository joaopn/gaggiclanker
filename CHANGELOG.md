# Changelog

Notable changes per release. Dates are the day the release was cut.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
the versions are [semantic](https://semver.org/). Until 1.0 the database schema
may change between releases. There are no migrations: the schema is one file, an app started
on a database made by a different version refuses to start (it never changes or deletes the
database), and a release that changes the database says so here and needs the database deleted
(Settings → System → Reset, or delete the file). Take a backup first (Settings → System →
Backup & restore); a backup restores only into the version that made it, or one with the same
database.

## [Unreleased]

### A Recipe's yield follows its profile's stop on the scale

- When a Recipe's profile stops the shot on the scale, a version's yield must be that stop, and for a ratio stop its dose must be the profile's own dose. Saving anything else is refused with a message naming both numbers: on the Recipe page, for a new Recipe, a duplicate, a starting point, a design's first version and the agent's cards. Before, a version could say 27 g while the machine kept stopping at 32 g.
- To change the yield of such a Recipe, change the profile's stop with a profile draft. When the Recipe follows the new profile version, the new version records the new stop as its yield (it used to keep the old one).
- The Recipe chat drafts the profile instead of proposing a yield the machine would not pour, and stops telling you to stop the shot by hand on a profile that stops on the scale. If you edited the `chat-recipe` prompt in Settings → Prompts, you keep your text and do not get the new paragraph until you reset it.
- Starting-point suggestions whose yield disagrees with their profile's stop are asked again before they reach you.
- Versions already written are not changed. A change on top of a version that already disagrees with its profile is refused until the yield or the stop is put right.
- No database change.

### Page titles in the top bar

- The page's name is in the top bar, at the left, in the line with Sync. Hover it (or tab to it) and it shows the sentence that used to sit under the name, on Recipes, Profiles, Beans, Hardware, Taste wheel and Device. Below 640 px wide the name is not shown.
- Pages start with their content. Recipes, Profiles, Beans and Hardware have their buttons at the top left (**New Recipe** first, then **Show archived**; **Upload profile**; **Add a coffee**, **Import JSON**, then **Show archived**; **Add a grinder**). Taste wheel starts with its switch.
- Shots has **Chat about** at the top left and the list controls (Hide discarded, Filters, Columns, Import) at the right, on one line. Chat is taller: the conversation takes the room the header had.
- Settings pages, a shot's page and a Recipe's page keep their own headers, with Settings, Shots or Recipes in the top bar.
- No database change.

### The Shots page fits the window

- The shots list scrolls inside its own box and the window no longer scrolls, so there is one scroll bar instead of two. A short list ends at its last row; a very short window falls back to scrolling the page as a whole.
- The header is one line. The counts line ("213 archived · 23,690 samples · Last sync 31 seconds ago") is gone: the counts are on the Device page's sync card. **Hide discarded** is at the start of the button line, before Filters.
- The drop strip is an **Import** button at the end of the button line. Files dropped on the button import too, and the per-file report appears under the header.
- No database change.

### Tell the agent to change a version without grading it first

- In a Recipe's chat you can now tell the agent to make a change, go back to an earlier version, or draft a profile change without grading the current version first, and it does. Before, a version whose shots were all discarded could be neither graded nor left by the agent. The card shows your words, accepting it leaves the current version ungraded, and it can still be graded later on the Recipe page. The agent no longer suggests un-discarding or rating a shot only so that a grade can go through; with no counted shot it says there is nothing to grade and asks whether to go ahead.
- Database: one empty column added to the proposals (`skip_grading`), carried forward by the upgrade at start, which backs the database up first. Every existing card has no such words, which is what empty means. Nothing to do.
- If you edited the `chat-recipe` prompt in Settings → Prompts, you keep your text and do not get the new rule until you reset it.

### The agent can propose going back to an earlier version

- In a Recipe's chat the agent can now propose going back to an earlier version as a card ("Go back to v1.1") with its reason. **Accept** does exactly what **Go back to this version** does on the Recipe page: no version is written, the Recipe is on that version again with its shots, prediction and outcome, the reason becomes the note of the revert, and the profile goes back to the version that one brews (refused as Make active would refuse it). A grade the agent proposed for the version you leave is recorded with it while its outcome is open. **Decline** works as on a change.
- The agent no longer proposes a new version that repeats an earlier version's numbers: going back keeps that version's shots and record, a copy starts with none. A Recipe chat prompt you edited in Settings keeps your text; reset it to get the new rule.
- No database change.

### A version can be graded on its curves before any shot is rated

- A version with a prediction can now be graded as soon as it has a shot that counts (not discarded, quarantined or incomplete), rated or not. You no longer have to give a shot stars you have not decided on just so a grade goes through.
- In a Recipe's chat, the agent still asks you to rate the shots first. It grades without the stars when you have told it how the shot went or asked it to grade, or when the curves are clearly wrong, and its grade says it rests on the curves only.
- On the Recipe page, **Record the outcome** is available once the version has a shot, with the line "No shot is rated yet: this outcome will rest on the curves only." An outcome recorded that way reads "on the curves only, no shot rated". Once you rate a shot, the usual "1 more counted since" line and **Grade again** appear.
- Each version's `labels` in the Recipe API gain `counted`, and grade cards gain `version_counted_now`. The refusal for a version with nothing to grade is now `NO_SHOT_TO_GRADE` (was `NOTHING_TO_GRADE`).
- No database change.

### New Recipe is one compact window

- The New Recipe window no longer shows one long form with two folded sections. The top is shared: the bean and the grinder, a "Will be called …" line with **Rename**, the drink as one line of badges, and a folded **Optional** holding the drink notes and your usual espresso grind (it shows what you filled while closed). Below it, **How do you want to start?** offers **Conversation**, **Suggestions** (both marked AI) and **Manual**; picking one opens its part, picking it again folds it, picking another swaps. What you typed stays when you swap, and a suggestion run you asked for is still there when you reopen Suggestions.
- Enter in the shared fields, or in the Conversation and Suggestions parts, never starts a Recipe by hand; only **Start the Recipe** in Manual does. The usual espresso grind is asked for once, under Optional, for both AI ways.
- No database change.

### The new-coffee form can be filled from text pasted from a roaster's page

- On the Beans page, "Add a coffee" can read text you copied from a roaster's product page and fill in the form: the name, roaster, origin, process, roast level, decaf, acidity, intensity and sweetness, and the roaster's description. It uses the configured model and is best-effort: a field the text does not settle is left empty, and a scale printed on another range is converted to 1 to 5. Nothing is saved until you check the form and press Save.
- `POST /api/beans/from-text` carries it and stores nothing.
- No database change.

### A short README, the guide under `docs/`, and a licence

- The README now fits on a page or two: what the app does, how to install it, and five screenshots of using it. The guide it used to hold is unchanged, in pages under `docs/`: getting started, configuration, shots and Recipes, profiles and the machine, review and chat, troubleshooting and development. The sign-in page's lost-password hint now points at the troubleshooting page.
- The project is licensed under the GNU AGPL, version 3 or later (`LICENSE`).
- No database change.

### A dose the machine writes on its own no longer counts as a judgement

- Firmware 1.10 writes the profile's dose into a shot's notes when the shot ends and the notes are empty. The app took that for a notes card somebody filled in and gave the shot a judgement holding only a dose, which hid it from the "not judged yet" views. A notes card whose only filled field is the dose now seeds no judgement; the machine's notes are still stored and shown as the machine's notes. A card that holds the dose and also a rating, a dose out, a ratio, a grind setting, a bean, a taste balance of sour or bitter, or a note still seeds one as before. Someone who typed only a dose on the machine gets the same treatment, and so does a notes file read from an import, which follows the same rule. No database change.

### Notes with a rating entered in the machine's web page now reach the app

- Notes saved from the machine's own web page were never picked up when the machine files them under the shot's plain number (firmware up to 1.9 does): the app asked for the six-digit file name, found nothing, and the shot showed no machine notes and got no judgement from them. The machine flags a shot as having notes only when the card was saved with a rating (or after the machine rebuilds its index), so this concerns shots rated there. When the machine's index says a shot has notes and the six-digit file is not there, the sync now asks for the file under the plain number too, over the same connection as the rest of the notes pass, and the notes arrive and seed the judgement like any others.
- A notes file the machine does not have no longer counts as a sync error. The machine answers a missing file with its web page, which used to be reported as a failed notes pass; it now means "no notes" and the next sync looks again.
- No database change.

### Works with GaggiMate firmware 1.10

- **The database does not change, and nothing needs doing.** No schema change, no upgrade step, no rows moved: every stored profile version, every recorded file hash and every shot is exactly what it was.
- **Shots in the new format.** Firmware 1.10 writes shot files in version 8 (the same layout as before with a few more flags per sample); they are fetched, archived and re-derived like any other. A shot that stopped on a ratio target reads "Ratio target", and counts as stopped on a target for the "phase never ran" warning, as a weight stop does. New shots in the older hardware-scale format that the 1.10 firmware also reads, which this app would have set aside as unreadable, are read as they arrive; shots already set aside stay so (recovering them is a separate change).
- **Profiles with a dose.** The machine writes a dose on every profile and has a new "ratio" stop (the cup over the dose). Both are read, kept and sent back. A dose of 0 is "no dose" and the same profile as one without it, so no profile reads as edited on the machine because of it. The safety policy allows a dose of 0 or 1 to 100 g and a ratio of at most 10, and counts a ratio stop as ending a profile only when it has a dose. A profile's recipe numbers count a ratio stop as the dose times the ratio, and the Profiles page reads a ratio stop as grams (or says it stops nothing without a dose). The agent can write a ratio stop (its schema allows one) but is not told about the dose: a draft or refinement it writes keeps the dose of the profile it was given.
- **The machine's own backflush and descale profiles** are on the Profiles page, always on the machine: the switch reads on and cannot be changed (the row says "Kept by the machine"), a sync never tries to remove them, and switching one off is refused. A wiped machine still looks reset to the sync, though it puts these two back at every start. The machine's own descale profile is outside this app's safety bounds (a 0 degree setpoint, 200 s waits), so after you rename it or change it in the app, each sync reports it as not pushed ("outside the safety bounds") and leaves the machine's copy as it is; starring it works. Archiving a Recipe built on one of these profiles leaves it on the machine, and the Archive question says so.
- **At most ten starred profiles.** The machine refuses an eleventh. Starring one more than ten that are on the machine is refused with "The machine shows at most 10 starred profiles. Take a star off another first."; a sync stars the first ten in list order, takes a star off a profile past the tenth if the machine has one there, says it left the rest (the row says so too), and takes stars off before it puts any on.
- The Profiles page's star toast, `PUT /api/profile-board/{id}/starred` (409 `STAR_LIMIT`), `PUT /api/profile-board/{id}/on-machine` (409 `PROFILE_IS_SYSTEM`) and the row's new `kept_by_machine` field carry this. The simulator suite is pinned to firmware v1.10.0.

### Shots from firmware 1.10 without a scale no longer show the machine's estimate as a weight

- Firmware 1.10 logs the weight it is working with, which with no scale connected is its own flow estimate (and when a scale stops answering mid-shot, the estimate carries on from the last reading). The app read that as a scale's weight: every 1.10 shot looked as if it had a scale, with a yield, a cup flow and over- and under-target warnings made from a guess. The shot file says per sample whether a scale was really answering, and now a weight (and the scale flow beside it) counts only where it did. A 1.10 shot without a scale shows no scale, no yield from the machine's header and no cup flow, as every older shot without one does; a shot whose scale dropped out keeps its weights up to that moment and shows none after it (a gap, not a weight falling to zero), and has no final weight, since the header's figure then includes the estimate (a scale that answered to the end of the brew, or came up near it, keeps the header's; one that came up only after the stop did not weigh the brew, and the shot has no weights). A scale that came up part-way through the brew, with coffee already in the cup, leaves no baseline, so the shot shows no cup first drip and no gain for a phase whose start had no weight (one that answered while the cup was still empty keeps both). The estimated-weight line on the curve is unchanged.
- The machine copies that same figure into its own list of shots as the shot's volume, so for such a shot the app no longer takes it as the yield, the ratio or the spread's figure either. A dose out you typed on the machine's notes card replaces that figure on the machine, and is still used (a figure that differs from the header's weight, compared in the machine's tenths of a gram, is yours).
- Shots from firmware 1.9 and older are read exactly as before, and nothing already stored for them changes.
- **Shots the app could not read are read at the next start.** An app that did not yet read firmware 1.10's shot files kept every such shot aside as unreadable, with its bytes and no curve (the machine may have deleted its own copy since), and did the same with the older hardware-scale shot files. At start the app now reads those again: each one that parses becomes an ordinary shot, with its curve and numbers, and leaves the unreadable list; one that still does not parse stays as it was (a shot that an import of a JSON export set aside stays set aside until that file is imported again, with replace). They are not filed under a Recipe automatically (they may be old): they wait in the needs-a-Recipe inbox, and **Match by profile** on the Shots page files them when you want it. A 1.10 shot an earlier build of this app had already stored with the machine's estimate as its weights is put right at the same start. Nothing to do, and no database change.

### The word "Set" is a verb again in the messages that tell you to set a setting

- The Recipe rename had also rewritten the verb, so some messages read "Recipe `gaggimateHost` (and leave `deviceSyncEnabled` on) in settings". The sync refusal when no machine is configured, the three "no API key / no base URL is configured" messages of the LLM providers, the Device page's empty state and the button that records a designed Recipe's first version say "Set" again.

### Archive takes the Recipe's profile off the machine

- **The database changes (an upgrade step carries it; you do nothing).** What changes: nothing in the structure. Upgrade step 14 switches off the profiles of Recipes that are already archived: every profile on the list that is switched on and whose Recipe is archived is set to "not on the machine" (its star and everything else on the row are kept). Whether your rows are carried forward: every row is, nothing is lost or removed; only that switch changes, on the rows described. What you do: nothing. The next sync with Writes on (possibly the first one after the app starts) takes those profiles off the machine through the usual content check, the selected one last. To keep one on the machine, switch it back on from the Profiles page (it asks first) or unarchive its Recipe, which switches the profile on too.
- Archiving a Recipe used to leave its own profile on the machine, where every shot brewed on it landed under "needs a Recipe". Now **Archive switches the Recipe's profile off** in the same step that unpins its pins, and the next sync with Writes on takes both off the machine. The Recipe page asks first whenever something leaves the machine (the profile is switched on, or there is a pin), naming what goes by the names the machine shows, and adds a line when the profile is the one the machine has selected. With nothing to take off, Archive happens at once as before.
- **Unarchive switches the profile on again**, whether or not it was on before the Archive, and its toast says so ("the next sync puts the profile back on the machine"). The profile's star is kept the whole time. Pins stay off.
- The Profiles page says "Recipe: <name> (archived)" on the profile of an archived Recipe instead of "No Recipe", and switching such a profile on asks first (Switch on, Open the Recipe, Cancel): shots brewed on it would wait under "needs a Recipe". Unarchiving the Recipe instead files its new shots again and switches the profile on too; shots that already waited stay under "needs a Recipe" until you press Match by profile.
- `GET /api/recipes/{id}` gains `profile` (the machine's name for the Recipe's profile, whether it is on and whether it is the selected one), `POST /api/recipes/{id}/unarchive` answers with `profile_switched_on`, and the profile list's rows gain `archived_recipe` (id and name).

### A live Recipe always files its shots; Archive is the one off switch

- **The database changes (an upgrade step carries it; you do nothing).** What changes: the `recipes` table loses its `automatch` column (the "File matching shots here" / "Stop filing shots here" switch), and the `v_recipes` view stops serving it. Whether your rows are carried forward: every one is, with every other column unchanged. The only thing lost is the switch's off state on a Recipe that is not archived, and that is what this change removes: such a Recipe now files the new shots brewed on its profile. Shots already waiting under "needs a Recipe" are left there until you press Match by profile. An archived Recipe stays archived. What you do: nothing; the app backs the database up before the upgrade, as for every step.
- The switch was made for several Recipes sharing one profile. Since a profile has at most one Recipe there is nothing left for it to choose, so a Recipe is now simply live or archived. The `automatch` badge and the filing button are gone from the Recipes list, the Recipe page, the shots page's "needs a Recipe" menu and a shot's Recipe picker; the only state badge left is "archived". The Recipes list shows the newest first, with archived Recipes after the live ones when Show archived is on.
- An archived Recipe's page now has **Unarchive** where Archive was. The Recipe goes back to the Recipes list, with its versions, shots and conversations as they were, and files its profile's new shots again. Shots that arrived while it was archived stay under "needs a Recipe" (some may have been another bean brewed on the old profile), and Match by profile files them. Pins stay off: archiving took them off the machine, and you pin again if you want them. A profile keeps its Recipe while the Recipe is archived, so bringing one back never clashes with another Recipe.
- `PUT /api/recipes/{id}/automatch` is gone, and `POST /api/recipes` refuses an `automatch` field.

### A recorded outcome stays open to new shots

- **The database changes (an upgrade step carries it; you do nothing).** What changes: `recipe_versions` gains one trailing column, `outcome_counted_shots`, the number of counted shots (rated, not discarded) a version's recorded outcome was recorded on. Whether your rows are carried forward: every one is, unchanged. The new column is filled for a version whose outcome you accepted from the agent's card (the count the card was written on, taken from the newest accepted card that still says what the version says and was accepted at the moment the outcome was written) and stays empty for every other outcome, an outcome you typed by hand included, because nothing recorded how many shots it rested on; an empty count is true for them (it reads "not known") and nothing is lost. What you do: nothing; the app backs the database up before the upgrade, as for every step.
- A version's outcome is now the grade of its prediction **on the counted shots it was recorded on**. Every outcome you record, by hand or from a card, stores that number, and the Recipe page, the chat card and the agent all say how many shots were counted after it ("on 1 counted shot, 2 more counted since").
- The agent reads the same line, grades a recorded outcome again when shots were counted since, and proposes it on a card; accepting the card replaces the recorded outcome. A grade you dismiss while an outcome is recorded leaves the outcome as it is, and the agent hears of more shots only beyond those the dismissed grade was written on. Accepting the next version records a waiting grade only while the outcome is open; when one is recorded, the new grade is answered on its own card. When its grade is Inconclusive it asks for another shot on the same version and names the change it would make after it, and proposes the next version in the same answer only when you have said to move on. If a later change of the outcome by hand contradicts what an answered card says, the agent is told the outcome has since been recorded as something else.
- If you edited the `chat-recipe` prompt, it keeps your text and does not get the new grading rule until you reset it.

### A sour shot whose puck gives way is no longer told to run longer

- The shipped dial-in rules now check the flow before they offer more yield for a sour cup. A new rule, **rising_flow_before_yield**, says: when puck flow rises through the last phase (by more than about 20 %) while pressure holds or falls, or the resistance slope is clearly negative, the puck is giving way and the sourness comes from too little contact time; more yield would run extra water through the weakened puck and make the cup thinner and harsher, so control the flow instead (a flow-limited tail, a steeper decline, a bigger dose). The **hierarchy** offers yield only when the flow held roughly steady, and the **sour** rule no longer goes from "already fine" straight to "+5 g out". Before, a sour light roast whose grinder could not go finer was told to add 5 g of yield while its flow was climbing through the decline.
- A new rule, **always_propose_a_change**, says that whenever the agent says what to do next it offers a change, and says separately whether puck prep explains the data. Puck prep is never the answer in place of a proposal. The hierarchy's puck-prep item, **distribution_before_tamping** and **astringent** say the same, and so does the Recipe conversation's prompt, where a repeat shot now always comes with the change the agent would make after it.
- The grind increment rule tells the agent to read the grinder's step size and how far it can still go finer from your notes on the grinder, and to ask when they are not there rather than assume a step. Write them in the grinder's notes on the Hardware page (for example "finest usable setting 1, smallest step 0.5") and every conversation reads them; there is no separate field for them.
- Every roast's temperature window now says that a brew temperature the roaster states for the bean takes precedence over the window, and the sour/bitter temperature nudge starts from the roaster's figure when there is one.
- A rule you edited on the Knowledge page keeps your text; the new defaults reach every rule you have not edited at the next start. Nothing in the database changes.

### Add a general insight, from the agent or from your own message

- **The database changes (an upgrade step carries it; you do nothing).** What changes: the `knowledge_insights` table gains one trailing column, `from_message_id`, the message of yours a general insight was requested from or saved from. Whether your rows are carried forward: every one is, unchanged, and every existing insight reads "no message", which is true of each since none was ever made from one. What you do: nothing. A backup is written before the upgrade, and the first start upgrades the database.
- When you tell an agent to remember something everywhere, or to always or never do something, it can now ask for a **general insight** on a card in the conversation. The card quotes your words, shows the sentence it proposes and what it applies to (this Recipe's own bean, grinder, roast, process or origin, or nothing for every Recipe), and says how many Recipes it reaches now. You can change the words and what it applies to, then press Add, or Dismiss. Nothing is saved until you press Add, and the agent hears your answer at its next message. It is refused without a quote, at least a phrase long, of something you wrote in that conversation: a card's own "Accepted:" or "Declined:" message is not your words.
- Under each of your own messages, **Save as general insight** keeps your words (or your edit of them) as a general insight, with the same choice of what it applies to. The message then shows "Saved as general insight #N" with a link to the Knowledge page.
- The Knowledge page's **Write one yourself** uses the same picker instead of the JSON box. An empty scope still applies to every shot.
- A general insight in what the agent is told now says who it is from: `your note` for one you wrote or added, `from Find patterns` for an approved pattern. The agent follows a note of yours and says so in words when the shots contradict it. If you edited `chat-recipe`, `chat-general`, `chat-design` or `fragments/chat-rules` in Settings → Prompts, you keep your text and do not get the new rule sentences; reset the prompt to get them.

### Replace or delete a general insight by telling the agent

- **The database changes (an upgrade step carries it; you do nothing).** What changes: the table that holds the agent's proposals to delete an insight no longer insists that every proposal belongs to a Recipe, because a general insight belongs to none. Whether your rows are carried forward: every proposal is, in every state, with the same number and the same Recipe. What you do: nothing. A backup is written before the upgrade, and the first start upgrades the database.
- When you tell an agent that a general insight is wrong or no longer wanted, it can now put a card in the conversation: **Replace** (the request card says "Replaces #N", shows the old words and how many Recipes it would reach, and Add deletes the old one and adds the new one in one step) or **Delete general insight #N?** (Keep or Delete, with your quoted words and the agent's reason). Nothing changes until you press the button, and the old insight stays and is told to every matching conversation until then. Both are refused without a quote, at least a phrase long, of something you wrote in that conversation, and only for a general insight that conversation is told. The agent never asks for either because of shots.
- Delete now also leaves the insight alone, and says so ("It was changed since the agent asked: nothing was deleted."), if its words were edited after the agent asked. This applies to a Recipe's insights too.

### A Recipe's own insights come before the general ones

- In a Recipe's conversation, the Recipe's own insights now come before the general ones, and a Recipe insight saying a general one does not hold here wins.

### A general conversation on the Claude Code provider has its tools again

- On the Claude Code provider, a conversation that is not about a Recipe had no tools at all: the archive's tool server refused to start whenever it was told which conversation it served without a Recipe, and the CLI reported it as failed. The agent there could not read shots, query the archive, draft a profile, or ask for a general insight. The server now starts for a general conversation and files that conversation's cards under it. It still refuses a conversation that belongs to a Recipe, or one that does not exist. The other providers were not affected. Nothing in the database changes.

### A grinder says which way its numbers run

- **Breaking: the database changes (an upgrade step carries it; you do nothing, but check your numbered grinders).** What changes: a grinder's "Steps are" no longer offers plain "numbers". It offers **numbers (lower is finer)** and **numbers (lower is coarser)** instead, beside clicks, microns and free. The allowed values are part of the `grinders` table, so the table is rebuilt. Whether your rows are carried forward: every grinder keeps its id, name, model, burrs, notes and date, and everything that refers to it still does. A grinder on "numbers" becomes "numbers (lower is finer)". That cannot be read off the old value, which never said which way the dial runs. It is the common dial, and it is what the agent assumed before. What you do: nothing to start the app. The first start backs the database up (`upgrade-backup-L8-…`) and upgrades it. Then open Hardware and switch any numbered grinder that grinds finer at a higher number to "numbers (lower is coarser)".
- The Hardware page and the New Recipe dialog name a numbered grinder's direction in those words.
- Every conversation now reads the grinder as its record describes it: name, model, burrs, which way its dial runs ("a LOWER number grinds FINER"), and your notes on it, whole. Before, no conversation saw the notes, so the agent said "assuming lower number means finer" although your notes said so. A Recipe's conversation and a design get their own grinder near the top of what they are told. A general conversation, which was told of no grinder at all, now gets every grinder in the kitchen. The New Recipe starting point gets the direction and the notes too. The shared chat rules tell the agent that the grinder's record says which way the dial runs, and never to write "assuming". If you edited `chat-general` in Settings → Prompts, you keep your text and get no grinders until you reset it, because the list arrives through the new `{{scope}}` at its end. If you edited `chat-recipe`, `chat-design` or `fragments/chat-rules`, the grinder still reaches the first two through their `{{scope}}`, but the new rule sentence does not.

### Every conversation reads the whole bean, and the roaster's brew numbers rank above the rules

- The conversation that designs a new Recipe now gets the bean's description whole, and its notes. It used to get the first 300 characters of the description and no notes, and a roaster's text usually puts the brew advice last, after the farm and the tasting notes. A light Ethiopian the roaster brews at 90-91 °C was designed at 94 °C from the generic light-roast rule, with the advice never seen.
- The design conversation and the New Recipe starting point now put the roaster's numbers for the bean (temperature, dose, ratio or yield, shot time, as the description gives them) ahead of the generic rules and other beans' Recipes. Only the numbers you chose and this bean's own Recipes outrank them. The agent cites them as the roaster's and says where it departs from them. A roaster's grind setting is not taken, since it belongs to their grinder. If you edited the `chat-design` or `starting_point` prompt in Settings → Prompts, you keep your text and do not get this rule; reset the prompt to get it.
- Every conversation can now read the bean's description and notes, not only the design. A Recipe's conversation gets both whole near the top of what it is told, and `get_recipe` returns the Recipe's bean with both, so a general conversation reads them too. In a Recipe's conversation the roaster's numbers rank below that Recipe's shots and your ratings and above the generic rules: the agent names them when the shots point that way and never moves a number back to the roaster's against what the shots say. If you edited `chat-recipe` or `chat-general` in Settings → Prompts, you keep your text and do not get the new sentences; reset the prompt to get them.
- A shot review now reads the bean of the shot's Recipe: its description, often the roaster's text, and your notes on the coffee, whole. It may say in words that a shot ran away from one of the roaster's numbers ("hotter than the roaster brews it"), never as a fault on its own and never with a figure. It still never sees what you thought of a shot. Reviews made before this keep what they were told. If you edited `review` or `review-user` in Settings → Prompts, you keep your text and the bean is not shown; reset the prompt to get it.
- Find patterns now reads each Recipe's bean description and your notes on it, whole and once per bean (a later Recipe of the same coffee points back to the first). The run is told they say what the coffee is: a pattern still comes only from confirmed insights, and a scope still names only the listed attributes. If you edited `patterns` or `patterns-user` in Settings → Prompts, you keep your text and do not get the new rule; reset the prompt to get it.

### The agent asks for changes to a signature, and a draft says what it breaks

- **Breaking: the database changes (an upgrade step carries it; you do nothing).** What changes:
  one new table, `signature_change_requests` (the changes an agent asks for, each with its status
  and, once approved, the expectations it wrote), and one trailing column on `profile_drafts`,
  `affected_expectations_json` (the carried expectations a draft's patch touches). Whether your
  rows are carried forward: all of them, unchanged, because nothing existing is altered; the new
  table is empty, which is true of every database (nobody could ask before), and every existing
  draft reads "none flagged", which is true because no flag was ever worked out for it. What you
  do: nothing; the first start backs the database up (`upgrade-backup-L7-…`) and upgrades it.
- The agent can no longer be told "I cannot change that" and left with words only. It cannot
  replace, retire, re-tier or put back an expectation (or a rejected different limit of a Recipe
  version) by itself, as before, but it can now **ask** with `request_signature_change`: a card in
  the conversation shows each change with the agent's reason, how many of the version's shots fail
  the check now and after, and a line when a change loosens a check that an open prediction is
  graded under. Nothing changes until you press **Approve**; Decline changes nothing, and the agent
  is told your answer at its next message and may ask again. Approving uses what you already have
  on the Profiles page: a replaced or retired expectation appears under Rejected with the agent's
  reason and a Restore, so undoing it is Restore plus Reject on the new one. A request goes stale,
  and says why, when you reject, restore or re-tier a row it names, when a newer request names the
  same row, when the same expectation is added another way, or when another different limit
  comes into force on the Recipe version a request would put one back on.
- A draft that changes the profile now says which of the base's expectations it touches (the
  temperature, a phase's pressure, flow, weight or pumped target, its duration or what ends it),
  with the cause in words, and the agent may revise them in the same draft. The draft's card lists
  them with the revision ("in this draft: at least 91.5 °C" or "kept as it is"); the changes are
  applied when you approve the draft, and declining the draft drops them. The base version's
  expectations are never touched, so old shots stay judged by the limits they were brewed under.
- A person who edited the `chat-recipe` or `chat-design` prompt keeps their text on boot and so
  does not get the new sentences about asking for a signature change and preferring the setpoint
  offset; the tool descriptions carry the same rules either way.

### The agent can ask to swap the different limit a Recipe version has in force

- A Recipe version has one different limit (an override) in force at a time, so the agent could
  not move it to another expectation: it could only say so in words. It can now ask with
  `request_signature_change` and a `replace_override` change, in a Recipe conversation: a card
  shows `Replace limit · <Recipe> v2.3 · <expectation>`, the limit now and the one asked for
  (both expectations when they differ), how many of the version's shots fail now and after, and a
  line when the new limit is looser than the one judging those shots. Approve rejects the old
  limit with the agent's reason (the Recipe page lists it under Rejected) and puts the new one in
  force, in one step, and a swap to another expectation hands the old one back to its profile's
  limit (the card counts the shots for both); a swap is only for the profile version the Recipe
  version brews. Decline changes nothing. It goes stale, with the reason, when you reject or
  restore the limit, another limit comes into force, or either expectation is rejected or moved.
  A person who edited `chat-recipe` keeps their text and so does not get the sentence about it;
  the tool descriptions say it either way. No database change.
- The card's "stays in force" lines for a replaced or retired limit now list only the limits that
  bound the same side (floors under a floor, ceilings under a ceiling, both under a range).

### A signature limit can follow the profile's temperature

- A temperature expectation can now be written as a distance from the shot's own profile
  temperature (`offset_from: "profile_temperature"`): "lowest temperature in the hold, at least
  2 °C below the setpoint" holds at 93 °C as it did at 95 °C, so changing the profile's
  temperature no longer leaves a floor written for the old one. A profile that states no
  temperature (the machine's 0) gives "not measured: the profile states no temperature". It is
  not combined with a share of a weight, and reads a level (lowest, highest, mean, at the start
  or at the end), not a change or a rate. The agent is told to prefer it for temperature. No
  database change; the limit is a key inside the stored expression.

### The stars are the judgement, and Discard is its own column

- **Breaking: the database changes (an upgrade step carries it; you do nothing).** What changes:
  `shot_judgements.decision` (Keep / Improve / Discard, shown as Good / Bad / Discard) is replaced
  by `discarded`, a yes-or-no, and the SQL views `v_shots` and `v_judgements` serve `discarded`
  where they served `decision`. Whether your rows are carried forward: all of them are, argued
  from what the change does to each. A discarded shot stays discarded and keeps its stars. A shot
  that was labelled Good or Bad and has a rating anywhere (your verdict's, the machine's notes
  card, or its index) keeps that rating and loses the label, because the rating already says it.
  A shot labelled Good or Bad with no rating anywhere gets your verdict's rating written for it,
  4 stars for Good and 2 for Bad, so what you said is not lost. What is lost: a label that
  contradicted the stars (a Good on a 2 star shot) now reads as the stars say. A rating the step
  wrote is yours, not the machine's, so it reaches the machine only if you choose it on the Sync
  page, as any rating of yours does. What you do: nothing. The step runs when the app starts,
  after the automatic backup (`upgrade-backup-L6-…` in the data folder).
- **Changed: a shot's stars are its judgement, and Good, Neutral and Bad are the words for them.**
  Four or five stars is Good, three is Neutral, one or two is Bad, using the rating the Rating
  column shows. Nothing is stored for it and nothing can be chosen as it. Wherever shots are
  counted it is read this way: the Recipe page's counts ("2 Good · 1 Neutral · 1 Bad ·
  1 Discarded"), the gold standard (Good shots), what a prediction can be graded on (any rated
  shot that is not discarded, so a three-star shot counts), the way back to a version that worked
  (the nearest earlier version with a Good shot), the agent's opening context and tools, and the
  shot information's Label line ("Good (4★)", "Neutral (3★)", "Bad (2★)", "from the machine's
  rating" when the rating is not yours, "Discarded", "not rated"). The shot search's `label`
  takes good, neutral, bad or discard, and the Decision vocabulary is gone from `/api/vocab`
  (`rating_bands` replaces it). The Label item keeps its place in your Shot information tiers.
  If you edited the chat-recipe prompt under Settings, you keep your text and its old words (Keep,
  Improve, labels); reset that prompt to its default to read the new ones. The chat-design prompt
  is unchanged.
- **Changed: Discard is its own column.** The Decision column is gone. The shots table's first
  visit shows Recipe, Time, Duration, Yield, Curve check, Rating, Balance, Discard and AI Review.
  Discard reads "Discard" until you click it, then a red "Discarded", and a click on that clears
  it. The stars are coloured by their band: green for Good, grey for Neutral, amber for Bad. A
  layout you saved is brought along once: Decision becomes the stars (unless they are
  shown) and Discard goes after Balance. The judgement form has a separate "Discard this shot"
  switch in place of the Good / Bad / Discard choice, so a phone, which hides the Discard column,
  can still discard.
- **Changed: a version's prediction is always shown.** There is no "Show prediction" button and
  nothing is hidden until you have judged the shot, on the shot page, in the shots list's panel
  and everywhere else.

### The machine shows the Recipe's version in the profile's name

- **New: a profile a Recipe brews shows the Recipe's current version after its name on the
  machine** ("Alma Lever v1.3"). The profile's own name, the one you see and edit in the app, never
  carries it, so the version follows the Recipe and not a name you typed. Every new current
  version (a grind, dose or yield change, an accepted proposal, going back) renames the profile's
  file in place at the next sync with Writes on: the same file, with its star, selection and shots
  kept. With Writes off nothing is sent and the row says "Becomes Alma Lever v1.4 on the machine at
  the next sync" until Writes are on. An archived Recipe keeps its last version on the machine; a
  profile with no Recipe, and a pin's copy, keep their own name. Two files may be called the same
  (a pin of the version the Recipe is on), and a new or renamed profile may not be called what
  another profile is called on the machine. Shots already brewed keep the name they were brewed
  with, and a shot filed under a Recipe version and brewed under the name and a version is not
  shown as "brewed as" anything.
- **What you do after updating**: nothing. At the first sync with Writes on, every profile that has
  a Recipe is renamed in place on the machine (for example "Alma Lever" becomes "Alma Lever v1.3");
  nothing in the database changes, so there is no upgrade step.
- **Not handled**: a fresh or restored database, or an import, that meets a machine file already
  called "X v1.4" has no record that the app added the version, so the profile keeps "X v1.4" as its
  name; rename it to fix it.
- **Also worth knowing**: an import links a shot to a profile by name only when the shot carries no
  machine id, so a shot brewed as "X v1.4" that comes in that way is not linked by its name. A
  Recipe profile the safety bounds refuse to push, or whose save did not read back, keeps its old
  name on the machine, and its row says why, as for any refused push.

### Good, Bad and Discard, and a decision from the rating

- **Changed: the labels are Good, Bad and Discard.** What was Keep is Good, and what was Improve
  is Bad. Discard is unchanged. Only the words changed: no stored label is touched and
  nothing needs doing, because the stored values are still keep, improve and discard. The agent
  speaks the new words too: the Recipe and design prompts, the tool descriptions, the opening
  context ("5 Good shots on the line being brewed"), the counts beside each version and the
  shot information's Label line. The shot search's `label` takes good, bad or discard. If you
  edited the chat-recipe or chat-design prompt under Settings, you keep your text, and so its
  old words (Keep and Improve): nothing rewrites them, though the tool descriptions and the
  context the agent reads use the new ones; to get the new wording, reset that prompt to its
  default.
- **New: a shot you rated but did not label is Good or Bad by its rating.** Three stars or more
  is Good, one or two is Bad, using the rating the Rating column shows (your verdict's, then the
  machine's notes card, then the machine's index; 0 means unrated). A label you chose always wins,
  so a Bad shot with five stars is Bad, and a Discard with five stars stays out of the counted
  shots; Discard is never worked out from a rating. This is what the agent reads as Good or Bad
  everywhere it asks: the gold standard, the counts, whether a prediction can be graded, the
  way back to a version that worked, and the shot search. The shot's Label line says where it
  came from ("Good (from the 4★ rating)"). A shot with neither a label nor a rating is "not
  labelled". The SQL views the agent can query still hold only your verdict, which includes a
  rating copied from the machine's notes card when the verdict was created from it, but not a
  rating that lives only on the machine's index or a notes-card rating that arrived after you had
  typed a verdict; so a count of Good and Bad in SQL can differ from the app's for those shots, and
  the schema notes say so.
- **New: the shots list serves the rating's decision and the balance.** Each row carries
  `derived_decision` (set only when you stored no decision) with the rating it came from and where
  that rating sits (`decision_rating`, `decision_rating_source`), `judgement_balance` (your verdict's
  balance) and `balance` (the machine's notes card, when it holds sour, balanced or bitter) for
  the screens to draw.
- **Changed: the Recipe page and the grade card say Good and Bad.** The Recipe page says "Good
  shots", the counts read "2 Good · 1 Bad", and when a prediction cannot be graded the page, the
  grade card, the API and the agent say what is missing: no Good or Bad shot yet. A discarded shot
  does not count, however it was rated, and rating a shot is enough.

### Decision and Balance on the shots table

- **Changed: the Decision column says Good, Bad or Discard, and shows what the rating says.** A
  filled button is your choice, as before (a click on it clears it). An outlined Good or Bad is
  what the shot's rating gives when you chose none (3 stars or more is Good, 1 or 2 is Bad); hover
  it to see which rating it came from (yours, the machine's notes card or the machine's index), and
  a click stores it as your own. Your verdict's decision control on the shot page and in the open
  row does the same, and saves with its button.
- **New: a Balance column** with Sour, Balanced and Bitter. A filled button is your verdict's
  balance; an outlined one is the machine's notes card, shown only when you gave none (outlined
  means "not your choice yet", as for Good and Bad), and a click on it keeps it as yours. A click
  sets, a click on the filled one clears, and it never changes the rating or the decision.
- **Changed: the default columns.** A first visit shows Recipe, Time, Duration, Yield, Curve check,
  Decision, Balance and AI Review. Rating (the stars) is no longer on the default row, because a
  rated shot shows its Good or Bad in Decision, and Profile is not either, because the Recipe
  already names it; switch either on in the column chooser. Review is renamed **AI Review** and sits
  last, just before Flags. If you never changed the columns you get the new row; a layout you chose
  is kept as you made it, except that a layout you saved earlier is brought along once: Rating
  becomes Balance (or is just hidden when Balance is already shown) and Profile is hidden. Change
  either back in Columns and it stays.
- **Changed: a balance copied from the machine is only one you set there.** The machine's notes
  card starts its balance on Balanced whether or not anyone touched it, so a copied "Balanced" said
  nothing about the cup. A verdict made from the card now takes Sour or Bitter from it (the
  machine never starts on either) and never Balanced. The card's balance still shows, outlined, in
  the Balance column and now also in the Balance field of the judgement form on the shot page and
  in the open row, and a click on it keeps it as yours. Balanced on the card only is not a reason
  to make a verdict, as before. The agent's SQL views hold only a balance you set, and its schema
  notes say a copied balance is only Sour or Bitter.
- **What changes in the database:** no table or column changes. The database moves to level 6, and
  the one step clears a Balanced on a verdict that was copied from the machine and not edited since,
  and on any verdict whose shot's machine card also says balanced. The second part exists because
  saving a copied verdict from a cell or the form carried its Balanced along, and after that it
  cannot be told from a choice.
- **Carried forward:** every row, with everything else on it as it was (rating, notes, doses,
  decision, last-changed time). A Balanced you picked on a shot whose machine card also says
  balanced is cleared too, because it cannot be told apart from the card's default; it still shows
  outlined from the card, and one click fills it again. A Balanced on a shot with no card or with a
  Sour or Bitter card stays, and so does a Sour or Bitter you set or copied from the card.
- **What you do:** nothing. The step runs at the first start, after the automatic backup, all or
  nothing. A backup taken before this release is upgraded when you restore it, by the same step.

### A drink and drink notes on every Recipe version

- **New: a Recipe version says what it is for.** The **drink** is what is added to the shot after
  it leaves the portafilter: Espresso, Americano, Cappuccino, Latte or Other. The **drink notes**
  say how the drink is made around the shot, in your words ("oat milk, about 150 ml; one pump of
  vanilla"). Both belong to the version, and the next version keeps them until someone changes
  them. A new Recipe needs a drink, and so does a suggestion or a design the agent is asked for;
  Duplicate Recipe copies both. Changing the drink is a change like any other, and suggests a
  major version ("the drink changes"); you still pick.
- **New: the drink on the screens.** New Recipe has a **Drink** choice, with Espresso chosen to
  begin with and what each drink covers under it, and a **Drink notes** field; the suggestion and
  the design use the same two. A Recipe's card, its page heading and each version in the log show
  the drink as a coloured badge (the word is always printed), and the notes appear under the
  heading ("Drink notes: …") and as one line on the card, cut at the card's edge with the whole
  text on hover. The log names a change as "Drink: Espresso → Cappuccino · notes added". **Change
  something** starts Drink and Drink notes with the current version's values, because an empty
  field there means "keep it" and could not say "remove the notes": only what you changed is
  recorded, picking another drink ticks Major change with "suggested: the drink changes" (you can
  untick it), and clearing the notes removes them. A version that states no drink offers "Not
  stated", and keeps it unless you pick one. The change card in the chat shows the drink and the
  notes first, Duplicate Recipe shows what it copies, and the shot page puts the badge beside
  the Recipe name. The shots table has a **Drink** column, off by default: switch it on in the
  column chooser (after Recipe). It shows nothing for a shot filed under no Recipe or under a
  version that states no drink, and hides on a phone like Recipe does.
- **New: the agent knows the drink.** A Recipe conversation, a design, a starting point and a
  review are told the drink, and are handed the knowledge base's entry for it whole (so an entry
  you edited is the one read). It is kept apart from the retrieved excerpts, which never repeat it.
  `propose_recipe_version` can change the drink and the notes; `propose_initial_recipe` does not,
  since you chose the drink in the dialog. A drink nobody stated is never mentioned.
- **New: four knowledge entries**, Espresso, Americano, Cappuccino and Latte (Other has none), each
  saying what the type covers, what the shot has to do in that cup, what that tends to mean for the
  recipe, what tastes wrong and what it points to, and how the notes matter. The drink text that
  was in the milk document ("Espresso Drinks": the format recommendations and the drink
  specifications) moved into the Cappuccino and Latte entries, and the line telling the reader
  never to adjust the shot for milk is gone, because the entries say the opposite. The seed
  refreshes entries you have not edited and never deletes: **if you edited the milk document, your
  copy still has the "Espresso Drinks" section; delete it by hand.** If you edited the review or
  the starting-point user prompt, it does not have the new `{{drink}}` variable until you add it
  (or reset the prompt); until then the drink's entry is not handed over, and reaches the model
  only if the usual search for reference passages happens to pick it.
- **Changed: the rule for ratios of milk drinks and ristretto** (`ristretto_and_milk`) now applies
  to Cappuccino and Latte recipes only, through a new `drink:` signal that a review and the chat's
  `get_rules` carry. Its text is unchanged.
- **API:** `POST /api/recipes` needs `version.drink`; `POST /api/recipes/design` and
  `POST /api/starting-points` need `drink`. Versions, the Recipes list, the shots list and detail
  (`recipe_drink`), the proposal's change lines, `GET /api/vocab` (`drinks`) and the query views
  (`v_recipe_versions`, `v_shots`) serve them. The shot information gains the items "Recipe drink"
  and "Recipe drink notes", left out of the chat by default like the other Recipe items.
- **What changes in the database:** the versions table gains two trailing columns, `drink` (empty,
  or one of the five) and `drink_notes` (empty by default), and the two views that show a version
  are made again to carry them.
- **Carried forward:** every row, with "no drink stated", which is true of every version made
  before. No drink stated is not Espresso, and nothing is filled in for you.
- **What you do:** nothing at start. The upgrade runs at the first start, after the automatic
  backup, all or nothing. If you want your existing versions marked Espresso, that is a one-off
  command the maintainer gives separately; the app does not ship one.

### Sets are now Recipes

- **Changed: what the app called a Set is now a Recipe**, everywhere you read or type it: the page, the list, the buttons, the chat, the prompts, the shots table's column and the address bar (`/recipes`, `?recipe=`). A Recipe is still one bean on one grinder with one profile, versioned. The word recipe no longer also names a version's grind, dose and yield; where the docs mean those they say the numbers.
- **Changed: the Spread line counts settings.** "From 9 repeat shots of 3 recipes" now reads "at 3 settings" (each is one grind, dose, yield and profile version), on the Recipe page and in what the agent is told, so it cannot be read as three Recipes.
- **What changes in the database:** every table, column, index and view named for Sets is renamed for Recipes (eight tables, eighteen columns, twenty-two indexes, four views), and the old names are rewritten wherever the app stored them inside its own documents: what an insight rests on, a pattern proposal's sources and skipped list, a starting point's output, a pattern run's dropped counts, and the action on a profile draft's outcome.
- **Carried forward:** every row. A rename changes no value, so nothing is derived or lost, and the row ids are the ones they were.
- **What you do:** nothing. The upgrade runs at the first start, after the automatic backup, all or nothing. A backup taken before this release is upgraded when you restore it, by the same step, and the restore preview says so.
- **Prompts you edited keep your text.** The upgrade changes only the tool names and the two variables inside them (`set_insights`, `similar_sets`) and renames the `chat-set` prompt to `chat-recipe`; the words around them, including "Set", stay yours until you reset the prompt.
- **Old links keep working.** `/sets`, `/sets/<id>` and `?set=` redirect to the Recipe, and the shots table reads its saved column choices and widths under the new names (they are saved under those names the next time you change one).
- **The agent's tools are renamed** (`get_recipe`, `list_recipes`, `list_recipe_shots`, `propose_recipe_version`, and the `GAGGICLANKER_MCP_*` scope variables). This matters only to an MCP client you configured by hand, which has to use the new names. Old chat transcripts keep the names they were written with and still read correctly.

### Duplicate Profile, and Duplicate Set

- **Changed: "Edit a copy" on a profile version is now Duplicate Profile.** The dialog is titled
  "Duplicate <original>" and has a **Name** field of its own, empty and required; the name is set
  there alone and the JSON no longer carries a `label`. **Save** adds the new profile to the list,
  switched on (the next sync with Writes on puts it on the machine), instead of leaving a proposal
  to approve. A duplicate is always a new profile: the original's name, or any other profile's, is
  refused under the field, so editing a version by hand into a new version of the same profile is
  no longer offered here. A number the safety policy would move blocks the save.
- **New: New Set lists the profiles that already have a Set**, after the free ones and with their
  Set's name, under "Has a Set: picking one duplicates it". Picking one opens Duplicate Profile on
  its active version; saving the duplicate adds it and selects it in the picker, and the recipe
  fills from it as from any pick.
- **Changed: "Duplicate as a new Set" is now Duplicate Set**, on the Set page, the Pinned card and
  a pinned profile on the Profiles page, so each "Duplicate" says what it copies.
- Nothing changes in the database.

### New Set's name field, and a design that keeps the numbers you typed

- **Changed: the New Set dialog starts with an empty Name field.** It fills itself in as
  "<bean> (<grinder>)" once both are picked (its placeholder says so), follows a later bean or
  grinder pick, and is never replaced once you type in it. This is the name the form and Design
  it with the agent both send, so the design's "Called … unless you name it above" line is gone.
  A Set started from the form with a grinder is now called after the bean and the grinder; with
  no grinder and no name typed it is still the bean's name.
- **Changed: a Set named for you is "<bean> (<grinder>)"**, such as "Präsident (Red Mignon
  Specialita)", where it was "<bean> on the <grinder>". That is the name the dialog fills in, the
  name a design gets when the field is left empty, and the name an accepted suggestion gets.
  Existing Sets keep the names they have.
- **Changed: Design it with the agent keeps the grind, dose and yield you filled in.** They were
  not sent before. Each one filled in is stored with the design's brief and the agent is told to
  propose exactly it and work out only what is left empty; the Set page shows them under the
  brief as "Keeping". The intent is still not sent. Nothing changes in the database: the brief is
  JSON on the Set, and a design started before reads as having all three left to the agent. The
  line reaches the agent through its context, so an edited `chat-design` prompt gets it too.

### Sets is a row of its own, and its page says what a Set is

- **Changed: the sidebar is Shots, Chat, Sets, Profiles, Brew setup, Settings.** Sets moved out of
  Brew setup to a row of its own (`g e` as before); Brew setup keeps Beans, Hardware and Taste
  wheel.
- **Changed: a Set is one bean, not one bag.** The Sets page's subtitle, its empty state, the New
  Set dialog and the bean picker said "bag"; a second bag of the same coffee is the same Set.
- **Added: "How a Set works" on the Sets page.** What a Set names, how it follows its profile (and
  why it has no temperature of its own), how shots are filed under it, what a version is, and
  when to start, duplicate or archive one. It is open while no Set is being dialled in and closed
  once one is; opening or closing it by hand is remembered in this browser. Nothing changes in
  the database.
- **Changed: the agent says bean, not bag, for what a Set is about.** The General chat sends "a
  bean nobody has brewed yet" to New Set's design path, the starting point is asked about a
  coffee and its bean's facts, and the Set chat names "a new bag of the same bean" among the
  causes outside the record. The API's summaries for beans and starting points say bean too.
  "Bag" stays where it means the packaging (what a bag prints, a fresh bag). Nothing changes in
  the database.

### The Profiles page names the version a profile's Set is on

- **Changed: a profile with a Set reads "Set: <name> v1.3", not only the Set's name.** The label
  is the Set's current version, as a pinned copy already reads "Pinned: <name> v1.2". Nothing
  changes in the database.

### A profile keeps one id on the machine

- **Changed: a sync saves a profile over its own file on the machine, and files are matched by
  id.** A new version of a profile used to be saved as a second file, with the selection and the
  star carried over and the old file deleted. Now the profile's own file is saved over, in place:
  the profile keeps its machine id, and the machine keeps its star, its selection and the startup
  setting for that id, so a sync writes one save and nothing else for a new version. The save is
  guarded like a delete: a fresh load immediately before it must show exactly what the app last
  recorded for the file, so a profile edited at the machine is never saved over (it is a conflict,
  as before). A read-back that does not match puts the recorded document back on the same file
  (before, both files stayed on the machine). A profile with no file on the machine gets a new
  one. A new version is never linked to a shot brewed before it: before a save over a file the
  sync waits while the machine is running a shot (the profile is saved at the next sync), pulls
  the machine's shots (and again when it announced one since), links what the pull stored
  unlinked to the version the file holds now, and saves nothing over a file when that pull did
  not complete, which includes a machine that served no index while the archive holds shots from it; a shot that starts during the save
  itself, or ends while the machine's connection is down between the pull and the save, is what
  this cannot cover.
- **Changed: a file is a profile by its id, not by what it holds or what it is called.** A file
  the app has never seen joins the list as a profile of its own, under its own name; when a live
  profile already has that name it joins as "<name> (2)" (or the next free number) and the next
  sync saves that name over the file. A second file with a profile's content is therefore a
  profile, no longer "another file for" it, and files that carry a profile's name with other
  content are no longer a conflict. After a machine reset, once you resume, a file with the brew
  of a profile that lost its file (or of any version it has had) is attached to that profile,
  and the next sync saves its active version over it.
- **Changed: a profile's name and its brew are decided separately on its own file, and a rename
  goes both ways.** A name only the machine changed (somebody renamed the profile at the machine)
  is taken by the profile at the next sync, with Writes on or off, with nothing written to the
  machine and no new version; a name only the app changed is saved over the file at the next sync
  with Writes on ("Will be renamed on the machine at the next sync"); a name both sides changed,
  or a machine name that is another profile's, is a conflict like any other, and nothing is
  written for that profile until you choose a side. Before, any name difference on a profile's file
  was a conflict. A brew the profile never had is still a conflict, and covers the name. The
  conflict view carries the names in play (the app's, the machine's, the one last recorded).
- **Added: a profile can be renamed** (`PUT /api/profile-board/{id}/name`). It changes the
  profile's name and nothing else: no version, draft, Set or pin is written, a pinned copy can be
  renamed too (a pin freezes the brew, not the name), and it works with Writes off. An empty name
  is refused, and so is a name another profile has (case ignored; changing only the case is a
  rename); the machine gets the name at the next sync with Writes on. Renaming a profile that is
  in a conflict about its name alone keeps the app's side of that conflict. Only a person renames:
  no chat or MCP tool does.
- **Added: renaming, and what the sync does with names, on the Profiles page and the shot page.**
  An open profile shows its name with a Rename button that opens a Name field (Enter renames,
  Escape cancels, a refusal is shown under the field); a pinned copy has it too. A row says "Will
  be renamed on the machine at the next sync" after a rename, and after a sync that took the name
  somebody gave the profile at the machine it says "Renamed on the machine from <name> at the sync
  of <time>" under "On the machine" until the next sync. A name the machine gave that another
  profile has, or a name changed on both sides, is a line with its two choices on the row (Keep
  <name> or Rename to …, Keep <name> or Keep <other name>); a conflict about the brew keeps the
  side-by-side panel, which now names the profile on each side. A shot's page names its profile as
  it is called now, linked to it, and, when the machine called it something else at the time, what
  it was brewed as.
- Database: no change.

### A Set has one profile

- **Changed: a Set has exactly one profile, and follows it.** A profile belongs to at most one
  Set. New Set takes only a profile with no Set (a taken one is refused, with the advice to
  Duplicate the Set and start on a copy; the picker lists the profiles the Profiles page shows
  with no Set, each by its active version, and the machine files no profile stands on yet, which
  is all there is while Writes are off: such a Set has its profile once the list adopts the
  file), Add a version has no profile choice (a Set that has
  none, a design or an old Set, picks one there), and a Set chat's
  profile draft is always a change to the Set's own profile. Whenever the Set's profile gets a new
  active version (a change put on the list, Make active, Keep the machine's after an edit on the
  machine, or a pinned profile's edit kept from the machine), the Set records a new minor version
  in the same step; making an older Set version current makes its profile version active without
  adding a version. A shot is filed under the one Set that brews its profile, so the matcher has
  no ambiguous outcome any more. A pinned profile in conflict now offers both sides; keeping the
  machine's gives the Set's profile its own version of that brew, and the pin then names the new
  Set version, and the pin names the machine's version. Going back to an older Set version moves
  its profile back too (the next sync puts it on the machine). Putting a draft for a Set is gone:
  the Set follows the put.
- **Database change, carried forward at the next start.** What changes: a Set gains the profile
  it brews, with a unique index, and the columns that recorded a pending Set recording at the
  next sync, the pushed device profile of a Set version and the cleared Set versions of a draft
  are dropped. Whether rows carry forward: all of them do, because a Set's profile is the one its
  versions already name. Where two Sets shared a profile, the Set whose current version brews the
  profile's active version (else the newest Set) keeps it, and the other gets a copy of the
  profile, versions and signatures, named "profile — Set", switched off and unstarred (each copied
  version carries that profile's name, so switching the copy on puts it on the machine under its
  own name); its shots keep their versions and nothing on the machine changes. Of several Sets
  that had no profile and shared one version no profile owns, the keeper keeps it and the others
  get a copy of their own. Among Sets sharing a profile, one that is not archived keeps it before
  one that is. A Set across several profiles is
  pointed at its current version's profile; a Set that never named a profile stays without one.
  A recording that was waiting for the next sync is made if its Set is the one it was drafted
  for, and dropped otherwise. A Set whose current
  version brews an older version than its profile has active gets one new minor version naming the
  active one, so a Set always records what the machine brews. What you do: nothing, then switch on any copy you want on the
  machine.

### A version is what a profile brews; the name is the profile's

- **Changed: a profile's versions are what it brews, and everything people and the agent read
  shows the profile's name.** A profile renamed on the display (and kept), or made active under
  an older name, no longer leaves two versions of one brew: they are one version, and the name
  is the profile's. **Make active keeps the profile's name** and only changes which version is
  active (before it also took that version's name, and refused a name another profile had).
  Names shown for a version, a shot's profile, a Set's profile, a pin's copy or in the profile
  pickers are the profile's. A version that belongs to **no** profile yet (an imported file, a
  waiting draft for a new profile, a machine file no profile stands on, a pin's copy, a
  Duplicate's profile) has no profile name, so it stays the document it came as: the same brew
  under another name is another version there, as before. What the machine is sent does not
  change at all, byte for byte, and the sync still treats a file with another name as the same
  conflict it always did: it compares a file as its brew and its name.
- **Three differences you may notice** (accepted, because the name is no longer part of a
  version's identity): a file holding a brew a profile has had under a name it no longer has is
  now a conflict (it used to be silently replaced, and a never-seen file with such a brew and an
  older name now joins the list as a profile of its own instead of attaching); a file holding an
  older brew under the profile's **current** name is now matched and replaced rather than asked
  about (the rule "a file equal to an older version is matched, not a conflict", which the old
  identity broke whenever a name had changed); and a shot brewed on a version that was merged
  into its name-twin now files under the Set that names the surviving version. An imported file
  with the brew of a profile that is called something else is listed as a profile of its own (it
  used to be skipped as already stored).
- **Database change, carried forward at the next start.** What changes: every profile version
  gets a new identity that leaves its name out (versions of no profile stay unique by brew and
  name, which their index now says); a profile that is on the machine records the name of the
  file it last recorded (`device_label`); the profile views show the profile's name. Whether
  rows carry forward: all of them do except the version rows of one profile that now say the
  same as another version of the same profile: the lowest id is kept, and everything that named
  the others (shots, Set versions, drafts, pins, signatures, list entries, sync events, Set
  proposals, starting-point runs) names it. Chat transcripts keep the ids they were written
  with. The list entry of a merged pair keeps the earliest date and its source; signatures are
  joined (the other's expectations are added after the kept one's, except those that are only a
  carried copy of one already there; a Set version's override and a review claim move with their
  expectation, and a rejected copy keeps the expectation rejected, for the same reason and time).
  Each merge is in the start-up log. What you do: nothing; a backup is written first.

### A profile now owns its versions

- **Changed: a profile version now belongs to one profile, and a draft is either a change to
  one profile or a new profile with a name of its own.** Two profiles that brew the same thing
  (a Duplicate, a pin's copy) have a version each, so a version always names exactly one
  profile. Drafts keep their own name, what they are and the profile they change, and the sync
  keeps the name each machine file has. Nothing written to the machine changes. **Database
  change, carried forward at the next start** (the copy is made first, as above): a profile
  version gains the profile it belongs to, a draft gains its name, what it is and its
  destination, and a machine file gains its name. Every row is kept. Where two profiles listed
  one version (a rare state), the profile it is active for keeps it, and the others get their
  own copy with the same brew and the same signature; shots, Sets, pins and drafts keep
  pointing at the original, so the other profile's history entry for it shows its copy with no
  shots counted. **Nothing to do.**
  In that rare state a Set version now names the profile it brews, which can change the
  minor/major default of Add a version.
- **Changed: putting a change on the list never renames the profile it changes.** A change
  goes to the profile it was drafted for and is stored under that profile's name *now*. Before,
  a draft made under a profile's old name (before you made an older version active, which gives
  the profile that version's name) was put as a second profile with the old name, or refused
  because another profile had taken it.
- **Changed, for the agent: a new profile is asked for with a parameter.** The draft tool
  takes `new_profile_name`; without it the draft is a change to the base version's profile and
  keeps that profile's name, and a `label` in the patch is refused unless it is that name (so
  a whole document read back is fine). The draft prompt (`draft`, rule 4) and the chat prompts
  (`chat-set`, `chat-general`, `chat-design`) describe it; a person who edited one keeps their
  text on boot and does not get the new sentences.

### The app upgrades its database when it starts

- **Changed: when a new version needs a different database, the app now carries your database
  forward at its own start instead of asking you to delete it.** The database records an upgrade
  level. At start, a database made by an earlier version is first copied (the copy is
  `upgrade-backup-L<level>-<time>.db` in the data directory), then upgraded in one transaction, and
  the result is checked against the schema before it is kept. If anything fails, nothing is
  changed, the copy is removed and the app stops with one line saying why. **Nothing to do.** The
  copy stays until you delete it: the app never removes it, so delete it once you are happy (a
  reset removes it too). This release changes nothing in your database; it is the machinery later
  releases use. Restoring a backup from an earlier version upgrades it the same way, and the
  preview says so. `gaggiclanker import` and `gaggiclanker mcp` do not upgrade: on a database that
  is behind they ask you to start the app once. A database made by a newer version is refused, and
  the message says so.

### A shot keeps its yield when the empty scale reads a tenth of a gram after the drop

- **A shot whose scale drops from the yield to an empty reading as it ends keeps the yield,
  even when the empty scale reads 0.1 g rather than 0.** The rule that looks past the drop only
  looked past readings of exactly zero; on a real shot the scale read 31.3 g, then 0 for six
  samples, then 0.1 g in the last one, and the machine wrote that 0.1 g into the shot's file as
  its final weight. The shot was stored at 0.1 g, the Curve check said "Shot: under target"
  (0.3 % of a 32 g target), and the last phase's cup at end read 0.1 g. Now any reading under
  1 g counts as an empty scale: the run of them at the end lasts at most three seconds, the
  reading before it is within 90 % of the shot's highest, and a final weight the machine
  recorded under 1 g gives way to that reading. A final weight of 1 g or more is still the
  machine's, and a shot that never weighed a gram keeps what it had.
- **Shots already in the archive are fixed at the next start**, with nothing to do: the app
  reads the bytes again for every shot with a scale whose stored final weight is under 1 g, and
  re-derives every shot once so the last phase's cup at end follows. No database change.

### The top bar's new order, and the boiler temperature in the machine status

- **The top bar reads Sync, the mode button, Flush, Writes, the machine status, LLM activity,
  the theme**, then Sign out when sign-in is on. The two buttons that act on the machine (shown
  only while Writes is on) now sit together right after Sync, and the machine status moved to
  sit after the Writes switch.
- **The machine status shows the boiler's current temperature while the machine is connected**,
  in whole degrees ("93 °C"; "93°" below 640 px), at every width. It comes from the same
  fifteen-second status read that says whether the machine is there, so it can be up to fifteen
  seconds old, and it is not shown while the machine is offline or before it has reported one.
- To make room, the board's name in the status now shows from 1280 px instead of 1024 px (it
  stays in the tooltip and for a screen reader), and below 640 px the LLM activity, theme and
  Sign out buttons are a little narrower.

### Pin a Set version to the machine

- A Set version can be kept on the machine as a profile of its own while the Set goes on
  changing: `POST /api/sets/{id}/versions/{version_id}/pin` copies the version's profile under a
  new name ("<profile> <version>", or the label sent) onto the profile list, switched on and
  starred, through the same draft constructor as every other profile (strict schema, clamp and
  check, the name rule). The copy is refused when the safety policy would change any number of
  it, since it would not brew what the version brewed. `GET .../pin-preview` answers what the pin
  would do without doing it, and `POST /api/pins/{id}/unpin` takes it off at the next sync. Nothing
  is sent to the machine by either: with Writes on, the next sync pushes or removes the file like
  any other profile on the list.
- Shots brewed on a pin's copy are filed under the pinned version, only into a shot that is not
  filed yet and only while that Set's "file matching shots here" is on (with it off they wait in
  the inbox, and Match by profile files them once it is back on). They are judged by the
  signature of the profile the version names, so the pinned version's override applies to them.
- A pinned profile is frozen: it cannot be switched off, made another version active, drafted over
  or have the machine's side of a conflict kept (409, naming the pin); only unpinning changes it,
  and its star still works. Archiving a Set unpins its pins. No Set version can name a pin's copy.
  The Set page's read lists the live pins and the version each belongs to, the profile list's read
  says which row carries a pin, and the Set chat is told which versions are pinned.
- The screens: every version of a Set that takes shots and names a profile has a "Pin to the
  machine" button on the Set page's log, which opens a dialog that asks the pin's preview first
  and shows the server's own sentence for a taken name (with a Name field) or any other refusal.
  A pinned version is marked and counts the shots brewed on its pin. Under "Now brewing", a
  "Pinned on the machine" card lists the pins, newest first, each with the profile list's own line
  while the copy is not on the machine yet, and Unpin, which asks first. Archiving a Set that has
  pins asks first too and names them. On the Profiles page a pinned copy has no On the machine
  switch, shows a badge linking to its Set and opens to a frozen panel (the curve, its shots, the
  signature that judges them, Unpin) with no version list; in conflict it offers only "Keep the
  app's". The recipe profile pickers no longer offer a pin's copy.

### Breaking: pins add a table to the database

- **Delete the database before starting this version** (Settings → System → Reset, or delete
  the file; take a backup first, which restores only into a version with the same database). The
  schema gains a table for pinned Set versions, a column on Sets for the Set a copy came from,
  and two columns on insights naming the insight a duplicated Set's copy was made from and the
  Set that insight was learned in.
  An app started on the old database stops with the "made by a different version" line and
  changes nothing.

### Duplicate a Set

- A new Set can be started from any version of another: `POST /api/sets/{id}/versions/{version_id}/duplicate`
  copies the version's grind, dose, yield and intent into version 1 of a new Set (automatch on,
  no history: no versions, shots, predictions, outcomes, conversations or overrides cross over)
  on a new profile. The profile is the version's profile under the name sent, made by the same
  draft constructor as every other profile (strict schema, clamp and check, the name rule) and put
  on the profile list switched on and starred, with the profile's signature carried over; a pinned
  version is copied from the profile it brews, never from the pin's frozen copy. An "Any profile"
  version duplicates with no profile. It is refused, with nothing written, when the safety policy
  would change any number of the profile (the same sentence a pin gets), when the name is taken,
  when the source Set is still being designed, or when an insight is not one of the source Set's
  own confirmed ones; an archived source is fine. The profile, the Set and the insights are one
  transaction. `GET .../duplicate-preview` answers what the dialog starts from without writing.
- Optionally the source Set's own confirmed insights (never the general ones) are copied: each
  becomes a confirmed insight of the new Set with its text and source and nothing else, so the
  new Set's chat reads them as the Set's insights and never as its own proposals.
  Each copy carries the id of the insight it was copied from and the Set it was learned in,
  which outlive that insight, and
  the Set page files copies under their own heading, "Copied with this Set", last. A lesson counts
  for the Set it was first learned in, whatever became of the original: a copy and its original,
  and every copy of one original, are one lesson even after the original is gone or taken back
  (a Set holding a copy beside a lesson of its own counts as two). Find patterns never counts a
  copy as a second Set's evidence. A proposal that cites an
  insight and its copy is dropped as coming from one Set, and approving a pattern refuses when the
  sources that remain are one lesson. A Set holding only copies does not count toward the two Sets
  a run needs or the Knowledge page's count, and the run card says how many Sets the lessons come
  from after copies are folded. The "new since the last run" count leaves out every copy. The model is told which
  insights are copies, whether or not the original is listed.
- The new Set remembers where it came from, for the person only: its page says "Copied from <Set>
  <version> on <date>" with a link, and the note is never given to the chat, the tools or the MCP
  server.
- The screens: "Duplicate as a new Set" is on every version of a Set's log (the current one
  included), on each line of the Pinned on the machine card, and on a pinned profile's row on the
  Profiles page, which goes to the Set page with the dialog open (`/sets/<id>?duplicate=<version>`;
  an id that is not one of that Set's versions opens nothing, and closing removes it). The dialog
  asks for the Set name and, when the version has a profile, a name for the new one; the bean,
  grinder and insights are prefilled.

### The Curve check column says Pass and Unchecked

- A shot with nothing in its Curve check used to leave the cell empty, whether nothing could be
  checked or a signature in force was held and every expectation passed. The shots table now shows a
  green `Pass` for a shot read against a signature in force with no entry in its badge and at least
  one expectation measured (a failed context-tier expectation is not a fault), and a grey
  `Unchecked` for a shot that was held to nothing: no signature in force on the shot's profile and
  no warning, or a signature whose checks measured nothing (unmeasured or free text). A grey warning
  the signature expects stays an entry badge. The column sorts entries first, then `Pass`, then
  `Unchecked`, newest first within each. The shots list, the shot and the fields serve it as
  `checks.state`. The Set history and the compare tray are unchanged.

### Breaking: the schema is one file, and the migration chain is gone

- The database is built from a single file, `gaggiclanker/db/schema.sql`. **A database made by
  the previous version keeps working unchanged**: the same structure is recognised, and the
  old `schema_migrations` table is dropped at the first start. Start the previous version once
  before updating, so its last migrations have run: a database that never got the last one
  (0050, which drops the judgement's grind) has a different structure and is refused.
- From now on an update that changes the database says so in this changelog and needs the
  database deleted (Settings → System → Reset, or delete the file). An app started on a database
  with a different structure stops with one line, "The database at … was made by a different
  version of gaggiclanker. Delete it to start fresh", and does not write to the database or
  delete it (SQLite's read-only open may rebuild the `-shm` index beside a database a crash
  left a log for). `gaggiclanker import` and `gaggiclanker mcp` refuse the same way.
- A backup restores only into the version that made it, or one with the same database. Restore
  refuses any other file ("This backup was made by a different version of gaggiclanker, with a
  different database. Restore it with the version that made it."); files from older versions
  are no longer migrated at the next start. The backup's manifest records a fingerprint of the
  schema in place of the migration number. The restore refusal codes `RESTORE_NEWER_VERSION` and
  `RESTORE_MIGRATION_DIFFERS` are replaced by `RESTORE_SCHEMA_DIFFERS`.

### Brew or standby from the top bar

- **A mode button sits right after Sync while writes are on.** It reads "Switch to Standby"
  while the machine is in brew mode and "Switch to Brew" in any other mode (standby, steam,
  water, grind), and does what the mode buttons on the machine's web UI do. It is refused, with
  a toast saying why, while a shot or a flush is running (the machine would stop it) or while
  the machine is not ready, and is disabled while the machine is not connected or has not said
  which mode it is in. Below 1024 px it is its icon alone. A mode switch is not recorded (not
  in Recent writes). The label follows the machine's mode as the status pill does, so a change
  made on the machine itself shows within about fifteen seconds.
- **Shortcuts moved from the top bar to the foot of the sidebar**, above Collapse sidebar, to
  make room. `?` still opens the sheet.
- `POST /api/device/mode` with `{"mode": "brew"}` or `{"mode": "standby"}` is the route behind
  it. It answers once the machine reports the new mode, and says so when it does not.

### The Chat page reopens where you were

- **Clicking away from the Chat page and back keeps the conversation you had open.** The sidebar's
  Chat link (and `g c`) used to land on the newest Set with nothing open. The page now remembers,
  in this browser, the conversation that was open and the badge you picked, and reopens them when
  `/chat` comes with no link of its own; a Discuss button or a copied link still opens what it
  names. A conversation deleted since is forgotten and the page opens as before.

### A proposed profile is answered on its card, in the chat and on the Profiles page

- **The chat's link to the Profiles page is gone.** A profile the agent drafts is a card in the
  conversation, and the same card sits inside its profile (or as its own New row) on the
  Profiles page. It shows the change, the prediction for a Set, the active version's curve and
  the proposed one on the same axes (pro profiles), what changes, the stop-condition warning, and
  for a new profile a **Name** field, prefilled with the agent's name and checked as you type
  ("There is already a profile called <name>. Choose another name.", "A profile needs a name").
  The Major change box and the
  Set's next version are on it for a proposal made for a Set.
- **One click approves and puts it on its way.** **Approve and sync** approves the version (the
  profile's active version, switched on) and starts the same sync as the top bar's Sync button;
  with Writes off it is **Approve**, and the card says the profile goes at the first sync after
  you turn Writes on, and with no machine to reach it is **Approve** too, with the top bar's
  words under it. The sync does not select the profile on the machine. **Decline** in the chat
  reveals an optional note, which is your message to the agent and is not stored; on the Profiles
  page, where no agent is listening, it declines at once. On the Profiles page a Set's proposal
  also keeps **Approve without recording it on** the Set (and sync).
- **The card keeps telling the truth afterwards**, in the server's words: approved and waiting
  for a sync, syncing, on the machine (and whether it is the selected profile), not on the machine
  and why (with a link to the profile), declined, or replaced. After a rename the chat card keeps
  "(proposed as <old>)" beside the new name in every answered state ("Approved as <new>
  (proposed as <old>)"). The proposed curve stays behind "Show the profile curve".
- **A first recipe's card takes its profile with it.** Its profile line is the Name field and the
  profile's curve while the profile is still waiting; **Accept and sync** (Accept with Writes
  off) records version 1, approves the profile under the typed name and starts the sync. Once
  accepted, the card says where the profile stands. Accepting no longer says the profile waits on
  the Profiles page.
- **The sync has one owner for the whole app.** The top bar's button and the cards ask the same
  owner to sync, so one sync gives one notification wherever you are when it ends, even after you
  have left the conversation that started it. A second Approve and sync while one runs asks for
  another pass, so the second version is sent too, and the one notification covers both: it reads every pass the wait covered from the server (new read-only `GET /api/sync/runs?after=<run id>`, oldest first, at most 50) and adds them up, and says only "Synced." if that read fails. A refused second ask leaves the first one's wait alone.
- **The server's words for a taken name are for the person**: the card says "There is already a
  profile called <the profile's own name>. Choose another name."; the agent's tools keep their
  sentence. A first recipe's card names the profile as approved after a renamed Accept.
- In the conversation the agent is told your answer ("Approved: Adaptive Bloom as v1.2 of Guji
  natural.", "Approved: Gentle Bloom, a new profile (you proposed it as Soft Bloom).",
  "Declined: <note>"); the wording lives in one file the prompt tests also read.

### A proposed profile can be answered where it is shown (the server's half)

- **Approving a proposed profile switches the profile on.** Putting a draft on the list
  (`POST /api/profile-board`) now sets "on the machine" for the profile it lands on, a profile that
  was switched off included; its star is left as it was. With Writes off this is stored only, as
  every put is.
- **The put takes a name for a new profile.** `label` is allowed only when the draft would be a
  profile of its own: it is stripped, an empty name is refused ("A profile needs a name"), a name
  that is already a profile is refused with the usual sentence, and a change to an existing
  profile refuses one ("A change to an existing profile keeps its name"). The renamed document
  goes through the same schema, clamp and check as every draft, inside the put's transaction.
- **Where a proposal stands is one read:** `GET /api/profile-drafts/{id}/standing` answers for any
  draft, open or answered, and never writes. It serves the proposal, its document, the active
  document it would replace, where it would land, one of six states (waiting, approved, on the
  machine, not on the machine, declined, replaced) and the server's sentence for the states that
  need one. It also says which Set version an approval is, or will be, recorded as. A name typed
  into a new profile's card can be checked as it is typed with
  `POST /api/profile-drafts/{id}/name-check`, which asks the same placement rule the put does and
  writes nothing.
- **A first recipe's profile is accepted with it.** `POST /api/sets/{id}/proposals/{id}/accept`
  puts the card's draft on the profile list in the one transaction that records version 1, while
  that draft is still waiting: switched on, with version 1 naming the version it ended on.
  `profile_label` is optional and renames a draft that is a new profile; a draft that continues an
  existing profile becomes that profile's active version, as approving it would. A draft already
  answered on the Profiles page is left exactly as it is, and a name for it is refused. Any
  refusal undoes both. The answer carries the draft's id and the profile's row so a sync can
  follow. Nothing is sent to the machine.
- **A declined profile's note is kept in the conversation, not in the database.** The discard
  route is unchanged; the note reaches the agent as the person's own message.
- The agent's tool texts and chat prompts now say the person answers a profile proposal on its
  card in the conversation (and on the Profiles page), and understand the "Approved:" and
  "Declined:" messages that card sends.

### A shorter sidebar, and the Sync page is part of the Device page

- **The sidebar is Chat, Shots, Profiles, Brew setup and Settings.** The Machine group is gone:
  Profiles is a row of its own (`g p` as before), and Chat now comes first. Shots is still the
  page the app opens on.
- **The Sync page's cards are on the Device page**, under the machine's versions and connection:
  the last run of each sync pass and the archive counts, what the last sync did to the machine's
  profiles, and every write this box has attempted, refused ones included. The Device page has no
  sidebar row: the machine status in the top bar opens it from every page, right beside the Sync
  button. A sync that fails now says "The Device page has the details".
- `/sync` and its anchors (`#sync`, `#board`, `#writes`) redirect to the same cards on the Device
  page. The `g y` shortcut is gone with the page.

### A profile curve reads out its values under the cursor

- Hovering a profile curve, in the chat's proposal cards and on the Profiles page, shows a tooltip like the shot chart's: the time, and the pressure (bar) and flow (ml/s) the profile aims for at that instant, with "(limit)" beside a quantity the phase only limits, and a dashed line marking where it was read.

### The profile curve

- The Profiles page shows each pro profile's curve, the pressure and flow it aims for over time, as the machine's own web page draws it. An open row starts with the active version's curve, and every other version in the list shows its own above its summary or what changed. A solid line is what the pump aims for in a phase and a dashed line is only a limit; each phase starts at a line with its name, which is left out when the chart is narrow. Profiles that are not "pro" get no curve, as on the machine, and keep their summary. The curve is a port of the GaggiMate firmware's (v1.9.0) own drawing code, checked point by point against it.

### Profile names are exactly what you or the agent give them

The app no longer adds "[AI]" to the names of profiles the agent writes or that you rename: a new or renamed profile is stored and shown under the name it was given (add "[AI]" yourself if you want it). Existing profiles keep their names. A new profile cannot take a name another profile already has: the agent's draft tools and the JSON editor refuse it with "<name> is already a profile: draft a change from it, or choose another name for a new one." Names that differ only in case or surrounding whitespace count as the same name ("bloom" and "Bloom " are taken by "Bloom"), and a new name's surrounding whitespace is not stored. The same refusal applies at Make active if the name became a profile after the draft was made, and the Profiles page then shows the reason instead of a Make active button. A change that keeps a profile's name is still a new version of it. A profile's origin (the app's own or yours) now comes from the app's save record alone, not from its name, and the sync no longer treats "Bloom" and "Bloom [AI]" on the machine as one profile.

### Sync is in the top bar, on every page

- **Sync moved from the Shots page to the top bar**, first in it, before the machine status. A
  sync reads the machine's shots, profiles and notes, and with Writes on makes its profile list
  match the Profiles page, so it is no longer a Shots-page button. It is filled where the rest of
  the bar is outlined, reads "Sync" ("Syncing…" while one runs), and shows only its icon at phone
  width. Its toast of what the sync did now arrives on whatever page you are on when it finishes.
- The Sync page has no button of its own any more: it keeps the run ledger and the archive
  counts, under the top bar's button.
- **The top bar fits at every width again.** With Writes and sign-in on it used to run off the
  screen at phone width and in the column beside the sidebar. Below the `lg` width (1024 px) the
  machine status is its coloured dot alone and Flush and Sign out are their icons; Shortcuts
  shows from `lg`, and the controls sit closer together at phone width. Everything keeps its
  name for a screen reader, and the status pill's tooltip still names the machine.

### Signatures the agent proposes are in force at once; reject what you disagree with

- **Nothing waits for a Confirm any more.** A signature the Set or design chat proposes, one a
  draft carries, one carried to a new version of the profile, and a Set version's override are
  in force the moment they are written: every shot on the profile is checked against them, the
  Curve check shows them, and every conversation is told them. Before this, a freshly designed
  profile had no checks until you pressed Confirm on each expectation. **Reject** takes one out
  (with the reason the proposing chat is told), **Restore** puts a rejected one back, and the
  tier can be moved on anything not rejected. A carried expectation whose phase the new version
  no longer has is still shown, can be rejected, and is never in force. The agent cannot put
  back what you rejected: `propose_signature` refuses an expectation you rejected, and one
  already in force, saying which. The Confirm and Confirm all buttons and the routes behind them
  are gone, and so is Withdraw (Reject is how an override leaves); a newer override for the same
  expectation replaces the one in force and is shown as no longer in force, which is not a rejection,
  and a version has one override at a time. Rejecting an expectation takes its override out of
  force with it; restoring the expectation does not bring the override back. New routes: `POST /api/signature-expectations/{id}/restore`
  and `POST /api/sets/{id}/signature-overrides/{id}/restore`.
- **The Signature card** lists what is in force, each row with its tier and Reject, and keeps
  the rejected ones under **Rejected (n)**, each with Restore; its header counts what is in
  force. The Set page's signature line counts what is in force too. A shot's signature state now
  reads `in force, 6 expectations` where it read `confirmed, 6 expectations`.
- **Signatures that were waiting before this update are shown as not in force.** An expectation
  or override that was proposed and never answered is no longer a check: the card lists it as
  "not in force" (from before signatures were in force at once) with Reject only, the header
  counts it apart from what is in force, and a conversation that proposed it is told it is not
  in force. To put the old ones in force instead, stop the app and run, in this order,
  `UPDATE signature_expectations SET status = 'confirmed' WHERE status = 'proposed' AND
  needs_phase = 0;` then `UPDATE set_version_signature_overrides SET status = 'confirmed' WHERE
  status = 'proposed' AND expectation_id IN (SELECT id FROM signature_expectations WHERE status =
  'confirmed');` (a row that needs a new phase stays out of force either way). Or, per row, press
  Reject on the card and then Restore: that puts an old expectation in force. The agent cannot do
  it for you, since `propose_signature` refuses an expectation that is already there.
- **Reset the chat prompts if you edited them.** The chat's rules about a shot's Checks now say
  that an expectation is in force at once and checks every shot until the person rejects it. A
  prompt you edited keeps your text on boot and so keeps the old wording ("the person
  confirmed it"): reset `chat-set`, `chat-general`, `chat-design` and `review` on the Prompts
  page (Settings → Prompts) to read the new rule, or change that paragraph yourself. The
  signature itself reaches an edited prompt either way, since it travels in the opening context.

### A phase that ended before the machine logged a sample of it

- **A shot with a phase that was over at once now says so.** When a phase exits on a pressure
  target and the group is still pressurised from a flush or the last shot (4.8 bar was seen
  against a 2.8 bar exit), the machine logs no sample of it and the log opens in the next phase.
  The shot used to show only the later phases, and the review blamed the one that came first for
  not having a fill before it. Now the phase list has a row for it, in the profile's order, with
  why it ended and when and no numbers; the Curve check has an amber **Fill: skipped** warning
  at 0 s ("The Fill ended on its pressure target before the first sample: pressure was already
  4.8 bar."), a signature's "the Fill begins" fails with that reason, and a measure on the Fill
  reads "ended before it was measured" instead of "the shot did not reach it". The review gets a
  signal and an excerpt search of its own for it, so it is not told the shot stopped on a target.
- **A review can make a claim about such a phase.** It may name the skipped fill in a claim's
  window ("Fill: skipped"); the claim is placed at the moment the phase ended, is backed by
  numbers from the rest of the shot (nothing was measured over the phase itself), and the Review
  badge then reads "Fill: skipped".
- **Why a phase ended is read from the right place.** The machine keeps one exit reason per
  phase-table row, the reason of the phase before it in the profile. When a phase is jumped over,
  the phase logged just before the jump used to be given the reason of the one skipped; it now
  reads Unknown, and the skipped phase has that reason. Where a reason is missing the text says
  "the machine did not log why".
- **A rule for the design and Set chats**: a fill or pre-infusion that exits on a pressure target
  is skipped whenever the group starts at or above that pressure; exit it on volume, weight or
  time, or above what the group holds at rest. When the design chat writes a profile's signature
  it is asked to give each phase the profile needs to run a "begins" expectation.
- **Phase types follow the profile.** A phase is a pre-infusion or a brew phase as its profile
  says, before the guess from its name and its pressure curve; the curve rule counts the
  profile's phase number, not the order the phases were logged in. A ramp that opens a shot whose
  fill was skipped is a brew phase, not a pre-infusion. The archive re-derives at the next start,
  no wipe needed.

### Cup flow

- **The flow the scale sees is drawn and used first wherever there is a scale.** The shot chart
  has a **Cup flow** series (g/s, the scale's flow, never below zero) on the flows' axis in a
  colour of its own, and the old *Flow* toggle is now **Pump flow**. A shot with a scale opens
  on pressure, target pressure, cup flow, weight and temperature; one without opens as before.
  The phase rows call the group Cup flow. The shots table's Curve column has a Cup flow choice
  of its own, in the new colour, and opens on pressure and cup flow (a row with no scale draws
  its pressure alone); Puck flow there always draws puck flow, and a choice you had saved gets
  Cup flow added once, only if it named Puck flow. The compare overlay draws cup flow when every
  shot in it had a scale. Everything on screen that said "scale flow" says "cup flow".
- **First drip is now when coffee first reached the cup, whenever there is a scale.** It is
  the first moment the cup's weight is half a gram above its first reading. On the real shots
  measured this is 4-5 s earlier than the figure shown before, which was the first puck flow
  (an estimate from the pump model, which does not track the cup); on a long pre-infusion it
  can come later than the estimate, which was the wrong thing to call a first drip there.
  A shot counts as having a scale when it logged a weight above zero during the brew, whatever
  the connection flag says. A shot **without a scale** keeps the estimate, labelled **First
  drip (estimated)**, and a Standard board with a scale gets a first drip for the first time.
  The total puck volume is labelled an estimate.
- **New numbers beside the puck ones, which are unchanged:** the cup first drip and the brew's
  mean cup flow are stored with each shot (the archive re-derives at the next start, no wipe
  needed), are catalogue items the chat and the review read, can be filtered and sorted on in
  the shot search, and are two more measures of a Set's spread (**First drip**, **Cup flow**; the
  puck ones are now **First puck flow** and **Puck flow**). A shot with no scale adds nothing
  to the cup measures, so cup and puck values are never pooled.
- **What the model reads:** the glossary and the review prompt say what cup flow is and that
  puck flow is an estimate from the pump model that stays near the pump flow and does not track
  when coffee reaches the cup (seconds later on most shots, much earlier on a long
  pre-infusion); the curve the model reads has a cup-flow column read at zero, and the curve cut
  spends part of its shape budget on the cup flow so a peak survives. The first drip anchor of
  the metric language is still the first puck flow, and is now worded so.
- Shots recorded with an old tare glitch (cup flow of -20 g/s at the start, logged by firmware
  before it skipped such steps) no longer show it: a scale cannot lose coffee into the machine,
  so a negative flow reads as zero everywhere.

### Backup and restore

- **Settings → System → Backup & restore** downloads the whole app as one file
  (`gaggiclanker-<UTC>.db`: shots, Sets, beans, profiles, chats, knowledge and settings) and
  restores from one you upload. *Include API keys and tokens* (off by default) puts the LLM
  API key, the Anthropic key, the Claude Code token and the session signing key in the file in
  plain text; the sign-in user and password hash are always in it, and sessions never are.
- **Restore** checks the file first and changes nothing (SQLite, integrity, tables, the same
  database structure as this version),
  shows what the file holds beside what is there now, and on confirm replaces everything,
  switches Writes to the machine off, signs everyone out, keeps this app's own keys where the file
  has none, and restarts the app (Docker's `restart: unless-stopped` brings it back; under
  `uv run` start it by hand). The replaced database is not kept: download a backup first.
- **API change, no data change, no wipe:** `GET /api/backup` now downloads the file
  (`?include_keys=true` for the keys); `POST /api/backup` and the list of copies under `backups/`
  are gone, and nothing writes to `backups/` any more. New: `POST /api/backup/restore` (raw body,
  up to 1 GB), `DELETE /api/backup/restore/{token}` and `POST /api/backup/restore/{token}/apply`.

### Reset

- **Settings → System → Reset** puts the app back to a fresh install: every shot, Set, bean,
  profile, chat, insight, edited prompt and setting is deleted, with the API keys and tokens,
  the downloaded Claude Code program and any leftover upload or export. **Sign-in is switched
  off afterwards.** The machine is not touched. A second inline confirm sits between the
  button and the reset; it is refused while a sync, chat answer, review or install runs, and
  while a restore is pending (and a restore is refused while a reset is). The app restarts
  (Docker brings it back; under `uv run` start it by hand).
- The route writes a `reset-requested` marker and the next start, before the database is
  opened, deletes the data; a kill after the answer still finishes the reset. While that
  marker waits, `gaggiclanker import` and `gaggiclanker mcp` refuse to start. New:
  `POST /api/reset` with `{"confirm": "reset"}`. No migration, no wipe of an existing
  database unless the person resets.

### Flush from the top bar

- **A Flush button sits beside the Writes switch while writes are on.** One click runs the
  machine's own flush for the duration set on the machine, exactly as the Flush button on the
  machine's web UI does. It is refused, with a toast saying why, outside brew mode or while a
  shot is running, and is disabled while the machine is not connected. There is no
  hold-to-flush, and a flush is not recorded (not in Recent writes, not as a shot).
- `POST /api/device/flush` is the route behind it.

### Shots page: hide discarded shots

- **Hide discarded**, a tickbox on the Shots page on its own line under the buttons, right-aligned
  and ticked by default, leaves shots labelled Discard out of the list, its paging and its count.
  Untick it to see them; this browser remembers the choice for every later visit, and Clear all
  leaves it alone.
  A shot you label Discard while it is ticked leaves the list at the next refresh. The API's
  `GET /api/shots` takes `include_discarded=false` for the same thing and still lists every shot by
  default.

### Beans export and import as JSON

- **Every coffee on the Beans page has an Export JSON icon**, which downloads it as one file
  (`ethiopia-guji.json`): its id and every field the form edits.
- **Import JSON** on the Beans page reads one such file. When the file's `id` is a coffee you have,
  the fields the file carries update it and the rest stay as recorded (`null` clears a field); with
  no id, or an id this archive does not hold, the file adds a new coffee. A toast says which. A file
  with an unknown field or a value outside the vocabularies is refused and nothing is written.
  The same thing is `POST /api/beans/import`.

### The judgement form: doses above the notes, prefilled, and no grind

- **Breaking: the grind a judgement recorded is deleted.** Migration 0050 drops
  `shot_judgements.grind_setting` and remakes `v_judgements` without it, and the `grind_setting`
  field leaves the judgement API; whatever people typed into the form's Grind box is gone. The grind
  a shot was brewed at is the Set version's recipe grind (`recipe_grind`) or the machine's own note
  (`note_grind`), both unchanged. The shot-information item `grind_as_brewed`, its method id and
  its glossary entry go with it (a tier you chose for it is dropped), and importing or syncing the
  machine's notes card no longer copies its grind into a judgement.
- **Dose in and dose out sit above the notes, and start at what the shot says.** Dose out starts at
  the scale's yield when the shot has a scale, dose in at the Set version's dose when the shot is
  filed in a Set; without them the fields are empty. They are values, not placeholders, you can edit
  them, and nothing is saved until you save the judgement; a value you saved earlier wins. The ratio
  is no longer in the form: it stays on "The shot" card and in what the chat is told, where your own
  dose still overrides the scale's.
- **The grind is set by the Set version.** "New version from this shot" has its own **Grind** field,
  starting at the Set's current recipe grind and becoming the new version's grind (with its number);
  the doses still come from your judgement, and emptying the field inherits the parent's grind.

### A shot's review is claims you can reject, kept apart from the checks the numbers make

- **Breaking: every stored review is deleted, and so is any edit you made to the two review
  prompts.** Migration 0048 replaces the review with the one below, and the old reviews hold a
  blind taste prediction (retired: taste stays yours), a paragraph and a summary, no claims, and
  nothing a person wrote, so there is nothing to carry. Their ids are never handed out again.
  **If you edited the `review` or `review-user` prompt on the Prompts page, that edit is
  deleted** (the output they ask for no longer fits what a review is checked against) and the
  shipped prompts are put back at boot; the tiers you chose for the seven retired review items
  go too. Nothing else is touched and no database needs deleting.
- **A review is claims about windows of the shot, with numbers the server worked out.** Started
  by a click on one shot, it writes a one-sentence summary and 1 to 12 claims, each tied to a
  phase, a span between two moments or the whole shot (so the curve can highlight it), with a
  fault word from the fixed list or none, one sentence with no figures in it, and one to three
  metric-language expressions. The server evaluates every expression on the shot and stores the
  value, the unit, the kind of channel (measured, estimated, commanded), why it is absent when it
  is, the limit the way a check words it ("at most 15 % of target", a share always a
  percentage), and whether the expression's own comparison held: no number beside a claim was
  typed by the model, and the summary carries none either. A claim whose comparison fails, or
  whose evidence could not be measured at all, is kept and marked as not borne out by the
  numbers. It also answers each free-text expectation of the signature in force (held or not,
  where, in a sentence), and, when the Set version was filed with a prediction, says how the shot
  moved against it (as predicted, partly, against, not shown). It predicts no taste, advises
  nothing and proposes nothing: the output has no field for any of them. Its input is the shot
  with its checks first, the Set version's recipe and prediction, the signature's free-text
  expectations, the profile, the style, and the knowledge rules and excerpts as before, and never
  your judgement, the machine's note, your label, another shot or an earlier review. Discarded
  shots cannot be reviewed (409), nor quarantined ones (422). A review's one running row per
  shot is enforced by the database as well as by the task registry.
- **Breaking: the one-line reason you could type when rejecting a claim is removed.** Rejecting is
  one click now, so migration 0049 drops the `reason` column of `review_claims` and the `reason`
  field of the answer; reasons already typed on claims are deleted with it. Nothing else of an
  answer is lost.
- **Every claim is kept unless you reject it, and that is what the chat hears.** A claim is
  written `confirmed`; `PATCH /api/reviews/{id}/claims/{claim_id}` with `{status: "confirmed" |
  "rejected"}` rejects one or restores it (an answer can be changed) and returns the updated
  review. There is no confirm-all and no waiting state, and the prediction stance is shown like
  any claim. Only the newest finished review of a shot can be answered (409 `REVIEW_SUPERSEDED`
  otherwise). That review is the one in force, for everyone: reviewing again changes only the
  badge's words (`Reviewing…`, `Failed to run`) and the sort bucket while it runs or if it fails,
  and sets the old one aside, rejected claims included, only when the new one finishes. The event
  `review.answered` follows an answer in another tab. Migration 0049 turns the claims of an
  earlier build that were still waiting into kept ones, and keeps each answer.
  The chat's shot information has a **Review** group (all base): whether the shot was reviewed
  and how many claims were kept or rejected, the kept claims with their numbers (a free-text
  expectation's answer says which expectation and whether it held), and the stance on the
  prediction. **The summary and a rejected claim are never served.** The SQL tool gains
  `v_review_claims` (the claims of a shot's newest finished review that were not rejected) and
  `v_reviews` counts kept and rejected claims. A prompt you edited keeps your text on boot: reset
  `chat-set`, `chat-general` and `chat-design` on the Prompts page to read the new paragraph on
  reviews. The tiers you chose for the three items follow their new names.
- **The Curve check and the review are two blocks.** Every shot served in the list, the detail
  and the fields route carries `checks` (`badge`, `entries`) and `review` (`state`, `badge`,
  `entries`, `verdict`, `summary`, `reason`, `review_id` and `in_force_id`, the id claims are
  answered through: the newest finished review, which `review_id`, the newest attempt, differs
  from while one runs). **The Curve check is only the deterministic checks and warnings**
  (`ramp: early yield +1`): the signature in force's failed critical and important expectations
  and the universal warnings, worked out whenever the shot is read, on every shot and with no
  click. A review never changes it, and a free-text expectation is not part of it: it reads
  "checked by the review". **The review is only what the model wrote**: its faults in the same
  `phase: fault +N` form, built by code from claims you did not reject (a failed free-text
  expectation, red for critical and amber for important, and a claim that carries a fault word,
  amber), `As intended` (a signature in force and no fault), `No faults`, `Reviewing…` or
  `Failed to run`. A claim the numbers do not bear out is **not a fault**: it is left out of the
  badge, its "+N" and the sort, stays in the Review box marked as before, and still reaches the
  chat unless you reject it. The shots list sorts by either: `?sort=check` (failures by severity and where
  in the shot, then the rest, newest first) and `?sort=review` (faults first, then `Failed to run`,
  `Reviewing…`, `No faults`, shots not reviewed yet, `As intended`, and last shots nobody can
  review), each a total order paged by offset. In the chat the checks are exactly the Curve
  check's; the model's answer to a free-text expectation is a line of the Review group.
- **On screen: two columns, and boxes you can fold.** The shots table's old Review column is now
  **Curve check** (the badge only, on every shot, discarded and quarantined ones included, never a
  button) and **Review**: a **Review** button for a shot nobody has reviewed, `Reviewing…` while
  one runs (inert), a grey `Failed to run` with a **Retry** button, or the model's faults; a
  discarded or quarantined shot has nothing in it. The buttons never open the row, a double click
  makes one request, and pressing a reviewed badge opens the row with its Review box expanded. The
  table follows a review by itself and polls every few seconds while any row is `Reviewing…`. Curve
  check is added in front of Review in a layout you stored that shows Review, once; any other
  choice is kept. The Set history and the compare tray show the Curve check only. The shot page
  and the open row draw the **same boxes in the same order**: Your judgement (open), the
  version's prediction (it does not fold), Curves, Review and Curve check (folded), and each box's
  state is remembered in your browser. The Curve check box is always there: with nothing to list
  it says one plain line ("Nothing to check: no signature in force and no warnings", or "No
  check failed" when a signature in force held). Folding Curves draws no chart and asks for no curve. The **Review
  box** opens on the verdict, built by code in the badge's words and colour, then the model's
  summary, labelled as its words, the free-text expectations it answered, the stance on the
  prediction, and the claims each with its numbers and **Reject**; "N rejected · show" brings the
  rejected ones back with **Restore**; **Review again** asks once, in place, that it replaces the
  current review. A claim whose numbers do not bear it out says so. The Review badge's hover lists its faults and then "The model's summary: …" (under `Failed
  to run`, "Last review: …", the earlier review still in force). Hovering or focusing a claim
  marks its span on the curve behind the lines, and pressing it pins the mark and opens Curves
  if it was folded; a Curve check line for a free-text expectation opens Review at its answer.
  The open row's boxes are as wide as the table's visible box and stay in view while the columns
  scroll sideways, so nothing in them is cut.
- **A fix carried over from the signatures work.** The review's style detection and rule tokens no
  longer read puck flow or pressure from a shot flagged without a pressure sensor.

### A profile can say what it is for, and every shot is checked against it

- **A signature per profile version.** What a profile is for is written as expectations, each
  with a tier (critical, important or context), a phase the profile names (or none, for the whole
  shot) and a kind: a **measure** (a number from the metric language held against a limit, such
  as the cup at the end of the ramp as a share of the target yield, at most 0.15), a **phase
  that must begin**, a **warning that is part of the design** (fast flow on a turbo's main
  phase), or **free text** that only the per-shot review will check. Values are relative to the
  target yield or the dose where they can be, so one signature carries across beans and doses. A
  failed expectation is named `phase: fault` with a word from the fixed list, worked out from the
  measure's channel and the side it failed (the cup over its limit is `early yield`, under it
  `little yield`; scale or puck flow over is `fast flow`, under `slow flow`; pressure `high
  pressure` or `low pressure`; `temperature`; `unstable`; `cut short`; a whole-shot yield `over
  target` or `under target`); a measure whose failing side has no word is refused when proposed.
- **An agent proposes, and it is in force until a person rejects it.** The Set chat and the
  design chat get `propose_signature`, the Set chat also `propose_signature_override` (a
  different limit for one measure on this version, for example "at most 0.20" on a coarser
  bean), and `draft_profile` can carry expectations with the draft. Nothing rejected is ever a
  check, in a badge, in the shots list's order or in what any agent reads, and a rejection
  reaches the conversation that proposed it with the reason the person gave.
  `propose_signature` refuses an expectation already in force or rejected on the profile
  version, and a profile whose different phase names are the same in their first 24 bytes. A new
  profile version carries the previous version's expectations in force; one whose phase no
  longer exists is marked as needing a new phase and is never in force, and nothing is matched
  by position or by guess. Routes: `GET /api/profile-versions/{id}/signature`, `POST
  /api/signature-expectations/{id}/reject` (with an optional reason) and `/tier`, and, for a Set
  version's override, `GET /api/sets/{id}/versions/{id}/signature-overrides` with `POST
  /api/sets/{id}/signature-overrides/{id}/reject`. An override's limits are
  also served as a person reads them (`limit_text`, `profile_limit_text`: "at most 20 % of
  target").
- **The signature on the Profiles page.** Every profile version has a **Signature** card. It
  lists the expectations in tier order with their phase, sentence, fault word and kind
  (computed, phase reached, warning expected, checked by the review). One in force can be
  **rejected** (with an optional reason, which the proposing conversation is told) or moved to
  another tier. One carried from an earlier version says which, one whose phase the version no
  longer has says **needs a new phase** and is not in force, and who proposed one links to the
  conversation or the draft. A version nobody proposed anything
  for says so and links to the chats of the Sets that brew it. An expression cannot be edited
  by hand: ask the agent to propose it again.
- **The shot page shows Checks, and the Review badge is coloured by them.** The Warnings card is
  now **Curve check**, a box below the review: red, amber and grey lines as the
  server orders them, each with its value against its limit ("117.2 % of target, at most 15 % of
  target"), with the held ones and the ones only a review can check folded away under their
  count. A shot read without a signature in force says so and links to the version's Signature
  card. The Curve check badge takes its colour from its first entry: red, amber, or grey for a
  warning the signature expects (a turbo's fast flow). The shot page and the shots list's open
  row show them all.
- **The Set page shows its profile's signature.** The Now brewing card says whether the current
  version's profile has a signature in force (N expectations, with how many were rejected, or
  none) and links to it. A Set version's overrides show on that version ("ramp: at most 20 % of
  target here (profile: at most 15 % of target)"), where one in force can be rejected and a
  rejected one restored.
- **The Warnings group is now Checks.** A shot's checks are one ordered list: failed critical
  expectations (red), failed important ones (amber), the universal warnings nothing marks as
  expected (amber), expected warnings (grey), what could not be measured (with its reason:
  neither held nor failed), then what held, the context expectations and the free text. A failed
  expectation supersedes the universal warning that says the same thing about the same phase. The
  catalogue's base item carries the signature's state (`signature: in force, 6 expectations` or
  `signature: read without a signature`), what failed and what could not be measured; the new
  extended item carries the rest. `GET /api/shots/{id}/fields` serves the ordered list
  (`checks`, with each check's tier, phase, fault word, sentence, value and unit, the effective
  limit after any override as `compare`, `relative_to` and `limit_text` ("at most 15 % of
  target"), whether it held and why it is absent; a share is served as a percentage, and a phase
  that must begin has no number) and the signature's state, and its `warnings` and `badge`, like the shots
  list's, now come from the same list, so the Review column reads `ramp: early yield +3` in red
  for the constructed lever shot once its signature is proposed, and as before (amber) without
  one. A shot's checks are worked out whenever it is read and nothing about them is stored, so
  proposing, rejecting or restoring an expectation or an override changes every shot at once with
  no re-derivation. They
  are worked out from the samples and phases already stored (a log is never parsed on a read) and
  remembered per process until something they depend on changes, so the shots list sorted by
  Review stays fast with hundreds of signed shots. A
  tier you set on the Warnings item follows it to Checks.
- **The Set chat is told what its profile is for.** The signature in force is in the profile block
  at the very top of the opening context, one line per expectation with the tier first, and the
  Set version's own limit in force beside the profile's; a profile version with none says so and
  asks the chat to propose one when the conversation turns to how its shots behave. Each shot
  in the opening context costs about 10 tokens more (the signature's state line), the base
  glossary about 130 more and the new rules paragraph about 130 more per request, and the extended
  meanings about 80 more once per answer that reads one; a six-expectation signature is 150 to
  300 tokens in the profile block. `get_profile` serves the
  signature in force. A prompt you edited keeps your text on boot and so keeps the old wording
  about warnings: reset `chat-set`, `chat-general`, `chat-design` and `review` on the Prompts page
  to read "the warnings among the Checks lines" and the new paragraph about checks against a
  signature, or add them yourself. The signature reaches an edited prompt either way, since it
  travels in the opening context.
- **Upgrade.** Migration 0046 adds three tables and 0047 moves a tier you chose for the Warnings item
  to Checks; nothing is lost and no database needs deleting.

### The Set chat starts with its profile in full and each version's averages

- **The profile is the first thing in the opening context.** A Set conversation is now handed
  the profile its version brews, as stored (the profile version's own document as compact JSON:
  each phase's pump target, transition, duration and stop conditions, with nothing the machine
  adds), under a heading that names the version, before everything else. Nothing that changes
  between turns (the shot and version counts, a grade, a waiting proposal, a revert, the ledger,
  the shots) comes before it, so the start of the prompt stays the same for the provider's cache.
  When the version it is compared against brews a different profile version, that profile
  follows under its own heading; on the same profile version it is written once. A version that
  names no profile says so. It costs about 300 to 550 tokens once per request, more with a
  compared profile.
- **`get_profile` serves the stored document too.** It used to hand back the document re-rendered
  in the machine's shape (with `favorite` and `selected`, a `temperature: 0` on every phase,
  `3.0` for `3`); it now returns exactly what the archive stores for that version, which is also
  what `draft_profile` merges its patch into. Its description says the opening context already
  shows the profile a version brews, so the tool is for other profiles and versions. The design
  chat is otherwise unchanged. A prompt you edited keeps your text on boot and so keeps the old
  wording: reset it on the Prompts page (Settings → Prompts, `chat-set`) to have the Set chat
  told that its profile is already given, or add the sentence yourself ("`get_profile` is for
  other profiles and versions"). The profile reaches an edited prompt either way, since it
  travels in the opening context.
- **Each ledger line carries the version's averages.** Mean shot time, yield, ratio, rating and
  first drip over the version's counted shots (not quarantined, not incomplete, not a Discard),
  from the one function `get_set`'s trajectory reads, which now also serves the mean yield and
  first drip. A version with shots but none that count says "no counted shots", and a mean over
  fewer shots than the version has says how many it is over. These per-version averages used to
  cover every shot; they now cover counted shots only, so a discarded or incomplete shot no
  longer pulls `get_set`'s trajectory, and the design chat's mean rating for a Set's versions
  (which reads the same numbers) now averages counted shots only too. The Set page's chart
  draws per-shot points and is unchanged.

### A phase name longer than 24 bytes is matched in the shot's log

- **Fixed: a long phase name never matched.** The firmware logs the first 24 bytes of each phase's
  name, the profile holds all of it, and the metric language compared the two as strings, so a
  window over a phase called "Pre-infusion with a long soak" (or a span anchored on it) read "the
  profile has this phase, the shot did not reach it" for a phase the shot ran. A logged name now
  matches a profile phase when it equals that name cut to 24 bytes on a character boundary (case
  and runs of spaces ignored), in one place (`domain/phase_names.py`). No stored value changes
  and no shot is derived again.

### Any number about a shot can be asked for in one fixed language, and the chat opens with a line per phase

- **A metric language.** A number about a shot (the cup at the end of the ramp as a share of the
  target yield, the jitter of the scale flow after the first drip, the seconds the pressure spent
  above 6 bar) is written once as a small JSON expression: a channel, a window of the shot (the
  whole shot, a phase by name or number, or a span between anchors such as the first drip or the
  peak pressure), an operation, and optionally what to divide by and what to compare with.
  `POST /api/shots/{id}/evaluate` answers up to 50 expressions with one result each, in order: a
  value, its unit, whether it is measured, estimated or commanded, and a one-line sentence, or an
  absence with its reason (not recorded, phase not reached, no target, never reached, ...), never
  a zero for a sensor the shot lacks. The weight comes from the scale alone: without one it is
  not recorded, never filled from the machine's estimate. A malformed expression is a 422 that
  names the field. Nothing is stored and nothing is judged; it is read-only.
- **The per-phase numbers are computed by it.** Every stored per-phase number that is a window
  statistic is the value of one expression, and its shot-information id is that expression's
  canonical form. No stored number moved on any shot with a pressure sensor.
- **The chat's opening context gains one line per phase.** Every shot in a Set conversation now
  carries, under its warnings, `phase 2 · ramp: duration 16.2 s; ended by Volumetric target; cup
  at end 42.2 g, 117.2 % of target`, so the agent need not ask for the cup at the end of a phase.
  The share is there only when the shot is filed in a version with a target, the cup needs a
  scale, and a log with no phase table has no lines. This moves four items (the phase's name, its
  duration, how it ended, and the cup at its end with its share, which is one item for the chat)
  from extended to base on Settings → Shot information; move them back there if the context is
  too big. The share is no longer an item of its own in any chat tier (the shot page still has
  it). It costs about 30 tokens per phase per shot, and the base meanings about 250 tokens once
  per request.
- **No puck flow without a pressure sensor.** On a machine with no pressure sensor (a GaggiMate
  Standard board) the puck flow, and the numbers built on it, are no longer shown as zero: the
  average, peak and brew flow, the total volume, each phase's flow and volume, and the curve's
  puck-flow, pump-flow, target-flow and water-pumped columns are left out, as every number a
  shot's sensors cannot measure is. The first drip, which is the first puck flow, goes with it. The
  next boot derives every shot again (no data is lost); only shots with no pressure sensor change.

### Each phase is measured, the few plain faults are warned about, and the execution score is gone

- **The score and every band label are retired.** A shot that overshot its target before
  the profile's decline ever ran could still score 10/10: the score only asked whether the
  machine followed its profile, and its bands were calibrated on other people's shots. Gone: the
  1-10 score and its sentence (the shots table's Score column, sort and filter, the shot page's
  score card, the Set trend chart's score series and the version averages, the starting point's
  "executed n/10"), every band label (the resistance level, the adherence, the temperature
  stability and their meanings), and the channeling block (the risk, the four indicators, the
  guidance). A number is a number now, and the shot information says what it measures.
  **Breaking:** diagnostics are recomputed from the raw logs at the first boot (a shot already in
  the archive loses nothing, and no database needs wiping); the two score columns are dropped by a
  migration, which has no down-migration, so take a backup first.
- **Every phase has its own numbers.** What ended it (the next transition's reason; "Unknown" on a
  version 5 log, which records none; a log with no phase table has shot-wide numbers only and
  says so), the cup at its end, what it gained and its share of the target, scale and puck flow,
  the water the pump counted (read until the counter is reset at the weight stop), pressure and
  temperature, where the first drip fell, and each phase's resistance (brew phases), adherence, pre-infusion
  ramp and saturation time and decline taper. The shot
  says which of its profile's phases never began.
- **Four amber warnings, worked out when a shot is read:** over target (the final weight above
  110 % of the filed version's target yield), under target (below 90 %), a phase skipped (the shot
  stopped on its weight or pumped-water target before it began) and fast flow (the scale flow
  averaged over a second above 3 g/s while the pressure stayed at 80 % of the peak or more). None
  is red: without the profile's own statement of intent nothing here can know what is wrong, and
  a **turbo profile will show fast flow** on every shot until a profile can say it is expected.
  Refiling a shot into a version with another target changes its warnings and its shares of the
  target with no re-derivation. The chat reads them first in every shot's base information.
- **What the agents lose, exactly.** From the base information: the execution score and the
  channeling risk. From the extended information, which loses 27 items: the score's confidence,
  reason and penalty components; the channeling block's primary signal, guidance, window
  confidence, flow jitter, flow versus target, pressure drop rate, late flow acceleration,
  pressure jitter, flow spread, flow shape and the per-phase channeling line; the largest
  pressure overshoot and the largest flow overshoot and undershoot; the temperature overshoot, undershoot and stability;
  the pressure area and slope, the flow slope and the weight-rate variability; the resistance
  stability and peak, and the saturation (peak timing) with its band. The processing note, which was
  excluded by default, is gone too. A band that was a base item is now its number, the resistance erosion is the resistance
  slope, and the pre-infusion ramp, saturation time and decline taper stay per phase as plain
  numbers. The extended information gains the per-phase numbers, the agent's rules say a warning
  is a fact to weigh against what the profile is for, and predictions written in old band words
  are graded on the numbers they name. `list_set_shots` filters on resistance level and the two
  adherences as ranges where it took bands, and no longer on the score. The ratio takes the
  version's dose when you typed none.
- **The shipped reference documents no longer describe the retired labels.** The band tables,
  the channeling block and the band calibration notes are cut from the diagnostics reference and the
  threshold-calibration notes (nothing else in them is reworded). An installation picks this up at
  the next boot unless you edited those two documents (`SHOT_DIAGNOSTICS_REFERENCE` and
  `ESPRESSO_PHYSICS_AND_THRESHOLD_CALIBRATION`); an edited copy keeps your text, so cut the same
  passages by hand or reset it with `POST /api/knowledge/docs/{slug}/reset`, which replaces your
  edits with the trimmed text.
- **A field contract.** Each item of shot information answers value, unit, phase, window,
  method and source beside its sentence, and `GET /api/shots/{id}/fields` serves them in order,
  grouped by phase, with the warnings.
- **The shot page is built by phase.** From the fields route, in this order: the facts row, the
  warnings (one amber "phase: fault" line each with its sentence; no card when there are none,
  and never an "all clear"), your judgement, the curves, then a table with a row per phase,
  then the shot as a whole, then the Set and the review as before, and last the context, collapsed.
  The phase table puts what matters first after the phase's name (how it ended, then the cup at its
  end with its share of the version's target when the shot is filed under one, and what it gained),
  so a phone shows it without a sideways scroll; scale and puck flow, pressure, temperature,
  resistance and the firmware analyzer's values follow, and a profile phase the shot never reached
  gets a row of its own, marked "not reached". The banded cards (resistance, profile compliance,
  extraction and weight) are replaced by it: the numbers are the same numbers, and every word on
  the page, the facts row included, is the one the chat reads (the shot time is the server's
  rounding and the ratio uses the version's dose when you typed none). The fields route now serves
  the ratio too. Settings, Shot information lists the new items under the warnings, which lead it
  as they lead every rendering.
- **The shots table's Score column is now Review**, in the same place and on by default. Its badge
  says the shot's first warning as "phase: fault" ("decline: skipped") and "+N" when there are more,
  amber, with every warning and its sentence on hover; a shot with no warning has an empty cell,
  since a missing warning is not a verdict. It sorts most severe first (then a phase's before a
  shot-wide one, then earlier in the shot, shots with none last), and the server does the sorting.
  A column layout or width you saved for Score carries over to Review. The score filter is gone: a
  saved `?score=` link is ignored. The same badge is on each shot of a version in a Set's history
  and in the compare tray, and an open row leads with the shot's warnings.
- **The starting point ranks on your rating alone.** The outcome term lost its execution score
  half, so past outcomes weigh only by rating and rankings can change, not only ties (a Set rated
  4 that scored 5 used to rank below one rated 3.5 that scored 10, and now ranks above it). The
  outcome weighs at most 2 points of the 8 a Set can score, and a version's mean ratio takes the
  version's dose when none was typed, as the shot information and the trends do.
- **The knowledge rules follow.** The 35 seeded rules that explained band labels, and three that
  described the retired channeling thresholds, are removed (a copy you edited stays); the
  pre-infusion rule is now selected by a fast-flow warning or a fast first drip; four rules whose
  signals were bands are reached only by topic through the chat. A tier you chose for the
  renamed resistance item follows it.

### The shots table's Curve column can show the curves you choose

- **Choose the curves and their colours.** The Curve column's heading has a button (Choose curves)
  that lists the nine series the shot page draws, each with a checkbox and a colour swatch. The
  swatch picks from the theme's chart colours and the two text colours, so a choice follows the
  light and dark themes. The last shown curve cannot be hidden, and Reset to default puts back
  pressure in chart-1 and puck flow in chart-2, which is what the column always drew. The choice
  is remembered per browser, like the column choice and widths, and a curve keeps its colour while
  it is hidden.
- **Series that share a unit share a scale.** An actual drawn with its target (dashed) can now be
  compared by eye; temperature is drawn from its lowest value rather than from zero. Pressure
  and puck flow, the default pair, are different units and look as before.

### Making a draft active no longer asks for a stop-condition confirmation

- **Make active is one click for every proposal.** A proposal that moves a stop condition used to
  be refused until you ticked a box, and a proposal that landed as a new profile (a chat proposal
  under a new label, a Set's first recipe forked from a profile) had no box to tick, so it could
  not be made active at all. The check is gone. An edit of an existing profile still lists the
  stop-condition change on its card (a proposed new profile is shown whole, without a
  comparison), and the agent is still told never to change a stop condition unless asked.
- **Breaking, API:** `POST /api/profile-board` no longer takes `acknowledge_stop_changes` (a
  request that sends it is rejected as an unknown field), and a draft no longer has an
  `acknowledged_stop_changes` field.
- **Breaking, database:** a new migration drops the `acknowledged_stop_changes` column from
  `profile_drafts`. It held a yes/no that nothing reads any more; no other data changes.

### Chat answers are rendered as markdown

- **Bold, code, headings, lists, quotes, links and tables show as such** in the agent's answers,
  where `**text**` and `` `text` `` used to appear as typed. Citations (`shot 129`,
  `SLUG#heading`) are still links, including inside bold, lists and table cells. A wide table
  scrolls inside the answer, and a long link or code span wraps instead of scrolling the
  conversation sideways. Raw HTML is never
  shown as elements and images are shown as links, so nothing the model writes makes the browser
  fetch anything. The reason on a proposed change and the text of a proposed insight take bold,
  italics, code and links too.

### The chat sends the extended field meanings only when it reads a shot in detail

- **The shot-field glossary is split in two.** The base fields' meanings stay in the Set and General chat prompts; the extended fields' meanings (about two thirds of the glossary) are no longer sent with every request. They are in what the model is sent exactly once whenever an extended result is: on the newest `get_shot_extended`, `get_shot_full` or `compare_shots` result replayed from the conversation (older copies are left out, and the copy moves to a later result if the budget drops the one that had it), or on this answer's first such read when the conversation has none. An answer with no extended result in view does not pay for them. Settings → Shot information shows the two halves' sizes separately.

### A Set's chat uses the shots it was already given

- **The Set chat is told to use the shots it already has.** The newest shots of the version are in its opening context in their base information, and that context now names their ids; the prompt and the shot tools say that for those shots only `get_shot_extended` adds anything (the diagnostics, phases and curve), and `list_set_shots` is for shots outside the context.

### The chat shows how big the conversation is, and what the cache did

- **The footer says the size, not the bill.** It used to add up the input of every request of every
  answer ("442,137 in"), which counts the whole conversation again for each tool round. It now reads
  `Context 55k of 200k tokens (92% cached)`: the size of the last request, the model's window where
  the provider reports one (Claude Code), and the share of that request the cache served where the
  provider reports a cache. A part the provider does not report is left out, and with no usage there
  is no footer. The running total across the thread is gone.
- **Each answer has a small line of its own**: `10 requests · context 28k → 55k · 9.6k out`. Requests
  are API requests, not the CLI's turn count. Figures are tokens, shown as `842`, `9.6k`, `55k`.
- **Claude Code runs are counted per request.** One request with thinking, text and a tool call used
  to be counted three times, and a run cancelled or killed before its result kept that inflated
  figure. The Anthropic API provider no longer counts a turn's output twice (the stub in the opening
  event plus the final count). OpenAI-compatible cached tokens are now read.
- **The LLM activity panel shows the cached share** beside a call's tokens where known, the chat
  export carries `context_tokens`, `cache_read_tokens`, `cache_write_tokens` and `requests` per run,
  and a new migration adds the cache and context columns to the usage ledger (older rows stay empty).

### Version names are identifiers, and going back moves the Set instead of writing a version

- **Versions are listed by when they were made.** A version's name (v1.2) is an identifier, like a
  tag, not a position: v1.2 can have been made after v2. The log is ordered by when each version
  was made, the version the Set is on is marked as current wherever it sits, and each entry says
  which version it was made from. A prediction can only be compared to a version made before it.
- **Going back puts the Set back on that version.** The button reads "Go back to this version" and asks for an optional note. Nothing new is recorded: the version's
  prediction, shots and outcome are exactly as they were, new shots are filed under it, and a
  recorded outcome is not reopened. The log gets one line ("Went back to v1.2 (from v2.1)") with the
  date and an optional note. The next change continues that version's line: from v2.1 back to
  v1.2, the next minor is v1.3 (or the next free minor), the next major is the highest major plus
  one. Going back takes no prediction. Versions an earlier roll back already wrote keep
  their names and their place. The conversation about the version you went back to is the Set's
  live one again, and tells the agent the Set came back to it, from which version and when.
- **A major version means a different profile, not a newer version of the same one.** Adding a
  version, or accepting a proposal, that moves a Set to another version of the same profile (the
  same entry of the profile list) now starts as a minor change; another entry of the list, or a
  profile no entry holds, starts as a major one. The box is still yours, in both directions.
- **Under the hood:** the version ordinal is gone from the database, the API, the agent's tools and
  its SQL views (which gain `is_current` and `parent_version_label`). Existing databases upgrade in
  place with no data lost; the upgrade keeps every chat, proposal, grade and link.

### The chat is one column, with a badge per Set above it

- **The folder sidebar is gone.** Every Set is a badge above the conversation, as on the Shots page's
  "Chat about" bar (General first, then the Sets with their current version and how many
  conversations each holds). Clicking a badge shows that Set's conversations under the badges, one
  per line (version, title, messages), with **New conversation** at the top; the conversation itself
  now takes the page's full width, and the page's subtitle is gone.
- **Archived Sets are a toggle, not a folder.** **Show archived Sets** at the end of the row (off by
  default) adds one badge per archived Set that has conversations, each listing its own, instead of
  one list of every finished bag's conversations. Opening an archived Set's conversation from a link
  turns it on.
- **The Chat page opens on the newest Set** (the one made last), unless a link or an open
  conversation names another. A first question typed without picking a conversation goes to the
  open badge's Set, and the line above the composer says which.

### Version names are read the way they are written

- **A version name with a leading zero is refused.** The chat's shot search read "01" as v1 and
  "v1.01" as v1.1; it now takes a name only as the app writes it, and its `version` field asks for
  the name as a string, since a number 1.10 arrives as 1.1.
- **The chat heading of a conversation that names no version no longer ends in a space.**

### Find patterns across Sets

- **A button on the Knowledge page's Insights tab asks one model call to find the lessons several
  Sets share.** It reads the confirmed insights of every Set (not those of a Set still being
  designed) with the general insights that already exist and the proposals you declined, and
  proposes general insights, each with the Set insights it was derived from. It is not a chat and
  has no tools, runs only when you press it (never on a timer, after a sync, at boot or from a
  chat or MCP tool), and the page says how many confirmed Set insights arrived since the last run
  and keeps the button off until two Sets have one. Its model is the new `modelPatterns` setting
  (Settings → LLM → Models), falling back to the default model.
- **Approving a proposal deletes the Set insights it came from.** Approve writes the general insight
  (confirmed, scoped so it reaches every one of those Sets) and deletes its sources in one step, so
  each Set's conversations are told the lesson once, as a general one; a proposal can also replace
  an existing general insight, which is deleted with it. A source deleted or taken back since the
  run is left alone and named on the card, and approval is refused when fewer than two Sets'
  insights remain. A proposal that rests on one Set, names an insight it was not given, or states a
  scope that not every source Set matches (or one by profile style) is dropped before you see it and
  counted on the run.
- **Copies of insight text live one run.** A dismissed proposal is kept so the next run is told
  you declined it; when a run finishes, every proposal of every earlier run is deleted (whatever
  became of it) and every earlier run's stored input is blanked. After you delete an insight its
  words can survive in the newest run's input and proposals until the next run finishes, never
  longer; while fewer than two Sets have a confirmed insight no run can start, so they stay until
  one can. Approve and Dismiss are disabled (and refused by the server) while a run is going,
  because the run replaces the proposals when it finishes. Pressing the button again replaces the waiting proposals of the run before. A run
  never stays "running" because of what the model said: an answer with an empty proposal text is
  refused and recorded as a failed run, and anything that goes wrong after the call closes the
  run as failed.
- Migration 0041 adds two tables and one nullable column; no insight is lost and no database needs
  wiping.

### A discarded shot no longer needs a Set

- **Labelling a shot Discard takes it off the "needs a Set" list.** The header's "N need a Set"
  count, the Needs a Set filter and the button that files every waiting shot by its profile all
  leave out a discarded shot, since it counts towards no Set. Keep and Improve leave the shot
  waiting as before. Changing the label back or withdrawing the judgement returns an unfiled shot
  to the list. The shot itself is unchanged: it still shows "needs a Set" in the full list and can
  be filed from there or from its own page. The header count now updates as soon as a judgement
  is saved.

### An insight says what it rests on, and old ones can be replaced or deleted

- **Each Set insight shows the versions it rests on, with their outcome as it stands now.** The
  chat card and the Set page list the versions an insight depends on; when you re-recorded or
  cleared a version's outcome after the insight was written, the old outcome is shown beside the
  new one with a "changed since" mark ("held → failed", "no outcome now"). The agent's insight
  tool takes `rests_on_versions` (versions with a recorded outcome, named like v1.2) beside the
  shots, and an insight must now name at least one shot or one version (one with neither is
  refused, with a sentence saying what to do instead).
- **The agent can propose replacing an insight you added.** The card shows the old text above the
  new and says "Adding it deletes the old insight"; your **Add** adds the new one and **deletes
  the old one in one step**. If the old one was deleted or taken back meanwhile, the new one is
  added on its own and the card says so. Nothing of a replaced insight is kept.
- **The agent can propose deleting an added insight** (new tool `propose_insight_deletion`, Set
  conversations only) with its reason, 20 to 500 characters. The card has **Delete** and
  **Keep**; nothing is deleted until you press Delete, and the insight is still told to every
  conversation of its Set until then. The Set page says which insight has one waiting and links
  into the conversation.
- **Only you remove an added insight, and removed means removed.** No tool, timer or boot step
  deletes one; a deleted insight leaves no retired state, history row or restore, and waiting
  proposals that named it end as "already gone". The conversation that asked is told what you did.
  Deleting a conversation now also deletes the insights it proposed that you dismissed; waiting and
  added ones stay.
- **Old insights weigh less.** Each added insight reaches the agent as a line with its number, the
  version it was learned at, what it rests on and its shots, and the Set prompt asks it to weigh an
  old insight, or one resting on a changed outcome, below the current shots, to look over the added
  insights early in a new version's conversation, and to propose replacing or deleting the few the
  shots no longer support. A `chat-set` prompt you edited keeps your text on boot, so reset it on
  the Prompts page to receive these sections. Migration 0040 only adds columns and a table; no
  insight is lost and no database needs wiping.

### The chat proposes a version's outcome, and insights belong to their Set

- **The agent's grade is a card you answer in the chat.** At the end of its grade a conversation
  about a version proposes one outcome (held, partly held, failed, inconclusive) for the whole
  version, graded against all its counted (Keep or Improve) shots, with the per-claim lines under
  it (new tool `propose_outcome`, Set conversations only). The card has **Accept**, **Record
  another outcome** and **Dismiss**; nothing is recorded until you press one. The Set page shows a
  waiting grade beside the outcome, never as one. Nothing an agent graded reaches a later
  conversation, the experiment log or the track record unless you accepted it, and the agent is
  told at the start of its next turn what you did with it.
- **One press when the grade and the next version come together.** With a grade waiting for the
  current version the agent may propose the next version in the same answer, and accepting that
  version records the grade first, in the same step, as long as you have not recorded an outcome yourself (if you have, it is left alone and the grade stays waiting for its own answer) (the card says "Accepting also records v2's
  outcome"). If you dismissed the grade, the version still cannot be accepted until the version
  is graded, as before. The refusal the agent gets for an ungraded version now says to propose its
  outcome first instead of sending it to the Set page; a profile draft in a Set chat follows the same rule.
- **An insight belongs to the Set it was learned in.** What the agent learns in a Set's
  conversation is stored with that Set and the version the conversation was about, and shown as a
  card with **Add** and **Dismiss** (the link to the Knowledge page is gone). Added, it is told to
  that Set's later conversations only. **An insight placed on a Set no longer reaches other Sets with
  the same bean and grinder.** The Set page lists a Set's insights grouped by the version they were
  learned at (waiting ones with Add and Dismiss, added ones with Take back), with the general
  insights that apply beneath, marked general. The agent's insight tool no longer takes a bean,
  grinder, roast level, process or style scope.
- **The Knowledge page holds general knowledge only**: what you write by hand and agent-written
  insights that could not be placed. General confirmed insights keep matching by attributes and
  still reach every conversation whose Set they match.
- **Breaking: existing agent-written insights about one coffee moved onto its Set, once, at the
  first start.** An agent-written insight (from the chat, or the retired per-shot analysis) moved
  to the one Set it fits, and no longer reaches other Sets on the same bean and grinder. It moves
  only if it is about a coffee: its scope names a bean, or its scope is empty and it lists evidence
  shots (how a Set's conversation stored an insight before this release). It must also match that
  Set's bean, grinder, roast level, process and origin and, when it lists evidence shots, have one
  of them filed in that Set (archived Sets count, Sets being designed do not), and exactly one Set
  may fit. An insight scoped only by grinder, roast level, process, origin or style, an empty one
  with no evidence, one that fits no Set or several, and your own hand-written ones all stay on
  the Knowledge page exactly as they were, still reaching every conversation whose Set they
  match. A moved insight keeps its text, confirmation, evidence and dates and is shown under the
  version of its newest evidence shot (else the version current when it was written, else
  "version not recorded"). Two new migrations (0038, 0039) only add tables and columns; nothing
  is lost.
- The Set chat prompt (`chat-set`) changed: the grade ends with `propose_outcome`, the next version
  may follow in the same answer, and insights are about this Set only. A `chat-set` prompt you
  edited keeps your text on boot, so reset it on the Prompts page to receive these sections.

### The image builds again

- **Fixed: `docker compose build` failed in the front-end stage** with "Cannot find module '../../../tests/fixtures/profiles/…'". The profile summary tests read the same profile fixtures as the Python suite, and the image's type check covers the tests but did not have those files. The front-end stage now copies them; nothing extra reaches the runtime image.

### A new profile is shown as a new profile

- **Fixed: a profile the agent designed from scratch no longer reads as a list of changes from "Empty baseline".** A draft always had a profile it was stored against, so a Set designed with no profile to fork (or a starting point that wrote a new profile) showed every field as a change from a profile you never had, under "from Empty baseline". Such a draft is now marked as a new profile: its card says "new profile" and shows the profile itself (type, temperature, how the shot ends, which is what the last phase stops on, and each phase with its length, pump, transition and what ends that phase) instead of a diff. It no longer warns that it "changes when the machine stops" or asks for the acknowledgement, since there is no earlier profile whose stops it could change, and it never lands on an existing board profile. Drafts you already have that were designed from scratch (those based on the empty baseline, and the starting point's own profiles) are marked on the next start, and their stop-condition warning is cleared with it. The empty baseline is no longer listed among the profile versions, and neither the agent nor the starting point is offered it as a profile. Edits of a real profile keep their diff.

### Profile list (the Profiles page)

- **The Profiles page is one list.** Every profile you have had is a row with two switches,
  **On the machine** (the next sync puts it there or removes it) and **Starred** (the machine's
  home-screen carousel; kept while the profile is off, applied only while it is on), what it
  brews, where it stands on the machine and what the next sync will do about it. Profiles that
  are off are hidden unless you ask ("Show profiles that are off"). Switching off a profile a
  Set brews, or the one the machine has selected, asks first. With writes off the page says the
  machine will follow when they are on.
- **A row opens to the profile's versions**, newest first: when each was made, where it came from
  (the agent, an edit, the machine, edited on the machine, an import), its shots and the Sets
  that brew it, **Make active** (any version, the first included) and **Edit a copy**. The
  first version shows a summary; every later one shows what changed from the version before it.
- **A change that keeps a profile's name is a new version of that profile, whoever made it.**
  A change finds its profile through the profile's version list (new migration `0037`
  records who made each draft), whichever version it is based on, so editing an older version
  no longer produces a proposal that cannot be added. The agent's changes (`draft_profile`,
  refine, the starting point) are versions of the profile they were based on the same way. The
  firmware's own profiles and ones made on the display are no exception: the new version keeps
  the exact name, with no `[AI]` suffix, and the sync saves it under that name and replaces the
  old file. A name never changes through a version: a changed name, or a profile written from
  scratch, is a profile of its own and gets the `[AI]` suffix, so the suffix only marks profiles
  the agent wrote, and who made a version (you or the agent) is shown on the version. A hand edit
  is labelled as yours, not the agent's. The rule lives in `db/repos/lineage.py`; proposals
  made before this one keep landing as they did.
- **Proposals are independent candidates.** Making one active never blocks or undoes another
  (the "a newer draft is waiting" refusal is gone), and a proposal based on a version that is
  no longer active, or was never pushed, still lands on its profile, found through the
  profile's version list instead of the version it is on now.
- **Proposals live inside the profile**: a version the agent (or the JSON editor) proposed is
  marked **Proposed** above the versions, with **Make active** (which records the Set's version as
  the old Put on the board did) and **Decline**. A proposed new
  profile is a row marked **New**. Links that used to land on `#staged` open the newest
  proposal's row.
- **Conflicts**: a profile whose file was edited on the machine shows a **Conflict** badge and
  opens on the app's version and the machine's side by side (two columns from tablet width),
  with **Keep the app's** and **Keep the machine's**. If the machine's file changed again since
  you looked, nothing is done and the panel shows the new one.
- **The reset banner's lines account for its numbers**: a machine file matched to a profile
  that is off says the next sync removes it.
- **The reset question moved here**: when the machine looks reset, one banner asks "put back N
  profiles and remove M?" with one button; the Sync page's Resume banner is gone and points
  here. The Writes switch's confirmation now says what a sync does (it removes profiles that
  are off, the machine's own included, and leaves conflicts to you).
- **Removed**: the "yours / the app's" split, Take, Go back a version, Delete, "Waiting for
  you", "Deleted, still on the machine", "On the machine, not on the board", the Versions table
  and the draft status badges, and the routes behind them (`POST /api/profile-board/take`,
  `.../go-back`, `DELETE /api/profile-board/{id}`, `PUT .../home-screen`; the star is
  `PUT .../starred`). The board read no longer carries `go_back_blocked`.
- A profile uploaded from a file now appears in the list, switched off (or as a version of the
  profile that has its name), so importing never changes what a sync does to the machine.
- The board read carries each profile's active version document, so a row can say what it brews.

### Profile list (back end)

- **Breaking in behaviour: a sync with writes on now removes profiles that are switched off,
  including the firmware's own and ones made on the display.** The board is now a list of every
  profile you have had, each switched on or off the machine, and a sync makes the machine hold
  exactly the ones that are on. The only guard on a removal is a fresh load that must hold what
  the archive last recorded. A profile changed on the display to something it never had is never
  overwritten or deleted: it becomes a conflict you settle (`POST /api/profile-board/{id}/conflict`),
  and nothing is done for it meanwhile; an older version put back on the display is no conflict.
  Migration 0036 adds the switch and each profile's version list; at the next boot the list is
  filled once from everything stored, so old developing profiles, imports and deleted rows come
  back as profiles that are **off**, with their versions. Nothing is deleted from the archive.
- **New routes**: `PUT /api/profile-board/{id}/on-machine`, `.../starred`, `.../active-version`,
  `GET .../versions`, `GET` and `POST .../conflict`. The board read gains, per profile, the
  switch, the active version, the Sets that brew it, proposals waiting for it and any conflict,
  and, while paused, what resuming would do.
- A Set that brews a profile no longer keeps its file on the machine when the profile is
  switched off or replaced; the board read lists those Sets so a page can warn first.

### Sync with machine

- **Changed: "Pull from machine" is now "Sync with machine".** The button on the Shots page,
  its section on the Sync page and every line that told you to pull (the Profiles page, the
  Writes switch, the Sync page, Settings, the README and the chat agent's instructions) now say
  sync. The Sync page's first section is now reached at `/sync#sync` (`#pull` still works); the API
  routes, stored settings and the other names are as they were.
- **The message after a sync now says what it did to the profiles.** After the shots ("Synced: 2
  new shots.") it says how many profiles were read from the machine and what was written to it:
  "Read 9 profiles from the machine; wrote 2 (pushed 1, removed 1)." Writes are counted per
  profile pushed, removed or starred, not per request to the machine. With writes off it says
  "no writes (writes are off)"; with nothing to do, "no writes needed"; after a suspected reset,
  that writes are paused; a profile already on the machine as it should be is counted apart
  ("1 was already on the machine"); and when something failed it says "nothing written, 1 failed"
  rather than that nothing was needed. The toast waits for the sync's profile pass however long
  it takes. The profile pass of a sync now records
  how many profiles it read, on its run in the sync ledger.

### Profiles reach the machine only through the profile list

- **Breaking: the staged push is gone.** `POST /api/profile-drafts/{id}/push`,
  `.../rollback` and `.../approve` are removed (a request to one is a 404), and with them the
  Approve, Push and Roll back buttons, **Stage as is**, and the Profiles page's writes banner.
  The only way a profile reaches the machine is the profile list: make a proposal active and
  the next sync (with the Writes switch on) puts it on the machine. No database change needs
  undoing, and no data is lost: drafts, Set versions and the write audit keep what they held.
- **One click makes a proposal active.** **Make active** approves the proposal in the same
  action (`POST /api/profile-board`), carries the Set and the
  **Major change** choice, and a refused request leaves the proposal as it was.
- **No two profiles in the list share a name.** Making active a proposal that would add a
  second profile beside one with its name (or rename one onto a name another holds) is refused,
  and the proposal says which profile has the name and to use Edit a copy there. A proposal
  whose exact document is already in the list says so instead of offering a request that would
  fail. The first sync still takes the machine as it is and lists profiles that share a name
  instead of refusing them.
- **Changed: the chat and Set prompts and tool notes** say the person makes a proposal active
  on the Profiles page and the next sync puts it on the machine (no approve or push step), so
  the agent no longer describes one.

### A quick Claude Code install still says how it went

- **Fixed: Settings → LLM could miss the "installed" message.** Starting an install answers at once, and when the download finished before that answer was put together it said "done" already, so the page never saw the install end and showed no message. The answer is now always the install as it started, and the page reports the outcome when it sees it finish.

### One Writes switch in the top bar

- **Changed: writes to the machine are switched on and off from the top bar.**
  The switch sits beside the machine status on every page and says **Writes on**
  or **Writes off** (just **on** / **off** on a tablet, and only an icon on a
  phone, where the brand name in the header gives way too). Off is the
  default and turning it off is immediate; turning it on asks first and says what
  it means (see the profile list above). A change the server refuses
  (for example when sign-in is on and you are signed out) says so under the
  switch and leaves it as it was. The **Writes** card on Settings → Machine
  access is gone, and the Profiles page banner, the refusal messages and the
  README point at the switch instead. The stored setting and the API are
  unchanged.

### The sync makes the machine hold the profiles that are on

- **With device writes on, every sync ends by making the machine match the profile list**
  (routes under `/api/profile-board`). The first such sync takes the machine's profiles into the
  list as they are (the home screen is each profile's star) and writes nothing. After that a
  sync saves a profile's active version the machine does not hold, after running it through the
  safety policy with the current bounds and reading what came back against what was sent;
  removes the file a newer version replaced and the files of profiles that are switched off,
  the machine's own included; and sets each profile's star. With writes off a sync only reads.
- **A removal is guarded by a fresh load:** the file must still hold exactly what the app last
  recorded, and never a file another profile or a Set still stands on, and never the selected
  profile while no other is on. A file edited on the display is not overwritten or removed
  unseen: it becomes a conflict you settle. If a sync stops halfway, each profile is left old
  or new and the next one finishes it. A version that does not read back as sent is removed
  again and the previous version stays; it is not tried again until another version is made
  active.
- **A machine that looks reset** (none of the files the last sync left is on it) pauses writes
  until you resume them (`POST /api/profile-board/resume`).
- **A sync reads before it writes.** A profile that already holds exactly the content to push
  is reused and nothing is saved. Otherwise the new file is saved and read back, the star and
  the selection move to it if the old one had them, and then the old copy is removed. A
  profile's file is found by content, so the same profile under another id is not a change. The
  firmware clears its startup-profile setting when that profile is deleted and this app never
  writes settings; the sync's summary says when that happened.
- **A Set's profile stays its own.** A version that changes only the grind, dose or yield, a
  Set rollback and an accepted proposal keep naming where the profile is on the machine, and a
  proposal for a Set finds its profile by looking back through the Set's versions. A file a Set
  still brews is not removed while that Set's current version brews it.
- **Reading the list is cheap by default** (served from the last mirror); add `?live=true`
  to read the machine now.
- **Sync runs carry a summary** of what the write phase did (added, conflicts, recorded,
  pushed, removed, left on the machine, home-screen changes, failures), and every action is a
  sync event and a row in the device-write audit.
- **Schema (new migrations, no reset needed):** the list and its markers, and a summary column
  on sync runs. No existing data changes.

### Adherence is judged on what each phase steers by

- **Fixed: a pressure profile no longer shows a flow adherence.** The machine
  logs a pressure target and a flow target on every phase that drives the pump,
  but only one of them is the target: the other is a limit. The shot page, the
  shot information and the execution score compared the measured flow with the
  logged flow target in every phase, so a profile that steers by pressure
  everywhere (every brew phase of the real shots in the archive's fixtures)
  showed a **POOR** flow adherence and a flow penalty of up to 1.4 points that
  meant nothing. Adherence verdicts now judge each phase only on what it was
  steering by, read from the profile the shot was brewed with: pressure over the
  phases that steer by pressure, and **pump flow** (what the machine's flow mode
  controls, not the flow through the puck) over the phases that steer by flow. A
  simple power phase and the few seconds the machine keeps recording after the
  shot are never graded, which also stops the largest pressure overshoot from
  reporting the pressure falling after the shot as an overshoot. Each phase in
  the Phases line and the shot page carries only the adherence it is graded on.
- **A moment the limit was in charge is not graded either.** The machine drives
  the pump by the lower of what the pressure and the flow ask for, so a pressure
  phase whose pump flow sits at its flow limit (or a flow phase whose pressure
  sits at its pressure limit) shows the limit working, not a missed target, and
  is left out of the adherence. The pump flow the machine logs lags the pump by a
  third of a second, so the first samples of a climb to a limit count too. A phase
  needs three graded samples for an adherence of its own, as a whole shot does. On
  the constructed profiles for the fixture shots this moves the pressure
  adherence of one shot from 2.32 to 2.20, another from 2.25 to 2.04, a third
  from 3.20 to 3.10 and the export's from 0.86 to 0.47 (FAIR to GOOD). A phase
  the limit held throughout simply has no adherence of its own; only a shot with
  fewer than three graded samples in all is "not graded", which drops that
  penalty and lowers the score's confidence to medium.
- **Scores of pressure-profile shots rise, by up to 2.4 points.** The flow
  penalty (up to 1.4 points) was fake, and the pressure penalty (up to 1.0) now
  counts only the samples the target, not a limit, was steering: the export
  fixture's shot goes from 7.7 to 9.3. A profile with no flow-steered phase has
  nothing to grade for flow, which the shot page says ("not applicable") and
  which neither costs points nor lowers the score's confidence.
- **A shot with no known profile shows no adherence.** Without the profile there
  is no telling which target was real, so the shot is not graded rather than
  graded wrongly: no adherence lines, no adherence review tokens, and the score's
  confidence drops to medium, as it does for any missing measurement. Such a
  shot loses both adherence penalties (up to 1.0 point for pressure and 1.4 for
  flow), so its score can be up to about 2.4 points higher than the same shot
  graded against its profile, at medium confidence: compare scores only between
  shots that were graded. This is every imported shot whose profile the archive
  never held, and any shot the machine's profiles were not mirrored for (Sync
  page, Sync with machine). Profiles are taken as they were mirrored: the archive
  does not check them against the machine. When the profile mirror links a shot
  to a profile, or an import's profile-name match does (a shot with no profile
  of its own, matched against the profiles the archive holds), the shot is
  recalculated at once. Importing a profile on its own links none of the shots
  already in the archive.
- **Fixed: an undershoot is 0 when the shot never fell below its target.** The
  largest pressure, flow and temperature undershoot was worked out so that a
  shot sitting above its target throughout showed its smallest overshoot as an
  undershoot (an overshoot of 0.8 bar with an "undershoot" of 0.1). Such a shot
  now shows 0. Shots that really dipped below target show what they did before.
- **Fixed: the channeling check's flow-against-target reading only counts flow
  phases.** The channeling indicators compared the flow through the puck with the
  logged flow target in every phase, but in a pressure phase that number is a
  limit (or 0), not something the machine steered by. The reading now uses only
  the samples of phases that steer by flow (not those a pressure limit was
  holding); for a pressure profile, or a shot with no known profile, it is "not
  applicable" instead of a number, and the channeling risk weighs the pressure
  jitter in its place, as it always has when no flow was commanded.
- **Every stored shot is recalculated once, at the first start after the
  update,** as for the resistance change above: scores, verdicts and the
  Phases line move, notes, judgements, Sets and curves do not.

### The machine's passwords are no longer kept

- **Fixed (security): the archive stored the machine's Wi-Fi, access-point and
  Home Assistant passwords in plain text.** GaggiMate firmware returns them in
  its settings document, and the archive kept that document whole, so the
  passwords sat in the database, were served by `GET /api/machine` to the web
  and were copied into every backup. Secrets are now removed before anything is
  stored or shown: the three known passwords and any key whose name contains
  `password`, `token` or `secret`, at any depth. The first start after the
  update also removes the passwords from what is already stored, without
  touching the rest of the archive.
- **Backup files written before this update still contain the passwords.**
  Delete them or keep them somewhere only you can read, and change the Wi-Fi,
  access-point and Home Assistant passwords on the machine if the archive or a
  backup has left your own network.

### Only profiles are written to the machine

- **Removed: sending notes to the machine and cleaning up its storage.** The
  Sync page no longer has the **Send notes to the machine** and **Clean up the
  machine's storage** sections, and the routes behind them are gone. The only
  thing this box ever writes to the machine is a profile, pushed from the
  Profiles page; it never deletes a shot from the machine, never writes a
  judgement to a shot's notes card and never writes a device setting. The
  machine's notes cards are still read on a sync and seed a judgement once.
- **The machine's own rotation deletes its oldest shots when storage runs low,
  and that is accepted.** The firmware does this whether or not this box has the
  shots, so sync from the Sync page often enough that nothing waits on the
  machine for long. `docs/device-gotchas.md` says which firmware routine it is.
- **Breaking: the cleanup history table is dropped.** A new migration deletes
  the per-pass ledger of past cleanup runs (the per-shot record stays: every
  delete is still in **Recent writes** and the shots it removed are still marked
  as gone from the machine). Nothing else is lost and no reset is needed.
- **Removed settings:** `deviceCleanupMode`, `deviceCleanupKeepNewest`,
  `deviceCleanupMinFreeKb` and `notesWritebackFields`. Their stored values are
  deleted by the same migration, and a `PATCH` naming one is refused like any
  other removed setting; their `GAGGICLANKER_*` variables join the list an old
  compose file is told is ignored.
- **Recent writes still lists what older versions wrote.** Rows of the two
  removed kinds (`shot_delete`, `notes_save`) stay in the audit as history.

### Shots brewed after a machine reset are archived

- **Fixed: after the machine's settings were erased (a reflash, a factory reset,
  a replacement board), the shots it brewed were never archived and they
  overwrote the ratings, volumes and notes of older shots.** The machine
  numbers its shots from a counter kept with its settings, so it started again
  from 0 and used numbers the archive already held for different shots. A sync
  saw the number, believed it already had the shot, skipped it, and copied the
  new shot's rating, volume, temperature, pressure, flow and notes onto the old
  one. A shot is now identified by its number together with the time it
  started: a new shot under an old number is archived as its own shot, the old
  shot keeps everything it had and is shown as no longer on the machine, and a
  JSON export of a new shot under an old number is imported as a new shot
  instead of replacing the old one. Shots already overwritten are not repaired
  (the sync log's "the device's index entry changed" lines say what changed; a
  backup from before is the clean source). A new migration rebuilds the shots
  table to carry the new key; no rows are lost.

### Puck resistance comes from the machine

- **A shot's puck resistance is now the machine's own measurement whenever the
  shot has it.** The firmware records `pr = sqrt(P) / Q_puck` for every sample
  (the real shots in the archive's fixtures, from older firmware, already carry
  it); its square is the same quantity as our `pressure / flow²` on the same
  scale, so the bands, the score's erosion penalties and the rule texts keep
  their meaning and their numbers. Ours is the fallback, for a shot with fewer
  than three valid machine readings (a board without a pressure sensor, or a
  phase where the machine's estimate has not started), and the shot page and
  the shot information now say which one a number is. On the four real shots
  the two agree closely (level, stability and
  erosion bands identical); peak resistance and its timing follow the machine's
  estimate, ramp spikes included, and the saturation band of one flat hold
  moves from good timing to early.
- **Every stored shot is recalculated once, at the first start after the
  update,** from the shot file the archive keeps, so a search, a sort or a Set
  never compares two definitions of resistance and the execution score. It takes
  a second or two per few hundred shots and is logged (`shots_rederived`).
  Notes, judgements, Sets and the curves are untouched. A new migration records
  which version of the calculation wrote each shot, so a later change to it is
  brought to the archive the same way.
- **The shot page and the shot information also show what the firmware's own
  shot analyzer shows.** The machine's puck resistance (s·√bar/mL) and the
  liquid resistance (bar·s/mL), as the firmware reports them (average weighted
  by time, with the first, last, lowest and highest reading), appear under a
  "Firmware analyzer" heading at the bottom of the Puck resistance card for the
  whole shot and in a column of the Phases table for each phase; the water the
  pump moved and its difference to the beverage weight appear in the
  Extraction and weight card. They are not banded and not the resistance level
  above them, so nothing scores or filters on them. In the shot information
  they sit in the extended tier: what a chat is told about a shot by default
  does not change, and the glossary every chat carries grows by about 300
  tokens. The water shows only for machines whose pump counts it (a shot file
  of format version 7 or later whose counter rose; a board without a dimmed
  pump records zero, which is left out rather than shown as 0 ml, where the
  firmware's own page shows 0). Shots already in the archive get them at the
  next start.

### Reviews use the resistance, temperature and channeling rules

- **Fixed: a shot review never selected the band rules for a synced or
  imported shot.** The rules for puck resistance level and erosion, temperature
  stability and channeling risk are chosen by signal tokens, and a real shot's
  diagnostics named those under short keys (`level`, `erosion`, `stability`)
  that no rule matches, so of the diagnostics band rules, reviews drew only on
  the pressure and flow adherence ones. The tokens are now named by
  section (`resistance_level`, `temperature_stability`, `channeling_risk`, …)
  for every shot, and the free-text notes and channeling guidance are no
  longer passed off as tokens. Reviews already written are unchanged; a new
  review of an old shot picks the rules up.
- **Fixed: a shot review's background excerpts no longer chase healthy
  readings.** With the tokens named by section, a low channeling risk, minimal
  temperature overshoot or a very stable resistance became a search for prose
  about the normal case, and the first of those took the one slot the
  diagnostics reference gets, crowding out the excerpt about what does stand
  out. Whether a reading is healthy is now decided per metric (`LOW` is fine
  for channeling risk and worth a search for resistance level), next to the
  band tables, and a test refuses a band label nobody has classified. Anything
  about the puck or the recipe, such as a low or high resistance level, a
  moderate or steep decline of resistance or a channeling risk above low, is
  still searched for. A gradual decline of resistance (how a bed settles) and a
  channeling window too short to judge count as unremarkable.
  Reviews already written are unchanged.
- **A shot review's background excerpts now look up what stands out about the
  puck first, in the knowledge base's own words.** The bands that stand out
  were searched in alphabetical order, so how well the machine followed the
  profile took the diagnostics reference's one slot before the puck did, and
  "resistance level LOW" matched the summary section rather than the one on
  puck resistance. The puck (resistance level, erosion, stability, saturation,
  channeling risk) is now searched first, then temperature, then how the machine
  tracked the profile, then trends, and a low or high resistance is asked as
  "low puck resistance". The puck resistance section now reaches reviews of
  shots with a low or high resistance. Reviews already written are unchanged.

### Tested against GaggiMate firmware v1.9.0

- **gaggiclanker is now tested against GaggiMate firmware v1.9.0.** Nothing
  changes for the machine's own data: shots, profiles and notes are read and
  written the same way. The firmware simulator behind the opt-in tests now
  builds the v1.9.0 release, pinned by `GAGGIMATE_FIRMWARE_REF`.

### Download a conversation's message log

- **The Chat page can save a conversation as a file.** **Download log** in the
  conversation's header saves one JSON file: the messages in order, the agent's
  tool calls with their arguments, what the tools answered, and a record per run
  with the model, tokens and error. It does not hold the context the app injects
  into the agent each turn (the Set's ledger and recent shots, the glossary),
  and the answer of a tool that renders shots (or one the provider could not
  pair with its call) is replaced by its size; every other answer, including
  refusals, stays whole. The API route is `GET /api/chat/threads/{id}/transcript`,
  deliberately not `/log`: content blockers drop `/log?…` requests, which showed
  as "Failed to fetch". If a blocker still stops it, the button now says so.

### Minor versions for dialling in, a new major for a new direction

- **A Set's versions are named v1, v1.1, v1.2, v2.** A grind, dose or yield
  change, or a profile draft that only tunes a parameter, is a minor version:
  one click finer on v1 is v1.1, not v2. A functional change to what the
  profile does is the next major. You decide on each: the Add a version form,
  a change card and a draft's push for its Set have a **Major change** box, and
  the button says which version it records ("Accept as v1.1", "Accept as v2").
  The box starts where the rule puts it — a different profile is major,
  anything else minor — and the agent may suggest major on its card, with a
  reason shown beside the box; it never decides.
- **Existing versions keep their numbers.** The upgrade adds the new name
  beside every version as N.0 (shown as vN), so every "v3" already written in a
  chat, a prediction or a note still means the same version. Nothing needs
  resetting.
- **The name is used everywhere a version is named**: the Set page and its log,
  the version pickers, the Chat folders and headings, the "Chat about" bar and
  its question, the Set badges, the proposal and draft cards, the toasts, the
  agent's opening context, its tools and their refusals, and the SQL views
  (`version_label` in `v_set_versions`, `set_version_label` in `v_shots`).
  The agent's shot search takes a version by its name ("v1.1", "1.1", or "2"
  for v2). The message an accept sends to the agent reads "Accepted: your
  proposed change (Grind 2 → 1) is now v1.1 of this Set."
- **If you edited the Set chat's prompt** (Settings → Prompts, `chat-set`), your
  text is kept and does not receive the new paragraph on version names; reset
  it to pick that up.

### Review replaces the per-shot analysis

- **Review on a shot's page** asks a model to read that one shot, and nothing
  else starts one: no chat tool, batch, timer or sync step. It is handed the
  shot's own information (everything the shot tools can show, whatever your
  Settings → Shot information choices, except your judgement, the note typed on
  the machine, the Set version's recipe and which Set the shot is in), the
  profile it brewed, its detected style, and the knowledge rules and excerpts
  its telemetry selects. It never sees your judgement, the Set, its versions,
  another shot or an insight, so its taste prediction is blind.
- **It writes three things to the shot and does nothing else**: what it expects
  the cup to taste like (balance, body, confidence), one paragraph describing
  what the telemetry shows and why, and a one-sentence summary. It proposes no
  change, insight, profile edit or question. The card shows the summary first,
  the prediction beside your own balance, the description, the rules and
  excerpts it cited (linked to the Knowledge page), the model and the time, and
  **Review again**, which keeps the earlier reviews stored and shows the newest.
  Nothing about a review appears in the shots table, its open row or the Set
  page.
- **The chat reads a review as shot information.** A new **Review** group under
  Settings → Shot information (predicted balance, body and confidence, the
  description, the summary, when it was written and by which model), all at the
  extended tier, so `get_shot_extended`, `get_shot_full` and `compare_shots`
  carry it and you can move it like any other item. The glossary says each line
  was written by a model from the shot's data without your judgement, and the
  chat's rules gain one: weigh a review below the measured numbers and your
  judgement, and never treat it as evidence for a Set change on its own.
- **Settings**: `modelAnalysis` is now `modelReview`, and the knowledge budget
  `analysisChunkTokenBudget` is now `knowledgeChunkTokenBudget` (the starting
  point reads it too); a value you had set moves with it. The LLM page's
  budget card is called Knowledge.
- **The API**: `POST /api/shots/{id}/reviews` (202 with a `running` row;
  `?wait=1` for scripts), `GET /api/shots/{id}/reviews`, `GET /api/reviews/{id}`
  with the input the model was given, and `reviews` on the shot detail. The SQL
  tool reads `v_reviews`. A draft is made from notes (or a whole document);
  `analysis_id` and `suggestion_id` are no longer accepted.
- **Breaking: the per-shot analysis is gone, and so is what only it used.** A
  new migration carries every finished analysis into a review with the same id
  (its taste prediction as it was, its diagnosis as the description, an empty
  summary) and drops the rest: every suggestion (open, accepted or rejected)
  with its accept and reject routes, the execution notes, profile patches,
  questions and the rest of each analysis's answer, failed and interrupted
  analyses, and the `analysis` and `analysis-user` prompts — **a prompt you had
  edited is lost**; the new `review` and `review-user` prompts start from their
  shipped text. Also gone: the Set page's **Analyse the un-analysed** with its
  large-batch question and its Suggestions card, the `run_analysis` chat tool,
  drafting a profile from an analysis, the analysis state in the shots list and
  its Flags badge, and the shot page's analysis panel. Set versions an accepted
  suggestion made still say "From an analysis", insights an analysis proposed
  keep saying so, and older drafts keep their link; no reset is needed.
- **If you edited `fragments/chat-rules`, your text is kept and the new rule on
  weighing a review never reaches the chat.** Reset it under Settings → Prompts,
  or copy the paragraph that starts "A SHOT'S REVIEW IS A MODEL'S READING".

### An accepted change says what to do at the machine

- **The accepted change card names the next step.** It used to say only
  "Accepted as v2", so after a grind change a person looked for a push that
  does not exist. It now says what you do by hand, from the change itself: for
  a grind, dose or yield change, "Nothing goes to the machine: the profile is
  unchanged, so there is nothing to push. Set the grinder to 1 and brew; the
  next shots on this profile are filed under v1.1 by themselves." A profile change
  says to select that profile on the machine. The line under a waiting card
  says the same before you press Accept.
- **The agent knows it too.** The Set conversation's instructions now say that
  an accepted change puts nothing on the machine, that there is nothing to
  push, approve, stage or log for a grind, dose or yield change, and never to
  describe a step the archive does not have. The "Accepted:" message names the
  change: "Accepted: your proposed change (Grind 2 → 1) is now v1.1 of this
  Set."
- **The agent can no longer propose switching to a profile the machine does not
  have.** Nothing in the app can put an existing profile version on the machine
  (only drafts are pushed), so a version naming one could not be brewed; the
  agent is told to make a profile draft instead. `list_profiles` now says which
  profiles are on the machine (`on_machine`).

### Chat about a Set from the shots table

- **A "Chat about" bar above the shots table** has one button per Set you are
  brewing (not archived, not being designed), each labelled with the Set's
  current version ("Guji on the Niche · v4"). It opens or continues that
  version's conversation on the Chat page with a question already typed ("I've
  judged my latest shots on v4. What do they show, and what should I change
  next?"): judge the shots in the table, press the Set's button, press Enter, or
  replace the question with your own. The bar is hidden when no Set is active.

### The chat sees every shot field, and knows what each one means

- **A Set conversation opens with its version's newest shots in full base
  information**, not one summary line each: identity and whether it counts,
  shot time, yield, exit reason, execution score, first drip, peak pressure,
  average brew flow, resistance level, channeling risk, pressure and flow
  adherence, and your whole judgement. How many is the new setting
  **`chatRecentShots`** (Settings → LLM → Chat; default 20, at least 1). The
  compared-to version's shots are no longer listed one by one; its side is still
  in the evidence table and the gold standard, and any shot is a search away.
- **Three shot tools.** `get_shot` returns a shot's base information,
  `get_shot_extended` everything else (the execution score's working,
  temperature, pressure, flow and weight statistics, every channeling indicator,
  profile compliance, one line per phase and the curve) and
  `get_shot_full` both. `get_shot`'s `detail` argument and the analysis it used
  to carry are gone. `compare_shots` renders each of its shots in full, in the
  order given.
- **`list_set_shots` is now a search** over the Set's shots: by version, label,
  balance, dates, a range on shot time, yield, first drip, peak pressure, average
  brew flow, execution score, rating, dose in and out or ratio, or a band of
  channeling risk, resistance level, pressure or flow adherence; sorted by date or
  any of those numbers; at most ten results, each in its base information.
- **The chat is told what every field means.** The Set and General prompts carry
  a glossary generated from the same catalogue the shots are rendered from: what
  each field measures, its unit, which way is better, and every band label with
  its threshold. A value the machine did not record is left out rather than shown
  as zero. The chat rules also gain two the per-shot analysis had: the execution
  score is computed, not the agent's to give; and two aligned channeling
  indicators mean a channel, one means noise.
- **If you edited the `chat-set`, `chat-general` or `fragments/chat-rules`
  prompt, your text is kept, so the glossary and the two moved rules never reach
  the chat.** Reset the prompt under Settings → Prompts to take the new text, or
  add `{{shot_fields}}` after `{{> chat-rules}}` in the first two and copy the two
  rules into the third.

### The curve the chat reads keeps its shape in about sixty rows

- **A shot's curve is no longer handed to the chat sample by sample.** The
  machine logs four samples a second, so a shot's curve was some two hundred
  rows and over 2,000 tokens for the default channels. The chat now reads about
  sixty rows chosen to keep the curve's shape (largest-triangle-three-buckets on
  pressure and puck flow), and whatever that number, it always keeps the first
  and last sample, each phase's first and last, peak pressure, first drip and
  both ends of the largest pressure drop, each found by the diagnostics
  engine's own rule, so a short pressure drop is never stepped over. Every
  channel is cut at the same moments. The table says how many of how many
  samples it holds and what was kept; a shot no longer than the budget is sent
  whole. On a typical 213-sample shot the curve drops from about 2,200 tokens to
  about 620, and the shot's whole extended information from about 2,900 to
  about 1,400.
- **How many rows is a new setting, `chatCurvePoints`** (Settings → LLM → Chat;
  default 60, at least 10). It is a target: the moments above are kept whatever
  it is, so a shot can come to a few rows more. Settings → Shot information shows
  it beside the extended estimate, and its estimates and curve examples follow
  it.
- **A curve channel moved into base now reaches a Set conversation's opening
  context and the shot search.** Both used to leave it out while the settings
  page counted it in their estimates; they now read the shots' samples exactly
  when base carries a curve, and not otherwise.

### Settings → Shot information: choose what the chat is told about each shot

- **A new settings page, Settings → Shot information**, lists every item a
  shot carries, one table per group, with what it means, a **base | extended |
  excluded** control (the default marked) and its value on a real shot of your
  archive: the newest shot you judged, else the newest shot. The value is
  written by the same renderer the chat reads, so the page shows exactly what
  the agent sees. Shot id, Set version and "counted" are locked in base: the
  agent cannot search or cite a shot without them.
- **Every click saves, and applies from the next chat turn**: the opening
  context, the three shot tools, the shot search and the glossary all read the
  tiers per turn, in the chat and in the `claude_code` provider's tool server
  alike. An excluded item is left out of all four; a General chat's SQL tool
  can still read the archive's views.
- **The page shows what a choice costs** in approximate tokens, measured on
  that shot: base and extended per shot, the glossary, and what a Set
  conversation spends on every turn opening with its newest shots (base times
  `chatRecentShots`, which links to Settings → LLM → Chat). **Reset to defaults**
  puts every item back, after an inline confirm.
- Only the items you moved are stored (a new migration adds one table and
  changes nothing that exists: no reset), so an item a later release adds, or a
  default it changes, reaches you unless you chose otherwise.

### The agent hears when you accept or decline its card

- **Accept on a card in the chat now tells the agent.** It used to record the
  version and say nothing to the conversation, so the agent went on as if the
  card were still waiting. The button now sends a message as your next turn
  ("Accepted: your proposed change is now v4.1 of this Set.", or "your
  first recipe is now v1"), held until an answer still being written has
  finished. **Decline** does the same with your reason ("Declined: <reason>",
  or "Declined: no reason given."), and the agent answers it in the same
  conversation without proposing that card again. Answering on the Set page
  sends nothing.
- **One conversation is one version, and the agent says so.** When a card is
  accepted it tells you directly to start a new conversation (New under the Set,
  or Discuss in chat) to brew and analyse the new version. That includes the
  design: the conversation a first recipe was designed in no longer turns into
  the Set's ordinary one, and Discuss in chat on version 1 opens a new
  conversation instead of returning to the design.

### A large Set batch asks before it spends

- **Analyse the un-analysed asks first when it would run more than ten
  analyses.** The Set page shows how many shots it would analyse (one provider
  call each) and roughly how long that takes, with a button to go ahead and one
  to cancel; ten or fewer start at once as before. The guard is on the server:
  `POST /api/sets/{id}/analyse` refuses a batch of more than ten with a 409
  `LARGE_BATCH` (`details.count` is the size) until the body says
  `acknowledge_large_batch: true`. Shots already being analysed are not counted.

### A shot keeps its yield when the scale drops to zero as it ends

- **A shot whose scale reads zero for its last few samples keeps the yield
  from right before the drop.** The machine stores the scale reading at the
  moment it closes the shot's file, so a cup lifted, or a scale that resets,
  in the last second left the shot with no final weight although its curve
  showed the full yield. The pattern is matched narrowly: the zeros last at
  most the three seconds the machine keeps recording after a brew, and the
  reading before them is at least 1 g and within 90% of the shot's highest.
  A shot that reaches zero any other way still has no final weight.
- **Shots already in the archive are fixed at the next start.** The app
  re-reads the stored file of every shot that had a scale connected but no
  final weight, and fills the weight where the rule finds one (the log line
  `boot_reconciled` counts them as `final_weights_refilled`). Nothing on the
  machine is changed.

### Acidity, intensity and sweetness on a bean

- **A bean records its acidity, intensity and sweetness**, each on a scale of
  1 to 5 or left unstated (a new migration adds the three columns; nothing is
  rebuilt or lost). The analysis, the starting point, both chats and the SQL
  tool's `v_beans` see them, as one line that says which way the scale runs:
  `taste: acidity 4, sweetness 3 (1 low to 5 high)`.
- **The bean form picks each one on a clickable 5-point scale**, Low to High;
  clicking the chosen step again clears it. The bean's card and the New Set
  dialog's summary of the picked coffee show the ones that are set
  ("acidity 4/5").
- **Only what you filled in about a bean reaches the model.** The analysis and
  the starting point used to write `process: not stated` and `roast level: not
  stated` (and the same for origin, and for a similar Set's bean), and the
  `list_beans` tool sent `null` and `""` for every empty field; a model reads a
  line like that as something known about the coffee. A similar Set's "why it
  is similar" line also called a field "different" when either bean left it
  empty; it now names only what both beans state, and the similar-Set API
  answers `unknown` / `null` for those matches. An empty field is now left out
  everywhere a bean is described to the model.

### The General chat no longer asks for starting points

- **The `starting_point` and `get_starting_point` chat tools are gone.** The
  General chat could ask for three starting recipes for a new bag and tell you
  to accept one, but no screen could take a run the chat had started: the New
  Set dialog takes only the suggestions it asked for itself. The tokens were
  spent and the options sat unused. When you ask about a bag nobody has brewed,
  the General chat now sends you to New Set → **Design it with the agent**,
  which ends in a first recipe you accept. **Ask for suggestions** in the New
  Set dialog, and the Beans page's shortcut, work as before; runs already
  stored stay readable at `GET /api/starting-points/{id}`.

### A profile drafted in a Set's conversation is pushed for that Set

- **The draft card can now push a Set's draft for its Set, and does so by
  default.** A profile the agent drafted in a Set's conversation carries a
  prediction that was to be recorded when you make that proposal active for
  its Set, but the card's only button did it for no Set: the Set never got the
  new version, the prediction was lost, and shots brewed on the new profile
  landed in "needs a Set". The button now reads **Make active and record it as
  v5 of** *the Set*, and records that version with the prediction on it. **Make
  active without recording it on the Set** tries the profile without touching the
  Set. A proposal that belongs to no Set has the one button it always had.
- **A proposal that reached the machine says whether its prediction was recorded**,
  read from the archive rather than from the button pressed: "Recorded as v5 of …"
  only when it recorded a version of the proposal's Set, and "Reached the machine
  without being recorded on …" otherwise. It used to claim the prediction had been recorded
  whatever the push did.

### Design a new Set in chat

- **A design with no profile to fork starts from nothing.** Leaving "Fork
  from" empty used to hand the agent your most-used profile as the base, so
  the new profile inherited whatever of it the agent did not rewrite. Now the
  agent writes the whole profile from scratch, the dialog says so, and the
  draft is compared with the empty baseline on the Profiles page. The agent can
  no longer choose a base of its own either: the profile you pick to fork is
  the only one a design builds on. A document it writes incompletely comes back
  to it field by field to fix.

- **A Set can start with no recipe and be designed in its own conversation.**
  `POST /api/sets/design` takes a bean and a grinder, optionally a profile to
  fork, your usual grind and what you want from the coffee; it creates the Set
  with an empty version 1 and opens that version's chat. The agent is given
  your brief, the profile to fork, how this bean went in your other Sets,
  similar Sets on this grinder and the matching rules, asks what it needs, and
  proposes the whole first recipe — a profile of its own plus grind, dose and
  yield — as one card. Accepting it fills version 1 in place; the profile is a
  draft on the Profiles page to approve and push. A design nobody brewed under
  can be discarded (`DELETE /api/sets/{id}/design`).
- **New Set → Design it with the agent** is the screen for it. It reuses the
  form's bean, name and grinder, reads the form's profile as the one to fork,
  and adds your usual grind and "What do you want from it?"; the grinder is
  required on this path. **Start designing** opens the new Set's conversation
  with what you wanted as the first message. The agent's proposal is a card
  in the conversation and on the Set page showing the profile it drafts (with
  a link to the draft), the grind, dose, yield and ratio, and the reason;
  accepting says version 1 is set and the profile waits on the Profiles page,
  and the card keeps showing the recipe it set.
  A Set being designed carries a **Designing** badge on the Sets list, its page
  and its Chat folder, with **Continue designing**, and its page offers
  **Discard design**; its log reads "being designed — no recipe yet". The
  Chat page lists the tools a design conversation actually has.
- **`get_profile`**, a new read in every conversation, returns a profile
  version's whole document.
- A new migration adds four columns and changes nothing that exists: no reset.

### Update Claude Code from the settings page

- **The Claude Code panel under Settings → LLM can install a newer CLI**
  without rebuilding the image, as cvclanker's does: the `stable` or `latest`
  channel, or an exact version. The release comes from npm, is checked against
  the registry's sha512 and run once before the app switches to it, and lives
  in the data directory (`claude-code/`, about 230 MB), so it survives
  restarts. **Use the image's version** goes back. A newer image that carries
  the same release or a later one takes over again at boot; a downgrade made
  on purpose is kept until the image changes. A custom `claudeCodeBin` still
  wins over both. Nothing updates on its own.

### The open shot row is the shot page's judgement and curves

- **A row in the shots list opens onto the shot page's own two boxes**, laid
  out as on the page: the judgement across the top, the same form as on the
  page (doses, grind, decision, the notes in its right-hand column, saved with
  **Save judgement**), and the Curves box on a row of its own below it with
  its series toggles and downloads. The quick judgement that saved on every
  click and the machine's notes card are gone from the row; the notes card is
  still on the shot page.
- **The judgement's two columns follow the width of the card**, not of the
  window, so the form splits wherever it has room and stacks where it does
  not.

### A shot's page opens on your judgement

- **The judgement comes first, the curves below it.** A shot's page now shows
  your judgement straight under the shot's facts, and the curves on a row of
  their own after it, at the page's full width. The execution score, the Set
  and the analysis follow in the order they did before.
- **The judgement is two columns**: rating, balance, decision, flavour notes,
  doses and grind on the left, the notes on the right at the full height of
  the card. Only a phone-sized window keeps the single column.

### Several bags at once, and one rule that files a shot

- **Any number of Sets collect shots.** A Set used to be "the active one" or
  not, one at a time, which assumed one hopper: with two grinders there are two
  coffees loaded and no answer to "which Set is the current one". Each Set now
  says for itself whether new shots on its profile are filed under it, and as
  many as you like can. The Sets list and a Set's page carry the switch and an
  **automatch** badge where the **active** badge used to be.
- **One rule for every shot.** A shot — pulled, imported, or waiting from
  before — is filed under the one Set that brews its profile: exactly one Set
  set to collect, whose current version names that profile. Two such Sets, or
  none, and it waits in the inbox saying which it was. The **Match by profile**
  button on the Shots page and on a shot's page runs the rule over the shots
  already waiting. A shot you filed by hand is never moved.
- **The Automatch new shots tickbox is gone**, from both pages and from
  Settings → Machine access, and so is the stored setting behind it. Every new
  shot goes through the rule; the switch on the Set is what says where. A Set
  that names no profile still collects nothing on its own — it is offered in
  the pickers, to choose by hand.
- **A Set's `status` is now an `archived` boolean.** It only ever held "active"
  or "archived", and its "active" was not the other flag's "active". Your
  database is upgraded in place on its next start: every Set you have not
  archived is set to collect shots, so what matched before still matches.

### An update never asks you to delete your database

- **Your archive keeps starting across updates.** A database refused to start
  whenever an update had touched any migration file, even when only a comment
  changed, and the only way past it was deleting the database. The check now
  looks only at the SQL a migration runs, so documentation edits can no longer
  stop an archive from starting, and a test now fails any update that would
  change what a shipped migration does. Your current database is upgraded in
  place on its next start (only its migration records are rewritten); nothing
  else about it changes.

### The Claude Code provider works out of the box, and Validate tests what you typed

- **The image carries the Claude Code CLI.** `claude_code` is the default
  provider, and it runs the `claude` command — which the image did not have, so
  on a fresh install every Validate and every analysis answered "the Claude
  Code CLI (claude) was not found on PATH" however the token was set. The CLI's
  native binary is now in the image (pinned, 2.1.267; about 220 MB), on the
  path the `claudeCodeBin` setting already defaults to. Rebuild the image to
  pick it up.
- **Validate credentials no longer needs a save first.** It used to test what
  was stored, so a token pasted into Settings → LLM and validated straight away
  came back "No Claude Code OAuth token is configured", and switching the
  provider picker validated the provider you were leaving. It now tries what
  the form holds and stores nothing.
- **Validate proves a Claude Code token works, not only that one is set.** It
  used to ask `claude auth status`, which says "logged in" for any string at
  all, so a mistyped or revoked token validated green and the first analysis
  failed. It now also makes one tiny real call (a one-word answer from haiku,
  a few dozen tokens of your subscription, only when you press the button);
  a token Anthropic refuses says so and how to mint a new one. The status
  panel's badge still uses the free check, so opening Settings costs nothing. A saved API key is not sent along to a
  different provider or address you picked but have not saved: type that
  provider's key to validate it.

### The shot list uses the whole window, and every column can be sized

- **The list is as wide as your window** instead of the reading column the rest
  of the application is laid out in, up to a cap and with a margin either side.
  The archive is a table with eleven columns to offer, and the ones worth
  having — the profile, the curve, your notes — were the ones there was no
  room for. The compare drawer widened with it, so its chart lines up with the
  table above it.
- **Profile is on the row from the first visit**, and can be resized like every
  other column. It and Notes used to take whatever the row had left over, which
  also meant their edges could not be dragged; they are ordinary columns now,
  with a width you set and a browser that remembers it. If you had never
  touched the column chooser — or had ticked your way back to exactly what it
  gave you — Profile simply appears; any other choice you made is kept as you
  made it.
- **Every column starts at the width that fits it** — the sparkline, five stars,
  the three decision words, or the heading and its sort arrow — rather than at
  a share of the row. Widths you had already dragged are untouched.
- **The table is as wide as its columns, not the window.** The box, its border
  and the count under it end at the last column, and the table is centred in
  the page, so a few narrow columns no longer sit at the left of a wide band of
  empty rows; turning a column on or
  dragging an edge wider grows the table, up to the page, and past that it
  scrolls sideways.

### An agent's change to a Set is a proposal you accept, and it needs a prediction

- **The chat can no longer change a Set on its own.** `propose_set_version`
  used to record the next version the moment the model asked for one: your next
  shot was filed under a recipe you had never agreed to. It now writes down one
  change, with what it expects that change to do, and leaves it waiting for you.
  The Set stays where it is until you press **Accept**.
- **Accept and Decline are on the card, wherever you read it** — in the
  conversation it was argued in, and above the experiment log on the Set page.
  The card says what would move, why, and what is predicted, *compared to v4*.
  Accepting records the change as the Set's next version with that prediction on
  it, and sends nothing to the machine. Declining creates nothing, and the note
  you leave is what the next conversation is told about what you did not want.
  Accepting is refused, in words, if the Set has moved on since the change was
  proposed, or if the current version's own prediction has not been graded yet.
- **A proposal without a prediction is refused**, and so is one that moves two
  things at once unless the agent says why they cannot be separated — and then
  it has to tell you that the prediction cannot say which of them did anything.
  While the current version's prediction is ungraded the agent cannot propose
  anything new: it grades that one with you, or asks for another shot on the
  same recipe, which needs no version. Only one proposal waits per Set.
- **A profile drafted inside a Set's conversation carries a prediction too**,
  because the temperature and the pressure curve are as much of the recipe as
  the grind is. The draft still lands on the Profiles page as an ordinary draft,
  with the same schema, safety-policy and clamp checks and the same approve and
  push it always had; the prediction is recorded on the Set when you push that
  draft for that Set, and nowhere else. Every card that shows a draft says what
  it predicts and where that prediction will land.
- **Accepting and declining are yours alone.** There is no tool, in the chat or
  over MCP, that reaches either, and there is no new kind of permission: the
  machine is still written only through this app's own routes, by a person.
- A version that came from an accepted proposal links back, from the experiment
  log, to the conversation it was argued in.

### A chat is about one experiment, and can see only that

- **A conversation in a Set's folder is about one version of that Set** — the
  change being argued — and the version is fixed when the conversation starts.
  Press **New** in a folder and you get a fresh session on the Set's current
  version; it stays on that version afterwards, so the folder reads as a history
  of what was argued rather than as a pile of rooms all claiming to be about
  today's recipe. Rows are labelled `v6`, and a conversation about a version a
  later roll back stepped over is muted and says *dead end*.
- **It can see that Set and nothing else.** A Set conversation has tools for its
  own versions, predictions, outcomes and shots — including a new one that lists
  this Set's shots with the six measures, the rating, the balance, the flavour
  notes and the label, filtered by version or by label — plus the knowledge
  tiers, and the three things it can propose: the next version of this Set, an
  insight about it, and a profile draft. It has no archive-wide SQL,
  no list of your other coffees and no way to read a shot filed elsewhere: those
  tools are not offered to it, and a shot of another Set is refused in the same
  words whether or not it exists, so a refusal cannot be used to find out what
  else you brew.
- **General is the other half**: the whole archive, read-only. It queries, it
  compares across Sets, it works out a starting point for a bag with no Set yet
  and it drafts profiles — and it cannot change a Set, because a change to a Set
  is an argument that belongs in that Set's own room. It says which folder to
  open instead.
- **The agent is handed the experiment before it says a word**: the Set and the
  recipe, every version with what changed, what was predicted, against which
  version and how it turned out, the track record, the spread, the evidence
  table this version's prediction is graded on, both compared versions' shots
  one line each with the discards marked, the Keep shots that are the target,
  and the insights you have confirmed. Long histories are summarised from the
  oldest end, never dropping this version or the one it is compared against.
- **The agent's instructions changed from "barista with tools" to "rigorous
  experimenter's assistant"**: grade the open prediction first, claim by claim,
  against every counted shot of both versions and against the spread; say
  *inconclusive* rather than stretch one shot; call a reason that was not in the
  prediction a new hypothesis, to be tested by the next prediction; compare
  Improve shots with the Keep shots; propose one change, stated as a direction
  and a rough size on a measure the archive records, against a named version;
  when results drift with no recipe change, say the cause is probably outside
  the record and ask; never decide the Set is finished.
- **Discuss in chat opens or continues one conversation.** On a Set it is the
  current version's; on a shot it is the version that shot was pulled under;
  every entry in the experiment log has a **Chat** link to the same room. Press
  one twice and you land where you were, with the question still typed. A `?set=`
  link on its own still creates nothing until you send something.
- Beside the composer, the page lists exactly what the agent can do in *this*
  conversation, from the server rather than from a list in the browser.

### The spread, and the evidence behind a prediction

- **A Set now says how much its shots vary when nothing in the recipe
  changed** — "Shot time ±1.8 s · from 9 repeat shots of 3 recipes", above the experiment
  log. Shots brewed with the same profile, grind, dose and target yield are
  repeats of each other, wherever they were filed, so a roll back's shots count
  as repeats of the recipe it copied. Each group is measured against its own
  average and those distances are pooled across the Set, which is what lets
  many versions of two or three shots each add up to a usable figure. Six
  measures: shot time, time to first drip, yield, peak pressure, average brew
  flow and your rating, each used only where the archive already holds it — a
  measure nothing records is left off the block. The yield follows the order the
  rest of the app already uses: the one you typed, then the scale, then the
  device's own index. It is arithmetic the app does, the same way every time; no
  model is involved.
- **Until there is enough to trust, it says so and names a floor.** Below three
  degrees of freedom the line reads "not measured yet · differences under 2 s
  are not counted". The floors are 2 s for the shot time, 1 s for the first
  drip, 1 g for the yield, 0.3 bar for the peak pressure, 0.2 ml/s for the brew
  flow and half a star for the rating — first numbers, to be tuned with use.
- **Every version that predicted something carries its evidence.** An Evidence
  disclosure in the log lays all of that version's counted shots beside all of
  the compared version's, measure by measure, with the mean and the count on
  each side, the difference with its sign, and whether it is beyond the spread
  or inside it — in words, with what it was held against, and a sentence saying
  what that yardstick is. Differences and yardsticks are written a decimal finer
  than the means, so a row never reads "+2.0 s, beyond 2.0 s" when the
  arithmetic found "+2.04 s, beyond 2.00 s". The balance and the
  Keep / Improve / unlabelled counts for both sides sit under it as plain
  facts. It opens by itself on a prediction nobody has graded yet that has
  shots to grade it with. Quarantined, incomplete and Discard shots are left
  out of all of it; unlabelled shots count.
- None of this appears on the shot page or the quick judgement panel: the
  prediction stays hidden there until the shot is labelled.

### A Set version has no temperature of its own

- **The brew temperature comes from the profile, everywhere.** A Set version
  used to carry a temperature somebody typed, and the machine never read it:
  it heats to what the profile says. "94 °C" on a Set could be a change that
  never happened — and, with version predictions, a prediction graded against
  shots brewed exactly as before. The field is gone from both recipe forms,
  which now show what the picked profile brews at, read-only, with a line on
  how to change it: edit the profile on the machine and record the new version,
  or draft one on the Profiles page.
- **The experiment log shows a temperature change as part of a profile
  change** — "Temperature 93 → 94 °C" beside the new profile, marked as coming
  from it. A version can no longer differ from its parent in temperature alone.
- **A temperature suggestion** from an analysis is now treated like one about
  the pressure or the flow: the card offers no "Record it as a new version"
  button and explains that this is a change to the brew profile, pointing at
  drafting one from the analysis. The model may still advise a degree either
  way; it is the profile that carries it. Which variables a card offers to
  record now comes from `GET /api/vocab` rather than from a list in the front
  end, so it cannot drift from what the server will accept.
- **The chat's propose-a-version tool** no longer takes a temperature, and its
  description sends a temperature change to the profile-draft tool. The views
  it reads SQL over carry `profile_temperature_c` — the profile's own number —
  in place of the Set's.
- **Taking a starting point stages a draft when it has to.** An option still
  suggests a temperature, and if it points at a profile you already have that
  brews at a different one, taking it proposes a draft of that profile at the
  suggested temperature and the new Set's first version points at the draft.
  The card says so beforehand. Nothing is sent to the machine: you approve and
  push it on the Profiles page, as with any other draft.

### The chat's conversations, in a folder per Set

- **A folder per Set** replaces the chronological list: General first, then
  every Set you have not archived — including ones with no conversation yet —
  and a last folder for conversations about Sets you have archived. A folder
  opens itself when it holds the conversation you are reading, or when a
  **Discuss in chat** link names its Set.
- **New inside a folder** creates the conversation there and then, already
  scoped to that Set. The "Scope a new conversation" select under the list is
  gone: it was the thing that scoped a conversation, and it overflowed the
  card it lived in.
- With nothing selected, the composer's card says where a first question will
  go — "A new conversation in <Set>" or "A new general conversation".

### The Set page is an experiment log

- **A version can change the profile.** "Change something" now offers a
  Profile field, first and preselected to the one the Set is brewing with, so
  switching profiles — or editing one on the machine — is something you can
  record. Without it those shots landed in "needs a Set", because a shot joins
  its Set by the profile it was pulled with. Picking one carries its target
  yield across, never over a number you typed, and shows what it brews at. It
  sends nothing to the machine: putting a profile there is still the Profiles
  page.

- **A version prediction.** A Set version can say what you expect it to do
  differently and which earlier version that is against — the parent by
  default, or nothing at all if you would rather grade it on the numbers the
  version itself states. It is optional, and it can only be written **before
  the version's first shot** and before its prediction has been graded: one
  typed after the cup was tasted grades itself, so the app refuses it with a
  message saying why.
- **An outcome.** Once a version has a prediction and a shot you labelled Keep
  or Improve, you grade it: held, partly held, failed or inconclusive, with a
  line saying why. A grade can be changed or taken back at any time.
- **The track record.** Above the log: "6 of 10 predictions held", with how
  many are still open and how many versions predicted nothing.
- **Roll back to an earlier version.** One click, with a confirm step,
  appends a new version whose recipe is the old one's. Versions that are no
  longer on the line you are brewing — read backwards from the current version,
  through what each roll back restored — are marked dead ends and muted, still
  fully readable. When the current version has shots you want to improve on and
  none you kept, the page offers the way back to the last version you did keep
  shots from. **Nothing is sent to the machine**, even when the restored version
  names a different profile.
- **Each version shows how its shots were labelled** — "2 Keep · 1 Improve" —
  beside the shot count, and that count links into the shots list narrowed to
  **that version** rather than to the whole Set. The filter panel says which
  version is on ("Guji on the Niche v5") and removes it in one click; changing
  or clearing the Set drops it.
- **The prediction is hidden while you judge a shot.** On the shot page and in
  the shots list's panel, a shot whose version predicted something says so but
  does not show the words until the shot carries a decision. "Show prediction"
  reveals it for that view only; nothing is remembered.
- **The chat can read the ledger.** `v_set_versions` carries the prediction,
  what it is compared to, what a version restores and the outcome.

### A judgement for every shot, on the flavour wheel

- **Quick judgement under a shot row.** The panel that opens under a row is no
  longer the full form with a Save button. It holds what you can fill in for
  every shot in a few clicks: rating, balance, aroma notes, taste notes and a
  line of notes. Every click saves; the notes save when you leave the field or
  press Ctrl/Cmd+Enter. Doses and grind stay on the shot page, whose form
  writes the same verdict.
- **The flavour wheel.** Taste and aroma are recorded as notes on the SCA/WCR
  Coffee Taster's Flavor Wheel, all three tiers, from "Fruity" to
  "Blackberry". It replaces the old taste chips (sour side, dialled in, bitter
  side, strength). The balance — sour, balanced, bitter, the GaggiMate's own
  three words — stays a control of its own, and it is still what goes to the
  machine's notes card; the wheel's notes stay here.
- **Taste wheel page** under Brew setup (`g w`): the wheel, drawn, where you
  pick which notes the shot panel offers for taste and for aroma. A fresh
  archive starts with ten or so of each. The chips under a shot show your
  picks plus anything already recorded on that shot.
- **Decision on the row.** The shots table's Analyse column is replaced by a
  Decision column: Keep, Improve or Discard, one click each, a second click
  to clear. "Adjust" is now "Improve". Start an analysis from the shot page;
  the Flags column still shows where it got to. If you had Analyse among your
  columns, Decision takes its place.
- **A narrower Set column.** The Set column has a drag handle like the others
  and starts narrower; a long Set name truncates, with the whole name on
  hover.
- **The analyzer reads the wheel.** An analysis sees your notes with their
  path on the wheel, and the taste rules on the Knowledge page are keyed on
  wheel notes and the balance. The rules about mouthfeel, strength and finish
  (astringent, watery, flat, too intense) have no note on the wheel, so no
  analysis selects them for now; their text is still there.

### Settings and the sidebar, regrouped

The sidebar has five rows instead of nine: Shots, Chat, **Brew setup** (Sets,
Beans, Hardware), **Machine** (Profiles, Sync, Device) and **Settings**. A
group opens when you click it, and on its own while you are on one of its
pages; one you open by hand stays open next time. Every `g` chord still goes
where it did, and the device page has a row of its own under Machine.

Settings is a group of pages rather than one long page, in the order you are
likely to need them: **Machine access** and **LLM** first, since nothing works
until both are filled in, then Authentication, Knowledge, Prompts, Profile
safety, System and Import. On each page the settings sit in cards under
subheadings, all closed until you open one; a save that fails validation opens
the card with the problem. The page that used to be called Machine is Machine
access, so it is not confused with the sidebar's Machine group, and the old
General page's analysis and chat budgets are cards on the LLM page. Knowledge
keeps its own address, so every citation link into it still works.

### The Beans page after using it

- **No variety.** The field is gone from the bean, the form, the card, the API,
  `v_beans` and both prompts: it was blank on most beans and nothing reasoned
  from it.
- **Description.** "What the bag claims it tastes of" is now `description`, a
  free-form description of the coffee in your own words (what the bag or the
  roaster says, tasting notes, anything worth knowing), in a three-row box, up
  to 2000 characters. The API field and the `v_beans` column are `description`
  (formerly `tasting_notes_bag`), and the analysis and starting-point prompts
  receive it as `description`.
- **Decaf** sits in the grid with a label like the other fields.
- **Roaster and origin suggest what you have already recorded**, archived beans
  included: type to filter, pick with the mouse or with the arrows and Enter.
  Anything else you type is kept as typed.
- **A bean can be deleted**, after an inline confirmation: `DELETE
  /api/beans/{id}`. A bean any Set uses cannot (409, with the number of Sets);
  archive it instead. Starting-point runs about a deleted bean go with it.

### MCP has no network endpoint

The Streamable HTTP endpoint at `/mcp` is gone, and so is its switch. MCP is the
chat's own database tool: the `claude_code` provider spawns `gaggiclanker mcp`
and talks to it over stdio, and nothing listens on the network for it. `/mcp` now
answers like any other unknown path. The README no longer documents wiring the
command into Claude Desktop or other outside agents; the command itself is
unchanged for the provider that uses it.

The chat's tools are handed nothing that can reach the machine: creating a draft
goes through an object built without the machine connection, which the
starting-point wizard uses too, and a test walks what a tool is given to prove
no device client or connection is reachable. `draft_profile` now works when the
chat runs on the `claude_code` provider, where it used to answer that it needed
the running application.

Removed setting: `mcpEnabled` (and its `GAGGICLANKER_MCP_ENABLED` variable). A
stored value is deleted at upgrade (migration `0019`), and a boot with the
variable still set names it in the `setting_env_ignored` line described below.

### Clone and start, and settings live only in the database

**Starting is `git clone`, then `docker compose up -d --build`**, then entering
the machine's address under Settings → Machine access. There is no file to copy, rename
or edit first: `.env.example` and the `.env` that briefly replaced it are both
gone, and the repository ships no configuration file at all.

**Breaking: the default port is now 8042**, not 8000 — it was the one number in
this project likely to collide with something else on a home server. It is still
the only thing given at spawn, because the process has to bind before it can read
the database, and it is remembered nowhere: pass it again each time, from your
shell or from a `.env` Compose substitutes from. To keep 8000, start with
`PORT=8000 docker compose up -d --build`; with the bridge arrangement,
`HOST_PORT=8000 docker compose up -d` publishes on 8000 and leaves the container
on 8042. The image, its healthcheck, compose's healthcheck and the Vite dev proxy
all moved together.

**Breaking: no runtime setting is read from the environment any more.** A
setting is what the Settings page saved, or the shipped default — those are the
only two possibilities, and `GET /api/settings` reports `source` as `database` or
`default` accordingly (`environment` is gone from the field and from the badge on
the Settings page). Every variable that used to configure one — `GAGGIMATE_HOST`,
`GAGGIMATE_PROTOCOL`, `GAGGIMATE_TIMEOUT_S`, `GAGGICLANKER_DEVICE_SYNC_ENABLED`,
the `GAGGICLANKER_DEVICE_CLEANUP_*`, `GAGGICLANKER_NOTES_WRITEBACK_FIELDS`, the
`GAGGICLANKER_PROFILE_POLICY_*`, `GAGGICLANKER_LLM_*`, `GAGGICLANKER_MODEL*`,
`GAGGICLANKER_ANALYSIS_CHUNK_TOKEN_BUDGET`, `GAGGICLANKER_CHAT_*`,
`CLAUDE_CODE_BIN` and `CLAUDE_CODE_EFFORT` — now does nothing. Two
configuration surfaces that could disagree silently, on a box whose whole
configuration fits on one page, was one too many.

Compose no longer passes a machine address through. The only variable it still
sets is `LOG_LEVEL`; the image sets `DATA_DIR`, `HOST`, `PORT` and `WEB_DIST`,
and `LOG_JSON` and `CORS_ORIGINS` fall back to their defaults. Those seven are
the whole of what the process reads from the environment, and the README's
Configuration section documents each one.

Nothing parses a `.env` any more — not the settings, not the bootstrap values,
not the credential check — so a file left next to the compose file is logged once
as `dotenv_file_ignored` with its full path and read by nothing.

`compose.yml`'s `environment:` block is not configuration either: it forwards
exactly the variable names a boot refuses (the sign-in and LLM credentials, and
`GAGGICLANKER_DEVICE_WRITES_ENABLED`) and nothing else, each as `${NAME:-}`.
Compose substitutes those from a `.env` in the project directory as well as from
your shell, so a box upgrading from the `.env.example` era with credentials still
in that file stops at boot with the names in the log, rather than coming up with
the sign-in that file used to configure silently off — while a stale `DATA_DIR`
or `PORT` in the same file reaches nothing. An unset or empty variable
substitutes to empty, which counts as unset, so a clean box boots.

**Upgrade note: store your configuration in the database before you pull.**
While the old version is still running, move anything you had set — in a `.env`,
in `compose.yml`'s `environment:`, or in the shell — into the database, and then
remove the variable. A boot that still finds one set logs `setting_env_ignored`
once with the names (never the values) and starts on the database's values.

Note that simply typing the value into the old Settings page and pressing Save
does **not** store it: the form sends only the fields whose value differs from
the one displayed, and a value coming from the environment is already displayed,
so Save sends an empty change. Either change the field to something else, save,
change it back and save again — or store it directly, which is one request:

```bash
curl -X PATCH http://localhost:8000/api/settings \
  -H 'content-type: application/json' \
  -d '{"gaggimateHost": "192.168.1.50", "deviceCleanupMode": "keep_newest"}'
```

Add `-H "Authorization: Bearer <token>"` if sign-in is on, and check what stuck
with `curl -s localhost:8000/api/settings`: every key you moved should read
`"source": "database"`. Port 8000 because that is the old version's default —
see the port change below.

Two are refused rather than ignored, and the container exits naming them: any
variable that used to carry a credential (see *Credentials leave the environment*
below) and `GAGGICLANKER_DEVICE_WRITES_ENABLED`, which used to open the only path
from this box to the machine. Turn writes on with the **Writes** switch in the top bar instead.
Silently ignoring either would leave a box less protected than its owner
believes. An empty value counts as unset in both cases, so an old compose file
passing `${GAGGICLANKER_DEVICE_WRITES_ENABLED:-}` through still starts.

If `git pull` stops on your own `.env`, move it aside — nothing reads it now.

### Machine settings apply live

Changing the machine's host, protocol, timeout or **Device sync enabled** under
Settings → Machine access now takes effect on save: the connection to the old machine is
closed and the new one opened, with no restart, and the header pill and the Sync
page follow straight away. A save that leaves the effective values as they were
does nothing to the connection. While a profile push or rollback, a cleanup run,
a notes send or a sync is using the machine, a change that would move the
connection is refused with `409` naming what is running, and nothing in that save
is stored; other settings save as usual. A sync asked for while such a save is in
progress waits for it. A sync cut short — by a connection change or by stopping
the app — is now recorded as an error saying it was stopped; it used to be filed
as `ok` with nothing archived.

### Credentials leave the environment

**Breaking: move sign-in and provider keys into Settings before you upgrade.**
The sign-in user and password and every LLM provider's API key or token are now
configured only in the Settings page and kept only in the database. A boot that
finds one of the variables that used to carry them, or that the provider SDKs
would read a credential from, set non-empty — `AUTH_USER`, `AUTH_PASSWORD`,
`AUTH_PASSWORD_HASH`, `AUTH_TOKEN_TTL_S`, `AUTH_JWT_SECRET`,
`GAGGICLANKER_AUTH_PASSWORD`, `GAGGICLANKER_AUTH_JWT_SECRET`,
`GAGGICLANKER_LLM_API_KEY`, `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`,
`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_CUSTOM_HEADERS`, `OPENAI_API_KEY`,
`OPENAI_ADMIN_KEY`, `OPENAI_CUSTOM_HEADERS` or `OPENROUTER_API_KEY`, in any
letter case, in the process environment — refuses to start: it logs
`auth_env_refused` with the variable names (never a value) and exits non-zero.
So does an `HTTP_PROXY`, `HTTPS_PROXY` or `ALL_PROXY` (either case) carrying a
user or password; a proxy without one is still used.
Ignoring them instead would have switched authentication off on an install that
had configured it only there. Empty values count as unset, so a compose file that
still passes `${AUTH_USER:-}` through starts normally.

To upgrade an install that set any of these: while the old version is still
running, set the password and then the username under **Settings →
Authentication**, and paste each key or token under **Settings → LLM**; then
remove the variables and upgrade. The session signing key is always generated
into the database now (backups carry it), so sessions survive restarts as before;
the one case that changes is two processes sharing sessions through a common
`AUTH_JWT_SECRET`, which is no longer possible.

A lost password is recovered by deleting the stored `authPasswordHash` row, which
turns sign-in off on the next request with no restart, and then setting a new
password under Settings → Authentication; the README has the one-liner. The
`claude_code` provider's CLI now gets its token only from the setting, never from
the app's own environment, and no proxy with credentials in it. The OpenAI and
Anthropic clients are handed the stored key and an explicit base URL, ignore the
SDKs' environment headers, organisation and project variables, profile files and
`.netrc`, and do not follow redirects. An `openai_compatible` provider with no
base URL stored now reports "set llmBaseUrl" instead of calling OpenAI's
default address.

### Every write to the machine is explicit

**Profiles may be pushed by the app; everything else written to or deleted from
the machine happens only from the new Sync page, by a person.** Three things that
used to happen on their own no longer can.

**A Sync page.** A new **Sync** entry in the sidebar (`g y`) holds every exchange
with the machine that you start: **Sync with the machine**, **Send notes to the
machine**, **Clean up the machine's storage** and **Recent writes**. Each write
action says what is in the way when it cannot start — no machine configured,
device writes off, or the machine not connected. The Device page keeps what the
machine is, its versions and its connection, and links to the Sync page; its old
storage, notes, sync and writes anchors redirect there.

**Saving a judgement never contacts the machine.** Notes go to the machine's
notes cards only when you tick judgements on the Sync page and confirm; nothing is
ticked for you. The rules about what may be sent are unchanged: a card edited on
the machine more recently is left alone, and a verdict that came from the machine
and was never edited is never sent back. The **Sync notes to machine** button on
a shot is gone.

**A cleanup never runs by itself, and runs exactly what you confirmed.** The Sync
page shows the plan with the reason each shot is in it and, folded, the shots
kept and why. Confirming names the count and says it cannot be undone on the
machine (the archive keeps every shot). If the plan changed between the preview
and the confirmation — a sync landed, a setting moved — nothing is deleted and you
are asked to look again.

**MCP is read-only by design.** MCP clients get exactly the in-app chat's tools:
read, and propose something a person confirms. No tool can write to the machine,
and no setting adds one.

Removed settings: `mcpDeviceWrites`, `deviceCleanupAuto` and
`notesWritebackEnabled` (and their `GAGGICLANKER_MCP_DEVICE_WRITES`,
`GAGGICLANKER_DEVICE_CLEANUP_AUTO` and `GAGGICLANKER_NOTES_WRITEBACK_ENABLED`
variables). The **Writes** switch in the top bar is the one switch in front of every write;
`deviceCleanupMode` and its two numbers now shape the plan the Sync page proposes,
and `notesWritebackFields` picks what a send writes. Stored values for the removed
settings are deleted at upgrade (migration `0018`), and a boot with one of the
variables still set logs `setting_removed_env_ignored` naming it.

API: `POST /api/device/cleanup/run` requires `{"shot_ids": [...]}`, the planned
shot ids you confirmed — at least one, an empty list is a 400 — and answers 409
when the plan has changed; each planned shot carries a `reason`, and the plan's
policy loses `auto`. `POST /api/device/notes/push` requires `{"shot_ids": [...]}`,
the judgements you ticked — at least one; there is no form that sends everything
pending — and answers 409 when a selected one is no longer pending.
`GET /api/device/notes/pending` returns `items` — each with the shot's device id,
time, profile and verdict — in place of `shot_ids`, and loses `enabled`. Both
write routes answer 403 when device writes are off, and record the refusal.
`POST /api/shots/{id}/notes-writeback` is removed.

### The shots table

**A row opens in place.** Clicking a row no longer opens the shot page: it
unfolds a panel under the row with the shot's curve, the full judgement form and
the machine's device notes, so a shot can be judged without leaving the list.
Clicking the row again, or pressing Escape, closes it; opening another row closes
the first. Clicking the curve or the notes, or **Open shot page**, goes to the
shot page. A quarantined shot shows its reason instead of a curve.

**An Analyse column, in place of Flags.** Each row says whether it has been
analysed and offers the action: **Analyse**, **Analysing…** while it runs,
**Analysed** linking to the analysis on the shot page, or **Retry** with the
failure's reason on hover. A quarantined shot cannot be analysed, as on the shot
page. Flags is still in the column chooser. If you had stored exactly the old
default columns, you get the new default; any other choice of columns is kept.

**Columns can be resized.** Drag the edge of a heading, or focus it and use the
arrow keys; double-click the edge to reset that column, or use **Reset widths**
in the column chooser. Widths are remembered in the browser.

**Compact time, centred columns, Set first.** The time shows day, month and time
for this year's shots and the date with its year for older ones, with the full
timestamp on hover, in a narrower column. Headings and values are centred, and
the Set is the first column. Columns no longer drift out of line when a Set name
is long.

The shots API's list rows gain `analysis_error`: the newest analysis's error when
it failed, otherwise null.

### Filing a shot from the list

**"needs a Set" is a button.** In the shots list the dashed badge opens a small
menu anchored to it with the first three Sets the Set list returns (the active
one first, then the newest), each at its latest version with its bean, grinder
and profile on one line. Choosing one files the shot under that version and the
row's badge becomes the Set's. With no Sets the menu links to the Sets page;
with more than three, **Another Set…** opens the shot page scrolled to its Set
panel (`/shots/<id>#set`). A failed assignment says why and leaves the menu
open.

**An assigned badge's link works in the list.** It was painted under the row's
own link, so clicking it opened the shot instead of the Set.

### Starting a Set is one form

**New Set is a single dialog** with every manual option on one screen: the bean
(with its facts line), a name defaulting to the bag's, the grinder, the profile
version, grind, dose, target yield, temperature and an optional intent, and one
**Start the Set** button that waits for a bean. The five-step wizard (Suggest,
Bean, Hardware, Profile, Recipe) is gone. The Beans page shortcut still opens it
with the coffee picked, and a refusal from the server still keeps what you
typed.

**The AI starting point is folded under the form** as **Suggest a starting
point instead**. It uses the bean and grinder already picked; asking, the three
options and taking one behave as before, including landing on the proposal
when the option authored a profile.

**Picking a profile fills the recipe.** Target yield and temperature come from
the profile version when it states them: the temperature is the profile's own
(0 means not set), and the yield is its largest volumetric stop — `pumped`
targets are water, not coffee, and utility profiles stop on nothing, so they
offer no yield. A field is filled only when it is empty or still holds what the
previous profile filled; anything typed stays, and a hint says which numbers
came from which profile. `GET /api/profile-versions` rows carry the two numbers
as `temperature_c` and `target_yield_g`, and the style detector's allongé check
reads the yield through the same helper.

### A bean has no altitude

Almost no bag prints the growing altitude, so the field was empty on most beans,
and the only thing it fed was one rule nudging dense high-grown coffee a degree
or two hotter and a step finer — the move the roast level and the taste of the
cup already lead to.

- **Removed**: the Altitude field on the Beans form and the metres on the bean
  card, `altitude_m` on the bean API and the chat's `list_beans`, the altitude
  line in the analysis and starting-point prompts, and the `altitude:high`
  signal.
- **One rule leaves the seeded knowledge tier**: `temperature_by_roast`/
  `high_altitude`. An archive that already holds it keeps the row — seeding
  never deletes a row somebody may have edited — but nothing emits the signal it
  matches on, so it is never selected. The seeded reference prose is unchanged.

Migration `0017` drops the column. `v_beans` names it, and SQLite re-parses every
view when a table is altered, so the view is dropped and re-created without the
column; the chat's SQL views answer everything else as before.

### One machine

The archive was built to hold several, and the generality cost correctness
rather than surface. Identity was the configured host, so a display board that
changed address became a *second* machine: its shots, profiles and Sets split
from the old ones, the active Set stopped auto-assigning, and nothing merged
them back. An import done before the machine was configured — the natural order
for a new install — landed on a synthetic `import:default` machine, and the same
shot could then exist twice, because the unique key included the machine.

`machines` is now a one-row table describing whatever host is configured. The
host is a setting, not an identity: pointing the container at a new address
updates that row and everything stays attached. A shot is unique by the id the
device gave it, one Set is active overall, and no route, form, chat tool or MCP
schema takes a machine id. Grinders stay plural — a kitchen really does have
several, and a grind number only means something on the grinder it was set on.

**Upgrading merges what you have, and it is worth knowing the rules.** Migration
`0016` keeps the machine with a real host, and the most recently seen of several
real hosts; the importer's `import:default` placeholder always loses. Everything
that pointed at the others is re-pointed at the survivor. Shots are then
de-duplicated by their device id: the copy whose bytes came off the machine
wins, the newest otherwise, and before the loser goes its samples, its verdict,
its notes card, its analyses and its Set assignment move across wherever the
survivor has none. The profile mirror de-duplicates the same way, keeping the
live mapping over a tombstone. If two Sets were active, the survivor machine's
stays active and the others are simply no longer *the* one — nothing is
archived. An archive with no machine at all gets the row with an empty host, so
a fresh install and an import-only install both have "the machine" before the
first sync. Take a backup first (`POST /api/backup`); there is no
down-migration.

**`GET /api/machines` is `GET /api/machine`**, answering the row with its shot
counts, and `PATCH /api/machine` still takes only the name and the notes. The
`machine_id` query on `GET /api/shots`, the field on `POST /api/sets`, the form
field on `POST /api/import`, the starting-point request body and the
similar-Sets query are all gone. The Hardware page leads with one **Machine**
card above the grinders, and the New Set wizard has no machine step.

### The sidebar folds

The button at the foot of the rail, or the `[` chord, collapses the sidebar to
an icon rail and back, and the choice is remembered. Folded, every entry keeps
its name — a tooltip for a mouse, the accessible name for everything else — and
the active entry is still marked. The mobile sheet is unchanged.

### Fewer pages, and beans are coffees

Twelve destinations in the sidebar, three of which were not places you decide to
go. They are folded into the page you are already on when you want them.

**The sidebar is eight entries**, in the order they are used: Shots, Chat,
Profiles, Sets, Beans, Hardware, Knowledge, Settings. The `g` chords are
unchanged; `g i`, `g d` and `g r` do nothing now.

- **Import is the drop zone on the Shots page.** It already took the files; it
  now shows what each one did, collapsed to a summary line with a **Show files**
  toggle. `/import` redirects to `/shots`.
- **The device page is behind the header pill**, which is where you are looking
  when you want it. The page, its route and its tests are unchanged, and the
  pill now names its destination for screen readers.
- **A proposal waits inside its profile on the Profiles page.** A draft is the step
  between a profile version and the machine, not a destination: everything that
  creates one starts from a version or ends by linking back to it. `/drafts`
  redirects to `/profiles#staged`, which opens the newest proposal's row, and every
  link that used to point at the queue points at that anchor.

**A new way to bring a profile in:** **Upload profile** in the Profiles header runs a
profile export through the importer, so a file becomes a profile in the list,
switched off, ready to be switched on.

**A bean is a type of coffee, not a bag**, and `beans.roast_date` is gone.
Roaster, origin, process and roast level stay true of every bag you
ever buy of that coffee; the date was true of one of them, so re-buying either
aged the old row silently or forced a duplicate bean.

- **Removed**: the field on the Beans form, the freshness pill on the Beans and
  Sets pages, `bean_roast_date` on the Set list row, `roast_date` on the bean
  API, the days-off-roast line in the analysis prompt, and the rest note in the
  starting point. The bean list is alphabetical now that there is no freshest to
  put first.
- **Ten rules leave the seeded knowledge tier**, and with them two whole
  categories: the five `freshness_windows` and the five `rest_times`. Both are
  advice about how long a bag has been open, which is unactionable without a
  date and would only be prompt weight. An archive that already holds those
  rows keeps them — seeding never deletes a row somebody may have edited — but
  a retired category is never selected and sorts last in the rule list. The
  seeded prose on bean freshness and storage stays; it is retrieved by a
  question, not injected.
- **Bag ageing is not tracked at all for now.** It is a real thing about coffee
  and it may come back as its own row with its own dates.

Migration `0015` drops the column, and with it the two curated views that name
it, re-creating them underneath — SQLite re-parses every view when a table is
altered, so the drop fails outright while they stand. The chat's SQL views lose
`roast_date` and answer everything else as before.

### The archive is pulled into, not pushed at

The prototype mirrored the machine continuously: a pass every fifteen minutes,
a pass on every reconnect, a pass on every `evt:history-shot-saved`, a live shot
view redrawing at 2 Hz, and a fake device that brewed on a timer to feed it. In
use none of it earned its place — the GaggiMate's own web UI already draws the
shot that is happening now, and duplicating it here was a second, worse copy
that spent the machine's two HTTP slots on it. What a person wants from an
archive is: press a button and have the new shots, drop a file and have it
archived, then say what the cup was like without leaving the list.

**Getting data is a request.**

- `POST /api/sync/run` is the only trigger for shots, profiles and notes. No
  timer, no pass on a device event, no pass at startup. The worker loops wait on
  their poke with no timeout at all, so there is no interval left to set.
- Identity stays automatic — one `res:ota-settings` frame plus one
  `GET /api/settings`, at startup and on every connect. It is what tells the
  header whether the machine is there, and a sync has nowhere to store a shot
  until the machines row exists.
- The WebSocket is still held: it is what the header pill reads, and what a
  profile push, a notes write-back and a storage cleanup travel over.
- Automatic cleanup, where it is switched on, now runs after a sync — which is
  the right moment for it.
- **Removed:** `GET /api/device/live` (the 2 Hz telemetry stream), the
  `devicePollIntervalSeconds` setting, and the fake device's `--brew-every`. An
  archive that still holds a row for the removed setting ignores it.

**No live view.** The `/live` page, its nav entry and its `g l` chord are gone,
along with the streaming chart, the live-status store and the device page's
"Right now" and "Warnings" cards. The header pill keeps its four states from the
status poll alone. Chart.js stays for the shot, compare and Set trend charts.

**The shots page is a dataset.**

- **"Sync with machine"** in the header: disabled with a reason when no machine
  is configured or it is unreachable, a spinner while a sync is running —
  whoever started it — and a toast when the one you started finishes, counted
  off the ledger ("Synced: 3 new shots, 1 updated." and what the profiles did, or what the
  machine said when it failed). The subtitle says when the archive was last synced
  ("Last sync 2 minutes ago"), or "Never synced".
- **A drop zone** under the header takes shot and profile exports — `.json`,
  `.slog` or a zip of either — with a file picker for keyboards and phones and a
  result line that unfolds into a row per file.
- **Filters behind one button** with a count of how many are on, instead of
  eight dropdowns across the top of the page. The URL contract is unchanged.
- **Column headers sort**, with an arrow and `aria-sort`; the sort dropdown is
  gone.
- **A column chooser**, remembered per browser. Profile and Curve are off by
  default — a sparkline is a request and a canvas per row, and the profile name
  is the same string on nearly every row — and Set is a column of its own.
- **Rating, notes and Set can be set from a row**: click a star to rate, click
  the lit one to clear, or open a small panel at the end of the row for all
  three. A rating set from the list merges into whatever verdict already exists,
  so taste tags, doses, grind and decision typed on the detail page survive it.
- The list row carries the verdict's rating and notes, and the rating a row
  shows is the verdict's, falling back to the machine's notes card and then to
  the index — the same expression the "rating" sort and the minimum-rating
  filter use, so a page that can set a rating agrees with itself about what the
  rating is.

### Profile drafts and push to the machine

The first thing gaggiclanker writes to a GaggiMate. It turns an analysis's
`profile_patch`, or a hand edit, into a validated profile draft, and — once a
person has approved it — saves it to the display as a **new** profile.

- **Off by default.** `deviceWritesEnabled` gates every write method and is
  re-read on every write, not cached at boot. A device client built without the
  app's gate can write nothing at all, so read-only is what forgetting gives you.
- **Never overwrites in place, never selects on its own.** `save_profile` refuses a profile
  carrying an id — the firmware upserts on the filename — so the machine always assigns its
  own; a replaced profile is saved as a new file first and the old one removed after.
- **A removal is guarded by a fresh load.** The file must still hold exactly what the app last
  recorded; a file that changed is never deleted unseen.
- **A safety policy narrower than the firmware**, tunable from Settings:
  60–100 °C, 0–12 bar, 0–10 ml/s, phases of 0.5–120 s, at most ten of them. It
  clamps and **says what it moved**; anything a clamp cannot fix is refused
  rather than quietly rewritten.
- **Stop conditions need an explicit acknowledgement.** A draft that adds,
  removes or moves a `targets` entry changes how much coffee ends up in the cup,
  and cannot be approved until somebody says they meant it. `9` and `9.0` are not
  a change.
- **Round-trip verified.** The push reads the profile back and compares canonical
  JSON. A mismatch is a stored `failed` draft carrying both documents plus one
  button that deletes the machine's copy.
- **Every attempt audited**, refusals included, and listed on the Device page.
- **A simulator gate**: every profile fixture and one generated draft saved to
  the real firmware compiled natively, read back, brewed, and deleted.
  `scripts/profile_gate.py` runs the same four layers over a file from a shell.

New: `GET/POST /api/profile-drafts` and its discard / refine routes,
`GET /api/device/writes`, proposals on the Profiles page, "Draft profile" on the shot
analysis panel, and "Edit a copy" on a profile version. Migration `0008`.

### Device storage cleanup

The machine is a buffer: its firmware deletes the oldest shot whenever free
space drops below 500 KB, archived or not. This makes shots leave the display
*when the archive has them* instead.

- **A shot is only deleted once this box holds it, intact.** The eligibility
  rule is one function, applied by the plan step so a preview means something and
  by the write gate so it is actually enforced: the shot must be in the archive
  for this machine, not quarantined, and its stored blob must be exactly the
  length its header implies (or already recorded as `incomplete`).
- **A policy, off by default.** `deviceCleanupMode` is `off`, `keep_newest`
  (default 50, at least 5) or `free_space` (default 2048 KB free, at least
  1024 — the firmware's own threshold is 500). `deviceCleanupAuto` runs it after
  each successful index read; without it, cleanup is a button.
- **Oldest first, two a second, stopping on the first refusal.** The firmware
  deletes in id order, so anything else would fight its own retention; the pace
  is because the display's web server is pumped from its main loop.
- **A preview that lists what it will *not* delete, with the reason.** "Why is
  that shot still on my machine" is otherwise unanswerable.
- Every delete is audited in `device_writes`; every run is a `cleanup_runs` row
  carrying both figures (planned and deleted) and the error that stopped it.

### Judgements written back to the machine

Your verdict on a shot, mirrored onto the display's own notes card so the
touchscreen shows it.

- **Off by default and gated twice**: `notesWritebackEnabled` on top of
  `deviceWritesEnabled`. `notesWritebackFields` picks what is sent; `notes` is
  offered and not on by default.
- **The document is the machine's, with our fields laid over it.** Unknown keys
  another client wrote survive; a field not in the policy keeps what the machine
  has. `doseOut` goes as a **string** — the firmware only honours it as an
  override for the index volume when it is one — and `timestamp` is set by us,
  because the firmware never sets it.
- **Newest wins, and a device note is never echoed back.** A verdict is written
  only when it is newer than the machine's card; one that was *seeded* from the
  machine and never edited is never sent. The read path's rule is unchanged: a
  sync can create a judgement, never overwrite one.

New: `GET /api/device/cleanup/plan`, `POST /api/device/cleanup/run`,
`GET /api/device/cleanup/runs`, `GET /api/device/notes/pending`,
`POST /api/device/notes/push`, `POST /api/shots/{id}/notes-writeback`, a Storage
card and a notes card on the Device page, "Sync notes to machine" on a shot, and
six settings under Settings → Machine access. Migration `0010`.

### Knowledge base tiers 2 and 3

The rule tier is a few hundred one-sentence facts. This adds the two tiers
either side of it: the prose behind the rules, retrieved a few passages at a
time, and what this archive has learned about *your* kitchen.

- **Tier 2 — 25 documents, 63 chunks, about 31 000 words.** The gaggimate-mcp
  knowledge files (MIT; see `gaggiclanker/knowledge/seed/docs/ATTRIBUTION.md`),
  split at their H2/H3 headings into 200–600-word chunks and indexed with FTS5
  (BM25, `porter unicode61`, headings weighted ten to one). Seeded on boot with
  the same three-way rule the prompts and the rules have: new documents are
  inserted, unedited ones take the new text, edited ones keep yours and only the
  shipped default moves.
- **A chunk id is a citation.** `heading_path` — e.g.
  `ESPRESSO_BREWING_BASICS#adjustment-strategies/variable-hierarchy` — is derived
  from the headings, so it survives a re-seed, a reset and an upgrade. An
  analysis prints the ones it used and the panel links each straight to the
  passage. Tables and fenced blocks are never split: half a table still looks
  complete, which is worse than no table.
- **Retrieval is deterministic and budgeted.** Queries are built from the
  judgement's taste and balance, the channeling indicators that fired, the
  diagnostic bands that were not normal, then the bean and the style — in that
  order. Top hits merge into a stable total order, at most one chunk per
  document, under `analysisChunkTokenBudget` (default 1500 estimated tokens; 0
  turns retrieval off). The same shot gets the same excerpts twice running.
- **Excerpts are supporting context; the rules stay authoritative.** The prompt
  says so, and `excerpts_used` is checked against what the shot was actually
  given — an invented citation is dropped rather than shown.
- **Tier 3 — learned insights.** Scoped by any of bean, roast level, process,
  origin, grinder, profile style and machine; an insight applies when **every**
  key it states matches. The analyzer proposes at most two per analysis, with
  the shots they were drawn from, and they land **unconfirmed**: nothing reaches
  a later prompt until somebody presses confirm, because a model that
  generalises from one shot and is then believed by the next analysis has
  manufactured its own evidence. Confirmed ones are rendered above the rules as
  "what you have learned".

New: `GET /api/knowledge/docs`, `GET|PUT /api/knowledge/docs/{slug}`,
`POST /api/knowledge/docs/{slug}/reset`, `GET /api/knowledge/search`,
`GET|POST /api/knowledge/insights`, `PATCH|DELETE /api/knowledge/insights/{id}`,
a Knowledge page with Rules / Docs / Insights tabs, "Reference excerpts" and
"Proposed insights" on the analysis panel, learned insights on the Set page, and
one setting (`analysisChunkTokenBudget`). Migrations `0011` and `0012`.

### A starting point for a new coffee

The first shot with a coffee nobody has brewed, answered from what this archive
already knows rather than from a chart.

- **Similar past Sets, by SQL and for free.** The wizard shows what you have
  already brewed on *this grinder* that resembles the new coffee — same roast
  level, same process, same origin — with how each one actually went: shots,
  mean rating, mean execution score, ratio and time. It costs no tokens and it
  is worth reading on its own. A recipe with no shots behind it is never
  offered: it records an intention, not a result.
- **Three options, not one.** Conservative, recommended, adventurous, each with
  a grind, a dose, a yield, a temperature, a profile and a rationale citing the
  rules and Sets it leaned on. Nobody knows what a new coffee wants yet, and a
  single confident answer hides that.
- **It will not invent a grind number.** A grinder's scale is arbitrary and
  there is no conversion between two of them, so a number is offered only when
  your usual setting or a past Set on the same grinder anchors it. Otherwise the
  answer is relative — "a little finer than your usual" — and the card says so.
- **Taking one creates the Set** with `origin = starting_point`, and — when the
  option authored a whole profile — a draft through the same schema, safety
  policy and clamp a hand-typed one goes through. Nothing is pushed to the
  machine; a person approves it. An option whose profile the policy refuses is
  rejected with every violation and creates nothing at all.
- **The Beans page has a shortcut** straight into the wizard for the coffee you
  are looking at, and the chat can ask for one through the `starting_point` tool.

### Fixed

- **Phase bands no longer hide the shot curves.** On the shot chart every
  second phase was shaded with an opaque colour and painted on top of the
  lines, so a soak or a long decline blanked out pressure, flow, weight and
  temperature across its whole span. The bands now sit behind the curves in a
  faint, see-through wash of their own (`--chart-band`, one per palette); the
  phase names and the dashed end-of-shot line still draw above them.

## [0.1.0] — 2026-09-11

The prototype. It archives every shot a GaggiMate has taken, shows the curves
and deterministic diagnostics, lets you judge each shot and group shots into
versioned Sets, and produces a per-shot LLM analysis you can act on.

### The archive

- Every shot the machine has, with its **raw `.slog` bytes kept verbatim**. A
  shot that fails to parse is stored quarantined rather than dropped: the
  machine deletes old shots under storage pressure, so by the time a parser bug
  is fixed its copy is gone.
- A persistent WebSocket to the display board with reconnect and backoff, plus
  index polling as the safety net behind `evt:history-shot-saved`. Exactly one
  socket, because the firmware allows three clients in total and the machine's
  own browser UI is one of them.
- Profiles, profile versions, the device's own shot notes and the machine's
  identity, all mirrored.
- **The device client is read-only** — ten read methods and nothing else,
  enforced by a test rather than by convention.
- Import of the web UI's JSON exports, from a file, a folder or a zip, on the
  command line (`gaggiclanker import`) or through the UI. That is the only way
  back for a shot the machine has already deleted.

### Reading a shot

- Full curves at the machine's own sample interval, with the phases the firmware
  recorded.
- Deterministic diagnostics — resistance, channeling risk, temperature
  stability, pressure and flow adherence, overshoot — with band labels, and an
  execution score that says which component capped it. Everything
  pressure-derived is gated on the board's capability flag, because Standard
  boards report zero.
- A live view that follows a brew at 2 Hz and links to the saved shot when the
  file lands.
- Judgement per shot: rating, balance, taste tags from a fixed vocabulary, dose
  in and out, grind, notes and a decision.
- **Sets**: a bean, a grinder, a machine, a profile and a recipe, versioned.
  Shots are assigned to the version that was current when they were pulled, and
  the trend chart reads across versions.

### The analysis

- One structured LLM call per shot, given the diagnostics with their band
  labels, the Set, the previous five shots with your verdict on each and the
  advice that followed them, and the knowledge rules that match. It answers with
  a diagnosis and prioritised suggestions.
- Providers: `claude_code` (the default — spends a Claude subscription, no API
  key), `anthropic`, `openrouter`, `openai`, `ollama`, `lmstudio` and any other
  OpenAI-compatible gateway. Each has its own credential and none is ever lent
  to another.
- An editable **knowledge tier** of dial-in heuristics, each with its source, a
  confidence and a switch. The model names the rules it used and the analysis
  links back to them, which is how a rule that misleads gets found. Adapted from
  [gaggimate-barista](https://github.com/chall-tech/gaggimate-barista) (Charlie
  Hall, MIT).
- Accepting a suggestion creates a new Set version with that one field changed
  and the old version as its parent, so "did the advice help" is a question the
  trend chart answers.
- The call runs as a background task, not inside the request. A failure is a
  stored row carrying the provider's error, never an exception; a run cut off by
  a restart is marked `interrupted` at the next boot.
- Prompts are rows in the database, seeded from YAML and editable from the
  Settings page; an edit takes effect on the next call.

### Running it

- A multi-stage image: the front-end build, a uv-installed venv, and a runtime
  stage carrying neither node nor a compiler. Non-root, `cap_drop: ALL` with an
  empty capability bounding set, `no-new-privileges`, and a healthcheck that
  needs no extra package.
- `compose.yml` defaults to host networking, with a bridge alternative
  documented next to it.
- One SQLite file under `DATA_DIR`, so a backup is a file copy. `POST
  /api/backup` uses `VACUUM INTO`, which is consistent while the app is running.
- `.env.example` documents every variable, and a test asserts it stays in step
  with the settings registry in both directions.

### Security

- **Optional single-user authentication**, off unless `AUTH_USER` and a password
  are set. HS256 bearer tokens with a server-side session row, so signing out
  revokes rather than merely forgets; argon2id password hashing with a
  constant-time compare; five failed sign-ins per address buy a sixty-second
  lock; a public status probe so the UI can offer a sign-in form before the
  first 401. The guard covers every `/api/*` route including the event streams
  and the OpenAPI document, with `/health` and the web bundle public.
- **Auth fails closed.** A stored password hash that argon2 cannot verify leaves
  authentication *on* and refusing every sign-in, with the fix named in the log
  — never off. `POST /api/auth/password` is the only way a browser sets the
  password: it takes the plain value and hashes it on the server, and the
  settings API refuses the hash field outright. Changing the password or the
  username revokes every open session.
- CORS off by default; request body limits; `nosniff`, `DENY` and
  `no-referrer` on every response; a log sanitiser that redacts secrets by field
  name and by value shape; a rate limit on the two routes that spend money.
- Every response carries a request id, in a header and in the body, matching
  every log line for that request.

### Known limitations

- **Only profiles are ever written to the machine, and only by a sync with the Writes
  switch on.** No settings, no mode changes, no shot deletes. The four-layer write path
  in `docs/safety-layers.md` guards every write.
- One user, no roles, and no TLS of its own. Put it behind a reverse proxy if it
  is going to face the internet.
- `cost_estimate` is recorded as NULL: nothing here knows what a token costs on
  the provider you happen to be using, and a made-up figure in a money column is
  worse than an empty one.
- The archive is a single SQLite file on one box. There is no replication and no
  off-site copy but the one you make.
