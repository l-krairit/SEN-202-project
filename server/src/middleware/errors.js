export function errorHandler(err, req, res, _next) {
  console.error("Error:", err);

  // Handle specific error types
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      error: "File too large",
      details: `File size exceeds the maximum allowed limit`,
    });
  }

  if (err.code === "LIMIT_FILE_COUNT") {
    return res.status(413).json({
      error: "Too many files",
      details: "Only one file allowed per upload",
    });
  }

  if (err.code === "LIMIT_UNEXPECTED_FILE") {
    return res.status(400).json({
      error: "Unexpected file",
      details: "File field not expected or invalid",
    });
  }

  // SQLite constraint errors
  if (err.code === "SQLITE_CONSTRAINT_UNIQUE") {
    return res.status(409).json({
      error: "Duplicate entry",
      details: "Resource already exists",
    });
  }

  if (err.code === "SQLITE_CONSTRAINT_FOREIGNKEY") {
    return res.status(400).json({
      error: "Invalid reference",
      details: "Referenced resource does not exist",
    });
  }

  // Validation errors
  if (err.name === "ValidationError") {
    return res.status(400).json({
      error: "Validation failed",
      details: err.message,
    });
  }

  // File system errors
  if (err.code === "ENOENT") {
    return res.status(404).json({
      error: "File not found",
      details: "Requested file does not exist",
    });
  }

  if (err.code === "EACCES") {
    return res.status(500).json({
      error: "File access denied",
      details: "Unable to access file due to permissions",
    });
  }

  // Default server error
  res.status(500).json({
    error: "Internal server error",
    details:
      process.env.NODE_ENV === "development"
        ? err.message
        : "An unexpected error occurred",
  });
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: "Not found",
    details: `Route ${req.method} ${req.path} not found`,
  });
}
