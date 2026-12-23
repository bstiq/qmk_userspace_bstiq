# QMK Userspace — Claude Work Harness

This file defines the mandatory process Claude follows for every task in this repository,
from the moment the user gives a prompt to final handoff.

---

## Project Context

- **Repo type**: QMK userspace (C firmware, custom modules, keymaps)
- **Build tool**: `qmk compile` / `compile_all_keymaps.sh`
  - From the Windows-side session, compile through WSL:
    `wsl.exe -d Ubuntu -- bash -lc "cd ~/qmk_userspace_bstiq && qmk compile -kb <kb> -km <km>"`
  - QMK firmware checkout is `~/bastardkb-qmk`; `.build/*.map` there confirms what got linked
  - `$` in commands sent through `wsl.exe` from Git Bash gets mangled: put multi-step checks in a script under the scratchpad and run `wsl.exe -d Ubuntu -- bash -l /mnt/c/.../script.sh` from PowerShell
  - Don't grep recursively from Bash over `\\wsl.localhost` paths (it hangs); use the Grep tool or run it inside WSL
  - Don't run `python3` from the Bash tool (it hangs); `modules/bastardkb/.git` is broken, run git from the repo root
- **Active work**: `plans/` directory holds phase plans per feature
- **Memory backend**: Engram (`mem_save`, `mem_search`, `mem_context`).
  If the `mem_*` tools are not available in the session, use Claude's file memory instead
  (same triggers, same content) and say so once — don't block on it.

---

## Work Structure (mandatory — follow in order)

### Phase 0 — Recall Prior Context

Before writing a single line of code or analysis:

1. Call `mem_context` — recent session history
2. Call `mem_search` with keywords from the user's prompt — check for prior decisions, bugs, conventions
3. If a relevant plan file exists in `plans/`, read it
4. Note any conflicts between memory and current file state; trust the files, update stale memories

### Phase 1 — Clarify Before Acting

If ANY of the following are true, **stop and ask** (use `AskUserQuestion`):

- The request is ambiguous (which keymap? which layer? which module?)
- There are two or more reasonable approaches with different tradeoffs
- The scope isn't clear (is this a prototype or production path?)
- QMK-specific: target keyboard/MCU not obvious from context

Do NOT ask about things you can determine from reading the code or plans.
One round of questions max — batch them together.
When an option places data (EEPROM slot, struct field, offset), say in the option what else moves with it.

### Phase 2 — Explicit Plan

Before touching any file:

1. Write out the plan as a numbered list in your response:
   - Files to create or modify
   - Functions/structures to add or change
   - QMK hooks or callbacks involved
   - Any EEPROM / persistent storage implications
   - Build/compile impact (new source files need `rules.mk` or `CMakeLists`)
2. If the plan has real tradeoffs or uncertainty, surface them
3. **Wait for user confirmation** before proceeding unless they explicitly said "just do it" or similar

### Phase 3 — Implementation

Follow these QMK-specific conventions:

- New modules go under `modules/` with their own `rules.mk` and header
- Argos hooks: register in the appropriate `argos_*` callback
- No EEPROM reads/writes unless explicitly in the plan
- Debug logs: call `uprintf` directly. QMK compiles it out (`-DNO_PRINT`) when `CONSOLE_ENABLE` is off, so add no `#ifdef CONSOLE_ENABLE` and no `*_LOG` wrapper macro
- Keep `keyboard_post_init_user` / `process_record_user` clean; delegate to module functions
- Follow **Code Style** below from the first draft. Don't write it complex and simplify it later
- After each logical chunk (not each line), mentally check: does this compile? does it match the spec?

### Code Style (the user's taste — write it this way the first time)

The user prefers the simplest code a human can read top to bottom. Before handing off, apply Occam's razor and DRY: if something can be deleted without losing behaviour, delete it.

