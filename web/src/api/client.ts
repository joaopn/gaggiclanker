/**
 * The one place that talks HTTP to the gaggiclanker backend.
 *
 * Every route answers in the same envelope:
 *
 *   {"ok": true,  "data": <payload>,                       "meta": {"request_id": "..."}}
 *   {"ok": false, "error": {"code", "message", "details"}, "meta": {"request_id": "..."}}
 *
 * `fetchApi<T>()` unwraps it, so callers deal in payloads and exceptions and
 * never in `{ok}`. Endpoint wrappers below are thin and typed; add one rather
 * than calling `fetch` from a component.
 */

import type {
  AuthStatusData,
  BeanFromText,
  BeanImportData,
  BeanRow,
  BeanWrite,
  BoardRow,
  BoardView,
  ChatRun,
  ChatSendResult,
  ChatThread,
  ChatThreadDetail,
  ChatThreadWrite,
  ChatToolList,
  ClaudeCliStatus,
  ConflictView,
  DeviceStatusData,
  DeviceWritesData,
  DraftCreateBody,
  DraftPreview,
  DraftStanding,
  DuplicateAnswer,
  DuplicatePreview,
  DuplicateRequest,
  FlavorPicks,
  FlushData,
  GeneralInsightDeletion,
  GrinderRow,
  GrinderWrite,
  HealthData,
  ImportOptions,
  ImportSummary,
  InsightDeletionDecision,
  InsightDeletionListData,
  JudgementWrite,
  KnowledgeDocDetail,
  KnowledgeDocListData,
  KnowledgeInsight,
  KnowledgeInsightCreate,
  KnowledgeInsightListData,
  KnowledgeInsightPatch,
  KnowledgeInsightScope,
  KnowledgeRule,
  KnowledgeRuleListData,
  KnowledgeRulePatch,
  KnowledgeSearchData,
  LlmCallsData,
  LlmCredentialCheck,
  LlmModelsData,
  LlmPurpose,
  LlmRateLimit,
  LlmStatusData,
  LlmUsageTotals,
  LoginData,
  MachineData,
  MachinePatch,
  MachineRow,
  ModeData,
  ModeRequest,
  NameCheck,
  OutcomeProposalDecision,
  OutcomeProposalListData,
  PasswordData,
  PatternProposalDecision,
  PatternRun,
  PatternsData,
  PinAnswer,
  PinPreview,
  ProfileChoiceListData,
  ProfileDraft,
  ProfileDraftDetail,
  ProfileDraftListData,
  ProfileDuplicateRequest,
  ProfileListData,
  ProfileMatchSummary,
  ProfileVersionListData,
  ProfileVersionParams,
  ProfileVersionRow,
  ProfileVersionsView,
  PromptData,
  PromptListData,
  ProposalDecline,
  RecipeCreate,
  RecipeDesignCreate,
  RecipeDesignCreated,
  RecipeDesignDiscarded,
  RecipeDetailData,
  RecipeListData,
  RecipeProposalDecision,
  RecipeProposalListData,
  RecipeRow,
  RecipeTrends,
  RecipeUnarchived,
  RecipeVersionAdd,
  RecipeVersionRow,
  ResetData,
  RestoreApplyData,
  RestoreCheckData,
  RollbackWrite,
  ScopeOptionsData,
  ScopeReachData,
  SettingsMap,
  SettingsPatch,
  ShotDetailData,
  ShotDetailRow,
  ShotFieldsData,
  ShotInformation,
  ShotInfoTier,
  ShotJudgement,
  ShotListData,
  ShotListParams,
  ShotReview,
  ShotSamplesData,
  SignatureAnswer,
  SignatureData,
  SignatureOverrideAnswer,
  SignatureOverrideList,
  SignatureRequestAnswer,
  SignatureRequestList,
  SignatureTier,
  SimilarRecipesData,
  StartingPointAccepted,
  StartingPointRequest,
  StartingPointRun,
  SyncRunsData,
  SyncStatusData,
  VersionOutcome,
  VersionOutcomeWrite,
  VersionPredictionWrite,
  Vocabulary,
} from "@/api/types";
import { redirectToSignIn } from "@/lib/auth-navigation";

const API_BASE = "/api";

/** localStorage, not sessionStorage: the archive is a long-lived home tab. */
const AUTH_TOKEN_KEY = "gaggiclanker.token";

export class ApiClientError extends Error {
  readonly requestId: string | undefined;
  /** The server's sentence alone, without the request id `message` carries for a bug report. */
  readonly sentence: string;
  readonly status: number | undefined;
  readonly code: string | undefined;
  /** The server's `error.details`, echoed verbatim. Never carries a secret. */
  readonly details: unknown;

  constructor(
    message: string,
    options?: { requestId?: string; status?: number; code?: string; details?: unknown },
  ) {
    const requestId = options?.requestId;
    // The request id is in the message because that is what ends up pasted
    // into a bug report, and it is the only handle on the server-side log line.
    super(requestId ? `${message} (request ${requestId})` : message);
    this.name = "ApiClientError";
    this.sentence = message;
    this.requestId = requestId;
    this.status = options?.status;
    this.code = options?.code;
    this.details = options?.details;
  }
}

type Envelope<T> =
  | { ok: true; data: T; meta: { request_id: string } }
  | {
      ok: false;
      error: { code: string; message: string; details?: unknown };
      meta: { request_id: string };
    };

// ---------------------------------------------------------------------------
// Token handling. Every request already carries the header, so a call site
// never thinks about auth; only the sign-in page and the header's sign-out
// control touch the functions below.
// ---------------------------------------------------------------------------

function loadStoredToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    // Storage blocked (private mode, embedded webview): no token, no crash.
    return null;
  }
}

function storeToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    else window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // Ignore: the header still works for this page load via the cache below.
  }
}

let cachedAuthToken: string | null = loadStoredToken();

export function setAuthToken(token: string | null): void {
  cachedAuthToken = token;
  storeToken(token);
}

export function clearAuthSession(): void {
  setAuthToken(null);
}

export function getCachedAuthHeader(): string | undefined {
  return cachedAuthToken ? `Bearer ${cachedAuthToken}` : undefined;
}

export function hasAuthenticatedSession(): boolean {
  return Boolean(cachedAuthToken);
}

/** Called by the SSE helper on a 401: drop the token, then send them to sign in. */
export function recoverAuthHeaderAfterUnauthorized(): void {
  clearAuthSession();
  redirectToSignIn();
}

/** Test seam: module-level token state would otherwise leak between tests. */
export function __resetApiClientAuthForTests(token: string | null = null): void {
  cachedAuthToken = token;
  storeToken(token);
}

// ---------------------------------------------------------------------------
// The fetch pipeline.
// ---------------------------------------------------------------------------

function normalizeHeaders(headers?: HeadersInit): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) {
    const next: Record<string, string> = {};
    headers.forEach((value, key) => {
      next[key] = value;
    });
    return next;
  }
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
}

function parseEnvelope<T>(payload: unknown, status: number): Envelope<T> {
  if (!payload || typeof payload !== "object") {
    throw new ApiClientError("API request failed: malformed JSON response", { status });
  }
  if (typeof (payload as { ok?: unknown }).ok !== "boolean") {
    throw new ApiClientError("API request failed: response is not in the envelope", { status });
  }
  return payload as Envelope<T>;
}

function toApiError<T>(status: number, parsed: Envelope<T>): ApiClientError {
  if (parsed.ok) {
    return new ApiClientError("API request failed", {
      status,
      requestId: parsed.meta?.request_id,
    });
  }
  return new ApiClientError(parsed.error.message || "API request failed", {
    status,
    code: parsed.error.code,
    details: parsed.error.details,
    requestId: parsed.meta?.request_id,
  });
}

