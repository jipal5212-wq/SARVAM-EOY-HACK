import os from "os";
import path from "path";

export function getDataDir(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), "fcp-data");
  }
  return path.join(process.cwd(), ".cp-era-data");
}
