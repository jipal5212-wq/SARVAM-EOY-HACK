export type Language = "cpp" | "python" | "java";

export type ChatLang = "hinglish" | "hindi" | "english";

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
