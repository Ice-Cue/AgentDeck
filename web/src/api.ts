// Kleine Hilfen für die HTTP-API. Cookies schickt der Browser selbst mit.
import type { HandoffInfo, WorktreeOption } from "../../shared/src/api.ts";
import type { FolderInfo, WorktreeListResponse, WorktreeMergeResult } from "../../shared/src/projects.ts";
import type { ApiError, AttachmentUploadResponse, NewAiSessionResponse, DesktopReleaseInfo, SessionInfo, SystemInfo, SystemLoad, SystemPackagesStatus, TerminalInfo, UpdateStatus } from "../../shared/src/api.ts";
import type { ActivityBar, Device, DockLayout, HeaderBar, Keymap, LayoutTemplate, Profile, Provider, Theme } from "../../shared/src/docs.ts";
import type { SettingValues } from "../../shared/src/settings.ts";
import type { AllProjectsStats, NewProjectResponse, ProjectDetails, ProjectGitStatus, PublishResult, ProjectListResponse, ProjectSettingsResponse, ProjectStats } from "../../shared/src/projects.ts";
import type { ComfyModels, GpuJob, GpuJobInputsResponse, GpuStateResponse, NewGpuJobRequest } from "../../shared/src/gpu.ts";
import type { NewKeyRequest, SshHost, SshHostsResponse, SshKeysResponse, SshTestResult } from "../../shared/src/ssh.ts";
import type { UsageResponse } from "../../shared/src/usage.ts";
import { t } from "../../shared/src/i18n.ts";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly retryAfter?: number;
  constructor(status: number, body: Partial<ApiError>) {
    super(body.error ?? t("Fehler {status}", { status }));
    this.status = status;
    if (body.retryAfter !== undefined) this.retryAfter = body.retryAfter;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) throw new ApiRequestError(res.status, data as Partial<ApiError>);
  return data as T;
}

export interface StateBundle {
  devices: Device[];
  device: Device | null;
  settings: { global: SettingValues; device: SettingValues };
  layouts: LayoutTemplate[];
  layoutDefaults: { desktop?: string; mobile?: string };
  themes: Theme[];
  deviceDocs: {
    layout: DockLayout | null;
    activityBar: ActivityBar | null;
    header: HeaderBar | null;
    keymap: Keymap | null;
  } | null;
  warnings: string[];
}

export type ProviderView = Provider & { installed: boolean; installable: boolean };

export interface InstallJob {
  provider: string;
  action: "install" | "uninstall";
  running: boolean;
  ok: boolean | null;
  log: string[];
  started: number;
}
export type ProfileView = Profile & { apiKeyMasked: string | null };

export interface AttachmentInfo {
  name: string;
  size: number;
  mtime: number;
  relPath: string;
}

export type DeviceDoc = "layout" | "activity-bar" | "header" | "keymap";

// Modell aus der Abfrage eines Servers (Assistent "Modelle", siehe server/src/ai/pi.ts)
export interface ProbedModel {
  id: string;
  name?: string;
  contextWindow?: number;
  images?: boolean;
  reasoning?: boolean;
}

