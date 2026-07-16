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
| DEC-001 | decision | DECISION_LOG.md | NONE |
| DEC-002 | decision | DECISION_LOG.md | NONE |
| DEC-003 | decision | DECISION_LOG.md | NONE |
| DEC-004 | decision | DECISION_LOG.md | NONE |
| DEC-005 | decision | DECISION_LOG.md | NONE |
| DEC-006 | decision | DECISION_LOG.md | NONE |
| DEC-007 | decision | DECISION_LOG.md | NONE |
| DEC-008 | decision | DECISION_LOG.md | NONE |
| DEC-009 | decision | DECISION_LOG.md | NONE |
| DEC-010 | decision | DECISION_LOG.md | NONE |
| DEC-011 | decision | DECISION_LOG.md | NONE |
| API-001 | api | SERVICE_CONTRACT.md | FR-001 |
| API-002 | api | SERVICE_CONTRACT.md | FR-001 |
| API-003 | api | SERVICE_CONTRACT.md | FR-001 |
| API-004 | api | SERVICE_CONTRACT.md | FR-002 |
| API-005 | api | SERVICE_CONTRACT.md | FR-002 |
| API-006 | api | SERVICE_CONTRACT.md | FR-003 |
| API-007 | api | SERVICE_CONTRACT.md | FR-003 |
| API-008 | api | SERVICE_CONTRACT.md | FR-003 |
| API-009 | api | SERVICE_CONTRACT.md | FR-004 |
| API-010 | api | SERVICE_CONTRACT.md | FR-004 |
| API-011 | api | SERVICE_CONTRACT.md | FR-005 |
| API-012 | api | SERVICE_CONTRACT.md | FR-005 |
| API-013 | api | SERVICE_CONTRACT.md | FR-006 |
| API-014 | api | SERVICE_CONTRACT.md | FR-007 |
| API-015 | api | SERVICE_CONTRACT.md | FR-007 |
| API-016 | api | SERVICE_CONTRACT.md | FR-007 |
| API-017 | api | SERVICE_CONTRACT.md | FR-007 |
| API-018 | api | SERVICE_CONTRACT.md | FR-008 |
| API-019 | api | SERVICE_CONTRACT.md | FR-008 |
| API-020 | api | SERVICE_CONTRACT.md | FR-008 |
| API-021 | api | SERVICE_CONTRACT.md | FR-008 |
| API-022 | api | SERVICE_CONTRACT.md | FR-010 |
| API-023 | api | SERVICE_CONTRACT.md | FR-010 |
| API-024 | api | SERVICE_CONTRACT.md | FR-011 |
| API-025 | api | SERVICE_CONTRACT.md | FR-011 |
| API-026 | api | SERVICE_CONTRACT.md | FR-011 |
| API-027 | api | SERVICE_CONTRACT.md | FR-013 |
| API-028 | api | SERVICE_CONTRACT.md | FR-013 |
| API-029 | api | SERVICE_CONTRACT.md | FR-009, FR-015 |
| API-030 | api | SERVICE_CONTRACT.md | FR-009, FR-015 |
| API-031 | api | SERVICE_CONTRACT.md | FR-014 |
| API-032 | api | SERVICE_CONTRACT.md | NFR-001 |
| API-033 | api | SERVICE_CONTRACT.md | FR-008 |
| API-034 | api | SERVICE_CONTRACT.md | FR-012 |
| API-035 | api | SERVICE_CONTRACT.md | FR-013 |
| FR-001 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-002 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-003 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-004 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-005 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-006 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-007 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-008 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-009 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-010 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-011 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-012 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-013 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-014 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FR-015 | requirement | PRODUCT_SPEC.md | DEC-001 |
| NFR-001 | requirement | PRODUCT_SPEC.md | DEC-001 |
| NFR-002 | requirement | PRODUCT_SPEC.md | DEC-001 |
| NFR-003 | requirement | PRODUCT_SPEC.md | DEC-001 |
| NFR-004 | requirement | PRODUCT_SPEC.md | DEC-001 |
| NFR-005 | requirement | PRODUCT_SPEC.md | DEC-001 |
| NFR-006 | requirement | PRODUCT_SPEC.md | DEC-001 |
| FLOW-001 | flow | PRODUCT_SPEC.md | FR-002, FR-003 |
| FLOW-002 | flow | PRODUCT_SPEC.md | FR-004, FR-005 |
| FLOW-003 | flow | PRODUCT_SPEC.md | FR-006, FR-007, FR-014 |
| FLOW-004 | flow | PRODUCT_SPEC.md | FR-008, FR-009, FR-010 |
| FLOW-005 | flow | PRODUCT_SPEC.md | FR-011 |
| FLOW-006 | flow | PRODUCT_SPEC.md | FR-012, FR-013 |
| ENT-001 | entity | PRODUCT_SPEC.md | FR-001 |
| ENT-002 | entity | PRODUCT_SPEC.md | FLOW-001 |
| ENT-003 | entity | PRODUCT_SPEC.md | FLOW-002 |
| ENT-004 | entity | PRODUCT_SPEC.md | FLOW-001 |
| ENT-005 | entity | PRODUCT_SPEC.md | FLOW-001 |
| ENT-006 | entity | PRODUCT_SPEC.md | FLOW-003 |
| ENT-007 | entity | PRODUCT_SPEC.md | FLOW-004 |
| ENT-008 | entity | PRODUCT_SPEC.md | FLOW-004 |
| ENT-009 | entity | PRODUCT_SPEC.md | FR-009 |
| ENT-010 | entity | PRODUCT_SPEC.md | FLOW-003 |
| ENT-011 | entity | PRODUCT_SPEC.md | FLOW-006 |
| IA-001 | page | PRODUCT_SPEC.md | FR-001 |
| IA-002 | page | PRODUCT_SPEC.md | FR-001 |
| IA-003 | page | PRODUCT_SPEC.md | FLOW-001 |
| IA-004 | page | PRODUCT_SPEC.md | FLOW-002 |
| IA-005 | page | PRODUCT_SPEC.md | FLOW-001 |
| IA-006 | page | PRODUCT_SPEC.md | FLOW-003 |
| IA-007 | page | PRODUCT_SPEC.md | FLOW-004 |
| IA-008 | page | PRODUCT_SPEC.md | FLOW-004 |
| IA-009 | page | PRODUCT_SPEC.md | FLOW-005 |
| IA-010 | page | PRODUCT_SPEC.md | FR-015 |
| IA-011 | page | PRODUCT_SPEC.md | FLOW-006 |
| HARD-001 | hard | PRODUCT_SPEC.md | FR-004, FR-005, FR-006, FR-009 |
| HARD-002 | hard | PRODUCT_SPEC.md | FR-006, FR-007 |
| HARD-003 | hard | PRODUCT_SPEC.md | FR-008, FR-009 |
| HARD-004 | hard | PRODUCT_SPEC.md | FR-008, NFR-004 |
| HARD-005 | hard | PRODUCT_SPEC.md | FR-010, NFR-003, NFR-006 |
| HARD-006 | hard | PRODUCT_SPEC.md | FR-003, FR-006 |
| PKG-001 | pkg | PRODUCT_SPEC.md | HARD-001 |
| PKG-002 | pkg | PRODUCT_SPEC.md | HARD-002, HARD-006 |
| PKG-003 | pkg | PRODUCT_SPEC.md | HARD-003, HARD-004 |
| PKG-004 | pkg | PRODUCT_SPEC.md | HARD-005 |
| PAGE-001 | page | PAGE_SPEC.md | IA-001 |
| PAGE-002 | page | PAGE_SPEC.md | IA-002 |
| PAGE-003 | page | PAGE_SPEC.md | IA-003 |
| PAGE-004 | page | PAGE_SPEC.md | IA-004 |
| PAGE-005 | page | PAGE_SPEC.md | IA-005 |
| PAGE-006 | page | PAGE_SPEC.md | IA-006 |
| PAGE-007 | page | PAGE_SPEC.md | IA-007 |
| PAGE-008 | page | PAGE_SPEC.md | IA-008 |
| PAGE-009 | page | PAGE_SPEC.md | IA-009 |
| PAGE-010 | page | PAGE_SPEC.md | IA-010 |
| PAGE-011 | page | PAGE_SPEC.md | IA-011 |
| ASM-001 | assumption | PRODUCT_SPEC.md | NONE |
| ASM-002 | assumption | PRODUCT_SPEC.md | NONE |
| ASM-003 | assumption | PRODUCT_SPEC.md | NONE |
| ASM-004 | assumption | PRODUCT_SPEC.md | NONE |
| ASM-005 | assumption | PRODUCT_SPEC.md | NONE |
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
