const requiredTemplateFiles = [
  "README.md",
  "templates/AGENTS.md",
  "templates/docs/project-status.md",
  "templates/docs/USER_CONTEXT.md",
  "templates/docs/roadmap.md",
  "templates/docs/roadmap/features/example-feature/feature.json",
  "templates/docs/roadmap/features/example-feature/note.md",
  "examples/minimal-project/AGENTS.md",
  "examples/minimal-project/docs/project-status.md",
  "examples/minimal-project/docs/USER_CONTEXT.md",
  "examples/minimal-project/docs/roadmap.md",
  "examples/minimal-project/docs/roadmap/features/example-feature/feature.json",
  "examples/minimal-project/docs/roadmap/features/example-feature/note.md"
] as const;

const root = new URL("..", import.meta.url);
const failures: string[] = [];

for (const relativePath of requiredTemplateFiles) {
  const file = new URL(relativePath, root);
  if (!(await Bun.file(file).exists())) {
    failures.push(`missing required file: ${relativePath}`);
  }
}

const jsonFiles = [
  "templates/docs/roadmap/features/example-feature/feature.json",
  "examples/minimal-project/docs/roadmap/features/example-feature/feature.json"
] as const;

for (const relativePath of jsonFiles) {
  const file = new URL(relativePath, root);
  try {
    const value: unknown = await Bun.file(file).json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      failures.push(`feature JSON must contain an object: ${relativePath}`);
      continue;
    }
    const record = value as Record<string, unknown>;
    for (const field of ["id", "title", "status", "summary", "scope", "outOfScope", "stages"]) {
      if (!(field in record)) failures.push(`feature JSON is missing ${field}: ${relativePath}`);
    }
  } catch (error) {
    failures.push(`invalid JSON in ${relativePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const portableTemplate = await Bun.file(new URL("templates/AGENTS.md", root)).text();
for (const forbidden of ["lumen", "Lens", "Companion", "Atlas"]) {
  if (portableTemplate.includes(forbidden)) {
    failures.push(`portable AGENTS template contains project-specific term: ${forbidden}`);
  }
}

const placeholderFiles = [
  "templates/AGENTS.md",
  "templates/docs/project-status.md",
  "templates/docs/USER_CONTEXT.md",
  "templates/docs/roadmap.md",
  "templates/docs/roadmap/features/example-feature/feature.json"
] as const;

for (const relativePath of placeholderFiles) {
  const text = await Bun.file(new URL(relativePath, root)).text();
  if (!text.includes("{{")) failures.push(`template has no placeholders: ${relativePath}`);
}

if (failures.length > 0) {
  console.error("Template validation failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(`Template validation passed: ${requiredTemplateFiles.length} required files checked.`);