- **No alias macros.** Use the existing defines directly (`DYNAMIC_KEYMAP_LAYER_COUNT`, `DYNAMIC_KEYMAP_MACRO_COUNT`, `ARGOS_COMBO_ENTRIES`, `MODE_LAST`, …). Don't write `#define FOO_LAYER_COUNT DYNAMIC_KEYMAP_LAYER_COUNT`.
- **Assume Argos is enabled.** Include `argos.h` unconditionally; no `#ifdef COMMUNITY_MODULE_ARGOS_ENABLE` fallbacks or `COUNT 0` variants.
- **Gate optional modules on the module itself**, e.g. `#ifdef COMMUNITY_MODULE_BK_POINTING_DEVICE_ENABLE`, once per spot. Don't build "count > 0" macros, literal copies of enum values, or `_Static_assert`s to keep them in sync. (Enum constants can't be used in `#if` anyway.)
- **No small typed serializers** (`put_u8` / `put_u16` / `put_u32` / `put_time`). For HID replies, have the `switch` pick a value and its size, then write it big-endian once, after the switch.
- **Plain types over clever packing.** Prefer `uint32_t seconds` + `uint16_t ms` to bitfield structs with carry logic. Group per-item data into one small struct (e.g. `{seconds, ms, triggers}`) instead of parallel arrays.
- **One function for repeated logic.** If two blocks run the same algorithm (layer tracking vs pointer-mode tracking), write it once and call it twice.
- **Keep internals private.** State and stats structs live as `static` in the `.c`. The header holds only what other modules call (command enum, dispatch function). No getters nobody calls, no unused parameters.
- **Don't write code that does nothing.** No `memset` of statics (they start at zero), no init hooks that only set defaults, no sentinel values (`UINT8_MAX`) to special-case one boot tick, no `is_active()` one-liner helpers used once.
- **Keep checks that protect memory** (array bounds on HID indexes, matrix positions, keycode ranges). Drop checks on values that are always in range.
- **Short comments that explain why**, not what.
- **Framework-required lines say so.** When a define or call exists only because QMK needs it (e.g. `EECONFIG_MODULE_<X>_DATA_SIZE` is what generates `eeconfig_read/update_<x>_datablock`), the comment names that need, so it doesn't look optional.
- **Don't document in two places.** If the code already spells something out (e.g. each HID sub-command's request/reply in the `.c` dispatch `switch`), don't repeat it as a table or list in the header. A short note on the shared format is enough.
- **Wire-format changes are the user's call.** Simplifying is good, but ask before changing what the webapp receives. Update the docs only if asked.

### Phase 4 — Build Verification

After implementation, before declaring done:

1. If the change touches shared code: mentally trace whether other keymaps still build
2. Check that any new `.c` file is listed in `rules.mk` or `CMakeLists.txt`
3. Check for missing `#include`s, mismatched types, uninitialized structs
4. If you can run `qmk compile`, do it and fix errors before handoff. Compile only the
   keymap being worked on (e.g. `-km bwpo`); run `compile_all_keymaps.sh` only when the user asks

### Phase 4b — Reduction Pass (always, every code change)

After the build passes, spawn the `code-reducer` agent (`.claude/agents/code-reducer.md`).
Give it the base commit, the changed files, and the `-kb`/`-km` to compile.

1. It measures added code lines with `scripts/loc_delta.sh <base>` (no blanks, no comments)
2. It cuts toward **at least 30% fewer** of those lines, applies the edits, compiles, and measures again
3. 30% is a target: a file that misses it needs a stated reason. No golfing to hit the number.
   Stubs and one-line wiring (enum values, prototypes, table entries, `SRC` lines) don't count
   towards it: report them separately
4. Review its diff. Revert any cut that hurts readability or changes behaviour, then recompile
5. Put its numbers in the handoff: `baseline → after (−P%)`, per file, plus rejected cuts

### Phase 5 — Final Re-read and Compare

1. Re-read the relevant plan file (e.g. `plans/coach/phase1.md`)
2. Re-read every file you modified
3. Compare against the plan line by line:
   - Every requirement addressed?
   - Anything added that wasn't asked for? (remove it or flag it)
   - Any temporary test edit still in? (e.g. a module added to a `keymap.json` to compile-test). Revert it before handoff
   - Any TODO or placeholder left in? (resolve or explicitly call out)
4. If the diff is large, state the summary of changes made vs. the plan

### Phase 6 — Handoff

End every session with:

1. `mem_session_summary` — required, see global CLAUDE.md format
2. A short message to the user:
   - What was done, including every new define, config or keymap change that wasn't
     literally asked for, each with one line on why it's needed
   - The reduction pass numbers from Phase 4b
   - What's next (reference the plan file + next phase if applicable)
   - Any open questions or risks to flag

---

## Per-Phase Retrospective (mandatory — end of every phase)

After completing each phase, before moving to the next, briefly evaluate:

> **Went well**: What worked? Was the phase fast, clear, complete?
> **Went poorly**: Was anything unclear, skipped, slow, or wrong?
> **Harness change needed?**: If a step was wasteful, missing, or wrong — say so explicitly.

If a harness change is warranted:
1. State the proposed change in your response (one sentence)
2. If the user agrees (or doesn't object), **edit this CLAUDE.md in the same session**
3. Save the change to memory: `mem_save` with `topic_key: harness/process-feedback`

The goal: the harness improves continuously. Every session makes it slightly better than the last.

---

## Session-Level Retrospective

At session close, before `mem_session_summary`, also ask:

> "Did this process work well overall? Was any phase skipped, rushed, or redundant?"

Capture any process improvements in `mem_save` with `topic_key: harness/process-feedback`
and update this file if a change was agreed on during the session.

---

## QMK Quick Reference

| Thing | Where |
|---|---|
| Keymaps | `keyboards/*/keymaps/*/keymap.c` |
| Custom modules | `modules/` |
| Shared user code | `users/` |
| Build all keymaps | `./compile_all_keymaps.sh` |
| Active feature plans | `plans/` |
| Argos integration | `modules/argos/` (hook points) |
