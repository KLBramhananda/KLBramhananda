#!/usr/bin/env node
/**
 * Regenerates the data-driven parts of README.md from profile.json (the same
 * file the portfolio reads). Plain Node ESM, no dependencies.
 *
 * Each part sits between a pair of marker comments:
 *
 *   <!-- PROFILE:<NAME>:START -->  …generated…  <!-- PROFILE:<NAME>:END -->
 *
 * Parts: HEADER (banner + typing lines), WHOAMI, ABOUT, TECH, EXPERIENCE,
 * CERTIFICATIONS, EDUCATION. Everything outside the markers is left as it is.
 *
 *   node scripts/generate-readme.mjs          rewrite README.md if it changed
 *   node scripts/generate-readme.mjs --check  exit 1 if README.md is out of date
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../", import.meta.url);
const README = fileURLToPath(new URL("README.md", ROOT));
const PROFILE = fileURLToPath(new URL("profile.json", ROOT));

// ── Badge styles (shields.io "for-the-badge"), keyed by the names used in
// profile.json → site.readme.tech. A name not listed here gets a plain grey
// badge, so a new skill never breaks the build.
const BADGES = {
  "Node.js": { color: "339933", logo: "nodedotjs" },
  TypeScript: { color: "3178C6", logo: "typescript" },
  Java: { color: "ED8B00", logo: "openjdk" },
  "Spring Boot": { color: "6DB33F", logo: "springboot" },
  Kafka: { text: "Apache Kafka", color: "231F20", logo: "apachekafka" },
  Python: { color: "3776AB", logo: "python" },
  FastAPI: { color: "009688", logo: "fastapi" },
  Microservices: { color: "424242" },
  "API Gateway": { color: "424242" },
  "LLM Integration": { color: "4285F4" },
  "Spring AI": { color: "6DB33F", logo: "spring" },
  RAG: { color: "7C4DFF" },
  "AI Chatbot": { color: "00C853" },
  Ollama: { color: "000000" },
  React: { color: "61DAFB", logo: "react", logoColor: "black" },
  JavaScript: { color: "F7DF1E", logo: "javascript", logoColor: "black" },
  HTML5: { color: "E34F26", logo: "html5" },
  CSS3: { color: "1572B6", logo: "css" },
  Tailwind: { color: "06B6D4", logo: "tailwindcss" },
  PostgreSQL: { color: "4169E1", logo: "postgresql" },
  MongoDB: { color: "47A248", logo: "mongodb" },
  MySQL: { color: "4479A1", logo: "mysql" },
  AWS: { color: "FF9900", logo: "amazonwebservices" },
  "SAP BTP": { color: "0FAAFF", logo: "sap" },
  "SAP CAP": { color: "0FAAFF", logo: "sap" },
  "ERPNext / Frappe": { color: "0089FF" },
  "AI Agents": { color: "7C4DFF" },
  "Vector Databases": { color: "009688" },
  "SAP HANA Cloud": { color: "0FAAFF", logo: "sap" },
  ERPNext: { color: "0089FF" },
  Git: { color: "F05032", logo: "git" },
  GitHub: { color: "181717", logo: "github" },
  "CI/CD": { color: "2088FF", logo: "githubactions" },
  Jira: { color: "0052CC", logo: "jira" },
  Postman: { color: "FF6C37", logo: "postman" },
  Linux: { color: "FCC624", logo: "linux", logoColor: "black" },
  Agile: { text: "Agile / Scrum", color: "424242" },
};

// ── Bullet emoji, picked from the bullet's own words (first match wins).
const BULLET_EMOJI = [
  [/^Lead /, "🧭"],
  [/business analyst|requirements/i, "📝"],
  [/^Delivered Release/i, "🚀"],
  [/access control|RBAC/i, "🛡️"],
  [/RESTful|REST APIs/i, "⚡"],
  [/Row-Level Security|\bRLS\b/i, "🔐"],
  [/^Analys/i, "🔍"],
  [/Kafka/i, "📡"],
  [/API Gateway/i, "🔀"],
  [/third-party/i, "🌍"],
  [/frontend/i, "⚛️"],
  [/microservices/i, "🏗️"],
  [/^Reduced|%/i, "📉"],
  [/\bAI\b|LLM/, "🤖"],
  [/full-stack|procurement/i, "🧩"],
];
const emojiFor = (text) => BULLET_EMOJI.find(([re]) => re.test(text))?.[1] ?? "🔹";

/** Bold the numbers already in the text ("10+", "400+", "35%", "Release 1"). */
const boldNumbers = (text) => text.replace(/Release \d+|\d+(?:\.\d+)?[+%]/g, (m) => `**${m}**`);

