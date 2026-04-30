import express from "express";
import multer from "multer";
import { getDatabase } from "../db.js";
import { requireAdminSecret } from "../middleware/secrets.js";
import { uploadRateLimit } from "../middleware/rateLimit.js";
import {
  validateImageFile,
  validateAudioFile,
  nextTttFilename,
  nextVoiceFilename,
  getFileExtension,
  moveUpload,
  deleteFileIfExists,
  getAbsoluteUploadPath,
} from "../utils/fileVersioning.js";
import { config } from "../config.js";

const router = express.Router();

// Apply admin secret middleware to all routes
router.use(requireAdminSecret);

// Configure multer for file uploads
const upload = multer({
  dest: "temp/",
  limits: {
    fileSize: Math.max(config.maxImageBytes, config.maxAudioBytes),
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    try {
      if (file.fieldname === "image") {
        validateImageFile(file);
      } else if (file.fieldname === "audio") {
        validateAudioFile(file);
      }
      cb(null, true);
    } catch (error) {
      cb(error, false);
    }
  },
});

// ===== VOICES ADMIN ROUTES =====

// GET /v1/admin/voices
// Body = {}
// Res = {voices: [{voice_id: int, name_en: str, name_th: str, decoy_en_1-4: str, decoy_th_1-4: str, audio_relpath: str, audio_version: int, is_active: int, created_at: str, updated_at: str}]}
router.get("/voices", (req, res, next) => {
  try {
    const db = getDatabase();

    const voices = db
      .prepare(
        `
      SELECT voice_id, name_en, name_th, 
             decoy_en_1, decoy_en_2, decoy_en_3, decoy_en_4,
             decoy_th_1, decoy_th_2, decoy_th_3, decoy_th_4,
             audio_relpath, audio_version, is_active, 
             created_at, updated_at
      FROM voices 
      ORDER BY voice_id
    `
      )
      .all();

    res.json({ voices });
  } catch (error) {
    next(error);
  }
});

// POST /v1/admin/voices
// Body = FormData{name_en: str, name_th: str, decoy_en_1-4: str, decoy_th_1-4: str, audio: File}
// Res = {voice_id: int, name_en: str, name_th: str, audio_relpath: str, message: str}
router.post(
  "/voices",
  uploadRateLimit,
  upload.single("audio"),
  async (req, res, next) => {
    try {
      const db = getDatabase();
      const {
        name_en,
        name_th,
        decoy_en_1,
        decoy_en_2,
        decoy_en_3,
        decoy_en_4,
        decoy_th_1,
        decoy_th_2,
        decoy_th_3,
        decoy_th_4,
      } = req.body;

      // Validate required fields
      if (
        !name_en ||
        !name_th ||
        !decoy_en_1 ||
        !decoy_en_2 ||
        !decoy_en_3 ||
        !decoy_en_4 ||
        !decoy_th_1 ||
        !decoy_th_2 ||
        !decoy_th_3 ||
        !decoy_th_4 ||
        !req.file
      ) {
        return res.status(400).json({
          error: "Missing required fields",
          details:
            "All name and decoy fields (en/th) plus audio file are required",
        });
      }

      // Validate audio file
      validateAudioFile(req.file);

      let audioRelPath = "";
      let voiceId;

      const transaction = db.transaction(() => {
        // Insert voice record
        const insertVoice = db.prepare(`
        INSERT INTO voices (
          name_en, name_th,
          decoy_en_1, decoy_en_2, decoy_en_3, decoy_en_4,
          decoy_th_1, decoy_th_2, decoy_th_3, decoy_th_4,
          audio_relpath, audio_version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 1)
      `);

        const result = insertVoice.run(
          name_en,
          name_th,
          decoy_en_1,
          decoy_en_2,
          decoy_en_3,
          decoy_en_4,
          decoy_th_1,
          decoy_th_2,
          decoy_th_3,
          decoy_th_4
        );

        voiceId = result.lastInsertRowid;

        // Generate filename and move file
        const extension = getFileExtension(req.file.originalname);
        audioRelPath = nextVoiceFilename(voiceId, 1, extension);

        // Update record with file path
        const updateVoice = db.prepare(
          "UPDATE voices SET audio_relpath = ? WHERE voice_id = ?"
        );
        updateVoice.run(audioRelPath, voiceId);
      });

      transaction();

      // Move file outside transaction
      await moveUpload(req.file.path, getAbsoluteUploadPath(audioRelPath));

      res.status(201).json({
        voice_id: voiceId,
        name_en,
        name_th,
        audio_relpath: audioRelPath,
        message: "Voice created successfully",
      });
    } catch (error) {
      next(error);
    }
  }
);

