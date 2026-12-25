import { stores } from "../lib/store.mjs";
import { dispatch } from "../lib/push.mjs";
import { visitHomes } from "../lib/household.mjs";
export default async () => {
  const { main } = stores();
  const report = await visitHomes(main, "notifications", (key, budget) =>
    dispatch(main, key, { limit: 20, budget: Math.min(15000, budget) }),
  );
  if (report.failed)
    console.error("Some notifications could not be checked.", report.failed);
  return new Response("OK");
};
export const config = { schedule: "* * * * *" };
