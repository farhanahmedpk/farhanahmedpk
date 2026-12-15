import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, 'config.json');
const outputDir = path.join(__dirname, 'data');
const outputPath = path.join(outputDir, 'github.json');

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('GITHUB_TOKEN not set — skipping API fetch (renderer will use existing data or sample fallback).');
  process.exit(0);
}

const query = `
  query($login: String!) {
    user(login: $login) {
      name
      login
      followers {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
        totalPullRequestContributions
        totalIssueContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
      repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
        totalCount
        nodes {
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'github-profile-cards-bot'
  },
  body: JSON.stringify({
    query,
    variables: { login: config.username }
  })
});

if (!response.ok) {
  console.error(`GitHub GraphQL error: ${response.status} ${response.statusText}`);
  process.exit(1);
}

const json = await response.json();
if (json.errors) {
  console.error('GitHub GraphQL returned errors:', JSON.stringify(json.errors, null, 2));
  process.exit(1);
}

const user = json.data.user;
const cc = user.contributionsCollection;
const calendar = cc.contributionCalendar;

// Aggregate stars and language sizes
let totalStars = 0;
const langMap = new Map();

for (const repo of user.repositories.nodes) {
  totalStars += repo.stargazerCount || 0;
  for (const edge of repo.languages.edges) {
    const prev = langMap.get(edge.node.name) || { name: edge.node.name, color: edge.node.color || '#E1141A', size: 0 };
    prev.size += edge.size;
    langMap.set(edge.node.name, prev);
  }
}

const languages = [...langMap.values()].sort((a, b) => b.size - a.size);

// Flatten days and compute current & longest streaks
const allDays = calendar.weeks.flatMap((w) => w.contributionDays);
let longestStreak = { count: 0, start: '', end: '' };
let tempStreak = { count: 0, start: '', end: '' };

for (const day of allDays) {
  if (day.contributionCount > 0) {
    if (tempStreak.count === 0) tempStreak.start = day.date;
    tempStreak.count += 1;
    tempStreak.end = day.date;
    if (tempStreak.count > longestStreak.count) {
      longestStreak = { ...tempStreak };
    }
  } else {
    tempStreak = { count: 0, start: '', end: '' };
  }
}

// Current streak (counting backward from today or yesterday)
let currentStreak = { count: 0, start: '', end: '' };
for (let i = allDays.length - 1; i >= 0; i--) {
  const day = allDays[i];
  if (i === allDays.length - 1 && day.contributionCount === 0) continue;
  if (day.contributionCount > 0) {
    if (currentStreak.count === 0) currentStreak.end = day.date;
    currentStreak.count += 1;
    currentStreak.start = day.date;
  } else {
    break;
  }
}

const payload = {
  fetchedAt: new Date().toISOString(),
  username: user.login,
  followers: user.followers.totalCount,
  stats: {
    commits: cc.totalCommitContributions + cc.restrictedContributionsCount,
    prs: cc.totalPullRequestContributions,
    issues: cc.totalIssueContributions,
    stars: totalStars,
    repos: user.repositories.totalCount
  },
  totalContributions: calendar.totalContributions,
  weeks: calendar.weeks,
  currentStreak,
  longestStreak,
  languages
};

await fs.mkdir(outputDir, { recursive: true });
await fs.writeFile(outputPath, JSON.stringify(payload, null, 2), 'utf8');
console.log(`Saved GitHub metrics for @${user.login} to ${outputPath}`);