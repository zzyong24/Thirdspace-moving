# ID Registry

## Purpose

Use stable IDs so downstream artifacts can trace to upstream intent and changes can invalidate affected work precisely.

## ID Prefixes

| Prefix | Meaning | Example |
| --- | --- | --- |
| `ASM` | Assumption | `ASM-001` |
| `DEC` | Decision | `DEC-001` |
| `FR` | Functional requirement | `FR-001` |
| `NFR` | Non-functional requirement | `NFR-001` |
| `FLOW` | Business or user flow | `FLOW-001` |
| `ENT` | Domain entity | `ENT-001` |
| `IA` | Information architecture surface | `IA-001` |
| `PAGE` | Page or screen contract | `PAGE-001` |
| `COMP` | Frontend component | `COMP-001` |
| `MOCK` | Mock data scenario | `MOCK-001` |
| `API` | Service contract operation | `API-001` |
| `TEST` | Test or validation scenario | `TEST-001` |
| `TC` | Test case (fine-grained; ranges expand) | `TC-API-1..3` |
| `INT` | Integration / e2e test | `INT-001` |
| `BR` | Business rule (requirement-like) | `BR-note` |
| `PG` | Page (short alias of `PAGE`) | `PG-tasks` |
| `HARD` | Hard problem on the design path (must be solved, never deferred) | `HARD-001` |
| `PKG` | Parallel work package | `PKG-001` |
| `RISK` | Accepted or open risk | `RISK-001` |

## Registry (canonical machine-checkable block — REQUIRED)

`orchestrator/process/orphan-scan.mjs` resolves downstream→upstream traces from this registry's
`Source IDs`. It parses a single fenced ` ```id-registry ` block, NOT the surrounding prose. Keep notes
outside the block; put the registry data inside it in canonical form. A missing or off-format block makes
the scan emit "non-canonical / cannot parse" and FAIL — it never guesses.

**Canonical-form rules:**

- One ` ```id-registry ` fenced block containing a GFM pipe table.
- **Fixed columns, exact lowercase header match:** `ID | Type | Defined In | Source IDs`. (Extra human
  columns like `Name`/`Status`/`Notes` may be kept in a SEPARATE prose table outside the block; the
  canonical block stays to these four so the parser is unambiguous.)
- **IDs only** in `ID` and `Source IDs`. An ID is `PFX-name` (`PFX` = 2–6 uppercase letters; `name` = one
  or more hyphen-joined alphanumeric segments): `FR-create`, `API-list`, `TC-LIST-3`, `TC-UPD-1`.
- **Comma-separate** multiple `Source IDs`: `FR-list, FR-filter`.
- **Ranges** expand with `..`: `TC-LIST-1..5` → `TC-LIST-1 … TC-LIST-5`.
- **Slash-join** co-defined IDs with ` / `: `ENT-Task / ENT-User` (one row defines both).
- **No source** is the literal token `NONE` (never blank, never an em-dash `—`).