/**
 * The whole pipeline, against an absolute path on this origin.
 *
 * Exists next to `fetchApi` because `/health` is deliberately not under
 * `/api` (see gaggiclanker/api/health.py: a healthcheck that needs a token is
 * not a healthcheck) while answering in the same envelope.
 */
export async function fetchPath<T>(path: string, options?: RequestInit): Promise<T> {
  // Content-Type describes a body, so it is set only when there is one.
  //
  // FormData is excluded because the multipart boundary is the browser's to
  // generate and overriding the header makes the server parse nothing; a
  // body-less GET is excluded because a Content-Type on a request with no
  // entity is meaningless and, with auth in front, is the sort of header
  // that turns a simple GET into a CORS preflight for no reason.
  const isFormData = typeof FormData !== "undefined" && options?.body instanceof FormData;
  const hasBody = options?.body !== undefined && options?.body !== null;
  const headers: Record<string, string> = {
    ...(hasBody && !isFormData ? { "Content-Type": "application/json" } : {}),
    ...normalizeHeaders(options?.headers),
  };
  const authHeader = getCachedAuthHeader();
  if (authHeader) headers.Authorization = authHeader;

  const response = await fetch(path, { ...options, headers });
  const text = await response.text();

  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    // Almost always one of two things: the dev proxy is not pointed at a
    // running backend and Vite served index.html, or a reverse proxy returned
    // its own error page. Both look like "undefined is not an object" three
    // frames later unless we say so here.
    throw new ApiClientError(
      `Server error (${response.status}): expected JSON but received ${describeBody(text)}. Is the backend running?`,
      { status: response.status },
    );
  }

  const parsed = parseEnvelope<T>(payload, response.status);
  if (!parsed.ok) {
    if (parsed.error.code === "UNAUTHORIZED") {
      clearAuthSession();
      redirectToSignIn();
    }
    throw toApiError(response.status, parsed);
  }
  return parsed.data;
}

/** The file name a `Content-Disposition: attachment; filename="…"` header offers, if any. */
function filenameFromDisposition(header: string | null): string | null {
  const match = header?.match(/filename="?([^";]+)"?/i);
  // Never a path: the name goes to the browser's save dialog.
  const name = match?.[1]?.split(/[\\/]/).pop()?.trim();
  return name || null;
}

/**
 * Fetch a file from the API with the session's token and hand it to the browser
 * as a download; returns the name it was saved under.
 *
 * A plain `<a href download>` cannot do this: the token is a bearer header, not
 * a cookie, so with sign-in on the link answers 401 and the browser saves the
 * error. The name is the server's (`Content-Disposition`), else `fallbackName`.
 * A failed response is thrown as the `ApiClientError` its envelope describes
 * and nothing is saved; a request that never left (a `TypeError`) is thrown as
 * one that says so.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<string> {
  const authHeader = getCachedAuthHeader();
  let response: Response;
  try {
    response = await fetch(path, authHeader ? { headers: { Authorization: authHeader } } : {});
  } catch (error) {
    // `fetch` rejects with a TypeError only when the request never left: a
    // content blocker matched the URL, or the network is down. The app cannot
    // tell which, but "Failed to fetch" tells the person nothing.
    if (error instanceof TypeError) {
      throw new ApiClientError(
        "The download was blocked before it reached the app, often by a content-blocking extension. Allow this site in it, or check the connection, and try again.",
      );
    }
    throw error;
  }
  if (!response.ok) {
    let payload: unknown;
    try {
      payload = JSON.parse(await response.text());
    } catch {
      throw new ApiClientError(`Download failed (${response.status})`, { status: response.status });
    }
    const parsed = parseEnvelope<unknown>(payload, response.status);
    if (!parsed.ok && parsed.error.code === "UNAUTHORIZED") {
      clearAuthSession();
      redirectToSignIn();
    }
    throw toApiError(response.status, parsed);
  }
  const name = filenameFromDisposition(response.headers.get("Content-Disposition")) ?? fallbackName;
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  // Deferred: some browsers start reading the blob after `click()` returns, and
  // a URL revoked on the same tick is a download of nothing.
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return name;
}

/** Every `/api/*` call. `endpoint` is relative to `/api`. */
export async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  return fetchPath<T>(`${API_BASE}${endpoint}`, options);
}

function describeBody(text: string): string {
  const head = text.trimStart().slice(0, 14).toLowerCase();
  if (head.startsWith("<!doctype") || head.startsWith("<html")) return "HTML";
  return "a non-JSON body";
}

// ---------------------------------------------------------------------------
// Endpoints. One thin wrapper each.
// ---------------------------------------------------------------------------

export async function getHealth(): Promise<HealthData> {
  return fetchPath<HealthData>("/health");
}

/**
 * Whether this server wants a token, and whether ours is still good.
 *
 * Public, so it answers before we have signed in — which is what lets the app
 * show a sign-in page up front instead of bouncing off the first 401. This is
 * the one endpoint that must NOT clear the session on a 401, and it cannot:
 * the route never returns one.
 */
export async function getAuthStatus(): Promise<AuthStatusData> {
  return fetchApi<AuthStatusData>("/auth/status");
}

/** Sign in and keep the token. Throws `ApiClientError` on bad credentials. */
export async function login(username: string, password: string): Promise<LoginData> {
  const data = await fetchApi<LoginData>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  setAuthToken(data.token);
  return data;
}

/**
 * Set the sign-in password. The plain value is hashed on the server.
 *
 * `authPasswordHash` is read-only through `PATCH /api/settings` precisely so
 * this is the only way: a browser never holds a hash, and nothing can store a
 * value in that field that argon2 cannot verify. Every session is revoked,
 * including this one, so the caller is signed out on success.
 */
export async function setPassword(input: {
  currentPassword?: string;
  newPassword: string;
}): Promise<PasswordData> {
  return fetchApi<PasswordData>("/auth/password", {
    method: "POST",
    body: JSON.stringify({
      ...(input.currentPassword ? { current_password: input.currentPassword } : {}),
      new_password: input.newPassword,
    }),
  });
}

/**
 * Revoke this session on the server, then forget it here.
 *
 * The local half runs whatever the server said. A logout that failed because
 * the token had already expired must still clear the token, or the sign-out
 * button does nothing on the one page where it is most obviously needed.
 */
export async function logout(): Promise<void> {
  try {
    await fetchApi<unknown>("/auth/logout", { method: "POST" });
  } finally {
    clearAuthSession();
  }
}

export async function getSettings(): Promise<SettingsMap> {
  return fetchApi<SettingsMap>("/settings");
}

