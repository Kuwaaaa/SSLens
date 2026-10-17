import {
  ACTIVE_FEATURE_STATUSES, RoadmapError, findFeature, readRoadmap, readRoadmapMarkdown,
  roadmapStore, type RoadmapFeature,
} from "./roadmap-data.ts";

type JsonRpcRequest = {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
};

type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
};

const decoder = new TextDecoder();
const encoder = new TextEncoder();
let buffer: Uint8Array = new Uint8Array(0);
let responseFraming: "content-length" | "ndjson" = "ndjson";

function appendBytes(left: Uint8Array, right: Uint8Array): Uint8Array {
  const out = new Uint8Array(left.byteLength + right.byteLength);
  out.set(left);
  out.set(right, left.byteLength);
  return out;
}

function indexOfHeaderEnd(bytes: Uint8Array): number {
  for (let index = 0; index <= bytes.byteLength - 4; index += 1) {
    if (
      bytes[index] === 13
      && bytes[index + 1] === 10
      && bytes[index + 2] === 13
      && bytes[index + 3] === 10
    ) {
      return index;
    }
  }
  return -1;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input);
}

function text(input: unknown, field: string): string {
  if (typeof input !== "string" || !input.trim()) throw new Error(`${field} required`);
  return input.trim();
}

function optionalText(input: unknown): string | undefined {
  return typeof input === "string" && input.trim() ? input.trim() : undefined;
}

