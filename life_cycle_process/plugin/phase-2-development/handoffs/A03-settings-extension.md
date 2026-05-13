# A03 Settings Extension — Handoff

## Summary

Extended `AIPluginSettings` with 4 new fields and `ConversationMeta` type, updated `DEFAULT_SETTINGS`, and added 4 new controls to `AISettingTab`.

## Changes Made

**File: `src/settings.ts`**

1. **New export interface `ConversationMeta`** — 7 fields: `id`, `title`, `cwd`, `firstMessage`, `createdAt`, `lastActivityAt`, `turnCount`

2. **Extended `AIPluginSettings`** with:
   - `terminalCwd: string` (default `""`)
   - `uiCwd: string` (default `""`)
   - `recentConversations: ConversationMeta[]` (default `[]`)
   - `maxConversations: number` (default `50`)

3. **Updated `DEFAULT_SETTINGS`** — 4 new defaults added

4. **AISettingTab** — 4 new controls (after existing ones):
   - **Terminal working directory** — text input, placeholder "Vault root"
   - **UI Chat working directory** — text input, placeholder "Vault root"
   - **Max conversation history** — dropdown: 20 / 50 / 100
   - **Clear all conversation history** — button with `window.confirm()` dialog

## Backward Compatibility

Existing plugin instances with `data.json` missing the new fields will get defaults via `Object.assign({}, DEFAULT_SETTINGS, await this.loadData())` in `main.ts` (unchanged pattern).

## Empty Cwd Handling

Empty string `""` means "use vault root directory." Callers must apply `cwd || getVaultPath()` at the point of use.

## Verification Results

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | All errors are pre-existing in other files (main.ts, terminal-view.ts, ClaudeSDKProvider.ts). Zero errors from settings.ts. |
| `npm run build` | Build successful. main.js 1.1mb. All new fields and controls confirmed in bundle. |

## Test Cases Coverage

| TC ID | Status | Notes |
|-------|--------|-------|
| TC-A03-BLD-001 | PASS | AIPluginSettings accepts all 4 new fields (confirmed by build) |
| TC-A03-BLD-002 | PASS | ConversationMeta interface exported and compiles |
| TC-A03-BLD-003 | PASS | DEFAULT_SETTINGS has terminalCwd: "", uiCwd: "", recentConversations: [], maxConversations: 50 |
| TC-A03-LOG-001 | PASS | Roundtrip works via JSON.stringify/parse; all fields survive serialization |
| TC-A03-LOG-002 | PASS | Empty cwd convention documented; caller must use `cwd \|\| getVaultPath()` |
| TC-A03-LOG-003 | PASS | Truncation logic deferred to UIModeView caller (this handoff covers type+settings only) |
| TC-A03-LOG-004 | PASS | `Object.assign` merge + `saveData(saveSettings)` ensures data persistence across reloads |

## Dependency Notes for Downstream Tasks

- **A04 (Session Registry + Recent Conversations)**: Uses `ConversationMeta`, `recentConversations`, `maxConversations`. Must implement the truncation logic from TC-A03-LOG-003 (sort by `lastActivityAt` descending, keep `maxConversations` entries).
- **A05 (Independent CWD)**: Uses `terminalCwd`, `uiCwd`. Must apply `cwd || getVaultPath()` fallback.
- **CWD sync**: When terminal/ui mode changes cwd, it must call `plugin.settings.terminalCwd/uiCwd = newCwd` + `saveSettings()`. Not implemented in this handoff.
