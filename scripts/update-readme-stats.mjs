import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const README_PATH = path.join(ROOT, "README.md");

async function fetchStats() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN or GH_TOKEN is required");

  const query = `
    query {
      user(login: "sxm-fr") {
        allPublic: repositories(first: 50, ownerAffiliations: OWNER, privacy: PUBLIC) { totalCount }
        repositories(first: 50, ownerAffiliations: OWNER, isFork: false) {
          nodes { stargazerCount isPrivate }
        }
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks { contributionDays { contributionCount } }
          }
        }
      }
    }
  `;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "sxm-fr-readme-stats",
    },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`GitHub GraphQL error ${res.status}`);

  const json = await res.json();
  const u = json?.data?.user;
  if (!u) throw new Error("Missing user data in GraphQL response");

  const stars = u.repositories.nodes
    .filter((r) => !r.isPrivate)
    .reduce((acc, r) => acc + r.stargazerCount, 0);
  const cal = u.contributionsCollection.contributionCalendar;
  const activeDays = cal.weeks.reduce(
    (acc, w) => acc + w.contributionDays.filter((d) => d.contributionCount > 0).length,
    0
  );

  return {
    repos: u.allPublic.totalCount,
    stars,
    contributions: cal.totalContributions,
    activeDays,
  };
}

async function main() {
  const stats = await fetchStats();
  const readme = readFileSync(README_PATH, "utf8");
  const startTag = "<!-- STATS:START -->";
  const endTag = "<!-- STATS:END -->";
  const block = [
    startTag,
    `| **${stats.repos}** | **${stats.stars}** | **${stats.contributions}** | **${stats.activeDays}** |`,
    "| :---: | :---: | :---: | :---: |",
    "| Repositories | Stars | Contributions | Active Days |",
    endTag,
  ].join("\n");

  const pattern = new RegExp(`${startTag}[\\s\\S]*?${endTag}`);
  if (!pattern.test(readme)) {
    throw new Error("Could not find STATS markers in README.md");
  }

  const next = readme.replace(pattern, block);
  if (next !== readme) {
    writeFileSync(README_PATH, next, "utf8");
    console.log("Updated README.md stats:", stats);
  } else {
    console.log("README.md stats unchanged:", stats);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