function jsonText(value: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function plainText(value: string): ToolResult {
  return { content: [{ type: "text", text: value }] };
}

function writeMessage(message: unknown): void {
  const body = JSON.stringify(message);
  if (responseFraming === "ndjson") {
    process.stdout.write(`${body}\n`);
    return;
  }

  const bytes = encoder.encode(body);
  process.stdout.write(`Content-Length: ${bytes.byteLength}\r\n\r\n${body}`);
}

function respond(id: JsonRpcRequest["id"], result: unknown): void {
  if (id === undefined) return;
  writeMessage({ jsonrpc: "2.0", id, result });
}

function fail(id: JsonRpcRequest["id"], error: unknown): void {
  if (id === undefined) return;
  writeMessage({
    jsonrpc: "2.0",
    id,
    error: {
      code: -32603,
      message: error instanceof Error ? error.message : "internal error",
    },
  });
}

function summarizeFeature(feature: RoadmapFeature): Record<string, unknown> {
  return {
    id: feature.id,
    title: feature.title,
    status: feature.status,
    phase: feature.phase,
    progress: feature.progress,
    currentStage: feature.currentStage,
    resumePoint: feature.resumePoint,
    nextActions: feature.nextActions,
    lastWorkedAt: feature.lastWorkedAt,
    updatedAt: feature.updatedAt,
  };
}

function agentBrief(feature: RoadmapFeature): string {
  return `# ${feature.title}

Feature ID: ${feature.id}
Status: ${feature.status}
Phase: ${feature.phase ?? "Unphased"}
Progress: ${feature.progress ?? 0}
Current stage: ${feature.currentStage ?? "Not started"}
Last worked: ${feature.lastWorkedAt ?? "Unknown"}

## Resume Point

${feature.resumePoint ?? "None recorded."}

## Next Actions

${(feature.nextActions ?? ["None listed."]).map((item) => `- ${item}`).join("\n")}

## Scope

${(feature.scope ?? ["None listed."]).map((item) => `- ${item}`).join("\n")}

## Out Of Scope

${(feature.outOfScope ?? ["None listed."]).map((item) => `- ${item}`).join("\n")}
`;
}

function listFeatures(params: unknown): ToolResult {
  const status = isRecord(params) ? optionalText(params.status) : undefined;
  const includeArchived = isRecord(params) ? params.includeArchived === true : false;
  return jsonText({ updatedAt: readRoadmap().updatedAt, activeStatuses: ACTIVE_FEATURE_STATUSES,
    features: roadmapStore.list({ status, includeArchived }).map(summarizeFeature) });
}
function getFeature(params: unknown): ToolResult {
  if (!isRecord(params)) throw new RoadmapError("params object required");
  return jsonText(roadmapStore.get(text(params.featureId, "featureId")));
}
function appendUpdate(params: unknown): ToolResult {
  if (!isRecord(params)) throw new RoadmapError("params object required");
  const { featureId, ...update } = params;
  return jsonText(roadmapStore.appendUpdate(text(featureId, "featureId"), update));
}
function setStageStatus(params: unknown): ToolResult {
  if (!isRecord(params)) throw new RoadmapError("params object required");
  const { featureId, stageId, ...stage } = params;
  return jsonText(roadmapStore.setStage(text(featureId, "featureId"), text(stageId, "stageId"), stage));
}
function updateFeature(params: unknown): ToolResult {
  if (!isRecord(params)) throw new RoadmapError("params object required");
  return jsonText(roadmapStore.patch(text(params.featureId, "featureId"), params.patch));
}
const idSchema = { type: "object", properties: { featureId: { type: "string" } }, required: ["featureId"], additionalProperties: false };
const tools = [
  { name: "list_features", description: 'List roadmap features. "active" includes now and ongoing; archived features are excluded by default.',
    inputSchema: { type: "object", properties: { status: { type: "string" }, includeArchived: { type: "boolean" } }, additionalProperties: false } },
  { name: "get_feature", description: "Read one complete roadmap feature by id.", inputSchema: idSchema },
  { name: "create_feature", description: "Register a feature folder, note template, index entry, and agent projection.",
    inputSchema: { type: "object", properties: {
      id: { type: "string" }, title: { type: "string" }, status: { type: "string" }, summary: { type: "string" },
      phase: { type: "string" }, why: { type: "string" }, currentStage: { type: "string" }, progress: { type: "number" },
      nextActions: { type: "array", items: { type: "string" } }, scope: { type: "array", items: { type: "string" } },
      outOfScope: { type: "array", items: { type: "string" } }, resumePoint: { type: "string" },
      order: { type: "number" }, links: { type: "array", items: { type: "object" } }, stages: { type: "array", items: { type: "object" } },
    }, required: ["id", "title", "status", "summary"], additionalProperties: false } },
  { name: "append_update", description: "Append a dated update and rebuild projections.",
    inputSchema: { type: "object", properties: { featureId: { type: "string" }, kind: { type: "string" }, text: { type: "string" }, date: { type: "string" } }, required: ["featureId", "text"], additionalProperties: false } },
  { name: "set_stage_status", description: "Set or create a stage. A new now stage queues other current stages without declaring them complete.",
    inputSchema: { type: "object", properties: { featureId: { type: "string" }, stageId: { type: "string" }, title: { type: "string" }, status: { type: "string" }, updatedAt: { type: "string" } }, required: ["featureId", "stageId", "status"], additionalProperties: false } },
  { name: "update_feature", description: "Patch feature planning fields through the shared domain boundary. IDs, paths, updates, and updatedAt are not patchable.",
    inputSchema: { type: "object", properties: { featureId: { type: "string" }, patch: { type: "object" } }, required: ["featureId", "patch"], additionalProperties: false } },
  { name: "archive_feature", description: "Reversibly remove a feature from default lists, preserving its folder.", inputSchema: idSchema },
  { name: "restore_feature", description: "Restore an archived feature.", inputSchema: idSchema },
  { name: "export_agent_markdown", description: "Rebuild the overview index and agent Markdown from canonical feature folders.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false } },
];
function callTool(name: string, args: unknown): ToolResult {
  if (name === "list_features") return listFeatures(args);
  if (name === "get_feature") return getFeature(args);
  if (name === "append_update") return appendUpdate(args);
  if (name === "set_stage_status") return setStageStatus(args);
  if (name === "update_feature") return updateFeature(args);
  if (name === "create_feature") return jsonText(roadmapStore.create(args));
  if (name === "archive_feature" || name === "restore_feature") {
    if (!isRecord(args)) throw new RoadmapError("params object required");
    const id = text(args.featureId, "featureId");
    return jsonText(name === "archive_feature" ? roadmapStore.archive(id) : roadmapStore.restore(id));
  }
  if (name === "export_agent_markdown") { roadmapStore.reindex(); return plainText("Rebuilt docs/roadmap.json and docs/roadmap.md"); }
  throw new RoadmapError(`unknown tool: ${name}`);
}

function resourcesList() {
  const roadmap = readRoadmap();
  return {
    resources: [
      {
        uri: "roadmap://roadmap",
        name: "Roadmap JSON",
        mimeType: "application/json",
      },
      {
        uri: "roadmap://roadmap/agent",
        name: "Agent Roadmap Markdown",
        mimeType: "text/markdown",
      },
      ...roadmap.features.map((feature) => ({
        uri: `roadmap://features/${feature.id}`,
        name: feature.title,
        mimeType: "application/json",
      })),
      ...roadmap.features.map((feature) => ({
        uri: `roadmap://features/${feature.id}/agent-brief`,
        name: `${feature.title} Agent Brief`,
        mimeType: "text/markdown",
      })),
    ],
  };
}

function resourceRead(uri: string) {
  const roadmap = readRoadmap();
  if (uri === "roadmap://roadmap") {
    return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(roadmap, null, 2) }] };
  }
  if (uri === "roadmap://roadmap/agent") {
    return { contents: [{ uri, mimeType: "text/markdown", text: readRoadmapMarkdown() }] };
  }

  const featureMatch = uri.match(/^roadmap:\/\/features\/([^/]+)(\/agent-brief)?$/);
  if (!featureMatch) throw new Error(`unknown resource: ${uri}`);
  const feature = findFeature(roadmap, featureMatch[1]);
  if (featureMatch[2]) {
    return { contents: [{ uri, mimeType: "text/markdown", text: agentBrief(feature) }] };
  }
  return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(feature, null, 2) }] };
}

