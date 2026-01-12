import "dotenv/config";
import axios from "axios";
import * as cheerio from "cheerio";
import db from "./db.js";

const SCRAPFLY_ENDPOINT = "https://api.scrapfly.io/scrape";

async function scrapeIkyuSearch(url) {
  const response = await axios.get(SCRAPFLY_ENDPOINT, {
    params: {
      key: process.env.SCRAPFLY_KEY,
      url: url,
      render_js: true,
    },
  });

  const html = response.data.result.content;
  const $ = cheerio.load(html);

  const listings = [];

  $(".planList, .hotelList, .searchResultItem").each((_, el) => {
    const name = $(el).find("a").first().text().trim();
    const location = $(el).find(".area, .location").text().trim();
    const price = $(el).find(".price").text().trim();
    const rating = $(el).find(".rating").text().trim();
    const listingUrl = $(el).find("a").attr("href");

    if (name && listingUrl) {
      listings.push({
        name,
        location,
        price,
        rating,
        listing_url: listingUrl.startsWith("http")
          ? listingUrl
          : `https://www.ikyu.com${listingUrl}`,
      });
    }
  });

  return listings;
}

async function saveToDatabase(listings) {
  const sql = `
    INSERT INTO ikyu_search_results
    (name, location, price, rating, listing_url)
    VALUES (?, ?, ?, ?, ?)
  `;

  for (const l of listings) {
    await db.execute(sql, [
      l.name,
      l.location,
      l.price,
      l.rating,
      l.listing_url,
    ]);
  }
}

(async () => {
  const searchUrl = "https://www.ikyu.com/search/"; // replace with real search URL

  console.log("Scraping Ikyu search results...");
  const results = await scrapeIkyuSearch(searchUrl);

  console.log(`Found ${results.length} listings`);
  await saveToDatabase(results);

  console.log("Saved to MySQL");
  process.exit(0);
})();
