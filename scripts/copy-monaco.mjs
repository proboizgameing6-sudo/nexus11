// Serve Monaco from this app (no third-party CDN).
import { cpSync, existsSync, rmSync } from "node:fs";
const from = "node_modules/monaco-editor/min/vs", to = "public/monaco/vs";
if (existsSync(from)) { rmSync(to, { recursive: true, force: true }); cpSync(from, to, { recursive: true }); }