// PUT /v1/admin/voices/:id
// Body = {name_en?: str, name_th?: str, decoy_en_1-4?: str, decoy_th_1-4?: str, is_active?: bool}
// Res = {message: str, voice: {voice_id: int, ...}}
router.put("/voices/:id", (req, res, next) => {
  try {
    const db = getDatabase();
    const voiceId = parseInt(req.params.id);
    const {
      name_en,
      name_th,
      decoy_en_1,
      decoy_en_2,
      decoy_en_3,
      decoy_en_4,
      decoy_th_1,
      decoy_th_2,
      decoy_th_3,
      decoy_th_4,
      is_active,
    } = req.body;

    if (isNaN(voiceId) || voiceId <= 0) {
      return res.status(400).json({ error: "Invalid voice ID" });
    }

    // Check if voice exists
    const existingVoice = db
      .prepare("SELECT * FROM voices WHERE voice_id = ?")
      .get(voiceId);
    if (!existingVoice) {
      return res.status(404).json({ error: "Voice not found" });
    }

    const updateVoice = db.prepare(`
      UPDATE voices SET
        name_en = COALESCE(?, name_en),
        name_th = COALESCE(?, name_th),
        decoy_en_1 = COALESCE(?, decoy_en_1),
        decoy_en_2 = COALESCE(?, decoy_en_2),
        decoy_en_3 = COALESCE(?, decoy_en_3),
        decoy_en_4 = COALESCE(?, decoy_en_4),
        decoy_th_1 = COALESCE(?, decoy_th_1),
        decoy_th_2 = COALESCE(?, decoy_th_2),
        decoy_th_3 = COALESCE(?, decoy_th_3),
        decoy_th_4 = COALESCE(?, decoy_th_4),
        is_active = COALESCE(?, is_active)
      WHERE voice_id = ?
    `);

    updateVoice.run(
      name_en,
      name_th,
      decoy_en_1,
      decoy_en_2,
      decoy_en_3,
      decoy_en_4,
      decoy_th_1,
      decoy_th_2,
      decoy_th_3,
      decoy_th_4,
      is_active !== undefined ? (is_active ? 1 : 0) : undefined,
      voiceId
    );

    // Get updated voice
    const updatedVoice = db
      .prepare("SELECT * FROM voices WHERE voice_id = ?")
      .get(voiceId);

    res.json({
      message: "Voice updated successfully",
      voice: updatedVoice,
    });
  } catch (error) {
    next(error);
  }
});

