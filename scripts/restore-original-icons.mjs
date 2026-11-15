import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
for (const size of [16, 32, 48, 128]) {
  const bytes = execFileSync("git", ["cat-file", "blob", `HEAD:apps/extension/public/icons/icon-${size}.png`], { encoding: "buffer" });
  writeFileSync(`apps/extension/public/icons/icon-original-${size}.png`, bytes);
}
for (const size of [16, 32, 48, 128]) {
  const bytes = readFileSync(`apps/extension/public/icons/icon-original-${size}.png`);
  console.log(size, bytes.length, [...bytes.subarray(0, 8)].map((n) => n.toString(16).padStart(2, "0")).join(" "));
}