```id-registry
| ID | Type | Defined In | Source IDs |
| --- | --- | --- | --- |
| DEC-014, DEC-015, DEC-016, DEC-017, DEC-018, DEC-019, DEC-020, DEC-021, DEC-022, DEC-023, DEC-024, DEC-025, DEC-026, DEC-027 | decision | DECISION_LOG.md | NONE |
| FR-001 | requirement | PRODUCT_SPEC.md | DEC-015, DEC-016 |
| FR-002 | requirement | PRODUCT_SPEC.md | DEC-019 |
| FR-003 | requirement | PRODUCT_SPEC.md | DEC-014, DEC-019 |
| FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013 | requirement | PRODUCT_SPEC.md | DEC-015, DEC-019 |
| FR-014, FR-015, FR-016, FR-017, FR-018 | requirement | PRODUCT_SPEC.md | DEC-016, DEC-017 |
| FR-019 | requirement | PRODUCT_SPEC.md | DEC-019 |
| FR-020, FR-021, FR-022 | requirement | PRODUCT_SPEC.md | DEC-017, DEC-019 |
| NFR-001, NFR-002, NFR-003, NFR-004, NFR-005, NFR-006, NFR-007, NFR-008, NFR-009, NFR-010 | requirement | PRODUCT_SPEC.md | FR-001, FR-002, FR-003, FR-010, FR-014, FR-015, FR-016, FR-017, FR-018, FR-019, FR-020, FR-021, FR-022 |
| FLOW-001 | flow | PRODUCT_SPEC.md | FR-001, FR-014, FR-015, FR-016 |
| FLOW-002 | flow | PRODUCT_SPEC.md | FR-002, FR-004, FR-005 |
| FLOW-003 | flow | PRODUCT_SPEC.md | FR-006, FR-010, FR-011, FR-012 |
| FLOW-004 | flow | PRODUCT_SPEC.md | FR-007, FR-010, FR-011, FR-012 |
| FLOW-005 | flow | PRODUCT_SPEC.md | FR-008, FR-010, FR-011, FR-012 |
| FLOW-006 | flow | PRODUCT_SPEC.md | FR-009, FR-010, FR-011, FR-012 |
| FLOW-007 | flow | PRODUCT_SPEC.md | FR-003, FR-004, FR-005, FR-010, FR-011, FR-012, FR-013 |
| FLOW-008 | flow | PRODUCT_SPEC.md | FR-011, FR-012, FR-022 |
| FLOW-009 | flow | PRODUCT_SPEC.md | FR-016, FR-017, FR-018, FR-020 |
| FLOW-010 | flow | PRODUCT_SPEC.md | FR-015, FR-021 |
| FLOW-011 | flow | PRODUCT_SPEC.md | FR-019 |
| FLOW-012 | flow | PRODUCT_SPEC.md | FR-015, FR-018, FR-020, FR-021 |
| ENT-001, ENT-002, ENT-003, ENT-004, ENT-005, ENT-006 | entity | PRODUCT_SPEC.md | FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008 |
| ENT-007, ENT-008, ENT-009, ENT-010, ENT-011, ENT-012, ENT-013 | entity | PRODUCT_SPEC.md | FLOW-001, FLOW-009, FLOW-010, FLOW-011, FLOW-012 |
| IA-001 | page | PRODUCT_SPEC.md | FLOW-001, FLOW-009, FLOW-010, FLOW-012 |
| IA-002 | page | PRODUCT_SPEC.md | FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006 |
| IA-003 | page | PRODUCT_SPEC.md | FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007 |
| IA-004 | page | PRODUCT_SPEC.md | FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008 |
| IA-005 | page | PRODUCT_SPEC.md | FLOW-007 |
| IA-006 | page | PRODUCT_SPEC.md | FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007 |
| IA-007 | page | PRODUCT_SPEC.md | FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008 |
| IA-008 | page | PRODUCT_SPEC.md | FLOW-007, FLOW-008 |
| IA-009 | page | PRODUCT_SPEC.md | FLOW-001, FLOW-009, FLOW-010, FLOW-012 |
| IA-010 | page | PRODUCT_SPEC.md | FLOW-001, FLOW-002, FLOW-003, FLOW-004, FLOW-005, FLOW-006, FLOW-007, FLOW-008, FLOW-009, FLOW-010, FLOW-011, FLOW-012 |
| HARD-001, HARD-002, HARD-003, HARD-004, HARD-005, HARD-006, HARD-007, HARD-008, HARD-009, HARD-010 | hard-problem | PRODUCT_SPEC.md | FR-001, FR-002, FR-003, FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-014, FR-015, FR-016, FR-017, FR-018, FR-019, FR-020, FR-021, FR-022 |
| PKG-001, PKG-002, PKG-003, PKG-004, PKG-005, PKG-006 | work-package | PRODUCT_SPEC.md | HARD-001, HARD-002, HARD-003, HARD-004, HARD-005, HARD-006, HARD-007, HARD-008, HARD-009, HARD-010 |
| ASM-001, ASM-002, ASM-003, ASM-004, ASM-005, ASM-006, ASM-007, ASM-008 | assumption | PRODUCT_SPEC.md | DEC-015, DEC-016, DEC-017, DEC-019 |
| AC-001 | test | PRODUCT_SPEC.md | FR-001, FR-002 |
| AC-002 | test | PRODUCT_SPEC.md | FR-004, FR-005 |
| AC-003 | test | PRODUCT_SPEC.md | FR-006, FR-007, FR-008, FR-009 |
| AC-004 | test | PRODUCT_SPEC.md | FR-010, FR-011, NFR-004, NFR-008 |
| AC-005 | test | PRODUCT_SPEC.md | FR-012 |
| AC-006 | test | PRODUCT_SPEC.md | FR-013 |
| AC-007 | test | PRODUCT_SPEC.md | FR-014, FR-015, FR-016, FR-017, NFR-002, NFR-003 |
| AC-008 | test | PRODUCT_SPEC.md | FR-018, FR-020 |
| AC-009 | test | PRODUCT_SPEC.md | FR-019 |
| AC-010 | test | PRODUCT_SPEC.md | FR-015, FR-021 |
| AC-011 | test | PRODUCT_SPEC.md | FR-008, FR-022, NFR-007 |
| AC-012 | test | PRODUCT_SPEC.md | NFR-001, NFR-010 |
| API-001 | API | SERVICE_CONTRACT.md | FR-015, FR-020, FLOW-001 |
| API-002, API-003, API-004 | API | SERVICE_CONTRACT.md | FR-014, FR-015, FLOW-001, FLOW-010, FLOW-012 |
| API-005, API-006 | API | SERVICE_CONTRACT.md | FR-001, FR-014, FR-017, NFR-002, NFR-003, NFR-009 |
| API-007, API-008, API-009, API-010, API-011 | API | SERVICE_CONTRACT.md | FR-016, FR-017, FR-018, FLOW-009 |
| API-012, API-013, API-014 | API | SERVICE_CONTRACT.md | FR-019, FLOW-011 |
| API-015, API-016, API-017, API-018, API-019, API-020 | API | SERVICE_CONTRACT.md | FR-020, FR-021, FLOW-001, FLOW-012 |
| API-021, API-022, API-023, API-024, API-025, API-026, API-027 | API | SERVICE_CONTRACT.md | FR-015, FR-021, FLOW-010, FLOW-012 |
| API-028 | API | SERVICE_CONTRACT.md | FR-014, FR-015, FR-016, FR-017, NFR-002, NFR-003 |
| API-029 | API | SERVICE_CONTRACT.md | FR-002, FR-003, FR-022, FLOW-002, FLOW-008 |
| API-030, API-031 | API | SERVICE_CONTRACT.md | FR-004, FR-005, FLOW-002, FLOW-007 |
| API-032, API-033 | API | SERVICE_CONTRACT.md | FR-006, FR-007, FR-008, FR-009, FR-010, NFR-004, NFR-009 |
| API-034 | API | SERVICE_CONTRACT.md | FR-011, FLOW-008 |
| API-035 | API | SERVICE_CONTRACT.md | FR-012, FLOW-007, FLOW-008 |
| API-036 | API | SERVICE_CONTRACT.md | FR-013, FLOW-007 |
| API-037 | API | SERVICE_CONTRACT.md | FR-006, FR-007, FR-008, FR-009, FR-011, FR-012, FR-022, FLOW-008 |
| API-038, API-039 | API | SERVICE_CONTRACT.md | FR-015, FR-020, FR-021, FLOW-001, FLOW-010, FLOW-012 |
| API-040, API-041, API-042, API-043, API-044 | API | SERVICE_CONTRACT.md | FR-016, FR-018, FR-020, FR-021, FLOW-009, FLOW-012 |
| API-045, API-046, API-047 | API | SERVICE_CONTRACT.md | FR-019, FR-020, FLOW-001, FLOW-011 |
| API-048, API-049 | API | SERVICE_CONTRACT.md | FR-015, FR-021, FLOW-010, FLOW-012 |
| API-050 | API | SERVICE_CONTRACT.md | FR-015, FR-020, FR-021, FLOW-001, FLOW-010, FLOW-012 |
| API-051, API-052 | API | SERVICE_CONTRACT.md | FR-004, FLOW-002, FLOW-007 |
| PAGE-001 | page-contract | PAGE_SPEC.md | IA-001, FR-001, FR-014, FR-015, FR-020, DEC-024 |
| PAGE-002 | page-contract | PAGE_SPEC.md | IA-002, IA-003, FR-002, FR-003, FR-004, FR-005, DEC-024 |
| PAGE-003 | page-contract | PAGE_SPEC.md | IA-004, IA-005, IA-006, IA-007, IA-008, FR-010, FR-011, FR-012, FR-013, DEC-024 |
| PAGE-004 | page-contract | PAGE_SPEC.md | IA-009, IA-010, FR-014, FR-015, FR-016, FR-017, FR-018, FR-019, FR-021, DEC-024 |
| COMP-001 | component | COMPONENTS_SPEC.md | PAGE-001, PAGE-002, PAGE-003, PAGE-004 |
| COMP-002, COMP-003 | component | COMPONENTS_SPEC.md | PAGE-001, PAGE-004 |
| COMP-004, COMP-005, COMP-006 | component | COMPONENTS_SPEC.md | PAGE-002, PAGE-003 |
| TEST-001 | test | PAGE_SPEC.md | PAGE-001, AC-007, AC-008 |
| TEST-002 | test | PAGE_SPEC.md | PAGE-002, AC-001, AC-002, AC-003 |
| TEST-003 | test | PAGE_SPEC.md | PAGE-003, AC-004, AC-005, AC-006, AC-011 |
| TEST-004 | test | PAGE_SPEC.md | PAGE-004, AC-007, AC-008, AC-009, AC-010 |
```

(The sample rows above and the sample ` ```traceability ` rows in `TRACEABILITY_MATRIX_TEMPLATE.md` are
one consistent, scan-passing set — replace them together with your real IDs; a fresh copy of both
templates passes `orphan-scan.mjs` as-is.)

A downstream ID (`API`/`PAGE`/`COMP`/`TEST`) whose `Source IDs` chain never reaches an upstream
`FR`/`NFR`/`FLOW`/`DEC` is an ORPHAN and fails the scan. Keep the chain intact here.

## Completion Standard

- Every requirement, flow, entity, page, API, and test referenced downstream has an ID here.
- IDs are stable after user confirmation; do not renumber because ordering changes.
- Deprecated IDs remain in the registry with status `deprecated` and a replacement when applicable.
