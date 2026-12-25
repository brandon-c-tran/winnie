// Synthetic history in the isolated dev household, never a production log.
export const asOf = new Date("2026-12-24T19:00:00-06:00");
export async function readerFixture(
  page,
  { photos = false, few = false } = {},
) {
  await page.evaluate(
    async ({ photos, few }) => {
      const { sync } = await import("/app/services.js?v=4.40");
      const { cachePhoto } = await import("/app/photo-display.js?v=4.40");
      const { wallInstants, CENTRAL } = await import("/time-zone.js?v=4.40");
      const rows = [];
      function add(type, day, at, extras = {}) {
        const time = wallInstants(day + "T" + at, CENTRAL)[0];
        const row = {
          type,
          id: type + "-" + day + "-" + at.replace(":", ""),
          time,
          who: "us",
          loggedBy: "brandon",
          timezone: CENTRAL,
          time_precision: "exact",
          source: "manual",
          tags: [],
          note: "",
          revision: 1,
          ...extras,
        };
        rows.push(row);
        return row;
      }
      if (few)
        add("meal", "2026-12-03", "12:00", {
          foods: ["Duck"],
          time_precision: "date",
        });
      else {
        for (const month of ["11", "12"]) {
          const december = month === "12";
          for (let i = 1; i <= 21; i++) {
            const day = "2026-" + month + "-" + String(i).padStart(2, "0");
            add("pee", day, "06:52");
            if (i % 3) add("pee", day, "15:35");
            if (i % 4 && december) add("pee", day, "20:00");
            add("meal", day, december ? "07:15" : "07:31", {
              foods: [i % 4 ? "Chicken" : "Duck"],
            });
            add("poop", day, "08:20", {
              loggedBy: "kim",
              tags: [i % 4 ? "firm" : "soft"],
            });
            add("meal", day, "17:40", {
              foods: i % 3 ? ["Chicken"] : ["Beef", "Rice"],
            });
            if (i % 2) add("poop", day, "18:20", { tags: ["firm"] });
            if (i % 2) {
              const walk = add("walk", day, "10:30");
              walk.end_time = walk.time + (20 + i) * 60000;
            }
            if (i % 5) {
              const night = add("slumber", day, "22:20");
              night.end_time = night.time + (460 + i) * 60000;
            }
            if (i % 6 === 0)
              add("grooming", day, "13:40", {
                careTitle: i === 12 ? "Bath" : "Brush",
              });
          }
        }
        add("moment", "2026-11-12", "11:00", {
          milestone: "First ferry ride",
          note: "Watched the gulls.",
        });
        add("note", "2026-12-18", "11:00", {
          milestone: "First snow",
          note: "Tiny paw prints everywhere.",
        });
        add("meal", "2025-12-30", "09:30", { foods: ["Pork"] });
        if (photos) {
          for (const [i, file] of [
            "winnie-story.png",
            "winnie-wall.jpg",
            "winnie-smile.png",
          ].entries()) {
            const id = "kept-" + i;
            const row =
              i === 0
                ? rows.find((r) => r.milestone)
                : add(
                    "moment",
                    i === 1 ? "2026-11-28" : "2026-12-22",
                    "11:00",
                    { note: i === 1 ? "At home" : "On the trail" },
                  );
            row.photos = [{ id }];
            cachePhoto(id, await (await fetch("/photos/" + file)).blob());
          }
          rows.find((r) => r.type === "poop").photos = [{ id: "private" }];
        }
      }
      await sync.change((d) => {
        d.snapshot.events = rows;
      });
    },
    { photos, few },
  );
}
