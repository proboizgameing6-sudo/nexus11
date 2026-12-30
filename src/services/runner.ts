// Java execution through a remote Judge0-compatible sandbox. Nothing is ever executed on this server.
import { env, need } from "@/lib/server/env";
import { upstream } from "@/lib/server/api";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const un64 = (s: string | null) => (s ? Buffer.from(s, "base64").toString("utf8") : "");

export async function runJava(source: string, stdin: string) {
  const [base] = need("JAVA_RUNNER_API_URL");
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (env("JAVA_RUNNER_API_KEY")) headers[env("JAVA_RUNNER_AUTH_HEADER") || "X-Auth-Token"] = env("JAVA_RUNNER_API_KEY");
  if (env("JAVA_RUNNER_API_HOST")) headers["X-RapidAPI-Host"] = env("JAVA_RUNNER_API_HOST");
  const root = base.replace(/\/+$/, "");
  const created = await (await upstream(await fetch(`${root}/submissions?base64_encoded=true&wait=false`, {
    method: "POST", headers,
    body: JSON.stringify({
      language_id: Number(env("JAVA_RUNNER_LANGUAGE_ID") || 62),
      source_code: b64(source), stdin: b64(stdin),
      cpu_time_limit: 5, wall_time_limit: 10, memory_limit: 256000, enable_network: false,
    }),
  }), "Java runner")).json();

  for (let i = 0; i < 25; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const j = await (await upstream(await fetch(
      `${root}/submissions/${encodeURIComponent(created.token)}?base64_encoded=true&fields=status,stdout,stderr,compile_output,message,time,memory`,
      { headers }), "Java runner")).json();
    if (j.status?.id > 2) {
      return {
        status: j.status.description as string, stdout: un64(j.stdout), stderr: un64(j.stderr),
        compile: un64(j.compile_output), message: un64(j.message), time: j.time, memory: j.memory,
      };
    }
  }
  return { status: "Timed out waiting for the runner", stdout: "", stderr: "", compile: "", message: "", time: null, memory: null };
}
