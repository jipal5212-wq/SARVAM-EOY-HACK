import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getDataDir } from "./data-dir";
import { getSupabaseAnonKey, getSupabaseServiceRoleKey, getSupabaseUrl, isSupabaseConfigured } from "./env";
import { getIstDateKey } from "./timer";
import type {
  ChatLang,
  CodeDraftRecord,
  FriendshipRecord,
  HintRecord,
  Language,
  MessageRecord,
  MessageRole,
  MessageSource,
  QuestRecord,
  SketchRecord,
  StoreData,
  UserRecord,
} from "./types";

const DATA_DIR = getDataDir();
const STORE_PATH = path.join(DATA_DIR, "store.json");

let writeQueue: Promise<unknown> = Promise.resolve();
let supabaseAdmin: SupabaseClient | null = null;

function emptyStore(): StoreData {
  return {
    users: [],
    quests: [],
    code_drafts: [],
    sketches: [],
    hints: [],
    messages: [],
    friendships: [],
    reports: [],
  };
}

function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  const serviceKey = getSupabaseServiceRoleKey();
  if (!serviceKey) {
    return null;
  }
  if (!supabaseAdmin) {
    supabaseAdmin = createClient(getSupabaseUrl(), serviceKey || getSupabaseAnonKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return supabaseAdmin;
}

function useSupabase(): boolean {
  return Boolean(getSupabaseAdmin());
}

async function readLocalStore(): Promise<StoreData> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      quests: Array.isArray(parsed.quests) ? parsed.quests : [],
      code_drafts: Array.isArray(parsed.code_drafts) ? parsed.code_drafts : [],
      sketches: Array.isArray(parsed.sketches) ? parsed.sketches : [],
      hints: Array.isArray(parsed.hints) ? parsed.hints : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      friendships: Array.isArray(parsed.friendships) ? parsed.friendships : [],
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    };
  } catch {
    return emptyStore();
  }
}

async function writeLocalStore(data: StoreData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempPath = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tempPath, STORE_PATH);
}

function mutateLocal<T>(fn: (store: StoreData) => T | Promise<T>): Promise<T> {
  const next = writeQueue.then(async () => {
    const store = await readLocalStore();
    const result = await fn(store);
    await writeLocalStore(store);
    return result;
  });
  writeQueue = next.catch(() => undefined);
  return next;
}

export async function getUserById(id: string): Promise<UserRecord | null> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("users").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as UserRecord | null) ?? null;
  }
  const store = await readLocalStore();
  return store.users.find((u) => u.id === id) ?? null;
}

export async function getUserByEmail(email: string): Promise<UserRecord | null> {
  const normalized = email.trim().toLowerCase();
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("users").select("*").eq("email", normalized).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as UserRecord | null) ?? null;
  }
  const store = await readLocalStore();
  return store.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
}

export async function getUserByHandle(handle: string): Promise<UserRecord | null> {
  const normalized = handle.trim().toLowerCase();
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("users").select("*").ilike("cf_handle", normalized).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as UserRecord | null) ?? null;
  }
  const store = await readLocalStore();
  return store.users.find((u) => u.cf_handle?.toLowerCase() === normalized) ?? null;
}

export async function upsertUser(input: Partial<UserRecord> & { id: string; email: string; display_name: string }): Promise<UserRecord> {
  const now = new Date().toISOString();
  const existing = await getUserById(input.id);
  const merged: UserRecord = {
    id: input.id,
    email: input.email.trim().toLowerCase(),
    display_name: input.display_name,
    avatar_url: input.avatar_url ?? existing?.avatar_url ?? null,
    cf_handle: input.cf_handle ?? existing?.cf_handle ?? null,
    cf_rating: input.cf_rating ?? existing?.cf_rating ?? 0,
    cf_rank: input.cf_rank ?? existing?.cf_rank ?? "unrated",
    cf_verified: input.cf_verified ?? existing?.cf_verified ?? false,
    verify_contest_id: input.verify_contest_id !== undefined ? input.verify_contest_id : existing?.verify_contest_id ?? null,
    verify_index: input.verify_index !== undefined ? input.verify_index : existing?.verify_index ?? null,
    verify_problem_name: input.verify_problem_name !== undefined ? input.verify_problem_name : existing?.verify_problem_name ?? null,
    verify_started_at: input.verify_started_at !== undefined ? input.verify_started_at : existing?.verify_started_at ?? null,
    verify_expires_at: input.verify_expires_at !== undefined ? input.verify_expires_at : existing?.verify_expires_at ?? null,
    streak_current: input.streak_current ?? existing?.streak_current ?? 0,
    streak_best: input.streak_best ?? existing?.streak_best ?? 0,
    last_solved_day: input.last_solved_day !== undefined ? input.last_solved_day : existing?.last_solved_day ?? null,
    total_solved: input.total_solved ?? existing?.total_solved ?? 0,
    serious_mode: input.serious_mode ?? existing?.serious_mode ?? false,
    chat_lang: input.chat_lang ?? existing?.chat_lang ?? "hinglish",
    blocked_user_ids: input.blocked_user_ids ?? existing?.blocked_user_ids ?? [],
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("users").upsert(merged).select("*").single();
    if (error) throw new Error(error.message);
    return data as UserRecord;
  }

  return mutateLocal((store) => {
    const idx = store.users.findIndex((u) => u.id === merged.id);
    if (idx >= 0) {
      store.users[idx] = merged;
    } else {
      store.users.push(merged);
    }
    return merged;
  });
}

