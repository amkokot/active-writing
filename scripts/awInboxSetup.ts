// Produce portable watch settings without credentials or repository writes.
const repos = process.argv.slice(2);
if (!repos.length || repos.includes("--help")) {
  console.log(
    "Usage: node scripts/awInboxSetup.ts owner/repo [...] > inbox-settings.json",
  );
} else {
  const repositories = [
    ...new Set(
      repos.map((r) =>
        r
          .replace(/^https:\/\/github\.com\//i, "")
          .replace(/\/$/, "")
          .replace(/\.git$/, "")
          .toLowerCase(),
      ),
    ),
  ];
  if (
    repositories.length > 100 ||
    repositories.some(
      (r) => !/^[-a-z0-9]{1,39}\/[a-z0-9_-][a-z0-9_.-]{0,99}$/.test(r),
    )
  )
    throw Error("Supply up to 100 GitHub repository names or URLs.");
  console.log(
    JSON.stringify(
      {
        version: 1,
        repositories: repositories.map((repo) => ({ repo, all: false })),
      },
      null,
      2,
    ),
  );
}