export const api = {
  session: () => request<SessionInfo>("GET", "/api/session"),
  login: (password: string, remember: boolean) =>
    request<{ ok: true; expiresAt: number }>("POST", "/api/login", { password, remember }),
  logout: () => request<{ ok: true }>("POST", "/api/logout", {}),
  logoutAll: () => request<{ ok: true; sessions: number }>("POST", "/api/logout-all", {}),
  logoutOthers: () => request<{ ok: true; sessions: number }>("POST", "/api/logout-others", {}),
  changePassword: (current: string, password: string) =>
    request<{ ok: true; sessions: number }>("POST", "/api/password", { current, password }),
  system: () => request<SystemInfo>("GET", "/api/system"),
  systemLoad: () => request<SystemLoad>("GET", "/api/system/load"),

  state: (deviceId: string | null) =>
    request<StateBundle>("GET", `/api/state${deviceId ? `?device=${encodeURIComponent(deviceId)}` : ""}`),
  createDevice: (name: string, kind: Device["kind"]) => request<Device>("POST", "/api/devices", { name, kind }),
  updateDevice: (id: string, patch: { name?: string; kind?: Device["kind"] }) =>
    request<Device>("PATCH", `/api/devices/${encodeURIComponent(id)}`, patch),
  deleteDevice: (id: string) => request<{ ok: true }>("DELETE", `/api/devices/${encodeURIComponent(id)}`),
  // nur geänderte Schlüssel; der Server führt sie mit seinem aktuellen Stand zusammen
  patchGlobalSettings: (set: SettingValues, unset: string[]) => request<{ values: SettingValues }>("PUT", "/api/settings/global", { set, unset }),
  patchDeviceSettings: (id: string, set: SettingValues, unset: string[]) =>
    request<{ values: SettingValues }>("PUT", `/api/devices/${encodeURIComponent(id)}/settings`, { set, unset }),
  putDeviceDoc: (id: string, doc: DeviceDoc, data: unknown) =>
    request<{ ok: true }>("PUT", `/api/devices/${encodeURIComponent(id)}/docs/${doc}`, { data }),
  putLayouts: (templates: LayoutTemplate[]) => request<{ ok: true }>("PUT", "/api/layouts", { templates }),
  putLayoutDefaults: (defaults: { desktop?: string; mobile?: string }) =>
    request<{ ok: true }>("PUT", "/api/layout-defaults", { defaults }),
  putThemes: (themes: Theme[]) => request<{ ok: true }>("PUT", "/api/themes", { themes }),
  exportAll: () => request<unknown>("GET", "/api/export"),

  terminals: () => request<{ terminals: TerminalInfo[]; serverUp: boolean }>("GET", "/api/terminals"),
  newShell: (opts: { cwd?: string; title?: string; host?: string; cols?: number; rows?: number } = {}) =>
    request<{ id: string }>("POST", "/api/terminals", { kind: "shell", ...opts }),
  endTerminal: (id: string) => request<{ ok: true }>("POST", `/api/terminals/${encodeURIComponent(id)}/end`, {}),
  restartTerminal: (id: string) => request<{ id: string }>("POST", `/api/terminals/${encodeURIComponent(id)}/restart`, {}),
  renameTerminal: (id: string, title: string) =>
    request<{ ok: true; program?: "live" | "gespeichert" | "kein-claude" | "nicht-gefunden" | "aus" }>("PATCH", `/api/terminals/${encodeURIComponent(id)}`, { title }),
  removeTerminal: (id: string) => request<{ ok: true }>("DELETE", `/api/terminals/${encodeURIComponent(id)}`),
  providers: () => request<{ providers: ProviderView[]; warnings: string[]; job: InstallJob | null }>("GET", "/api/ai/providers"),
  installProvider: (id: string, action: "install" | "uninstall") =>
    request<{ ok: true }>("POST", `/api/ai/providers/${encodeURIComponent(id)}/install`, { action }),
  installJob: () => request<{ job: InstallJob | null }>("GET", "/api/ai/install-job"),
  putProviders: (providers: Provider[]) => request<{ ok: true }>("PUT", "/api/ai/providers", { providers }),
  profiles: () => request<{ profiles: ProfileView[]; warnings: string[]; profilesRoot: string }>("GET", "/api/ai/profiles"),
  putProfile: (profile: Profile) => request<{ ok: true; warnings: string[] }>("PUT", "/api/ai/profiles", { profile }),
  sharedRules: () => request<{ path: string; content: string }>("GET", "/api/ai/shared-rules"),
  putSharedRules: (content: string) => request<{ ok: true; warnings: string[] }>("PUT", "/api/ai/shared-rules", { content }),
  deleteProfile: (id: string, opts: { configDir: boolean; key: boolean }) =>
    request<{ ok: true }>("DELETE", `/api/ai/profiles/${encodeURIComponent(id)}?configDir=${opts.configDir ? 1 : 0}&key=${opts.key ? 1 : 0}`),
  profileModels: (id: string) => request<{ path: string; content: string; exists: boolean }>("GET", `/api/ai/profiles/${encodeURIComponent(id)}/models`),
  putProfileModels: (id: string, content: string) => request<{ ok: true; path: string }>("PUT", `/api/ai/profiles/${encodeURIComponent(id)}/models`, { content }),
  probeModels: (body: { profileId: string; baseUrl: string; apiKey?: string; useProfileKey?: boolean }) =>
    request<{ url: string; models: ProbedModel[] }>("POST", "/api/ai/probe-models", body),
  pushKey: () => request<{ publicKey: string; devices: string[] }>("GET", "/api/push/key"),
  pushSubscribe: (device: string, subscription: unknown) => request<{ ok: true }>("POST", "/api/push/subscribe", { device, subscription }),
  pushUnsubscribe: (endpoint: string) => request<{ ok: true }>("POST", "/api/push/unsubscribe", { endpoint }),
  pushTest: (device: string) => request<{ ok: true; sent: number }>("POST", "/api/push/test", { device }),
  usage: (refresh = false) => request<UsageResponse>("GET", `/api/ai/usage${refresh ? "?refresh=1" : ""}`),
  setApiKey: (id: string, key: string) => request<{ ok: true }>("PUT", `/api/ai/profiles/${encodeURIComponent(id)}/key`, { key }),
  deleteApiKey: (id: string) => request<{ ok: true }>("DELETE", `/api/ai/profiles/${encodeURIComponent(id)}/key`),
  folders: () => request<{ folders: string[]; vault: string; vaultExists: boolean; defaultCwd: string }>("GET", "/api/ai/folders"),
  folderInfo: (cwd: string) => request<FolderInfo>("GET", `/api/ai/folder-info?cwd=${encodeURIComponent(cwd)}`),
  forkAi: (id: string, worktree?: WorktreeOption) => request<NewAiSessionResponse>("POST", `/api/ai/sessions/${encodeURIComponent(id)}/fork`, worktree ? { worktree } : {}),
  handoff: (id: string) => request<HandoffInfo>("GET", `/api/ai/sessions/${encodeURIComponent(id)}/handoff`),
  sendAi: (id: string, text: string) => request<{ ok: true }>("POST", `/api/ai/sessions/${encodeURIComponent(id)}/send`, { text }),
  worktrees: (project: string) => request<WorktreeListResponse>("GET", `/api/projects/${encodeURIComponent(project)}/worktrees`),
  mergeWorktree: (project: string, name: string, commitMessage?: string) =>
    request<WorktreeMergeResult>("POST", `/api/projects/${encodeURIComponent(project)}/worktrees/${encodeURIComponent(name)}/merge`, commitMessage ? { commitMessage } : {}),
  updateWorktree: (project: string, name: string) =>
    request<{ updated: boolean; conflicts: string[] }>("POST", `/api/projects/${encodeURIComponent(project)}/worktrees/${encodeURIComponent(name)}/update`, {}),
  removeWorktree: (project: string, name: string, discard: boolean) =>
    request<{ ok: true }>("DELETE", `/api/projects/${encodeURIComponent(project)}/worktrees/${encodeURIComponent(name)}${discard ? "?discard=1" : ""}`),
  startAi: (opts: { profileId: string; cwd?: string; includeWiki?: boolean; wiki?: boolean; worktree?: WorktreeOption; prompt?: string; host?: string; cols?: number; rows?: number }) =>
    request<NewAiSessionResponse>("POST", "/api/ai/sessions", { kind: "ai", ...opts }),
  loginAi: (profileId: string) => request<NewAiSessionResponse>("POST", `/api/ai/profiles/${encodeURIComponent(profileId)}/login`, {}),
  restartAi: (id: string) => request<NewAiSessionResponse>("POST", `/api/ai/sessions/${encodeURIComponent(id)}/restart`, {}),
  // Gespräch mit anderem Profil desselben Anbieters fortsetzen (ohne profileId: bestes freies)
  switchAi: (id: string, profileId?: string) => request<NewAiSessionResponse>("POST", `/api/ai/sessions/${encodeURIComponent(id)}/switch`, profileId ? { profileId } : {}),
  dismissSwitch: (id: string) => request<{ ok: true }>("POST", `/api/ai/sessions/${encodeURIComponent(id)}/switch/dismiss`, {}),
  attachments: (id: string) =>
    request<{ folder: string; imageRefFormat: string; attachments: AttachmentInfo[] }>("GET", `/api/terminals/${encodeURIComponent(id)}/attachments`),
  deleteAttachment: (id: string, name: string) =>
    request<{ ok: true }>("DELETE", `/api/terminals/${encodeURIComponent(id)}/attachments/${encodeURIComponent(name)}`),
  attachmentsGitignore: (id: string) =>
    request<{ ok: true; changed: boolean }>("POST", `/api/terminals/${encodeURIComponent(id)}/attachments-gitignore`, {}),
  uploadAttachment: async (id: string, file: Blob, kind: "bild" | "screenshot"): Promise<AttachmentUploadResponse> => {
    const name = file instanceof File ? `&name=${encodeURIComponent(file.name)}` : "";
    const res = await fetch(`/api/terminals/${encodeURIComponent(id)}/attachments?kind=${kind}${name}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
    const data = (await res.json().catch(() => ({}))) as unknown;
    if (!res.ok) throw new ApiRequestError(res.status, data as Partial<ApiError>);
    return data as AttachmentUploadResponse;
  },
  importAll: (bundle: unknown) => request<{ ok: true; warnings: string[] }>("POST", "/api/import", { bundle }),

  // Updates
  updateStatus: () => request<UpdateStatus>("GET", "/api/update"),
  updateCheck: (branch?: string) => request<{ ok: true }>("POST", "/api/update/check", branch ? { branch } : {}),
  updateInstall: (version?: string) => request<{ ok: true }>("POST", "/api/update/install", version ? { version } : {}),

  // Systempakete (apt) und Neustart der VM
  systemPackages: () => request<SystemPackagesStatus>("GET", "/api/system/packages"),
  desktopLatest: (refresh = false) => request<DesktopReleaseInfo>("GET", `/api/desktop/latest${refresh ? "?refresh=1" : ""}`),
  systemPackagesRun: (action: "update" | "upgrade") => request<{ ok: true }>("POST", `/api/system/packages/${action}`, {}),
  systemReboot: () => request<{ ok: true }>("POST", "/api/system/reboot", {}),

  // Projekte
  projects: () => request<ProjectListResponse>("GET", "/api/projects"),
  projectTemplates: () =>
    request<{ templates: { id: string; name: string; description: string }[]; options: { id: string; name: string; description: string }[] }>(
      "GET",
      "/api/projects/templates",
    ),
  newProject: (req: { name: string; template: string; description: string; rules: boolean; blender: boolean; comfyui: boolean; git: boolean }) =>
    request<NewProjectResponse>("POST", "/api/projects", req),
  archiveProject: (name: string) => request<{ path: string }>("POST", `/api/projects/${encodeURIComponent(name)}/archive`, {}),
  restoreProject: (name: string) => request<{ path: string }>("POST", `/api/projects/${encodeURIComponent(name)}/restore`, {}),
  projectInfo: (name: string) => request<ProjectDetails>("GET", `/api/projects/${encodeURIComponent(name)}/info`),
  projectGitStatus: (name: string) => request<ProjectGitStatus>("GET", `/api/projects/${encodeURIComponent(name)}/git-status`),
  publishProject: (name: string, req: { message?: string; allowSensitive?: boolean; create?: { name: string; visibility: "private" | "public" } }) =>
    request<PublishResult>("POST", `/api/projects/${encodeURIComponent(name)}/publish`, req),
  setProjectExcluded: (name: string, exclude: boolean) => request<{ ok: true }>("POST", `/api/projects/${encodeURIComponent(name)}/stats-exclude`, { exclude }),
  allProjectsStats: () => request<AllProjectsStats>("GET", "/api/projects-stats"),
  projectStats: (name: string) => request<ProjectStats>("GET", `/api/projects/${encodeURIComponent(name)}/stats`),
  renameProject: (name: string, newName: string) =>
    request<{ name: string; path: string; warnings?: string[] }>("POST", `/api/projects/${encodeURIComponent(name)}/rename`, { name: newName }),
  projectSettings: (name: string) => request<ProjectSettingsResponse>("GET", `/api/projects/${encodeURIComponent(name)}/settings`),
  saveProjectSettings: (name: string, description: string, settings: SettingValues) =>
    request<{ warnings: string[] }>("PUT", `/api/projects/${encodeURIComponent(name)}/settings`, { description, settings }),

  // GPU-Aufträge
  gpu: () => request<GpuStateResponse>("GET", "/api/gpu"),
  gpuNewJob: (req: NewGpuJobRequest) => request<{ job: GpuJob }>("POST", "/api/gpu/jobs", req),
  // checksums: beim Freigeben aus dem Prüfen-Dialog die Prüfsummen der angezeigten Eingaben
  gpuJobAction: (id: string, action: "approve" | "reject" | "cancel" | "up" | "down", checksums?: Record<string, string>) =>
    request<{ ok: true; result: unknown }>("POST", `/api/gpu/jobs/${encodeURIComponent(id)}/${action}`, checksums ? { checksums } : {}),
  gpuRemoveJob: (id: string) => request<{ ok: true }>("DELETE", `/api/gpu/jobs/${encodeURIComponent(id)}`),
  gpuSessionAuto: (sessionId: string, enabled: boolean) => request<{ ok: true; approved: number }>("POST", "/api/gpu/session-auto", { sessionId, enabled }),
  gpuClearFinished: () => request<{ ok: true; removed: number }>("POST", "/api/gpu/clear-finished", {}),
  gpuJobInputs: (id: string) => request<GpuJobInputsResponse>("GET", `/api/gpu/jobs/${encodeURIComponent(id)}/inputs`),
  gpuPower: (action: "wake" | "shutdown" | "cancel") => request<{ ok: true }>("POST", `/api/gpu/power/${action}`, {}),
  gpuModels: () => request<{ models: ComfyModels | null; requested: boolean }>("GET", "/api/gpu/models"),
  gpuModelsRefresh: () => request<{ ok: true }>("POST", "/api/gpu/models/refresh", {}),
  gpuNewToken: (name: string) => request<{ id: string; token: string }>("POST", "/api/gpu/tokens", { name }),
  gpuRevokeToken: (id: string) => request<{ ok: true }>("POST", `/api/gpu/tokens/${encodeURIComponent(id)}/revoke`, {}),
  gpuDeleteToken: (id: string) => request<{ ok: true }>("DELETE", `/api/gpu/tokens/${encodeURIComponent(id)}`),

  // SSH-Schlüssel und Hosts
  sshKeys: () => request<SshKeysResponse>("GET", "/api/ssh/keys"),
  sshNewKey: (req: NewKeyRequest) => request<{ terminalId: string }>("POST", "/api/ssh/keys", req),
  sshTrashKey: (name: string) => request<{ ok: true; movedTo: string }>("DELETE", `/api/ssh/keys/${encodeURIComponent(name)}`),
  sshAgentAdd: (name: string, lifetimeMinutes?: number) =>
    request<{ ok: true; terminalId: string | null }>("POST", `/api/ssh/keys/${encodeURIComponent(name)}/agent`, lifetimeMinutes ? { lifetimeMinutes } : {}),
  sshAgentRemove: (name: string) => request<{ ok: true }>("DELETE", `/api/ssh/keys/${encodeURIComponent(name)}/agent`),
  sshAgentClear: () => request<{ ok: true }>("DELETE", "/api/ssh/agent"),
  sshAgentStart: () => request<{ ok: true }>("POST", "/api/ssh/agent/start", {}),
  sshHosts: () => request<SshHostsResponse>("GET", "/api/ssh/hosts"),
  sshSaveHosts: (hosts: SshHost[]) => request<SshHostsResponse>("PUT", "/api/ssh/hosts", { hosts }),
  sshTest: (id: string) => request<SshTestResult>("POST", `/api/ssh/hosts/${encodeURIComponent(id)}/test`, {}),
  sshTrust: (id: string, fingerprints: string[]) => request<{ ok: true; added: number }>("POST", `/api/ssh/hosts/${encodeURIComponent(id)}/trust`, { fingerprints }),
  sshCopyId: (id: string, key: string) => request<{ terminalId: string }>("POST", `/api/ssh/hosts/${encodeURIComponent(id)}/copy-id`, { key }),
  sshShell: (id: string) => request<{ terminalId: string }>("POST", `/api/ssh/hosts/${encodeURIComponent(id)}/shell`, {}),
};