export async function updateUser(id: string, patch: Partial<UserRecord>): Promise<UserRecord | null> {
  const existing = await getUserById(id);
  if (!existing) {
    return null;
  }
  const updated: UserRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    updated_at: new Date().toISOString(),
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("users").update(updated).eq("id", id).select("*").single();
    if (error) throw new Error(error.message);
    return data as UserRecord;
  }

  return mutateLocal((store) => {
    const idx = store.users.findIndex((u) => u.id === id);
    if (idx >= 0) {
      store.users[idx] = updated;
    }
    return updated;
  });
}

export async function listQuestsByUser(userId: string): Promise<QuestRecord[]> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("quests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data as QuestRecord[]) ?? [];
  }
  const store = await readLocalStore();
  return store.quests
    .filter((q) => q.user_id === userId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export async function getQuestById(questId: string): Promise<QuestRecord | null> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("quests").select("*").eq("id", questId).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as QuestRecord | null) ?? null;
  }
  const store = await readLocalStore();
  return store.quests.find((q) => q.id === questId) ?? null;
}

export async function getTodayQuest(userId: string, dayKey: string = getIstDateKey()): Promise<QuestRecord | null> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("quests")
      .select("*")
      .eq("user_id", userId)
      .eq("day_key", dayKey)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    return ((data as QuestRecord[]) ?? [])[0] ?? null;
  }
  const store = await readLocalStore();
  const matches = store.quests
    .filter((q) => q.user_id === userId && q.day_key === dayKey)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return matches[0] ?? null;
}

export async function createQuest(
  input: Omit<QuestRecord, "id" | "created_at" | "updated_at">
): Promise<QuestRecord> {
  const now = new Date().toISOString();
  const record: QuestRecord = {
    ...input,
    id: crypto.randomUUID(),
    created_at: now,
    updated_at: now,
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("quests").insert(record).select("*").single();
    if (error) throw new Error(error.message);
    return data as QuestRecord;
  }

  return mutateLocal((store) => {
    store.quests.push(record);
    return record;
  });
}

export async function updateQuest(questId: string, patch: Partial<QuestRecord>): Promise<QuestRecord | null> {
  const existing = await getQuestById(questId);
  if (!existing) {
    return null;
  }
  const updated: QuestRecord = {
    ...existing,
    ...patch,
    id: existing.id,
    updated_at: new Date().toISOString(),
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("quests").update(updated).eq("id", questId).select("*").single();
    if (error) throw new Error(error.message);
    return data as QuestRecord;
  }

  return mutateLocal((store) => {
    const idx = store.quests.findIndex((q) => q.id === questId);
    if (idx >= 0) {
      store.quests[idx] = updated;
    }
    return updated;
  });
}

export async function getExcludedProblemKeys(userId: string): Promise<string[]> {
  const quests = await listQuestsByUser(userId);
  return quests.map((q) => q.problem_key);
}

export async function hasUserUnlockedRoom(userId: string, problemKey: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("quests")
      .select("id")
      .eq("user_id", userId)
      .eq("problem_key", problemKey)
      .in("status", ["solved", "abandoned"])
      .limit(1);
    if (error) throw new Error(error.message);
    return Boolean(data && data.length > 0);
  }
  const store = await readLocalStore();
  return store.quests.some(
    (q) =>
      q.user_id === userId &&
      q.problem_key === problemKey &&
      (q.status === "solved" || q.status === "abandoned")
  );
}

export async function getCodeDraft(questId: string, language: Language): Promise<CodeDraftRecord | null> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("code_drafts")
      .select("*")
      .eq("quest_id", questId)
      .eq("language", language)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as CodeDraftRecord | null) ?? null;
  }
  const store = await readLocalStore();
  return store.code_drafts.find((d) => d.quest_id === questId && d.language === language) ?? null;
}

