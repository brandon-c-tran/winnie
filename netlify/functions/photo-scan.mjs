import { stores } from "../lib/store.mjs";
import { visitHomes } from "../lib/household.mjs";
import { runPhotoAI } from "../lib/photo-ai.mjs";

export default async () => {
  if (!process.env.OPENAI_API_KEY) return new Response("Not configured");
  const { main, photos } = stores();
  const report = await visitHomes(
    main,
    "scan",
    async (key) => !!(await runPhotoAI(main, photos, key)),
    { budget: 5000 },
  );
  if (report.failed)
    console.error("A photo scan could not finish. Its saved job can retry.");
  return new Response("OK");
};
export const config = { schedule: "*/5 * * * *" };
