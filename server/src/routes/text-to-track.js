import express from "express";
import { getDatabase } from "../db.js";
import { requireClientSecret } from "../middleware/secrets.js";

const router = express.Router();

// Apply client secret middleware
router.use(requireClientSecret);

// GET /v1/text-to-track/items?lang=en|th
// Query = {lang: str}
// Res = {language: str, items: [{id: int, title: str, image_relpath: str}]}
router.get("/items", (req, res, next) => {
  try {
    const db = getDatabase();
    const lang = req.query.lang || "en";

    if (!["en", "th"].includes(lang)) {
      return res.status(400).json({
        error: "Invalid language parameter",
        details: 'Language must be either "en" or "th"',
      });
    }

    // Get all items with just id, title, and image
    const items = db
      .prepare(
        `
      SELECT 
        item_id as id,
        ${lang === "en" ? "title_en" : "title_th"} as title,
        image_relpath
      FROM ttt_items 
      ORDER BY item_id
    `
      )
      .all();

    res.json({
      language: lang,
      items,
    });
  } catch (error) {
    next(error);
  }
});

// GET /v1/text-to-track/items/:id?lang=en|th
// Query = {lang: str}
// Res = {id: int, title: str, description: str, image_relpath: str, source_url: str, language: str}
router.get("/items/:id", (req, res, next) => {
  try {
    const db = getDatabase();
    const itemId = parseInt(req.params.id);
    const lang = req.query.lang || "en";

    if (isNaN(itemId) || itemId <= 0) {
      return res.status(400).json({
        error: "Invalid item ID",
        details: "Item ID must be a positive integer",
      });
    }

    if (!["en", "th"].includes(lang)) {
      return res.status(400).json({
        error: "Invalid language parameter",
        details: 'Language must be either "en" or "th"',
      });
    }

    const item = db
      .prepare(
        `
      SELECT 
        item_id as id,
        ${lang === "en" ? "title_en" : "title_th"} as title,
        ${lang === "en" ? "description_en" : "description_th"} as description,
        image_relpath,
        source_url
      FROM ttt_items 
      WHERE item_id = ?
    `
      )
      .get(itemId);

    if (!item) {
      return res.status(404).json({
        error: "Item not found",
      });
    }

    res.json({
      ...item,
      language: lang,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
