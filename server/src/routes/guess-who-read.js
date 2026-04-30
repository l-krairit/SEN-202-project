import express from "express";
import { v4 as uuidv4 } from "uuid";
import { getDatabase } from "../db.js";
import { requireClientSecret } from "../middleware/secrets.js";
import { config } from "../config.js";
import { getBangkokDayKey } from "../utils/time.js";
import { leaderboardSSE } from "../sse/leaderboard.js";

const router = express.Router();

// Apply client secret middleware
router.use(requireClientSecret);

// Fisher-Yates shuffle function
export function shuffleArray(array) {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Generate questions for a game session - simplified to just pick 5 random voices
function generateQuestions(db, sessionId, rounds, _locale) {
  // Get all active voices
  const voices = db.prepare("SELECT * FROM voices WHERE is_active = 1").all();

  if (voices.length === 0) {
    throw new Error("No active voices available for questions");
  }

  // Shuffle voices and take first `rounds` number (default 5)
  const shuffledVoices = shuffleArray(voices);
  const selectedVoices = shuffledVoices.slice(
    0,
    Math.min(rounds, voices.length)
  );

  const questions = [];

  for (let roundNo = 1; roundNo <= rounds; roundNo++) {
    const selectedVoice = selectedVoices[roundNo - 1] || shuffledVoices[0]; // fallback to first if we need more

    // Create choices array (correct answer + 4 decoys)
    const choicesEn = [
      selectedVoice.name_en,
      selectedVoice.decoy_en_1,
      selectedVoice.decoy_en_2,
      selectedVoice.decoy_en_3,
      selectedVoice.decoy_en_4,
    ];

    const choicesTh = [
      selectedVoice.name_th,
      selectedVoice.decoy_th_1,
      selectedVoice.decoy_th_2,
      selectedVoice.decoy_th_3,
      selectedVoice.decoy_th_4,
    ];

    // Generate random indices for shuffling (same permutation for both languages)
    const indices = [0, 1, 2, 3, 4];
    const shuffledIndices = shuffleArray(indices);

    // Apply the same shuffle to both language arrays
    const shuffledEn = shuffledIndices.map((i) => choicesEn[i]);
    const shuffledTh = shuffledIndices.map((i) => choicesTh[i]);

    // Find where the correct answer ended up after shuffle
    const correctIndex = shuffledIndices.indexOf(0);

    const qid = uuidv4();
    const question = {
      qid,
      session_id: sessionId,
      round_no: roundNo,
      voice_id: selectedVoice.voice_id,
      audio_relpath: selectedVoice.audio_relpath,
      correct_index: correctIndex,
      choice_en_1: shuffledEn[0],
      choice_en_2: shuffledEn[1],
      choice_en_3: shuffledEn[2],
      choice_en_4: shuffledEn[3],
      choice_en_5: shuffledEn[4],
      choice_th_1: shuffledTh[0],
      choice_th_2: shuffledTh[1],
      choice_th_3: shuffledTh[2],
      choice_th_4: shuffledTh[3],
      choice_th_5: shuffledTh[4],
    };

    questions.push(question);
  }

  return questions;
}

// POST /v1/guess-who-read/session
// Body = {player_name: str, locale: str}
// Res = {session_id: str, rounds: int, round_time_ms: int}
router.post("/session", (req, res, next) => {
  try {
    const db = getDatabase();
    const { player_name, locale } = req.body;

    // Validate input
    if (!player_name || !locale) {
      return res.status(400).json({
        error: "Missing required fields",
        details: "player_name and locale are required",
      });
    }

    if (!["en", "th"].includes(locale)) {
      return res.status(400).json({
        error: "Invalid locale",
        details: 'Locale must be "en" or "th"',
      });
    }

    if (player_name.length > 100) {
      return res.status(400).json({
        error: "Player name too long",
        details: "Player name must be 100 characters or less",
      });
    }

    const sessionId = uuidv4();
    const rounds = config.roundCount;
    const roundTimeMs = config.roundTimeMs;

    // Create game session
    const insertSession = db.prepare(`
      INSERT INTO game_sessions (
        session_id, player_name, locale, rounds, round_time_ms
      ) VALUES (?, ?, ?, ?, ?)
    `);

    insertSession.run(sessionId, player_name, locale, rounds, roundTimeMs);

    res.status(201).json({
      session_id: sessionId,
      rounds,
      round_time_ms: roundTimeMs,
    });
  } catch (error) {
    next(error);
  }
});

// POST /v1/guess-who-read/:sessionId/start
// Body = {}
// Res = {locale: str, round_time_ms: int, questions: [{qid: str, round_no: int, voice_id: int, audio_relpath: str, choices: [str], correct_index: int}]}
router.post("/:sessionId/start", (req, res, next) => {
  try {
    const db = getDatabase();
    const sessionId = req.params.sessionId;
    const { locale } = req.body;

    // Check if session exists
    const session = db
      .prepare("SELECT * FROM game_sessions WHERE session_id = ?")
      .get(sessionId);
    if (!session) {
      return res.status(404).json({ error: "Game session not found" });
    }

    if (session.status !== "in_progress") {
      return res.status(400).json({ error: "Game session is not in progress" });
    }

    const activeLocale = locale || session.locale;
    if (locale && locale !== session.locale) {
      db.prepare("UPDATE game_sessions SET locale = ? WHERE session_id = ?")
        .run(locale, sessionId);
    }


    // Check if questions already exist (idempotent)
    const existingQuestions = db
      .prepare(
        "SELECT COUNT(*) as count FROM game_questions WHERE session_id = ?"
      )
      .get(sessionId);

    let questions;
    if (existingQuestions.count > 0) {
      // Return existing questions
      questions = db
        .prepare(
          "SELECT * FROM game_questions WHERE session_id = ? ORDER BY round_no"
        )
        .all(sessionId);
    } else {
      // Generate new questions
      const newQuestions = generateQuestions(
        db,
        sessionId,
        session.rounds,
        session.locale
      );

      // Insert questions into database
      const insertQuestion = db.prepare(`
        INSERT INTO game_questions (
          qid, session_id, round_no, voice_id, audio_relpath, correct_index,
          choice_en_1, choice_en_2, choice_en_3, choice_en_4, choice_en_5,
          choice_th_1, choice_th_2, choice_th_3, choice_th_4, choice_th_5
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const transaction = db.transaction(() => {
        for (const q of newQuestions) {
          insertQuestion.run(
            q.qid,
            q.session_id,
            q.round_no,
            q.voice_id,
            q.audio_relpath,
            q.correct_index,
            q.choice_en_1,
            q.choice_en_2,
            q.choice_en_3,
            q.choice_en_4,
            q.choice_en_5,
            q.choice_th_1,
            q.choice_th_2,
            q.choice_th_3,
            q.choice_th_4,
            q.choice_th_5
          );
        }
      });

      transaction();
      questions = newQuestions;
    }

    // Format questions for response based on locale
    const formattedQuestions = questions.map((q) => {
      const choices =
        activeLocale === "en"
          ? [
            q.choice_en_1,
            q.choice_en_2,
            q.choice_en_3,
            q.choice_en_4,
            q.choice_en_5,
          ]
          : [
            q.choice_th_1,
            q.choice_th_2,
            q.choice_th_3,
            q.choice_th_4,
            q.choice_th_5,
          ];

      return {
        qid: q.qid,
        round_no: q.round_no,
        voice_id: q.voice_id,
        audio_relpath: q.audio_relpath,
        choices,
        correct_index: q.correct_index,
      };
    });

    res.json({
      locale: activeLocale,
      round_time_ms: session.round_time_ms,
      questions: formattedQuestions,
    });
  } catch (error) {
    next(error);
  }
});

// POST /v1/guess-who-read/:sessionId/submit
// Body = {answers: [{qid: str, selected_index: int, answer_time_ms: int}]}
// Res = {score: int, correct_count: int, total_time_ms: int, results: [{qid: str, correct: bool, points_earned: int}]}
router.post("/:sessionId/submit", (req, res, next) => {
  try {
    const db = getDatabase();
    const sessionId = req.params.sessionId;
    const { answers } = req.body;

    // Validate input
    if (!answers || !Array.isArray(answers)) {
      return res.status(400).json({
        error: "Missing required field",
        details: "answers array is required",
      });
    }

    // Check if session exists and is in progress
    const session = db
      .prepare("SELECT * FROM game_sessions WHERE session_id = ?")
      .get(sessionId);
    if (!session) {
      return res.status(404).json({ error: "Game session not found" });
    }

    if (session.status !== "in_progress") {
      return res.status(400).json({ error: "Game session is not in progress" });
    }

    // Get all questions for this session
    const questions = db
      .prepare(
        "SELECT * FROM game_questions WHERE session_id = ? ORDER BY round_no"
      )
      .all(sessionId);

    if (questions.length === 0) {
      return res
        .status(400)
        .json({ error: "No questions found for session. Call /start first" });
    }

    // Validate answers format
    for (const answer of answers) {
      const { qid, selected_index, answer_time_ms } = answer;

      if (
        !qid ||
        selected_index === undefined ||
        answer_time_ms === undefined
      ) {
        return res.status(400).json({
          error: "Invalid answer format",
          details:
            "Each answer must have qid, selected_index, and answer_time_ms",
        });
      }

      if (
        !Number.isInteger(selected_index) ||
        selected_index < 0 ||
        selected_index > 4
      ) {
        return res.status(400).json({
          error: "Invalid selected_index",
          details: "selected_index must be an integer between 0 and 4",
        });
      }

      if (!Number.isInteger(answer_time_ms) || answer_time_ms < 0) {
        return res.status(400).json({
          error: "Invalid answer_time_ms",
          details: "answer_time_ms must be a non-negative integer",
        });
      }
    }

    // Process all answers in a transaction
    let totalScore = 0;
    let correctCount = 0;
    let totalTimeMs = 0;
    const results = [];

    // Default round time is 20 seconds
    const _defaultRoundTimeSec = 20;

    const transaction = db.transaction(() => {
      // Clear any existing answers for this session
      db.prepare("DELETE FROM game_answers WHERE session_id = ?").run(
        sessionId
      );

      const insertAnswer = db.prepare(`
        INSERT INTO game_answers (session_id, qid, selected_idx, answer_time_ms, correct)
        VALUES (?, ?, ?, ?, ?)
      `);

      for (const answer of answers) {
        const { qid, selected_index, answer_time_ms } = answer;

        // Find the corresponding question
        const question = questions.find((q) => q.qid === qid);
        if (!question) {
          throw new Error(`Question ${qid} not found for session ${sessionId}`);
        }

        // Determine if answer is correct
        const correct = selected_index === question.correct_index;
        const correctInt = correct ? 1 : 0;

        // Calculate score
        let pointsEarned = 0;
        if (correct) {
          // 100 for correctness
          pointsEarned = 100;
          // Time bonus: 100 - 5 * seconds
          const seconds = Math.floor(answer_time_ms / 1000);
          let bonus = 100 - 5 * seconds;
          // Clamp bonus to minimum 0
          if (bonus < 0) bonus = 0;
          pointsEarned += bonus;
        }

        // Insert answer
        insertAnswer.run(
          sessionId,
          qid,
          selected_index,
          answer_time_ms,
          correctInt
        );

        // Update totals
        totalScore += pointsEarned;
        correctCount += correctInt;
        totalTimeMs += answer_time_ms;

        results.push({
          qid,
          correct,
          points_earned: pointsEarned,
        });
      }

      // Update session with final results and mark as completed
      const dayKey = getBangkokDayKey();
      const updateSession = db.prepare(`
        UPDATE game_sessions 
        SET correct_count = ?, 
            score = ?, 
            total_time_ms = ?,
            status = 'completed',
            finished_at = datetime('now'),
            day_key = ?
        WHERE session_id = ?
      `);
      updateSession.run(
        correctCount,
        totalScore,
        totalTimeMs,
        dayKey,
        sessionId
      );
    });

    transaction();

    // Broadcast leaderboard update via SSE
    setTimeout(() => {
      leaderboardSSE.sendLeaderboardUpdate("both");
    }, 100);

    res.json({
      score: totalScore,
      correct_count: correctCount,
      total_time_ms: totalTimeMs,
      results,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
