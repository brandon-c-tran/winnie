import { stores } from "../lib/store.mjs";
import { checkpoint } from "../lib/backup.mjs";
import { visitHomes } from "../lib/household.mjs";
export default async () => {
  const storage = stores();
  const report = await visitHomes(
    storage.main,
    "backup",
    async (key, budget) => {
      const status = await checkpoint(storage, key, {
        budget: Math.min(budget, 18000),
      });
      if (status.failures)
        console.error(
          "Some photo backups need another attempt.",
          status.failures,
        );
    },
  );
  if (report.failed || report.stopped) {
    console.error(
      "The daily backup could not complete.",
      report.failed,
      report.stopped,
    );
    return new Response("Incomplete backup", { status: 503 });
  }
  return new Response("OK");
};
export const config = { schedule: "0 8 * * *" };