// POST /v1/admin/voices/:id/audio
// Body = FormData{audio: File}
// Res = {message: str, audio_relpath: str, version: int}
router.post(
  "/voices/:id/audio",
  uploadRateLimit,
  upload.single("audio"),
  async (req, res, next) => {
    try {
      const db = getDatabase();
      const voiceId = parseInt(req.params.id);

      if (isNaN(voiceId) || voiceId <= 0) {
        return res.status(400).json({ error: "Invalid voice ID" });
      }

      if (!req.file) {
        return res.status(400).json({ error: "Audio file is required" });
      }

      validateAudioFile(req.file);

      // Check if voice exists
      const existingVoice = db
        .prepare("SELECT * FROM voices WHERE voice_id = ?")
        .get(voiceId);
      if (!existingVoice) {
        return res.status(404).json({ error: "Voice not found" });
      }

      const newVersion = existingVoice.audio_version + 1;
      const extension = getFileExtension(req.file.originalname);
      const newAudioRelPath = nextVoiceFilename(voiceId, newVersion, extension);

      // Delete old audio file
      await deleteFileIfExists(existingVoice.audio_relpath);

      // Move new file
      await moveUpload(req.file.path, getAbsoluteUploadPath(newAudioRelPath));

      // Update database
      const updateVoice = db.prepare(`
      UPDATE voices 
      SET audio_relpath = ?, audio_version = ? 
      WHERE voice_id = ?
    `);
      updateVoice.run(newAudioRelPath, newVersion, voiceId);

      res.json({
        message: "Voice audio updated successfully",
        audio_relpath: newAudioRelPath,
        version: newVersion,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /v1/admin/voices/:id
// Body = {}
// Res = {message: str}
router.delete("/voices/:id", async (req, res, next) => {
  try {
    const db = getDatabase();
    const voiceId = parseInt(req.params.id);

    if (isNaN(voiceId) || voiceId <= 0) {
      return res.status(400).json({ error: "Invalid voice ID" });
    }

    // Get voice to delete associated files
    const voice = db
      .prepare("SELECT * FROM voices WHERE voice_id = ?")
      .get(voiceId);
    if (!voice) {
      return res.status(404).json({ error: "Voice not found" });
    }

    // Delete the voice record (cascading will handle related records)
    const deleteVoice = db.prepare("DELETE FROM voices WHERE voice_id = ?");
    const result = deleteVoice.run(voiceId);

    if (result.changes === 0) {
      return res.status(404).json({ error: "Voice not found" });
    }

    // Delete associated file
    await deleteFileIfExists(voice.audio_relpath);

    res.json({ message: "Voice deleted successfully" });
  } catch (error) {
    next(error);
  }
});

// ===== TEXT-TO-TRACK ADMIN ROUTES =====

// GET /v1/admin/ttt/items
// Body = {}
// Res = {items: [{item_id: int, title_en: str, title_th: str, description_en: str, description_th: str, source_url: str, image_relpath: str, image_version: int, created_at: str, updated_at: str}]}
router.get("/ttt/items", (req, res, next) => {
  try {
    const db = getDatabase();
    const items = db
      .prepare(
        `
      SELECT item_id, title_en, title_th, description_en, description_th, source_url, image_relpath, image_version, created_at, updated_at
      FROM ttt_items
      ORDER BY item_id
    `
      )
      .all();
    res.json({ items });
  } catch (error) {
    next(error);
  }
});

// POST /v1/admin/ttt/items
// Body = FormData{title_en: str, title_th: str, description_en: str, description_th: str, source_url: str, image: File}
// Res = {item_id: int, title_en: str, title_th: str, image_relpath: str, message: str}
router.post(
  "/ttt/items",
  uploadRateLimit,
  upload.single("image"),
  async (req, res, next) => {
    try {
      const db = getDatabase();
      const { title_en, title_th, description_en, description_th, source_url } =
        req.body;

      // Validate required fields
      if (
        !title_en ||
        !title_th ||
        !description_en ||
        !description_th ||
        !source_url ||
        !req.file
      ) {
        return res.status(400).json({
          error: "Missing required fields",
          details:
            "title_en, title_th, description_en, description_th, source_url, and image are required",
        });
      }

      // Validate image file
      validateImageFile(req.file);

      // Validate URL format
      try {
        new URL(source_url);
      } catch (_error) {
        return res.status(400).json({
          error: "Invalid source_url format",
        });
      }

      let imageRelPath = "";
      let itemId;

      const transaction = db.transaction(() => {
        // Insert TTT item record
        const insertItem = db.prepare(`
        INSERT INTO ttt_items (
          title_en, title_th, description_en, description_th, source_url,
          image_relpath, image_version
        ) VALUES (?, ?, ?, ?, ?, '', 1)
      `);

        const result = insertItem.run(
          title_en,
          title_th,
          description_en,
          description_th,
          source_url
        );
        itemId = result.lastInsertRowid;

        // Generate filename and update record
        const extension = getFileExtension(req.file.originalname);
        imageRelPath = nextTttFilename(itemId, 1, extension);

        const updateItem = db.prepare(
          "UPDATE ttt_items SET image_relpath = ? WHERE item_id = ?"
        );
        updateItem.run(imageRelPath, itemId);
      });

      transaction();

      // Move file outside transaction
      await moveUpload(req.file.path, getAbsoluteUploadPath(imageRelPath));

      res.status(201).json({
        item_id: itemId,
        title_en,
        title_th,
        image_relpath: imageRelPath,
        message: "TTT item created successfully",
      });
    } catch (error) {
      next(error);
    }
  }
);

// PUT /v1/admin/ttt/items/:id
// Body = {title_en?: str, title_th?: str, description_en?: str, description_th?: str, source_url?: str}
// Res = {message: str, item: {item_id: int, ...}}
router.put("/ttt/items/:id", (req, res, next) => {
  try {
    const db = getDatabase();
    const itemId = parseInt(req.params.id);
    const { title_en, title_th, description_en, description_th, source_url } =
      req.body;

    if (isNaN(itemId) || itemId <= 0) {
      return res.status(400).json({ error: "Invalid item ID" });
    }

    // Check if item exists
    const existingItem = db
      .prepare("SELECT * FROM ttt_items WHERE item_id = ?")
      .get(itemId);
    if (!existingItem) {
      return res.status(404).json({ error: "TTT item not found" });
    }

    // Validate URL format if provided
    if (source_url) {
      try {
        new URL(source_url);
      } catch (_error) {
        return res.status(400).json({
          error: "Invalid source_url format",
        });
      }
    }

    const updateItem = db.prepare(`
      UPDATE ttt_items SET
        title_en = COALESCE(?, title_en),
        title_th = COALESCE(?, title_th),
        description_en = COALESCE(?, description_en),
        description_th = COALESCE(?, description_th),
        source_url = COALESCE(?, source_url)
      WHERE item_id = ?
    `);

    updateItem.run(
      title_en,
      title_th,
      description_en,
      description_th,
      source_url,
      itemId
    );

    // Get updated item
    const updatedItem = db
      .prepare("SELECT * FROM ttt_items WHERE item_id = ?")
      .get(itemId);

    res.json({
      message: "TTT item updated successfully",
      item: updatedItem,
    });
  } catch (error) {
    next(error);
  }
});

// POST /v1/admin/ttt/items/:id/image
// Body = FormData{image: File}
// Res = {message: str, image_relpath: str, version: int}
router.post(
  "/ttt/items/:id/image",
  uploadRateLimit,
  upload.single("image"),
  async (req, res, next) => {
    try {
      const db = getDatabase();
      const itemId = parseInt(req.params.id);

      if (isNaN(itemId) || itemId <= 0) {
        return res.status(400).json({ error: "Invalid item ID" });
      }

      if (!req.file) {
        return res.status(400).json({ error: "Image file is required" });
      }

      validateImageFile(req.file);

      // Check if item exists
      const existingItem = db
        .prepare("SELECT * FROM ttt_items WHERE item_id = ?")
        .get(itemId);
      if (!existingItem) {
        return res.status(404).json({ error: "TTT item not found" });
      }

      const newVersion = existingItem.image_version + 1;
      const extension = getFileExtension(req.file.originalname);
      const newImageRelPath = nextTttFilename(itemId, newVersion, extension);

      // Delete old image file
      await deleteFileIfExists(existingItem.image_relpath);

      // Move new file
      await moveUpload(req.file.path, getAbsoluteUploadPath(newImageRelPath));

      // Update database
      const updateItem = db.prepare(`
      UPDATE ttt_items 
      SET image_relpath = ?, image_version = ? 
      WHERE item_id = ?
    `);
      updateItem.run(newImageRelPath, newVersion, itemId);

      res.json({
        message: "TTT item image updated successfully",
        image_relpath: newImageRelPath,
        version: newVersion,
      });
    } catch (error) {
      next(error);
    }
  }
);

// DELETE /v1/admin/ttt/items/:id
// Body = {}
// Res = {message: str}
router.delete("/ttt/items/:id", async (req, res, next) => {
  try {
    const db = getDatabase();
    const itemId = parseInt(req.params.id);

    if (isNaN(itemId) || itemId <= 0) {
      return res.status(400).json({ error: "Invalid item ID" });
    }

    // Get item to delete associated files
    const item = db
      .prepare("SELECT * FROM ttt_items WHERE item_id = ?")
      .get(itemId);
    if (!item) {
      return res.status(404).json({ error: "TTT item not found" });
    }

    // Delete the item record
    const deleteItem = db.prepare("DELETE FROM ttt_items WHERE item_id = ?");
    const result = deleteItem.run(itemId);

    if (result.changes === 0) {
      return res.status(404).json({ error: "TTT item not found" });
    }

    // Delete associated file
    await deleteFileIfExists(item.image_relpath);

    res.json({ message: "TTT item deleted successfully" });
  } catch (error) {
    next(error);
  }
});

export default router;