/** shields.io static-badge path segment: "-" → "--", "_" → "__", then URL-encode. */
const shieldText = (s) => encodeURIComponent(s.replace(/-/g, "--").replace(/_/g, "__"));

function badge(name) {
  const b = BADGES[name] ?? { color: "424242" };
  const params = ["style=for-the-badge"];
  if (b.logo) params.push(`logo=${b.logo}`, `logoColor=${b.logoColor ?? "white"}`);
  return `![${name}](https://img.shields.io/badge/${shieldText(b.text ?? name)}-%23${b.color}.svg?${params.join("&")})`;
}

const typingParam = (lines) => lines.map((l) => encodeURIComponent(l).replace(/%20/g, "+")).join(";");

// ── Terminal box: monospace width, where most emoji take two columns.
const BOX_WIDTH = 66;
function displayWidth(s) {
  let w = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (cp === 0xfe0f || cp === 0x200d) continue;
    w += cp >= 0x1f000 ? 2 : 1;
  }
  return w;
}
function wrap(text, width) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && displayWidth(next) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
function boxLine(text = "", indent = 0) {
  const out = [];
  for (const part of text ? wrap(text, BOX_WIDTH - indent - 1) : [""]) {
    const body = " ".repeat(part ? indent : 0) + part;
    out.push(`║${body}${" ".repeat(Math.max(0, BOX_WIDTH - displayWidth(body)))}║`);
  }
  return out;
}

// ── Parts ────────────────────────────────────────────────────────────────
function header(p) {
  const r = p.site.readme;
  const desc = encodeURIComponent(r.bannerDesc);
  return `<!-- ANIMATED BANNER -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0d0d0d,50:00ffe5,100:0d0d0d&height=210&section=header&text=BRAMHANANDA%20K%20L&fontSize=46&fontColor=00ffe5&fontAlignY=36&desc=${desc}&descAlignY=58&descSize=15&descColor=a0a0b0&animation=twinkling" width="100%"/>

<!-- TYPING ANIMATION -->
<a href="${p.contact.portfolio.replace(/\/+$/, "")}">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=22&pause=1100&color=00FFE5&center=true&vCenter=true&width=820&lines=${typingParam(r.typingLines)}" alt="Typing intro"/>
</a>`;
}

function whoami(p) {
  const r = p.site.readme;
  const job = p.experience[0];
  const city = (job.location ?? p.contact.location).split(",")[0];
  const lines = [
    `╔${"═".repeat(BOX_WIDTH)}╗`,
    ...boxLine(),
    ...boxLine("> whoami", 3),
    ...boxLine(`${p.name} — ${job.role}`, 5),
    ...boxLine(`Currently @ ${job.company}, ${city}`, 5),
    ...boxLine(`Building: ${r.building}`, 5),
    ...boxLine(`Role: ${r.role}`, 5),
    ...boxLine(`Stack: ${r.stack}`, 5),
    ...boxLine(),
    ...boxLine("> status", 3),
    ...boxLine(r.status, 5),
    ...boxLine(),
    `╚${"═".repeat(BOX_WIDTH)}╝`,
  ];
  return "```\n" + lines.join("\n") + "\n```";
}

function about(p) {
  const r = p.site.readme;
  const rows = [
    ["name", p.name],
    ["role", p.experience[0].role],
    ["company", r.company],
    ["experience", `${p.yearsOfExperience} Years`],
    ["lead", r.lead],
    ["focus", r.focus],
    ["speciality", r.speciality],
    ["email", p.contact.email],
    ["portfolio", p.contact.portfolio.replace(/\/+$/, "")],
    ["status", r.status],
  ];
  const pad = Math.max(...rows.map(([k]) => k.length));
  return `## ⚡ About Me

\`\`\`yaml
${rows.map(([k, v]) => `${k.padEnd(pad)} : ${v}`).join("\n")}
\`\`\``;
}