export async function patchSettings(patch: SettingsPatch): Promise<SettingsMap> {
  return fetchApi<SettingsMap>("/settings", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** Download everything in the app as one file; the keys are in it only when asked for. */
export async function downloadBackup(includeKeys: boolean): Promise<string> {
  return downloadFile(`${API_BASE}/backup?include_keys=${includeKeys}`, "gaggiclanker-backup.db");
}

/**
 * Upload a file to restore and have the server check it. Nothing changes yet.
 *
 * A raw body, not multipart (the server streams it into the data directory); the name rides
 * in a header, percent-encoded because a header value cannot hold every file name.
 */
export async function checkRestore(file: File): Promise<RestoreCheckData> {
  return fetchApi<RestoreCheckData>("/backup/restore", {
    method: "POST",
    body: file,
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Filename": encodeURIComponent(file.name),
    },
  });
}

/** Delete the staged file (Cancel). */
export async function cancelRestore(token: string): Promise<void> {
  await fetchApi<unknown>(`/backup/restore/${token}`, { method: "DELETE" });
}

/** Replace everything with the staged file; the server restarts after it answers. */
export async function applyRestore(token: string): Promise<RestoreApplyData> {
  return fetchApi<RestoreApplyData>(`/backup/restore/${token}/apply`, { method: "POST" });
}

/** Delete everything in the app; the server restarts as a fresh install after it answers. */
export async function resetApp(): Promise<ResetData> {
  return fetchApi<ResetData>("/reset", {
    method: "POST",
    body: JSON.stringify({ confirm: "reset" }),
  });
}

export async function getDeviceStatus(): Promise<DeviceStatusData> {
  return fetchApi<DeviceStatusData>("/device/status");
}

/** Run the machine's flush once, for the duration set on the machine. Needs the Writes switch. */
export async function startFlush(): Promise<FlushData> {
  return fetchApi<FlushData>("/device/flush", { method: "POST" });
}

/** Put the machine in brew mode or standby; answers once it reports the mode. Needs the Writes switch. */
export async function changeMode(mode: ModeRequest["mode"]): Promise<ModeData> {
  return fetchApi<ModeData>("/device/mode", { method: "POST", body: JSON.stringify({ mode }) });
}

/**
 * Only the parameters that were actually set reach the query string.
 *
 * A `?quarantined=` with no value is not "no filter" to FastAPI, it is a
 * validation error, and an `undefined` stringifies to the literal "undefined" —
 * which for `profile_version_id` would 400 every request the moment a filter is
 * cleared.
 */
function queryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const rendered = search.toString();
  return rendered ? `?${rendered}` : "";
}

export async function getShots(params: ShotListParams = {}): Promise<ShotListData> {
  return fetchApi<ShotListData>(`/shots${queryString(params)}`);
}

export async function getShot(id: number): Promise<ShotDetailData> {
  return fetchApi<ShotDetailData>(`/shots/${id}`);
}

/** What is known about a shot, in catalogue order: its warnings, its phases, its shot-wide numbers. */
export async function getShotFields(id: number): Promise<ShotFieldsData> {
  return fetchApi<ShotFieldsData>(`/shots/${id}/fields`);
}

export async function getShotSamples(id: number, downsample?: number): Promise<ShotSamplesData> {
  return fetchApi<ShotSamplesData>(`/shots/${id}/samples${queryString({ downsample })}`);
}

/** The stored `.slog` bytes. A download, not JSON — hence the raw path. */
export function shotRawUrl(id: number): string {
  return `${API_BASE}/shots/${id}/raw`;
}

/**
 * Where a conversation's message transcript (JSON) is served: a file, not the
 * envelope. Not `/log?…`: content blockers drop that URL before it leaves the
 * browser (EasyPrivacy has `/log?format=`), and `fetch` then only says "Failed
 * to fetch".
 */
export function chatTranscriptUrl(id: number): string {
  return `${API_BASE}/chat/threads/${id}/transcript`;
}

/**
 * The JSON a "download this shot" button hands over.
 *
 * Built in the browser rather than served, because there is no endpoint that
 * returns the row and its curve in one document and adding one would duplicate
 * two that already exist. The file is what a reader would reconstruct anyway:
 * the detail payload with its samples attached.
 */
export async function getShotExport(id: number): Promise<unknown> {
  const [detail, samples] = await Promise.all([getShot(id), getShotSamples(id)]);
  return { ...detail, samples };
}

export async function getProfileVersions(
  params: ProfileVersionParams = {},
): Promise<ProfileVersionListData> {
  return fetchApi<ProfileVersionListData>(`/profile-versions${queryString(params)}`);
}

/** Ask the sync engine to run now. 202 and returns before any device I/O. */
export async function runSync(kind = "all"): Promise<{ queued: string[] }> {
  return fetchApi<{ queued: string[] }>("/sync/run", {
    method: "POST",
    body: JSON.stringify({ kind }),
  });
}

/** One immutable version, with the document the drafts editor starts from. */
export async function getProfileVersion(id: number): Promise<ProfileVersionRow> {
  return fetchApi<ProfileVersionRow>(`/profile-versions/${id}`);
}

export async function getProfiles(includeDeleted = false): Promise<ProfileListData> {
  return fetchApi<ProfileListData>(`/profiles${queryString({ include_deleted: includeDeleted })}`);
}

// ---------------------------------------------------------------------------
// Profile drafts: the only routes in this client that can change a
// machine. `pushDraft` answers 200 for a push that *failed verification* too —
// the draft's `status` is the outcome, not the HTTP code — because the profile
// is on the display either way and the caller has to be told which.
// ---------------------------------------------------------------------------

export async function getProfileDrafts(
  params: { status?: string; open?: boolean } = {},
): Promise<ProfileDraftListData> {
  return fetchApi<ProfileDraftListData>(`/profile-drafts${queryString(params)}`);
}

export async function getProfileDraft(id: number): Promise<ProfileDraftDetail> {
  return fetchApi<ProfileDraftDetail>(`/profile-drafts/${id}`);
}

