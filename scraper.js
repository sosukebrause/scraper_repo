import axios from "axios";
import * as cheerio from "cheerio";

import { db } from "./db.js";

const URL =
  "https://www.ikyu.com/en-us/station/ms1134007/si99/?accommodation_types=INN,RESORT_HOTEL&cid=20260309&cod=20260310&discsort=1&lc=1&ppc=2&rc=1&rmt=06";

async function scrapeList() {
  const res = await axios.get(URL, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
    },
  });

  const $ = cheerio.load(res.data);
  const results = [];

  $("div.shadow-outline-sm").each((_, el) => {
    const name = $(el).find("a h2").first().text().trim();
    if (!name) return;

    const rawLocation = $(el).find("a p").first().text().trim() || null;

    // ---- Split location into parts ----
    let prefecture = null;
    let area = null;
    let onsenArea = null;

    if (rawLocation) {
      // Use any of these separators: ">", "・", "/"
      const separators = [">", "・", "/"];
      let parts = [rawLocation]; // default fallback

      for (const sep of separators) {
        if (rawLocation.includes(sep)) {
          parts = rawLocation.split(sep).map((p) => p.trim());
          break; // stop at the first separator found
        }
      }

      // Assign based on number of parts
      prefecture = parts[0] || null;
      area = parts[1] || null;
      onsenArea = parts[2] || null;
    }

    // Final values to insert
    const locationValue = onsenArea || area || null;

    const rawText = $(el).text();

    // ---- Price (JPY) ----
    const yenMatch = rawText.match(/¥([\d,]+)/);
    const price_yen_min = yenMatch
      ? parseInt(yenMatch[1].replace(/,/g, ""), 10)
      : null;

    // ---- Price (USD) ----
    const usdMatch = rawText.match(/USD\s*([\d,.]+)/);
    const price_usd_min = usdMatch
      ? parseFloat(usdMatch[1].replace(/,/g, ""))
      : null;

    // ---- Display price (JPY + meal info) ----
    let price_display_jpy = null;
    const displayMatch = rawText.match(
      /¥[\d,]+[～〜].*?(Dinner and Breakfast included|Dinner included|Breakfast included|No meals)/
    );

    if (displayMatch) {
      price_display_jpy = displayMatch[0].trim();
    }

    // ---- URL ----
    const relativeUrl = $(el).find("a").first().attr("href");
    const url = relativeUrl ? `https://www.ikyu.com${relativeUrl}` : null;

    results.push({
      source: "ikyu",
      name,
      location: locationValue,
      prefecture,
      price_display_jpy,
      price_yen_min,
      price_usd_min,
      url,
    });
  });

  return results;
}

async function insertRyokans(rows) {
  if (!rows.length) {
    console.log("No rows to insert");
    return;
  }

  const sql = `
  INSERT INTO ryokans
    (source, name, location, prefecture, price_display_jpy, price_yen_min, price_usd_min, url)
  VALUES ?
  ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    location = VALUES(location),
    prefecture = VALUES(prefecture),
    price_display_jpy = VALUES(price_display_jpy),
    price_yen_min = VALUES(price_yen_min),
    price_usd_min = VALUES(price_usd_min)
`;

  const values = rows.map((r) => [
    r.source,
    r.name,
    r.location,
    r.prefecture,
    r.price_display_jpy,
    r.price_yen_min,
    r.price_usd_min,
    r.url,
  ]);

  await db.query(sql, [values]);
  console.log(`Inserted / updated ${values.length} rows`);
}

// ---- RUN ----
(async () => {
  const results = await scrapeList();
  await insertRyokans(results);
  process.exit(0);
})();

// import "dotenv/config";
// import axios from "axios";
// import * as cheerio from "cheerio";
// import db from "./db.js";

// const SCRAPFLY_ENDPOINT = "https://api.scrapfly.io/scrape";

// async function scrapeIkyuSearch(url) {
//   const response = await axios.get(SCRAPFLY_ENDPOINT, {
//     params: {
//       key: process.env.SCRAPFLY_KEY,
//       url: url,
//       render_js: true,
//     },
//   });

//   const html = response.data.result.content;
//   const $ = cheerio.load(html);

//   const listings = [];

//   $(".planList, .hotelList, .searchResultItem").each((_, el) => {
//     const name = $(el).find("a").first().text().trim();
//     const location = $(el).find(".area, .location").text().trim();
//     const price = $(el).find(".price").text().trim();
//     const rating = $(el).find(".rating").text().trim();
//     const listingUrl = $(el).find("a").attr("href");

//     if (name && listingUrl) {
//       listings.push({
//         name,
//         location,
//         price,
//         rating,
//         listing_url: listingUrl.startsWith("http")
//           ? listingUrl
//           : `https://www.ikyu.com${listingUrl}`,
//       });
//     }
//   });

//   return listings;
// }

// async function saveToDatabase(listings) {
//   const sql = `
//     INSERT INTO ikyu_search_results
//     (name, location, price, rating, listing_url)
//     VALUES (?, ?, ?, ?, ?)
//   `;

//   for (const l of listings) {
//     await db.execute(sql, [
//       l.name,
//       l.location,
//       l.price,
//       l.rating,
//       l.listing_url,
//     ]);
//   }
// }

// (async () => {
//   const searchUrl = "https://www.ikyu.com/search/"; // replace with real search URL

//   console.log("Scraping Ikyu search results...");
//   const results = await scrapeIkyuSearch(searchUrl);

//   console.log(`Found ${results.length} listings`);
//   await saveToDatabase(results);

//   console.log("Saved to MySQL");
//   process.exit(0);
// })();
