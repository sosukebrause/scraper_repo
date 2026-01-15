import axios from "axios";
import * as cheerio from "cheerio";

import { CONFIG } from "./config.js";
import { db } from "./db.js";
import { writeJson } from "./output.js";

const URLS = CONFIG.urls;
const SOURCE = CONFIG.source;

// ---- Scrape a single page ----
async function scrapeList(targetUrl) {
  const res = await axios.get(targetUrl, {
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

    // ---- Summary & Description (text on the card) ----
    $(el)
      .find("a p")
      .each((i, p) => {
        console.log(`P[${i}]:`, $(p).text().trim());
      });

    // const summaryRaw = $(el).find("a p").eq(1).text().trim() || null;
    // const descriptionRaw = $(el).find("a p").eq(2).text().trim() || null;

    // if (descriptionRaw && descriptionRaw.includes("¥")) {
    //   console.log("DESCRIPTION CONTAINS ¥:", descriptionRaw);
    // }

    // // Defensive cleanup (avoid price text)
    // const cleanText = (t) => (t && !t.includes("¥") ? t : null);

    // const summary = cleanText(summaryRaw);
    // const description = cleanText(descriptionRaw);

    // ---- Split location using multiple separators: >, ・, / ----
    let prefecture = null;
    let area = null;
    let onsenArea = null;

    if (rawLocation) {
      const separators = [">", "・", "/"];
      let parts = [rawLocation];

      for (const sep of separators) {
        if (rawLocation.includes(sep)) {
          parts = rawLocation.split(sep).map((p) => p.trim());
          break;
        }
      }

      // Prefecture: remove the word "Prefecture"
      if (parts[0]) {
        prefecture = parts[0].replace(/\s*Prefecture$/i, "").trim();
      } else {
        prefecture = null;
      }

      area = parts[1] || null;
      onsenArea = parts[2] || null;
    }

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
    if (displayMatch) price_display_jpy = displayMatch[0].trim();

    // ---- URL ----
    const relativeUrl = $(el).find("a").first().attr("href");
    const url = relativeUrl ? `https://www.ikyu.com${relativeUrl}` : null;

    results.push({
      source: SOURCE,
      name,
      summary,
      description,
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

// ---- Scrape all pages for a single URL ----
async function scrapeAllPages(baseUrl, maxPages = 50) {
  let allResults = [];
  let currentPage = 1;

  while (true) {
    const urlWithPage = `${baseUrl}&page=${currentPage}`;
    console.log(`Scraping page ${currentPage}: ${urlWithPage}`);

    const results = await scrapeList(urlWithPage);
    if (!results.length) {
      console.log("No more results, stopping pagination.");
      break;
    }

    console.log(`Found ${results.length} ryokans on page ${currentPage}`);
    allResults = allResults.concat(results);
    currentPage++;

    if (currentPage > maxPages) {
      console.log(`Reached max page limit of ${maxPages}`);
      break;
    }
  }

  return allResults;
}

// ---- Insert rows into database ----
async function insertRyokans(rows) {
  if (!rows.length) {
    console.log("No rows to insert");
    return;
  }

  const sql = `
  INSERT INTO ryokans
    (
      source,
      name,
      summary,
      description,
      location,
      prefecture,
      price_display_jpy,
      price_yen_min,
      price_usd_min,
      url,
      scrape_timestamp
    )
  VALUES ?
  ON DUPLICATE KEY UPDATE
    summary = VALUES(summary),
    description = VALUES(description),
    location = VALUES(location),
    prefecture = VALUES(prefecture),
    price_display_jpy = VALUES(price_display_jpy),
    price_yen_min = VALUES(price_yen_min),
    price_usd_min = VALUES(price_usd_min),
    scrape_timestamp = VALUES(scrape_timestamp)
`;

  const values = rows.map((r) => [
    r.source,
    r.name,
    r.summary,
    r.description,
    r.location,
    r.prefecture,
    r.price_display_jpy,
    r.price_yen_min,
    r.price_usd_min,
    r.url,
    new Date(),
  ]);

  await db.query(sql, [values]);
  console.log(`Inserted / updated ${values.length} rows`);
}

// ---- RUN ----
(async () => {
  for (const url of CONFIG.urls) {
    console.log(`Starting scrape for URL: ${url}`);

    const results = await scrapeAllPages(url, CONFIG.pagination.maxPages);

    // if (CONFIG.output.writeJson) {
    //   writeJson(results, CONFIG.source);
    // }

    writeJson(results, CONFIG.source);

    console.log(`Inserting ${results.length} ryokans for this URL...`);
    await insertRyokans(results);
  }

  console.log("All scraping complete!");
  process.exit(0);
})();
