import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const environments = [
  { name: "Frontend", folder: projectRoot },
  { name: "Backend", folder: path.join(projectRoot, "server") },
];

const packages = new Map();
let lockEntries = 0;

for (const environment of environments) {
  const lockPath = path.join(environment.folder, "package-lock.json");
  const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));

  for (const [location, metadata] of Object.entries(lock.packages ?? {})) {
    if (!location.includes("node_modules/")) continue;

    lockEntries++;

    const folder = path.join(environment.folder, location);
    const manifestPath = path.join(folder, "package.json");
    let manifest = {};

    if (fs.existsSync(manifestPath)) {
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      } catch {
        // Use information from the lockfile instead.
      }
    }

    const name = manifest.name || location.split("node_modules/").at(-1);
    const version = metadata.version || manifest.version || "unknown";
    const key = `${name}@${version}`;
    const legacyLicense = Array.isArray(manifest.licenses)
      ? manifest.licenses
          .map((entry) => entry.type)
          .filter(Boolean)
          .join(" OR ")
      : "";

    const declaredLicense =
      metadata.license || manifest.license || legacyLicense || "NOT DECLARED";

    if (!packages.has(key)) {
      packages.set(key, {
        name,
        version,
        licenses: new Set(),
        environments: new Set(),
        notices: new Map(),
        installed: false,
      });
    }

    const item = packages.get(key);

    item.licenses.add(
      typeof declaredLicense === "string"
        ? declaredLicense
        : JSON.stringify(declaredLicense),
    );

    item.environments.add(environment.name);
    item.installed ||= fs.existsSync(manifestPath);

    if (!fs.existsSync(folder)) continue;

    for (const filename of fs.readdirSync(folder)) {
      if (
        !/^(license|licence|copying|notice|third[-_]?party)([.\-_].*)?$/i.test(
          filename,
        )
      ) {
        continue;
      }

      const filepath = path.join(folder, filename);

      if (!fs.statSync(filepath).isFile()) continue;

      const content = fs.readFileSync(filepath, "utf8").trim();

      if (content) {
        item.notices.set(`${filename}:${content}`, {
          filename,
          content,
        });
      }
    }
  }
}

const sorted = [...packages.values()].sort(
  (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
);

const missingNotices = sorted.filter((item) => item.notices.size === 0);

const missingLicenses = sorted.filter((item) =>
  item.licenses.has("NOT DECLARED"),
);

const escapeCell = (value) =>
  String(value).replaceAll("|", "\\|").replaceAll("\n", " ");

const lines = [
  "# Third-party dependency licenses — NOA Fine Jewelry",
  "",
  "Generated from frontend and backend npm lockfiles and installed packages.",
  "Includes direct and indirect dependencies.",
  "Original NOA Fine Jewelry materials are covered by the separate LICENSE notice.",
  "",
  `Lockfile entries: **${lockEntries}**`,
  `Unique package/version combinations: **${sorted.length}**`,
  "",
  "## Complete dependency inventory",
  "",
  "| Package | Version | Used by | Declared license | Notice files |",
  "|---|---|---|---|---:|",
];

for (const item of sorted) {
  lines.push(
    `| ${escapeCell(item.name)} | ${escapeCell(item.version)} | ` +
      `${[...item.environments].join(", ")} | ` +
      `${escapeCell([...item.licenses].join(", "))} | ` +
      `${item.notices.size} |`,
  );
}

lines.push("", "## License texts and notices found locally", "");

for (const item of sorted) {
  if (item.notices.size === 0) continue;

  lines.push(`### ${item.name}@${item.version}`, "");

  for (const { filename, content } of item.notices.values()) {
    const longestTildes = Math.max(
      3,
      ...(content.match(/~+/g) ?? []).map((run) => run.length),
    );
    const fence = "~".repeat(longestTildes + 1);

    lines.push(`**${filename}**`, "", fence, content, fence, "");
  }
}

lines.push("## Items requiring manual license verification", "");
lines.push(
  "These packages have no local license/notice text file available.",
  "Some may be optional platform-specific dependencies.",
  "",
);

for (const item of missingNotices) {
  lines.push(
    `- ${item.name}@${item.version} — ` +
      `${[...item.licenses].join(", ")}` +
      `${item.installed ? "" : " (not installed locally)"}`,
  );
}

if (missingLicenses.length) {
  lines.push("", "### Missing license declarations", "");

  for (const item of missingLicenses) {
    lines.push(`- ${item.name}@${item.version}`);
  }
}

lines.push(
  "",
  "This inventory is not a substitute for reviewing additional",
  "attribution and redistribution requirements.",
  "",
);

const output = path.join(projectRoot, "ALL_LICENSES.md");

fs.writeFileSync(output, lines.join("\n"), "utf8");

console.log("Created ALL_LICENSES.md");
console.log(`Lockfile entries: ${lockEntries}`);
console.log(`Unique packages/versions: ${sorted.length}`);
console.log(`Packages without local notices: ${missingNotices.length}`);
console.log(`Missing license declarations: ${missingLicenses.length}`);