export async function listCodeDrafts(questId: string): Promise<CodeDraftRecord[]> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("code_drafts").select("*").eq("quest_id", questId);
    if (error) throw new Error(error.message);
    return (data as CodeDraftRecord[]) ?? [];
  }
  const store = await readLocalStore();
  return store.code_drafts.filter((d) => d.quest_id === questId);
}

export async function upsertCodeDraft(input: {
  quest_id: string;
  user_id: string;
  language: Language;
  code: string;
}): Promise<CodeDraftRecord> {
  const existing = await getCodeDraft(input.quest_id, input.language);
  const record: CodeDraftRecord = {
    id: existing?.id ?? crypto.randomUUID(),
    quest_id: input.quest_id,
    user_id: input.user_id,
    language: input.language,
    code: input.code,
    updated_at: new Date().toISOString(),
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("code_drafts")
      .upsert(record, { onConflict: "quest_id,language" })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as CodeDraftRecord;
  }

  return mutateLocal((store) => {
    const idx = store.code_drafts.findIndex(
      (d) => d.quest_id === input.quest_id && d.language === input.language
    );
    if (idx >= 0) {
      store.code_drafts[idx] = record;
    } else {
      store.code_drafts.push(record);
    }
    return record;
  });
}

export async function getSketch(questId: string): Promise<SketchRecord | null> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("sketches")
      .select("*")
      .eq("quest_id", questId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as SketchRecord | null) ?? null;
  }
  const store = await readLocalStore();
  return store.sketches.find((s) => s.quest_id === questId) ?? null;
}

export async function upsertSketch(input: {
  quest_id: string;
  user_id: string;
  scene_json: Record<string, unknown>;
}): Promise<SketchRecord> {
  const existing = await getSketch(input.quest_id);
  const record: SketchRecord = {
    id: existing?.id ?? crypto.randomUUID(),
    quest_id: input.quest_id,
    user_id: input.user_id,
    scene_json: input.scene_json,
    updated_at: new Date().toISOString(),
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("sketches")
      .upsert(record, { onConflict: "quest_id" })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as SketchRecord;
  }

  return mutateLocal((store) => {
    const idx = store.sketches.findIndex((s) => s.quest_id === input.quest_id);
    if (idx >= 0) {
      store.sketches[idx] = record;
    } else {
      store.sketches.push(record);
    }
    return record;
  });
}

export async function listHints(questId: string): Promise<HintRecord[]> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("hints")
      .select("*")
      .eq("quest_id", questId)
      .order("level", { ascending: true });
    if (error) throw new Error(error.message);
    return (data as HintRecord[]) ?? [];
  }
  const store = await readLocalStore();
  return store.hints
    .filter((h) => h.quest_id === questId)
    .sort((a, b) => a.level - b.level);
}

export async function saveHint(input: {
  quest_id: string;
  user_id: string;
  level: 1 | 2 | 3;
  content: string;
}): Promise<HintRecord> {
  const record: HintRecord = {
    id: crypto.randomUUID(),
    quest_id: input.quest_id,
    user_id: input.user_id,
    level: input.level,
    content: input.content,
    created_at: new Date().toISOString(),
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("hints")
      .upsert(record, { onConflict: "quest_id,level" })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as HintRecord;
  }

  return mutateLocal((store) => {
    const idx = store.hints.findIndex(
      (h) => h.quest_id === input.quest_id && h.level === input.level
    );
    if (idx >= 0) {
      store.hints[idx] = record;
    } else {
      store.hints.push(record);
    }
    return record;
  });
}

export async function listQuestMessages(questId: string): Promise<MessageRecord[]> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("messages")
      .select("*")
      .eq("quest_id", questId)
      .in("role", ["user", "assistant"])
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data as MessageRecord[]) ?? [];
  }
  const store = await readLocalStore();
  return store.messages
    .filter((m) => m.quest_id === questId && (m.role === "user" || m.role === "assistant"))
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

export async function listRoomMessages(
  problemKey: string,
  blockedUserIds: string[] = []
): Promise<MessageRecord[]> {
  const blocked = new Set(blockedUserIds);
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("messages")
      .select("*")
      .eq("problem_key", problemKey)
      .eq("role", "room")
      .eq("hidden", false)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return ((data as MessageRecord[]) ?? []).filter((m) => !blocked.has(m.user_id));
  }
  const store = await readLocalStore();
  return store.messages
    .filter(
      (m) =>
        m.problem_key === problemKey &&
        m.role === "room" &&
        !m.hidden &&
        !blocked.has(m.user_id)
    )
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

