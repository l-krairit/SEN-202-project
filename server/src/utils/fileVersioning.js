import fs from "fs";
import path from "path";
import { config } from "../config.js";
import { v4 as uuidv4 } from "uuid";

export function nextVoiceFilename(voiceId, version, ext) {
  // Add a unique UUID suffix for cache busting
  const unique = uuidv4();
  return `audio/voice_${voiceId}_v${version}_${unique}.${ext}`;
}

export function nextTttFilename(itemId, version, ext) {
  // Add a unique UUID suffix for cache busting
  const unique = uuidv4();
  return `images/ttt_${itemId}_v${version}_${unique}.${ext}`;
}

export function getFileExtension(filename) {
  return path.extname(filename).slice(1).toLowerCase();
}

export function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export async function moveUpload(tmpPath, destAbsPath) {
  try {
    // Ensure destination directory exists
    const destDir = path.dirname(destAbsPath);
    ensureDirectoryExists(destDir);

    // Move file from temp location to final destination
    await fs.promises.rename(tmpPath, destAbsPath);

    return true;
  } catch (error) {
    console.error("Failed to move upload:", error);

    // Try copying if rename fails (cross-device move)
    try {
      await fs.promises.copyFile(tmpPath, destAbsPath);
      await fs.promises.unlink(tmpPath); // Remove temp file
      return true;
    } catch (copyError) {
      console.error("Failed to copy upload:", copyError);
      throw copyError;
    }
  }
}

export async function deleteFileIfExists(filePath) {
  try {
    await fs.promises.unlink(filePath);
    return true;
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Failed to delete file:", error);
    }
    return false;
  }
}

export function getAbsoluteUploadPath(relativePath) {
  return path.join(config.uploadDir, relativePath);
}

export function validateAudioFile(file) {
  const allowedTypes = ["audio/mpeg", "audio/wav", "audio/mp3"];

  if (!allowedTypes.includes(file.mimetype)) {
    throw new Error(
      `Invalid audio file type. Allowed: ${allowedTypes.join(", ")}`
    );
  }

  if (file.size > config.maxAudioBytes) {
    throw new Error(
      `Audio file too large. Maximum size: ${config.maxAudioMB}MB`
    );
  }

  return true;
}

export function validateImageFile(file) {
  const allowedTypes = ["image/png", "image/jpeg", "image/jpg"];

  if (!allowedTypes.includes(file.mimetype)) {
    throw new Error(
      `Invalid image file type. Allowed: ${allowedTypes.join(", ")}`
    );
  }

  if (file.size > config.maxImageBytes) {
    throw new Error(
      `Image file too large. Maximum size: ${config.maxImageMB}MB`
    );
  }

  return true;
}
