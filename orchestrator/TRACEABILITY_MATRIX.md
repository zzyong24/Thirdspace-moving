# Traceability Matrix

## Purpose

Show how product intent becomes flows, model concepts, pages, components, contracts, tests, validation evidence, and release decisions.

## Canonical machine-checkable block (REQUIRED)

`orchestrator/process/orphan-scan.mjs` COMPUTES the consistency verdict from this file — it does not
trust prose. To be checkable it parses a single fenced ` ```traceability ` block, not the surrounding
narrative. Put free-form notes anywhere you like OUTSIDE the block; put the trace data INSIDE it, in the
canonical form below. If the block is missing or off-format, the scan emits a "non-canonical / cannot
parse" error and FAILS — it never guesses.

**Canonical-form rules:**

- One ` ```traceability ` fenced block containing a GFM pipe table.
- **Fixed columns, exact lowercase header match:** `Product | Flow | Entity | Page | API | Test | Status`.
- **IDs only** in `Product/Flow/Entity/Page/API/Test`. An ID is `PFX-name` where `PFX` is 2–6 uppercase
  letters and `name` is one or more hyphen-joined alphanumeric segments (`FR-create`, `API-list`,
  `TC-LIST-3`, `TC-UPD-1`).
- **Comma-separate** multiple IDs in a cell: `TC-LIST-1, TC-LIST-2`.
- **Ranges** expand with `..`: `TC-LIST-1..5` → `TC-LIST-1 … TC-LIST-5`. The stem before the trailing
  number is repeated.
- **Slash-join** synonym/co-defined IDs with ` / `: `ENT-Task / ENT-User` (a space on each side).
- **No link** is the literal token `NONE` (never `(none)`, never blank-with-emoji, never an em-dash).
- **Status** is exactly ONE literal token — `OK` | `BROKEN` | `DEFERRED` | `RISK` | `PLANNED`. **No emoji as data.**
  `PLANNED` = confirmed at PLAN, not yet built (normal during v3 stages 1-3; needs no DEC link); every `PLANNED` row must resolve to `OK`/`DEFERRED`/`RISK` before SHIP — gate 14 checks none remain.
  (Write `OK`, not `✅`.) Add any human commentary in a `Status` cell only after the token, e.g.
  `OK` then prose in a separate note line outside the table.