export async function createMessage(input: {
  quest_id?: string | null;
  problem_key?: string | null;
  user_id: string;
  author_handle?: string | null;
  role: MessageRole;
  lang: ChatLang;
  content: string;
  source?: MessageSource;
}): Promise<MessageRecord> {
  const record: MessageRecord = {
    id: crypto.randomUUID(),
    quest_id: input.quest_id ?? null,
    problem_key: input.problem_key ?? null,
    user_id: input.user_id,
    author_handle: input.author_handle ?? null,
    role: input.role,
    lang: input.lang,
    content: input.content,
    source: input.source ?? "text",
    reports_count: 0,
    hidden: false,
    created_at: new Date().toISOString(),
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("messages").insert(record).select("*").single();
    if (error) throw new Error(error.message);
    return data as MessageRecord;
  }

  return mutateLocal((store) => {
    store.messages.push(record);
    return record;
  });
}

export async function getMessageById(id: string): Promise<MessageRecord | null> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb.from("messages").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    return (data as MessageRecord | null) ?? null;
  }
  const store = await readLocalStore();
  return store.messages.find((m) => m.id === id) ?? null;
}

export async function reportMessage(
  messageId: string,
  reporterUserId: string,
  reason: string
): Promise<MessageRecord | null> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const existing = await getMessageById(messageId);
    if (!existing) return null;
    const reportsCount = existing.reports_count + 1;
    const { data, error } = await sb
      .from("messages")
      .update({ reports_count: reportsCount, hidden: reportsCount >= 3 })
      .eq("id", messageId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as MessageRecord;
  }

  return mutateLocal((store) => {
    const msg = store.messages.find((m) => m.id === messageId);
    if (!msg) return null;
    const alreadyReported = store.reports.some(
      (r) => r.message_id === messageId && r.reporter_user_id === reporterUserId
    );
    if (!alreadyReported) {
      store.reports.push({
        id: crypto.randomUUID(),
        message_id: messageId,
        reporter_user_id: reporterUserId,
        reason: reason.slice(0, 300),
        created_at: new Date().toISOString(),
      });
      msg.reports_count += 1;
      if (msg.reports_count >= 3) {
        msg.hidden = true;
      }
    }
    return msg;
  });
}

export async function blockUser(userId: string, targetUserId: string): Promise<UserRecord | null> {
  const user = await getUserById(userId);
  if (!user) return null;
  const set = new Set(user.blocked_user_ids);
  set.add(targetUserId);
  return updateUser(userId, { blocked_user_ids: Array.from(set) });
}

export async function listFriendships(userId: string): Promise<FriendshipRecord[]> {
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("friendships")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data as FriendshipRecord[]) ?? [];
  }
  const store = await readLocalStore();
  return store.friendships
    .filter((f) => f.user_id === userId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export async function upsertFriendship(input: {
  user_id: string;
  friend_user_id?: string | null;
  friend_handle: string;
  friend_rating: number;
  friend_streak: number;
  friend_solved: number;
  status?: "active" | "blocked";
}): Promise<FriendshipRecord> {
  const record: FriendshipRecord = {
    id: crypto.randomUUID(),
    user_id: input.user_id,
    friend_user_id: input.friend_user_id ?? null,
    friend_handle: input.friend_handle,
    friend_rating: input.friend_rating,
    friend_streak: input.friend_streak,
    friend_solved: input.friend_solved,
    status: input.status ?? "active",
    created_at: new Date().toISOString(),
  };

  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { data, error } = await sb
      .from("friendships")
      .upsert(record, { onConflict: "user_id,friend_handle" })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as FriendshipRecord;
  }

  return mutateLocal((store) => {
    const idx = store.friendships.findIndex(
      (f) =>
        f.user_id === input.user_id &&
        f.friend_handle.toLowerCase() === input.friend_handle.toLowerCase()
    );
    if (idx >= 0) {
      store.friendships[idx] = { ...store.friendships[idx], ...record, id: store.friendships[idx].id };
      return store.friendships[idx];
    }
    store.friendships.push(record);
    return record;
  });
}

export async function removeFriendship(userId: string, friendHandle: string): Promise<boolean> {
  const normalized = friendHandle.trim().toLowerCase();
  const sb = getSupabaseAdmin();
  if (sb && useSupabase()) {
    const { error } = await sb
      .from("friendships")
      .delete()
      .eq("user_id", userId)
      .ilike("friend_handle", normalized);
    if (error) throw new Error(error.message);
    return true;
  }

  return mutateLocal((store) => {
    const before = store.friendships.length;
    store.friendships = store.friendships.filter(
      (f) => !(f.user_id === userId && f.friend_handle.toLowerCase() === normalized)
    );
    return store.friendships.length < before;
  });
}
