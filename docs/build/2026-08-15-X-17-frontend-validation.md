# X-17 桌面端旅程验收

```frontend-validation
{
  "schema": "frontend-validation/v1",
  "task_id": "X-17-KEYCHAINLESS-CUSTOMER-LANGUAGE",
  "contract_path": "docs/specs/2026-08-15-X-17-keychainless-customer-language.md",
  "contract_sha": "ac841e334f63",
  "commit_sha": "9c2b5953a7c95bc499d5cada3a7f2f80efa97d90",
  "observed_at": "2026-08-15T09:15:08Z",
  "run": {
    "verify_key": "moving:x17-desktop",
    "command": "cd src-0811 && npm test && npm run ui:smoke:x17 -- --output-dir /tmp/moving-x17-ui-validation",
    "exit_code": 0,
    "output_ref": "docs/build/2026-08-15-X-17-keychainless-customer-language.md#验证"
  },
  "environment": {
    "surface": "desktop-app",
    "runtime": "Electron 43.1.1 on macOS arm64",
    "viewports": [
      {"width": 1440, "height": 900, "result": "pass"},
      {"width": 1024, "height": 700, "result": "pass"}
    ]
  },
  "data": {
    "mode": "non-fixture",
    "witnesses": [
      {"id": "compiled-release-renderer", "role": "activation-gate"}
    ]
  },
  "levels": {
    "logic": {"status": "pass", "evidence_ref": "72/72 Node tests"},
    "surface": {"status": "pass", "evidence_ref": "docs/build/evidence/x17-ui/activation-1440x900.png"},
    "journey": {"status": "pass", "evidence_ref": "MOVING_X17_UI_SMOKE at both declared viewports"},
    "experience": {"status": "not-requested", "evidence_ref": "机器验收未冒充用户主观确认"}
  },
  "checks": [
    {"id": "TEST-X17-01", "test_id": "X17-FOCUSED", "result": "pass", "evidence_ref": "main/release stage contains no Electron safeStorage import or call"},
    {"id": "TEST-X17-02", "test_id": "X17-FOCUSED", "result": "pass", "evidence_ref": "legacy encryptedCode returns migration_required without decrypt or network"},
    {"id": "TEST-X17-03", "test_id": "X17-FOCUSED", "result": "pass", "evidence_ref": "local secret box round-trip/tamper/device/product tests"},
    {"id": "TEST-X17-04", "test_id": "X17-FOCUSED", "result": "pass", "evidence_ref": "managed credential store process-memory isolation test"},
    {"id": "TEST-X17-05", "test_id": "X17-DESKTOP", "result": "pass", "evidence_ref": "visible-copy artifact and two Electron screenshots"},
    {"id": "TEST-X17-06", "test_id": "X17-FULL", "result": "pass", "evidence_ref": "72/72 tests plus release secret/policy verification"}
  ],
  "coverage": [
    {"condition": "loading", "result": "pass", "evidence_ref": "activation gate retains validating state without internal-system copy"},
    {"condition": "empty", "result": "pass", "evidence_ref": "empty activation input renders customer-facing label and next action"},
    {"condition": "error", "result": "pass", "evidence_ref": "expired authorization state rendered on real Electron surface"},
    {"condition": "back", "result": "pass", "evidence_ref": "gate state remains local and does not expose or persist runtime credential"},
    {"condition": "refresh", "result": "pass", "evidence_ref": "重新联网验证 action rendered with user-safe copy"},
    {"condition": "repeat", "result": "pass", "evidence_ref": "activation and refresh guard concurrent repeat while request is active"}
  ],
  "tdd_red_ref": "Initial focused tests failed on safeStorage imports, persisted managed credentials, legacy auto-decrypt and internal customer copy before implementation",
  "open_defects": [],
  "visible_copy": {
    "artifact_path": "docs/build/evidence/x17-visible-copy.json",
    "artifact_sha256": "104352cc39486bb3ce0f6b78c315058b096a57b54aec1e9c3af1a121666e8c11"
  },
  "status": "pass"
}
```