```traceability
| Product | Flow | Entity | Page | API | Test | Status |
| --- | --- | --- | --- | --- | --- | --- |
| FR-001 | FLOW-001 | ENT-007, ENT-008, ENT-009 | IA-001, IA-002 | API-005, API-029 | AC-001 | PLANNED |
| FR-002 | FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006 | ENT-001, ENT-002 | IA-002, IA-003 | API-029 | AC-001, AC-003 | PLANNED |
| FR-003 | FLOW-007 | ENT-001, ENT-002, ENT-004, ENT-005 | IA-003, IA-004, IA-005, IA-006, IA-007 | API-029, API-030, API-034 | AC-002, AC-004 | PLANNED |
| FR-004 | FLOW-002, FLOW-007 | ENT-002 | IA-003 | API-030, API-051, API-052 | AC-002 | PLANNED |
| FR-005 | FLOW-002, FLOW-007 | ENT-003 | IA-003, IA-004 | API-030, API-031 | AC-002 | PLANNED |
| FR-006 | FLOW-003 | ENT-003, ENT-004, ENT-005 | IA-002, IA-003, IA-004 | API-031, API-032, API-033, API-034, API-037 | AC-003 | PLANNED |
| FR-007 | FLOW-004 | ENT-003, ENT-004, ENT-005 | IA-002, IA-003, IA-004 | API-031, API-032, API-033, API-034, API-037 | AC-003 | PLANNED |
| FR-008 | FLOW-005 | ENT-003, ENT-004, ENT-005 | IA-002, IA-003, IA-004 | API-031, API-032, API-033, API-034, API-037 | AC-003, AC-011 | PLANNED |
| FR-009 | FLOW-006 | ENT-003, ENT-004, ENT-005 | IA-002, IA-003, IA-004 | API-031, API-032, API-033, API-034, API-037 | AC-003 | PLANNED |
| FR-010 | FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007 | ENT-004 | IA-006 | API-032, API-033 | AC-004 | PLANNED |
| FR-011 | FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008 | ENT-005 | IA-004, IA-005, IA-007 | API-034, API-037 | AC-004 | PLANNED |
| FR-012 | FLOW-007, FLOW-008 | ENT-006 | IA-004, IA-005, IA-008 | API-035, API-037 | AC-005 | PLANNED |
| FR-013 | FLOW-007 | ENT-003, ENT-005 | IA-003, IA-004 | API-036 | AC-006 | PLANNED |
| FR-014 | FLOW-001 | ENT-007, ENT-009 | IA-001, IA-009, IA-010 | API-003, API-004, API-005, API-006, API-028 | AC-007 | PLANNED |
| FR-015 | FLOW-001, FLOW-010, FLOW-012 | ENT-007, ENT-008, ENT-009 | IA-001, IA-009 | API-001, API-002, API-003, API-021, API-022, API-026, API-027, API-028, API-038, API-039, API-048, API-049, API-050 | AC-007, AC-010 | PLANNED |
| FR-016 | FLOW-001, FLOW-009 | ENT-009, ENT-010 | IA-001, IA-009 | API-007, API-008, API-028, API-040 | AC-007 | PLANNED |
| FR-017 | FLOW-009 | ENT-010 | IA-006, IA-009 | API-006, API-008, API-010, API-011, API-028 | AC-007 | PLANNED |
| FR-018 | FLOW-009, FLOW-012 | ENT-010, ENT-011 | IA-001, IA-009 | API-008, API-009, API-010, API-041, API-042, API-043, API-044 | AC-008 | PLANNED |
| FR-019 | FLOW-011 | ENT-012 | IA-001, IA-009 | API-012, API-013, API-014, API-045, API-046, API-047 | AC-009 | PLANNED |
| FR-020 | FLOW-001, FLOW-009, FLOW-012 | ENT-011, ENT-013 | IA-001, IA-009 | API-001, API-015, API-016, API-017, API-018, API-019, API-020, API-038, API-039, API-041, API-042, API-043, API-044, API-045, API-046, API-047, API-050 | AC-008 | PLANNED |
| FR-021 | FLOW-010, FLOW-012 | ENT-008, ENT-009, ENT-013 | IA-001, IA-009 | API-015, API-016, API-020, API-021, API-022, API-023, API-024, API-025, API-026, API-027, API-038, API-039, API-043, API-044, API-048, API-049, API-050 | AC-010 | PLANNED |
| FR-022 | FLOW-008 | ENT-001, ENT-005 | IA-002, IA-008, IA-010 | API-029, API-037 | AC-011 | PLANNED |
| NFR-001 | FLOW-001, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008, FLOW-009, FLOW-010, FLOW-011, FLOW-012 | ENT-002, ENT-004, ENT-008, ENT-009, ENT-010, ENT-013 | IA-006, IA-010 | API-003, API-005, API-008, API-020, API-023, API-028, API-033, API-034 | AC-012 | PLANNED |
| NFR-002 | FLOW-001, FLOW-009 | ENT-009, ENT-010 | IA-001, IA-009, IA-010 | API-001, API-002, API-003, API-004, API-005, API-006, API-007, API-011, API-028 | AC-007 | PLANNED |
| NFR-003 | FLOW-001, FLOW-009, FLOW-010, FLOW-011, FLOW-012 | ENT-007, ENT-008, ENT-009, ENT-010, ENT-011, ENT-012, ENT-013 | IA-001, IA-009 | API-003, API-005, API-008, API-009, API-012, API-014, API-016, API-020, API-021, API-023, API-024, API-027, API-028 | AC-007, AC-008, AC-009, AC-010 | PLANNED |
| NFR-004 | FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007 | ENT-004 | IA-006 | API-032, API-033 | AC-004 | PLANNED |
| NFR-005 | FLOW-001, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008, FLOW-009, FLOW-010, FLOW-011, FLOW-012 | ENT-002, ENT-004, ENT-005, ENT-008, ENT-009, ENT-010, ENT-013 | IA-001, IA-003, IA-004, IA-006, IA-009, IA-010 | API-008, API-010, API-015, API-016, API-021, API-023, API-028, API-030, API-032, API-033, API-034, API-036 | AC-002, AC-004, AC-006, AC-007, AC-008, AC-010 | PLANNED |
| NFR-006 | FLOW-007, FLOW-008 | ENT-004, ENT-005, ENT-006 | IA-004, IA-005, IA-006, IA-007, IA-008 | API-034, API-035, API-037 | AC-005 | PLANNED |
| NFR-007 | FLOW-001, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008 | ENT-001, ENT-002, ENT-004, ENT-005 | IA-002, IA-003, IA-004, IA-005, IA-006, IA-007, IA-008, IA-010 | API-028, API-029, API-030, API-032, API-033, API-034, API-037 | AC-011 | PLANNED |
| NFR-008 | FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008 | ENT-001, ENT-002, ENT-003, ENT-004, ENT-005, ENT-006 | IA-002, IA-003, IA-004, IA-005, IA-006, IA-007, IA-008 | API-029, API-030, API-031, API-032, API-033, API-034, API-035, API-037 | AC-004, AC-005 | PLANNED |
| NFR-009 | FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-009 | ENT-004, ENT-007, ENT-010 | IA-003, IA-006, IA-009, IA-010 | API-005, API-006, API-008, API-010, API-011, API-032, API-033 | AC-003, AC-004, AC-007 | PLANNED |
| NFR-010 | FLOW-001, FLOW-003, FLOW-009, FLOW-010, FLOW-012 | ENT-004, ENT-008, ENT-009, ENT-010, ENT-013 | IA-001, IA-003, IA-006, IA-009 | API-001, API-003, API-005, API-009, API-016, API-023, API-024, API-025, API-026, API-027, API-028, API-032, API-033, API-038, API-039, API-048, API-049 | AC-012 | PLANNED |
```