async function handleRequest(request: JsonRpcRequest): Promise<void> {
  try {
    if (request.method === "initialize") {
      respond(request.id, {
        protocolVersion: "2024-11-05",
        capabilities: { resources: {}, tools: {} },
        serverInfo: { name: "lumen-roadmap", version: "0.1.0" },
      });
      return;
    }
    if (request.method === "notifications/initialized") return;
    if (request.method === "tools/list") {
      respond(request.id, { tools });
      return;
    }
    if (request.method === "tools/call") {
      if (!isRecord(request.params)) throw new Error("params object required");
      try {
        respond(request.id, callTool(text(request.params.name, "name"), request.params.arguments ?? {}));
      } catch (error) {
        respond(request.id, { ...plainText(error instanceof Error ? error.message : "Tool failed"), isError: true });
      }
      return;
    }
    if (request.method === "resources/list") {
      respond(request.id, resourcesList());
      return;
    }
    if (request.method === "resources/read") {
      if (!isRecord(request.params)) throw new Error("params object required");
      respond(request.id, resourceRead(text(request.params.uri, "uri")));
      return;
    }
    respond(request.id, {});
  } catch (err) {
    fail(request.id, err);
  }
}

function parseContentLengthMessages(messages: JsonRpcRequest[]): boolean {
  const headerEnd = indexOfHeaderEnd(buffer);
  if (headerEnd === -1) return false;

  const header = decoder.decode(buffer.slice(0, headerEnd));
  const match = header.match(/Content-Length:\s*(\d+)/i);
  if (!match) throw new Error("missing Content-Length header");

  const length = Number(match[1]);
  const bodyStart = headerEnd + 4;
  if (buffer.byteLength < bodyStart + length) return false;

  const body = decoder.decode(buffer.slice(bodyStart, bodyStart + length));
  buffer = buffer.slice(bodyStart + length);
  responseFraming = "content-length";
  messages.push(JSON.parse(body) as JsonRpcRequest);
  return true;
}

function parseNdjsonMessage(messages: JsonRpcRequest[]): boolean {
  const lineEnd = buffer.indexOf(10);
  if (lineEnd === -1) return false;

  const lineBytes = buffer.slice(0, lineEnd);
  buffer = buffer.slice(lineEnd + 1);
  const line = decoder.decode(lineBytes).trim();
  if (!line) return true;

  responseFraming = "ndjson";
  messages.push(JSON.parse(line) as JsonRpcRequest);
  return true;
}

function readMessages(): JsonRpcRequest[] {
  const messages: JsonRpcRequest[] = [];
  while (true) {
    if (buffer.length === 0) return messages;

    const prefix = decoder.decode(buffer.slice(0, Math.min(buffer.byteLength, 15)));
    const parsed = prefix.toLowerCase().startsWith("content-length:")
      ? parseContentLengthMessages(messages)
      : parseNdjsonMessage(messages);

    if (!parsed) return messages;
  }
}

const reader = Bun.stdin.stream().getReader();
while (true) {
  const chunk = await reader.read();
  if (chunk.done) break;
  buffer = appendBytes(buffer, chunk.value);
  for (const message of readMessages()) {
    await handleRequest(message);
  }
}
