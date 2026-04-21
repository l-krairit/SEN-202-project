// Set all environment variables before any module is imported.
// dotenv.config() in config.js does NOT override pre-existing env vars,
// so these values will take effect for every test file.
process.env.NODE_ENV = 'test';
process.env.CLIENT_SECRET = 'test-client-secret';
process.env.ADMIN_SECRET = 'test-admin-secret';
process.env.DATABASE_PATH = ':memory:';
process.env.UPLOAD_DIR = '/tmp/test-uploads';
process.env.ROUND_COUNT = '5';
process.env.ROUND_TIME_MS = '10000';
process.env.TIMEZONE = 'Asia/Bangkok';
process.env.MAX_AUDIO_MB = '30';
process.env.MAX_IMAGE_MB = '10';