function tech(p) {
  const groups = p.site.readme.tech.map((g) => `### ${g.title}\n${g.items.map(badge).join("\n")}`);
  // Learning only: not professional or client experience.
  groups.push(
    `### 🌱 Currently Learning / Exploring\n${p.learning.map(badge).join("\n")}\n\n<sub>Self-driven learning through practice projects, not professional or client experience.</sub>`,
  );
  return `## 🛠️ Tech Arsenal

<div align="center">

${groups.join("\n\n")}

</div>`;
}

const tags = (list) => list.map((t) => `\`${t}\``).join(" ");

function experience(p) {
  const out = ["## 💼 Work Experience", "", "> 💡 Click a project to expand it."];
  for (const job of p.experience) {
    const where = [job.location, job.workMode].filter(Boolean).join(" · ");
    out.push("", `### ${job.emoji ?? "💼"} ${job.role} — **${job.company}**${where ? ` · ${where}` : ""} *(${job.period})*`);
    for (const proj of job.projects) {
      const name = [proj.displayName ?? proj.name, proj.title].filter(Boolean).join(" — ");
      const period = proj.period ? ` · <i>${proj.period}</i>` : "";
      out.push(
        "",
        proj.current ? "<details open>" : "<details>",
        `<summary><b>${proj.emoji ?? "📁"} ${name}</b>${period}</summary>`,
        "<br/>",
        "",
      );
      if (proj.assignment) out.push(`> 🎖️ *${proj.assignment}*`, "");
      for (const b of proj.bullets) out.push(`- ${emojiFor(b)} ${boldNumbers(b.replace(/\.$/, ""))}`);
      const t = proj.readmeTags ?? proj.focus;
      if (t?.length) out.push("", tags(t));
      out.push("", "</details>");
    }
  }

  const side = [
    ...p.personalProjects.map((x) => ({
      head: `🤖 **${x.name} — ${x.title}** · *${x.kind} · ${x.period}*`,
      body: x.bullets.join(" "),
      tech: x.tech,
    })),
    ...p.learningProjects.map((x) => ({
      head: `📚 **${x.name} — ${x.title}** · *${x.kind}*`,
      body: `${x.description} ${x.note}`,
      tech: [],
    })),
  ];
  if (side.length) {
    out.push("", "### 🧪 Personal & Learning Projects", "");
    for (const s of side) {
      out.push(`- ${s.head}  `, `  ${s.body}${s.tech.length ? "  " : ""}`);
      if (s.tech.length) out.push(`  ${tags(s.tech)}`);
    }
  }
  return out.join("\n");
}

function certifications(p) {
  return `## 🏆 Certifications

| Certification | Issuer | Year |
|---------------|--------|------|
${p.certifications.map((c) => `| ${c.name} | ${c.issuer} | ${c.year} |`).join("\n")}`;
}

function education(p) {
  return `## 🎓 Education

| Degree | Institute | Score | Year |
|--------|-----------|-------|------|
${p.education.map((e) => `| ${e.degree} – ${e.field} | ${e.institution} | ${e.score} | ${e.period} |`).join("\n")}`;
}

const PARTS = {
  HEADER: header,
  WHOAMI: whoami,
  ABOUT: about,
  TECH: tech,
  EXPERIENCE: experience,
  CERTIFICATIONS: certifications,
  EDUCATION: education,
};

// ── Main ─────────────────────────────────────────────────────────────────
const profile = JSON.parse(await readFile(PROFILE, "utf8"));
const before = await readFile(README, "utf8");
let after = before;

for (const [name, render] of Object.entries(PARTS)) {
  const start = `<!-- PROFILE:${name}:START -->`;
  const end = `<!-- PROFILE:${name}:END -->`;
  const i = after.indexOf(start);
  const j = after.indexOf(end);
  if (i === -1 || j === -1 || j < i || after.indexOf(start, i + 1) !== -1) {
    console.error(`README.md: markers for ${name} are missing, duplicated or out of order.`);
    process.exit(1);
  }
  // Blank line before the END marker: a table or list never swallows it.
  after = after.slice(0, i + start.length) + "\n" + render(profile) + "\n\n" + after.slice(j);
}

if (after === before) {
  console.log("README.md is up to date.");
} else if (process.argv.includes("--check")) {
  console.error("README.md is out of date: run `node scripts/generate-readme.mjs`.");
  process.exit(1);
} else {
  await writeFile(README, after);
  console.log("README.md regenerated from profile.json.");
}
