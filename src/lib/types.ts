export type Language = "cpp" | "python" | "java";

export type ChatLang = "hinglish" | "hindi" | "english";

export type QuestStage = "focus" | "hints" | "voice";

export type QuestStatus = "active" | "solved" | "abandoned";

export type Verdict = "AC" | "WA" | "TLE" | "MLE" | "RE" | "CE" | "NONE";

export type MessageRole = "user" | "assistant" | "room";

export type MessageSource = "text" | "voice";

export type FriendshipStatus = "active" | "blocked";

export type MemeCategory =
  | "timer_start"
  | "hint_unlocked"
  | "voice_unlocked"
  | "accepted"
  | "wrong_answer"
  | "streak_lost"
  | "early_bonus"
  | "abandoned";

export interface MemeCard {
  id: string;
  caption: string;
  subtext: string;
  emoji: string;
  accent: string;
  badge: string;
  category: MemeCategory;
}

export interface UserRecord {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  cf_handle: string | null;
  cf_rating: number;
  cf_rank: string;
  cf_verified: boolean;
  verify_contest_id: number | null;
  verify_index: string | null;
  verify_problem_name: string | null;
  verify_started_at: string | null;
  verify_expires_at: string | null;
  streak_current: number;
  streak_best: number;
  last_solved_day: string | null;
  total_solved: number;
  serious_mode: boolean;
  chat_lang: ChatLang;
  blocked_user_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface QuestRecord {
  id: string;
  user_id: string;
  day_key: string;
  contest_id: number;
  problem_index: string;
  problem_key: string;
  problem_name: string;
  problem_rating: number;
  tags: string[];
  problem_url: string;
  pasted_statement: string;
  sample_input: string;
  sample_output: string;
  started_at: string;
  ended_at: string | null;
  status: QuestStatus;
  last_verdict: Verdict;
  submission_id: number | null;
  solve_minutes: number | null;
  bonus_badge: boolean;
  hints_used: number;
  created_at: string;
  updated_at: string;
}

export interface QuestView extends Omit<QuestRecord, "tags"> {
  tags: string[];
  tags_visible: boolean;
  elapsed_seconds: number;
  elapsed_minutes: number;
  stage: QuestStage;
  hints_unlocked: boolean;
  voice_unlocked: boolean;
  room_unlocked: boolean;
  seconds_to_hints: number;
  seconds_to_voice: number;
}

export interface CodeDraftRecord {
  id: string;
  quest_id: string;
  user_id: string;
  language: Language;
  code: string;
  updated_at: string;
}

export interface SketchRecord {
  id: string;
  quest_id: string;
  user_id: string;
  scene_json: Record<string, unknown>;
  updated_at: string;
}

export interface HintRecord {
  id: string;
  quest_id: string;
  user_id: string;
  level: 1 | 2 | 3;
  content: string;
  created_at: string;
}

export interface MessageRecord {
  id: string;
  quest_id: string | null;
  problem_key: string | null;
  user_id: string;
  author_handle: string | null;
  role: MessageRole;
  lang: ChatLang;
  content: string;
  source: MessageSource;
  reports_count: number;
  hidden: boolean;
  created_at: string;
}

export interface FriendshipRecord {
  id: string;
  user_id: string;
  friend_user_id: string | null;
  friend_handle: string;
  friend_rating: number;
  friend_streak: number;
  friend_solved: number;
  status: FriendshipStatus;
  created_at: string;
}

export interface MessageReportRecord {
  id: string;
  message_id: string;
  reporter_user_id: string;
  reason: string;
  created_at: string;
}

export interface RatingPoint {
  date: string;
  rating: number;
  contestName?: string;
}

export interface TopicStat {
  tag: string;
  attempts: number;
  solved: number;
  avgMinutes: number | null;
  avgHints: number;
  weaknessScore: number;
}

export interface HeatmapDay {
  day: string;
  count: number;
  solved: boolean;
}

export interface WeeklyReportCard {
  weekStart: string;
  weekEnd: string;
  questsSolved: number;
  questsAttempted: number;
  streakCurrent: number;
  bonusBadges: number;
  avgSolveMinutes: number | null;
  totalHints: number;
  topTag: string | null;
  verdict: string;
}

export interface DashboardStats {
  user: UserRecord;
  todayQuest: QuestView | null;
  solvedCount: number;
  attemptedCount: number;
  avgSolveMinutes: number | null;
  totalHintsUsed: number;
  bonusBadges: number;
  ratingGraph: RatingPoint[];
  weakTopics: TopicStat[];
  recentQuests: QuestRecord[];
  heatmap: HeatmapDay[];
  weeklyReport: WeeklyReportCard;
}

export interface LeaderboardEntry {
  rank: number;
  handle: string;
  rating: number;
  streak: number;
  solved: number;
  isSelf: boolean;
}

export interface CfUserInfo {
  handle: string;
  rating: number;
  maxRating: number;
  rank: string;
  titlePhoto?: string;
}

export interface CfSubmission {
  id: number;
  creationTimeSeconds: number;
  problem: {
    contestId?: number;
    index: string;
    name: string;
    rating?: number;
    tags: string[];
  };
  verdict?: string;
}

export interface CfProblem {
  contestId: number;
  index: string;
  name: string;
  rating?: number;
  tags: string[];
  key: string;
  url: string;
}

export interface Judge0Result {
  stdout: string;
  stderr: string;
  compileOutput: string;
  statusId: number;
  statusDescription: string;
  time: string | null;
  memory: number | null;
  ok: boolean;
}

export interface StoreData {
  users: UserRecord[];
  quests: QuestRecord[];
  code_drafts: CodeDraftRecord[];
  sketches: SketchRecord[];
  hints: HintRecord[];
  messages: MessageRecord[];
  friendships: FriendshipRecord[];
  reports: MessageReportRecord[];
}
