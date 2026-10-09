export interface ProcessResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export async function runProcess(command: string[], cwd?: string): Promise<ProcessResult> {
  return await new Promise((resolve) => {
    try {
      const child = spawn(command[0]!, command.slice(1), { cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
      child.on("error", (error) => resolve({ exitCode: -1, stdout, stderr: error.message }));
      child.on("close", (exitCode) => resolve({ exitCode: exitCode ?? -1, stdout, stderr }));
    } catch (error) {
      resolve({ exitCode: -1, stdout: "", stderr: error instanceof Error ? error.message : String(error) });
    }
  });
}

export async function toolVersion(command: string, args: string[] = ["--version"]): Promise<string | null> {
  const result = await runProcess([command, ...args]);
  if (result.exitCode !== 0) return null;
  return (result.stdout || result.stderr).split(/\r?\n/).find(Boolean)?.trim() ?? null;
}
import { spawn } from "node:child_process";
