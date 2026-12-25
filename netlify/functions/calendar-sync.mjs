import { stores } from "../lib/store.mjs";
import { visitHomes } from "../lib/household.mjs";
import { refreshCalendar } from "../lib/calendar.mjs";

export default async () => {
  const { main } = stores();
  const { failed: failures } = await visitHomes(main, "calendar", (key) =>
    refreshCalendar(main, key),
  );
  // Never log a calendar URL: the private address grants read access.
  if (failures)
    console.error(`${failures} calendar connection(s) could not refresh.`);
  return new Response("OK");
};
export const config = { schedule: "15 * * * *" };