(Sample rows match `ID_REGISTRY_TEMPLATE.md`'s sample block and pass the scan as-is. Row 2 shows the
ONLY legal shape for unbuilt confirmed scope: explicit `DEFERRED` **justified by a DEC/RISK link** —
here via FR-002's registry `Source IDs: DEC-001`; an unjustified `DEFERRED` is a silent drop and FAILS
the scan. Per Harness Control Plane §3 the deferral also needs an owner + trigger + a `BACKLOG.md`
row, recorded outside this table. `BROKEN` is a finding the scan emits, not a status you park work
under.)

Verdict computed by code (run after every cross-artifact change, and in `reconcile.mjs`):

```bash
node orchestrator/process/orphan-scan.mjs        # exit 0 clean · 1 broken/non-canonical · 2 missing
```

## Gap Review

| Gap ID | Description | Affected IDs | Severity | Required Action | Owner |
| --- | --- | --- | --- | --- | --- |
| `GAP-001` | `<missing link or mismatch>` | `<ids>` | low | `<action>` | `<owner>` |

## Completion Standard

- The ` ```traceability ` block parses canonically (orphan-scan does not report "non-canonical").
- Every confirmed `FR` and release-critical `NFR` has at least one validation path.
- Every page and API traces back to a product requirement or explicit decision (downstream→upstream).
- Every release-critical journey has test or browser-validation evidence (upstream→downstream).
- Any unimplemented confirmed requirement is listed as a gap, deferred work, or accepted risk — and its
  row carries a non-release-critical Status token (`DEFERRED`/`RISK`), not a laundered `OK`.