export async function createProfileDraft(body: DraftCreateBody): Promise<ProfileDraft> {
  return fetchApi<ProfileDraft>("/profile-drafts", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function refineProfileDraft(
  id: number,
  body: { notes?: string; model?: string } = {},
): Promise<ProfileDraft> {
  return fetchApi<ProfileDraft>(`/profile-drafts/${id}/refine`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * The profile board with each row's state on the machine and what the next sync would do.
 *
 * `live` reads the machine now (a list and a load per profile) and is for the preview the
 * switch shows; the default answers from the archive's last mirror and is what a page
 * that polls uses.
 */
export async function getProfileBoard(live = false): Promise<BoardView> {
  return fetchApi<BoardView>(`/profile-board${live ? "?live=true" : ""}`);
}

/**
 * Put a draft on the board: one action that also approves it. Nothing is sent to the machine:
 * the next sync does.
 */
export async function putOnBoard(body: {
  draftId: number;
  /** Whether the new version of the profile's Recipe (if it has one) is a major one. */
  major?: boolean;
  /** A new profile's name as the person typed it; absent keeps the proposed one. */
  label?: string;
}): Promise<BoardRow> {
  return fetchApi<BoardRow>("/profile-board", {
    method: "POST",
    body: JSON.stringify({
      draft_id: body.draftId,
      ...(body.major !== undefined ? { major: body.major } : {}),
      ...(body.label !== undefined ? { label: body.label } : {}),
    }),
  });
}

/** Where one proposal stands, in the server's words: waiting, approved, on the machine, answered. */
export async function getDraftStanding(id: number): Promise<DraftStanding> {
  return fetchApi<DraftStanding>(`/profile-drafts/${id}/standing`);
}

/** Would approving this proposal under that name be refused, and with which sentence. */
export async function checkDraftName(id: number, label: string): Promise<NameCheck> {
  return fetchApi<NameCheck>(`/profile-drafts/${id}/name-check`, {
    method: "POST",
    body: JSON.stringify({ label }),
  });
}

/** Switch a profile on or off the machine. Stored now; the next sync does it. */
export async function setBoardOnMachine(rowId: number, on: boolean): Promise<BoardRow> {
  return fetchApi<BoardRow>(`/profile-board/${rowId}/on-machine`, {
    method: "PUT",
    body: JSON.stringify({ on }),
  });
}

// ---------------------------------------------------------------------------
// Signatures: what a profile version is for. An agent's expectations are in force at once;
// every call here is a person's press (reject, restore, move a tier).
// ---------------------------------------------------------------------------

/** Every expectation of a profile version: in force, rejected, or waiting on a phase. */
export async function getSignature(versionId: number): Promise<SignatureData> {
  return fetchApi<SignatureData>(`/profile-versions/${versionId}/signature`);
}

export async function rejectExpectation(
  expectationId: number,
  reason: string,
): Promise<SignatureAnswer> {
  return fetchApi<SignatureAnswer>(`/signature-expectations/${expectationId}/reject`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/** Put a rejected expectation back in force. Only a person can: no tool can. */
export async function restoreExpectation(expectationId: number): Promise<SignatureAnswer> {
  return fetchApi<SignatureAnswer>(`/signature-expectations/${expectationId}/restore`, {
    method: "POST",
  });
}

export async function setExpectationTier(
  expectationId: number,
  tier: SignatureTier,
): Promise<SignatureAnswer> {
  return fetchApi<SignatureAnswer>(`/signature-expectations/${expectationId}/tier`, {
    method: "POST",
    body: JSON.stringify({ tier }),
  });
}

/** The overrides in force, rejected or replaced for one Recipe version's signature limits. */
export async function getSignatureOverrides(
  recipeId: number,
  versionId: number,
): Promise<SignatureOverrideList> {
  return fetchApi<SignatureOverrideList>(
    `/recipes/${recipeId}/versions/${versionId}/signature-overrides`,
  );
}

export async function rejectSignatureOverride(
  recipeId: number,
  overrideId: number,
  reason: string,
): Promise<SignatureOverrideAnswer> {
  return fetchApi<SignatureOverrideAnswer>(
    `/recipes/${recipeId}/signature-overrides/${overrideId}/reject`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

export async function restoreSignatureOverride(
  recipeId: number,
  overrideId: number,
): Promise<SignatureOverrideAnswer> {
  return fetchApi<SignatureOverrideAnswer>(
    `/recipes/${recipeId}/signature-overrides/${overrideId}/restore`,
    { method: "POST" },
  );
}

/** Star a profile (the machine's home-screen carousel). Remembered while it is off the machine. */
export async function setBoardStarred(rowId: number, starred: boolean): Promise<BoardRow> {
  return fetchApi<BoardRow>(`/profile-board/${rowId}/starred`, {
    method: "PUT",
    body: JSON.stringify({ starred }),
  });
}

/** Make one of a profile's versions its active one; the next sync puts it on the machine. */
export async function setBoardActiveVersion(rowId: number, versionId: number): Promise<BoardRow> {
  return fetchApi<BoardRow>(`/profile-board/${rowId}/active-version`, {
    method: "PUT",
    body: JSON.stringify({ version_id: versionId }),
  });
}

/** Rename a profile; the next sync gives the machine's file the name. */
export async function renameBoardProfile(rowId: number, label: string): Promise<BoardRow> {
  return fetchApi<BoardRow>(`/profile-board/${rowId}/name`, {
    method: "PUT",
    body: JSON.stringify({ label }),
  });
}

/** A profile's versions, newest first, and the proposals that would join them. */
export async function getBoardVersions(rowId: number): Promise<ProfileVersionsView> {
  return fetchApi<ProfileVersionsView>(`/profile-board/${rowId}/versions`);
}

/** Both sides of a profile's conflict; `null` when it has none. */
export async function getBoardConflict(rowId: number): Promise<ConflictView | null> {
  return fetchApi<ConflictView | null>(`/profile-board/${rowId}/conflict`);
}

/** Choose a side of a conflict; `contentHash` is the machine's file as the person saw it. */
export async function resolveBoardConflict(
  rowId: number,
  keep: "app" | "machine",
  contentHash: string,
): Promise<BoardRow> {
  return fetchApi<BoardRow>(`/profile-board/${rowId}/conflict`, {
    method: "POST",
    body: JSON.stringify({ keep, content_hash: contentHash }),
  });
}

/** Let syncs write again after the machine looked reset. Sends nothing to the machine. */
export async function resumeBoard(): Promise<{ resumed: boolean }> {
  return fetchApi<{ resumed: boolean }>("/profile-board/resume", { method: "POST" });
}

export async function discardProfileDraft(id: number): Promise<ProfileDraft> {
  return fetchApi<ProfileDraft>(`/profile-drafts/${id}/discard`, { method: "POST" });
}

/** Validate a document the editor has not saved. Answers 200 whatever it finds. */
export async function previewProfileDraft(
  baseVersionId: number,
  profile: Record<string, unknown>,
): Promise<DraftPreview> {
  return fetchApi<DraftPreview>("/profile-drafts/preview", {
    method: "POST",
    body: JSON.stringify({ base_version_id: baseVersionId, profile }),
  });
}

/** Every write this box has asked the machine to make, refusals included. */
export async function getDeviceWrites(limit = 100): Promise<DeviceWritesData> {
  return fetchApi<DeviceWritesData>(`/device/writes${queryString({ limit })}`);
}

export async function getSyncStatus(): Promise<SyncStatusData> {
  return fetchApi<SyncStatusData>("/sync/status");
}

/** Every sync run after one the caller knows (oldest first, at most 50), read-only. */
export async function getSyncRunsAfter(after: number): Promise<SyncRunsData> {
  return fetchApi<SyncRunsData>(`/sync/runs${queryString({ after })}`);
}

/**
 * Upload shot and profile exports. One request, many files, one result each.
 *
 * `FormData` and no `Content-Type`: the multipart boundary is the browser's to
 * generate, and setting the header by hand leaves the server parsing nothing
 * (see `fetchPath`, which excludes FormData for exactly this reason).
 *
 * A failed *file* is not a failed request — it comes back as an item with
 * `status: "failed"` — so the only rejections here are a request that never
 * arrived or was too large.
 */
export async function importFiles(
  files: File[],
  options: ImportOptions = {},
): Promise<ImportSummary> {
  const body = new FormData();
  for (const file of files) body.append("files", file, file.name);
  if (options.replace) body.append("replace", "true");
  return fetchApi<ImportSummary>("/import", { method: "POST", body });
}

// ---------------------------------------------------------------------------
// The LLM layer. None of these makes a model call: they configure the
// provider, watch what it is doing, and edit the prompts it renders.
// ---------------------------------------------------------------------------

export async function getLlmStatus(): Promise<LlmStatusData> {
  return fetchApi<LlmStatusData>("/llm/status");
}

/**
 * What to validate: a named provider, and the settings form's unsaved provider
 * values shaped like a settings PATCH. The server tries them and stores nothing.
 */
export type LlmValidateRequest = { provider?: string; settings?: SettingsPatch };

/** The cheapest call each provider offers. Never a completion. */
export async function validateLlm(request: LlmValidateRequest = {}): Promise<LlmCredentialCheck> {
  const settings = request.settings && Object.keys(request.settings).length > 0;
  return fetchApi<LlmCredentialCheck>("/llm/validate", {
    method: "POST",
    body: JSON.stringify({
      provider: request.provider ?? null,
      settings: settings ? request.settings : null,
    }),
  });
}

export async function getLlmModels(provider?: string): Promise<LlmModelsData> {
  return fetchApi<LlmModelsData>(`/llm/models${queryString({ provider })}`);
}

/** The Claude Code updater: the image's binary, the installed one, npm's channels. */
export async function getClaudeCli(): Promise<ClaudeCliStatus> {
  return fetchApi<ClaudeCliStatus>("/llm/claude-cli");
}

/** Starts an install (a channel or an exact version); poll `getClaudeCli` for the end. */
export async function installClaudeCli(version: string): Promise<ClaudeCliStatus> {
  return fetchApi<ClaudeCliStatus>("/llm/claude-cli/install", {
    method: "POST",
    body: JSON.stringify({ version }),
  });
}

/** Removes the installed release, so the image's own binary runs again. */
export async function removeClaudeCli(): Promise<ClaudeCliStatus> {
  return fetchApi<ClaudeCliStatus>("/llm/claude-cli", { method: "DELETE" });
}

export async function resetLlmRateLimit(): Promise<LlmRateLimit> {
  return fetchApi<LlmRateLimit>("/llm/rate-limit/reset", { method: "POST" });
}

export async function getLlmCalls(): Promise<LlmCallsData> {
  return fetchApi<LlmCallsData>("/llm/calls");
}

export async function getLlmUsage(since?: string): Promise<LlmUsageTotals> {
  return fetchApi<LlmUsageTotals>(`/llm/usage${queryString({ since })}`);
}

export async function getPrompts(): Promise<PromptListData> {
  return fetchApi<PromptListData>("/prompts");
}

export async function getPrompt(name: string): Promise<PromptData> {
  return fetchApi<PromptData>(`/prompts/${name}`);
}

export async function putPrompt(name: string, content: string): Promise<PromptData> {
  return fetchApi<PromptData>(`/prompts/${name}`, {
    method: "PUT",
    body: JSON.stringify({ content }),
  });
}

export async function resetPrompt(name: string): Promise<PromptData> {
  return fetchApi<PromptData>(`/prompts/${name}/reset`, { method: "POST" });
}

/** Which registry key holds the model for a purpose. Mirrors config.py. */
export const MODEL_KEYS: Record<LlmPurpose, string> = {
  default: "modelDefault",
  review: "modelReview",
  draft: "modelDraft",
  chat: "modelChat",
};

// ---------------------------------------------------------------------------
// Recipes, beans, grinders and the judgement. The half of a shot the machine
// knows nothing about: what was in the hopper, what you were trying, and
// whether it was any good.
// ---------------------------------------------------------------------------

/**
 * Every closed vocabulary, in one request.
 *
 * Fetched once and cached for the session (`useVocabulary`): nothing here
 * changes without a redeploy, and a UI that typed its own copy of these words
 * would drift from the CHECK constraints the moment one of them did.
 */
export async function getVocabulary(): Promise<Vocabulary> {
  return fetchApi<Vocabulary>("/vocab");
}

/**
 * The flavour-wheel notes the shot panel offers, one list for taste and one
 * for aroma, in wheel order.
 */
export async function getFlavorPicks(): Promise<FlavorPicks> {
  return fetchApi<FlavorPicks>("/flavor-picks");
}

/** Both lists, whole: the server de-duplicates and puts them in wheel order. */
export async function putFlavorPicks(body: FlavorPicks): Promise<FlavorPicks> {
  return fetchApi<FlavorPicks>("/flavor-picks", { method: "PUT", body: JSON.stringify(body) });
}

export async function getShotInformation(): Promise<ShotInformation> {
  return fetchApi<ShotInformation>("/shot-information");
}

/** One item to a tier. The server answers the whole document, estimates and all. */
export async function putShotInformationTier(
  key: string,
  tier: ShotInfoTier,
): Promise<ShotInformation> {
  return fetchApi<ShotInformation>(`/shot-information/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify({ tier }),
  });
}

export async function resetShotInformation(): Promise<ShotInformation> {
  return fetchApi<ShotInformation>("/shot-information/reset", { method: "POST" });
}

export async function getBeans(includeArchived = false): Promise<{ items: BeanRow[] }> {
  return fetchApi<{ items: BeanRow[] }>(
    `/beans${queryString({ include_archived: includeArchived })}`,
  );
}

export async function createBean(body: BeanWrite): Promise<BeanRow> {
  return fetchApi<BeanRow>("/beans", { method: "POST", body: JSON.stringify(body) });
}

/**
 * Read a bean's fields out of text pasted from a roaster's page. Nothing is stored: the
 * answer fills the form, and the person saves it. A real call takes 10-30 seconds.
 */
export async function beanFromText(text: string): Promise<BeanFromText> {
  return fetchApi<BeanFromText>("/beans/from-text", {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

export async function updateBean(id: number, body: BeanWrite): Promise<BeanRow> {
  return fetchApi<BeanRow>(`/beans/${id}`, { method: "PUT", body: JSON.stringify(body) });
}

/**
 * Save a bean read from an exported JSON file, sent as read. The bean with the
 * file's `id` gets the fields the file carries; no id, or one this archive does
 * not hold, creates a new bean.
 */
export async function importBean(file: unknown): Promise<BeanImportData> {
  return fetchApi<BeanImportData>("/beans/import", { method: "POST", body: JSON.stringify(file) });
}

/**
 * Delete a bean nobody used. The server answers 409 while any Recipe points at it,
 * because archiving is how a coffee with history is retired.
 */
export async function deleteBean(id: number): Promise<{ deleted: boolean }> {
  return fetchApi<{ deleted: boolean }>(`/beans/${id}`, { method: "DELETE" });
}

/** Hide a finished bag. Its Recipes still point at it, so it stays resolvable. */
export async function setBeanArchived(id: number, archived: boolean): Promise<BeanRow> {
  return fetchApi<BeanRow>(`/beans/${id}/${archived ? "archive" : "unarchive"}`, {
    method: "POST",
  });
}

export async function getGrinders(): Promise<{ items: GrinderRow[] }> {
  return fetchApi<{ items: GrinderRow[] }>("/grinders");
}

export async function createGrinder(body: GrinderWrite): Promise<GrinderRow> {
  return fetchApi<GrinderRow>("/grinders", { method: "POST", body: JSON.stringify(body) });
}

export async function updateGrinder(id: number, body: GrinderWrite): Promise<GrinderRow> {
  return fetchApi<GrinderRow>(`/grinders/${id}`, { method: "PUT", body: JSON.stringify(body) });
}

/** The machine. One row, always there, with how much of the archive came off it. */
export async function getMachine(): Promise<MachineData> {
  return fetchApi<MachineData>("/machine");
}

/** Name and notes only. Everything else is the machine's own account of itself. */
export async function patchMachine(body: MachinePatch): Promise<MachineRow> {
  return fetchApi<MachineRow>("/machine", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function getRecipes(includeArchived = false): Promise<RecipeListData> {
  return fetchApi<RecipeListData>(`/recipes${queryString({ include_archived: includeArchived })}`);
}

/** What a Recipe may start on: free profiles by their active version, and unadopted machine files. */
export async function getProfileChoices(): Promise<ProfileChoiceListData> {
  return fetchApi<ProfileChoiceListData>("/recipes/profile-choices");
}

export async function getRecipe(id: number): Promise<RecipeDetailData> {
  return fetchApi<RecipeDetailData>(`/recipes/${id}`);
}

export async function createRecipe(body: RecipeCreate): Promise<RecipeRow> {
  return fetchApi<RecipeRow>("/recipes", { method: "POST", body: JSON.stringify(body) });
}

/**
 * A Recipe with a bean and a grinder and no recipe yet, and version 1's chat.
 *
 * The recipe is worked out in that conversation: the answer carries the thread
 * the page goes to next. Nothing is proposed, drafted or sent anywhere by it.
 */
export async function designRecipe(body: RecipeDesignCreate): Promise<RecipeDesignCreated> {
  return fetchApi<RecipeDesignCreated>("/recipes/design", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * Delete a Recipe that is still being designed, with its conversations.
 *
 * Only while nothing is filed on it and it has no recipe: the server answers
 * 409 `DESIGN_HAS_SHOTS` or `NOT_DESIGNING` otherwise, and a Recipe with history
 * is archived instead.
 */
export async function discardDesign(id: number): Promise<RecipeDesignDiscarded> {
  return fetchApi<RecipeDesignDiscarded>(`/recipes/${id}/design`, { method: "DELETE" });
}

/**
 * A new version: the current one plus whatever is in `patch`.
 *
 * Only send what changed. Omitting a field inherits the parent's value and
 * sending `null` clears it, so building this body from a whole form would
 * record every field as changed.
 */
export async function addRecipeVersion(
  id: number,
  patch: RecipeVersionAdd,
): Promise<RecipeVersionRow> {
  return fetchApi<RecipeVersionRow>(`/recipes/${id}/versions`, {
    method: "POST",
    body: JSON.stringify(patch),
  });
}

/**
 * What a version is expected to do differently, and against which version.
 *
 * Only accepted while the version has no shots; an empty `prediction` takes one
 * back. The server refuses the rest with a code of its own.
 */
export async function setVersionPrediction(
  id: number,
  versionId: number,
  body: VersionPredictionWrite,
): Promise<RecipeVersionRow> {
  return fetchApi<RecipeVersionRow>(`/recipes/${id}/versions/${versionId}/prediction`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function setVersionOutcome(
  id: number,
  versionId: number,
  body: VersionOutcomeWrite,
): Promise<RecipeVersionRow> {
  return fetchApi<RecipeVersionRow>(`/recipes/${id}/versions/${versionId}/outcome`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function clearVersionOutcome(
  id: number,
  versionId: number,
): Promise<RecipeVersionRow> {
  return fetchApi<RecipeVersionRow>(`/recipes/${id}/versions/${versionId}/outcome`, {
    method: "DELETE",
  });
}

/**
 * Put the Recipe back on an earlier version. Writes no version and nothing to the
 * machine; the answer is the version the Recipe is now on.
 */
export async function rollbackRecipe(id: number, body: RollbackWrite): Promise<RecipeVersionRow> {
  return fetchApi<RecipeVersionRow>(`/recipes/${id}/rollback`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * What pinning a version would do, without doing it: the name the copy would get, whether it is
 * taken, and the server's sentence for any refusal.
 */
export async function getPinPreview(
  recipeId: number,
  versionId: number,
  label?: string,
): Promise<PinPreview> {
  return fetchApi<PinPreview>(
    `/recipes/${recipeId}/versions/${versionId}/pin-preview${queryString({ label })}`,
  );
}

/**
 * Keep a Recipe version on the machine as a profile of its own. Nothing is sent to the machine:
 * the next sync does. `label` is the person's name for the copy, left out for the default.
 */
export async function pinVersion(
  recipeId: number,
  versionId: number,
  label?: string,
): Promise<PinAnswer> {
  return fetchApi<PinAnswer>(`/recipes/${recipeId}/versions/${versionId}/pin`, {
    method: "POST",
    body: JSON.stringify(label === undefined ? {} : { label }),
  });
}

/**
 * What duplicating a version starts from: the suggested Recipe name, the bean, the grinder, the
 * recipe, whether the version names a profile and the source Recipe's own confirmed insights.
 */
export async function getDuplicatePreview(
  recipeId: number,
  versionId: number,
): Promise<DuplicatePreview> {
  return fetchApi<DuplicatePreview>(`/recipes/${recipeId}/versions/${versionId}/duplicate-preview`);
}

/** Start a new Recipe from a version: its profile copied under a new name, no history. */
export async function duplicateVersion(
  recipeId: number,
  versionId: number,
  body: DuplicateRequest,
): Promise<DuplicateAnswer> {
  return fetchApi<DuplicateAnswer>(`/recipes/${recipeId}/versions/${versionId}/duplicate`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * Duplicate Profile: a new profile from one version, under `name`, with the document as edited
 * (left out, the version's own), put on the profile list switched on. Nothing is sent to the
 * machine now.
 */
export async function duplicateProfile(
  versionId: number,
  body: ProfileDuplicateRequest,
): Promise<BoardRow> {
  return fetchApi<BoardRow>(`/profile-versions/${versionId}/duplicate`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** Take a pinned copy off the machine at the next sync; its shots stay filed. */
export async function unpinPin(pinId: number): Promise<PinAnswer> {
  return fetchApi<PinAnswer>(`/pins/${pinId}/unpin`, { method: "POST" });
}

/**
 * Every change an agent has proposed for a Recipe, newest first.
 *
 * Waiting and answered alike: a declined proposal is the record of what the
 * person did not want, and the chat's card reads its own row back from here to
 * know whether it is still a question.
 */
export async function getRecipeProposals(id: number): Promise<RecipeProposalListData> {
  return fetchApi<RecipeProposalListData>(`/recipes/${id}/proposals`);
}

/** Record a proposed change as the Recipe's next version. A person's press. */
/**
 * Accept a proposed change. `major` is the card's "Major change" box; left out,
 * it is a minor.
 */
export async function acceptRecipeProposal(
  id: number,
  proposalId: number,
  options: { major?: boolean; profileLabel?: string } = {},
): Promise<RecipeProposalDecision> {
  return fetchApi<RecipeProposalDecision>(`/recipes/${id}/proposals/${proposalId}/accept`, {
    method: "POST",
    body: JSON.stringify({
      ...(options.major === undefined ? {} : { major: options.major }),
      ...(options.profileLabel === undefined ? {} : { profile_label: options.profileLabel }),
    }),
  });
}

/** Turn one down, optionally saying why. Creates nothing. */
export async function declineRecipeProposal(
  id: number,
  proposalId: number,
  body: ProposalDecline = { note: "" },
): Promise<RecipeProposalDecision> {
  return fetchApi<RecipeProposalDecision>(`/recipes/${id}/proposals/${proposalId}/decline`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** Every grade an agent has proposed for this Recipe's versions, newest first. */
export async function getOutcomeProposals(id: number): Promise<OutcomeProposalListData> {
  return fetchApi<OutcomeProposalListData>(`/recipes/${id}/outcome-proposals`);
}

/** Record a proposed grade as the version's outcome. A person's press. */
export async function acceptOutcomeProposal(
  id: number,
  proposalId: number,
): Promise<OutcomeProposalDecision> {
  return fetchApi<OutcomeProposalDecision>(
    `/recipes/${id}/outcome-proposals/${proposalId}/accept`,
    {
      method: "POST",
    },
  );
}

/** Record another outcome than the one proposed. */
export async function changeOutcomeProposal(
  id: number,
  proposalId: number,
  body: { outcome: VersionOutcome; note?: string },
): Promise<OutcomeProposalDecision> {
  return fetchApi<OutcomeProposalDecision>(
    `/recipes/${id}/outcome-proposals/${proposalId}/change`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

/** Turn a proposed grade down, optionally saying why. Records nothing. */
export async function dismissOutcomeProposal(
  id: number,
  proposalId: number,
  body: { note: string } = { note: "" },
): Promise<OutcomeProposalDecision> {
  return fetchApi<OutcomeProposalDecision>(
    `/recipes/${id}/outcome-proposals/${proposalId}/dismiss`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

/**
 * The signature changes one conversation's agent asked for (oldest first, however old), or
 * every one made for a profile version (newest first).
 */
export async function getSignatureRequests(
  scope: { threadId: number } | { profileVersionId: number },
): Promise<SignatureRequestList> {
  const query =
    "threadId" in scope
      ? `thread_id=${scope.threadId}`
      : `profile_version_id=${scope.profileVersionId}`;
  return fetchApi<SignatureRequestList>(`/signature-requests?${query}`);
}

/** Approve a signature change the agent asked for: the changes are made. A person's press. */
export async function approveSignatureRequest(id: number): Promise<SignatureRequestAnswer> {
  return fetchApi<SignatureRequestAnswer>(`/signature-requests/${id}/approve`, { method: "POST" });
}

/** Decline it: nothing changes, and the agent is told, with the reason when one is given. */
export async function declineSignatureRequest(
  id: number,
  reason: string,
): Promise<SignatureRequestAnswer> {
  return fetchApi<SignatureRequestAnswer>(`/signature-requests/${id}/decline`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/** Every deletion an agent has proposed for this Recipe's insights, newest first. */
export async function getInsightDeletions(
  id: number,
  threadId?: number | null,
): Promise<InsightDeletionListData> {
  const query = threadId === null || threadId === undefined ? "" : `?thread_id=${threadId}`;
  return fetchApi<InsightDeletionListData>(`/recipes/${id}/insight-deletions${query}`);
}

/** Delete the insight an agent proposed deleting. A person's press. */
export async function acceptInsightDeletion(
  id: number,
  proposalId: number,
): Promise<InsightDeletionDecision> {
  return fetchApi<InsightDeletionDecision>(
    `/recipes/${id}/insight-deletions/${proposalId}/accept`,
    {
      method: "POST",
    },
  );
}

/** Keep the insight an agent proposed deleting. A person's press. */
export async function keepInsightDeletion(
  id: number,
  proposalId: number,
): Promise<InsightDeletionDecision> {
  return fetchApi<InsightDeletionDecision>(`/recipes/${id}/insight-deletions/${proposalId}/keep`, {
    method: "POST",
  });
}

/** What the general-deletion card reads: one proposal to delete a general insight. */
export async function getGeneralInsightDeletion(
  proposalId: number,
): Promise<GeneralInsightDeletion> {
  return fetchApi<GeneralInsightDeletion>(`/knowledge/insight-deletions/${proposalId}`);
}

/** Delete the general insight an agent proposed deleting. A person's press. */
export async function acceptGeneralInsightDeletion(
  proposalId: number,
): Promise<GeneralInsightDeletion> {
  return fetchApi<GeneralInsightDeletion>(`/knowledge/insight-deletions/${proposalId}/accept`, {
    method: "POST",
  });
}

/** Keep the general insight an agent proposed deleting. A person's press. */
export async function keepGeneralInsightDeletion(
  proposalId: number,
): Promise<GeneralInsightDeletion> {
  return fetchApi<GeneralInsightDeletion>(`/knowledge/insight-deletions/${proposalId}/keep`, {
    method: "POST",
  });
}

export async function archiveRecipe(id: number): Promise<RecipeRow> {
  return fetchApi<RecipeRow>(`/recipes/${id}/archive`, { method: "POST" });
}

/**
 * Undo an archive: the Recipe files its profile's new shots again and its profile is switched on
 * (the answer says whether it was). Pins stay off.
 */
export async function unarchiveRecipe(id: number): Promise<RecipeUnarchived> {
  return fetchApi<RecipeUnarchived>(`/recipes/${id}/unarchive`, { method: "POST" });
}

export async function getRecipeTrends(id: number): Promise<RecipeTrends> {
  return fetchApi<RecipeTrends>(`/recipes/${id}/trends`);
}

export async function putJudgement(shotId: number, body: JudgementWrite): Promise<ShotJudgement> {
  return fetchApi<ShotJudgement>(`/shots/${shotId}/judgement`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export async function deleteJudgement(shotId: number): Promise<{ deleted: boolean }> {
  return fetchApi<{ deleted: boolean }>(`/shots/${shotId}/judgement`, { method: "DELETE" });
}

/** Assign a shot to a Recipe version, or pass null to detach it. */
export async function putShotRecipeVersion(
  shotId: number,
  recipeVersionId: number | null,
): Promise<ShotDetailRow> {
  return fetchApi<ShotDetailRow>(`/shots/${shotId}/recipe-version`, {
    method: "PUT",
    body: JSON.stringify({ recipe_version_id: recipeVersionId }),
  });
}

/**
 * File shots that need a Recipe under the one Recipe that brews their profile. No ids
 * means every shot waiting for a Recipe; a shot that already has one is never moved.
 */
export async function matchShotsByProfile(shotIds?: number[]): Promise<ProfileMatchSummary> {
  return fetchApi<ProfileMatchSummary>("/shots/profile-match", {
    method: "POST",
    body: JSON.stringify(shotIds ? { shot_ids: shotIds } : {}),
  });
}

// ---------------------------------------------------------------------------
// A shot's review.
//
// `runReview` answers as soon as the work is queued: 202 with a `running` row,
// and the LLM stream reports `review.started` and `review.finished` while the
// call runs. It resolves with the stored row whatever happened — a provider
// failure is a `failed` row, not an exception — so a caller renders the
// outcome rather than a toast.
//
// There is no wrapper for `GET /shots/{id}/reviews`: the shot detail already
// carries them, newest first. The route exists for API users.
// ---------------------------------------------------------------------------

export async function runReview(
  shotId: number,
  options: { model?: string } = {},
): Promise<ShotReview> {
  return fetchApi<ShotReview>(`/shots/${shotId}/reviews`, {
    method: "POST",
    body: JSON.stringify({ model: options.model ?? "" }),
  });
}

/**
 * Reject one claim of a review, or restore it (`confirmed`): a person's answer, which they may
 * change, so the last one wins. `reviewId` is the review **in force** (`reading.in_force_id`),
 * never the newest attempt: a review being made again answers 409. Resolves with the updated
 * review.
 */
export async function answerReviewClaim(
  reviewId: number,
  claimId: number,
  answer: { status: "confirmed" | "rejected" },
): Promise<ShotReview> {
  return fetchApi<ShotReview>(`/reviews/${reviewId}/claims/${claimId}`, {
    method: "PATCH",
    body: JSON.stringify({ status: answer.status }),
  });
}

/** The newest pattern run, its proposals and how many insights are new since the last one. */
export async function getPatterns(): Promise<PatternsData> {
  return fetchApi<PatternsData>("/knowledge/patterns");
}

/** Find patterns across Recipes: queues a run and answers with the running row. A person's press. */
export async function startPatternRun(options: { model?: string } = {}): Promise<PatternRun> {
  return fetchApi<PatternRun>("/knowledge/patterns/runs", {
    method: "POST",
    body: JSON.stringify({ model: options.model ?? "" }),
  });
}

/** Approve a proposed general insight: writes it and deletes its sources. A person's press. */
export async function approvePatternProposal(id: number): Promise<PatternProposalDecision> {
  return fetchApi<PatternProposalDecision>(`/knowledge/patterns/proposals/${id}/approve`, {
    method: "POST",
  });
}

/** Turn a proposed general insight down. A person's press. */
export async function dismissPatternProposal(id: number): Promise<PatternProposalDecision> {
  return fetchApi<PatternProposalDecision>(`/knowledge/patterns/proposals/${id}/dismiss`, {
    method: "POST",
  });
}

export async function getKnowledgeRules(
  params: { category?: string; enabled?: boolean } = {},
): Promise<KnowledgeRuleListData> {
  return fetchApi<KnowledgeRuleListData>(`/knowledge/rules${queryString(params)}`);
}

export async function patchKnowledgeRule(
  id: number,
  body: KnowledgeRulePatch,
): Promise<KnowledgeRule> {
  return fetchApi<KnowledgeRule>(`/knowledge/rules/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function reloadKnowledgeRules(): Promise<{ changed: number }> {
  return fetchApi<{ changed: number }>("/knowledge/rules/reload", { method: "POST" });
}

// Tier 2: the documents, their chunks and the search over them. The list is
// deliberately body-less server-side — 200 KB of markdown between the
// twenty-five of them — so the doc view fetches the one it is showing.

export async function getKnowledgeDocs(): Promise<KnowledgeDocListData> {
  return fetchApi<KnowledgeDocListData>("/knowledge/docs");
}

export async function getKnowledgeDoc(slug: string): Promise<KnowledgeDocDetail> {
  return fetchApi<KnowledgeDocDetail>(`/knowledge/docs/${encodeURIComponent(slug)}`);
}

export async function putKnowledgeDoc(slug: string, markdown: string): Promise<KnowledgeDocDetail> {
  return fetchApi<KnowledgeDocDetail>(`/knowledge/docs/${encodeURIComponent(slug)}`, {
    method: "PUT",
    body: JSON.stringify({ markdown }),
  });
}

export async function resetKnowledgeDoc(slug: string): Promise<KnowledgeDocDetail> {
  return fetchApi<KnowledgeDocDetail>(`/knowledge/docs/${encodeURIComponent(slug)}/reset`, {
    method: "POST",
  });
}

export async function searchKnowledge(q: string, k = 8): Promise<KnowledgeSearchData> {
  return fetchApi<KnowledgeSearchData>(`/knowledge/search${queryString({ q, k })}`);
}

// Tier 3: the learned insights. The only part of the knowledge base with a real
// DELETE — a rule or a document is shipped in a file and comes back on the next
// boot, an insight is this box's alone.

export async function getKnowledgeInsights(
  params: { confirmed?: boolean; recipe_id?: number } = {},
): Promise<KnowledgeInsightListData> {
  return fetchApi<KnowledgeInsightListData>(`/knowledge/insights${queryString(params)}`);
}

/** One insight in whatever state it is: what a card in the chat reads. */
export async function getKnowledgeInsight(id: number): Promise<KnowledgeInsight> {
  return fetchApi<KnowledgeInsight>(`/knowledge/insights/${id}`);
}

/** Turn a Recipe's insight down. Kept for the conversation that proposed it. */
export async function dismissKnowledgeInsight(id: number): Promise<KnowledgeInsight> {
  return fetchApi<KnowledgeInsight>(`/knowledge/insights/${id}/dismiss`, { method: "POST" });
}

export async function createKnowledgeInsight(
  body: KnowledgeInsightCreate,
): Promise<KnowledgeInsight> {
  return fetchApi<KnowledgeInsight>("/knowledge/insights", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function patchKnowledgeInsight(
  id: number,
  body: KnowledgeInsightPatch,
): Promise<KnowledgeInsight> {
  return fetchApi<KnowledgeInsight>(`/knowledge/insights/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

/** What the scope picker offers: a Recipe's own attributes, or the archive's choices. */
export async function getScopeOptions(recipeId?: number | null): Promise<ScopeOptionsData> {
  return fetchApi<ScopeOptionsData>(
    `/knowledge/scope-options${queryString({ recipe_id: recipeId })}`,
  );
}

/** How many Recipes a scope applies to now. Only the keys it names are sent. */
export async function getScopeReach(scope: KnowledgeInsightScope): Promise<ScopeReachData> {
  return fetchApi<ScopeReachData>(`/knowledge/scope-reach${queryString({ ...scope })}`);
}

export async function deleteKnowledgeInsight(id: number): Promise<{ deleted: boolean }> {
  return fetchApi<{ deleted: boolean }>(`/knowledge/insights/${id}`, { method: "DELETE" });
}

// The chat. Sending is the only one of these that is not a plain
// read: it answers 202 with the run to follow, and the answer itself arrives on
// `/api/chat/runs/{id}/stream`.

export async function getChatThreads(): Promise<ChatThread[]> {
  return fetchApi<ChatThread[]>("/chat/threads");
}

export async function createChatThread(body: ChatThreadWrite): Promise<ChatThread> {
  return fetchApi<ChatThread>("/chat/threads", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/**
 * The conversation about one version of a Recipe, started if there is none.
 *
 * What Discuss presses: a second press lands in the same room rather than
 * leaving a trail of empty conversations about one change. Omitting the version
 * means the Recipe's current one.
 */
export async function openChatThread(
  recipeId: number,
  recipeVersionId?: number | null,
): Promise<ChatThread> {
  return fetchApi<ChatThread>("/chat/threads/open", {
    method: "POST",
    body: JSON.stringify({ recipe_id: recipeId, recipe_version_id: recipeVersionId ?? null }),
  });
}

export async function getChatThread(id: number): Promise<ChatThreadDetail> {
  return fetchApi<ChatThreadDetail>(`/chat/threads/${id}`);
}

export async function renameChatThread(id: number, title: string): Promise<ChatThread> {
  return fetchApi<ChatThread>(`/chat/threads/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });
}

export async function deleteChatThread(id: number): Promise<{ deleted: boolean }> {
  return fetchApi<{ deleted: boolean }>(`/chat/threads/${id}`, { method: "DELETE" });
}

export async function sendChatMessage(id: number, message: string): Promise<ChatSendResult> {
  return fetchApi<ChatSendResult>(`/chat/threads/${id}/messages`, {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export async function cancelChatRun(id: number): Promise<ChatRun> {
  return fetchApi<ChatRun>(`/chat/runs/${id}/cancel`, { method: "POST" });
}

/**
 * What the agent can do in a conversation of this kind.
 *
 * The kind is a parameter because the surfaces differ: a Recipe's chat cannot
 * query the archive, a general one cannot change a Recipe, and a Recipe still being
 * designed has the design tools and none that change a recipe. The page never
 * filters this itself — the scope is the server's, and a second copy of the
 * rule in the browser is a copy that can disagree.
 */
export async function getChatTools(
  kind: "general" | "recipe" = "general",
  options: { designing?: boolean } = {},
): Promise<ChatToolList> {
  // `designing` only when true: a Recipe chat on a Recipe with a recipe asks exactly
  // what it always has.
  return fetchApi<ChatToolList>(
    `/chat/tools${queryString({ kind, designing: options.designing ? true : undefined })}`,
  );
}

/**
 * Where the browser follows one run.
 *
 * `after` is the last sequence number the tab has seen, so a reconnect replays
 * only what it missed. Not a `fetchApi` wrapper: `lib/sse.ts` reads it with
 * `fetch` and its own reader, because `EventSource` cannot send a bearer token.
 */
export function chatRunStreamUrl(runId: number, after = 0): string {
  return `${API_BASE}/chat/runs/${runId}/stream${queryString({ after })}`;
}

// ── the starting-point wizard ───────────────────────────────────────

/**
 * What this archive already knows about beans like this one.
 *
 * Free, and read before anybody presses the button that spends money — so the
 * wizard's first step has something on it either way. `grinderId` is a filter
 * rather than a hint: a grind number from another grinder is not weaker
 * evidence, it is meaningless.
 */
export async function getSimilarRecipes(
  beanId: number,
  params: { grinderId?: number | null } = {},
): Promise<SimilarRecipesData> {
  return fetchApi<SimilarRecipesData>(
    `/beans/${beanId}/similar-recipes${queryString({
      grinder_id: params.grinderId ?? undefined,
    })}`,
  );
}

/**
 * Ask for three starting points. Answers 202 with a `running` row.
 *
 * "Resolved" means *queued*, exactly as it does for a review: the provider
 * call runs in the background and the row is the handle. `wait` blocks until it
 * is done and exists for tests.
 */
export async function createStartingPoint(
  body: StartingPointRequest,
  options: { wait?: boolean } = {},
): Promise<StartingPointRun> {
  return fetchApi<StartingPointRun>(`/starting-points${queryString({ wait: options.wait })}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function getStartingPoint(runId: number): Promise<StartingPointRun> {
  return fetchApi<StartingPointRun>(`/starting-points/${runId}`);
}

/** Take one option: the Recipe, its first version and — if it carried one — a draft. */
export async function acceptStartingPoint(
  runId: number,
  option: "conservative" | "recommended" | "adventurous",
): Promise<StartingPointAccepted> {
  return fetchApi<StartingPointAccepted>(`/starting-points/${runId}/accept`, {
    method: "POST",
    body: JSON.stringify({ option }),
  });
}
