#!/bin/bash

# Real-time curl command generator for testing the API
# This script creates a session and generates the correct curl commands with actual IDs

BASE_URL="http://localhost:8080"
CLIENT_SECRET="demo-client-secret-2024"

echo "🧪 View 'til Touch API - Real-time Test Generator"
echo "=================================================="

# Check if server is running
echo "🔍 Checking if server is running..."
if ! curl -s "$BASE_URL/healthz" > /dev/null 2>&1; then
    echo "❌ Server is not running! Start it with: npm run dev"
    exit 1
fi
echo "✅ Server is running"

# Check if jq is available
if ! command -v jq &> /dev/null; then
    echo "⚠️  jq not found. Install it for better JSON parsing: brew install jq"
    echo "    Continuing without jq..."
    JQ_AVAILABLE=false
else
    echo "✅ jq is available for JSON parsing"
    JQ_AVAILABLE=true
fi

echo ""
echo "🎮 STEP 1: Creating game session..."
echo "==================================="

# Create session
SESSION_RESPONSE=$(curl -s -X POST "$BASE_URL/v1/guess-who-read/session" \
  -H "Content-Type: application/json" \
  -H "X-Client-Secret: $CLIENT_SECRET" \
  -d '{
    "player_name": "Shell Test Player",
    "locale": "en"
  }')

echo "Response: $SESSION_RESPONSE"

if [ "$JQ_AVAILABLE" = true ]; then
    SESSION_ID=$(echo "$SESSION_RESPONSE" | jq -r '.session_id // empty')
    if [ -z "$SESSION_ID" ] || [ "$SESSION_ID" = "null" ]; then
        echo "❌ Failed to create session!"
        exit 1
    fi
else
    # Fallback parsing without jq
    SESSION_ID=$(echo "$SESSION_RESPONSE" | grep -o '"session_id":"[^"]*"' | cut -d'"' -f4)
    if [ -z "$SESSION_ID" ]; then
        echo "❌ Failed to create session!"
        exit 1
    fi
fi

echo "✅ Session created: $SESSION_ID"

echo ""
echo "🎯 STEP 2: Starting game and getting questions..."
echo "=============================================="

# Start game
GAME_RESPONSE=$(curl -s -X POST "$BASE_URL/v1/guess-who-read/$SESSION_ID/start" \
  -H "Content-Type: application/json" \
  -H "X-Client-Secret: $CLIENT_SECRET" \
  -d '{}')

echo "Response: $GAME_RESPONSE"

if [ "$JQ_AVAILABLE" = true ]; then
    # Extract QIDs using jq
    QID1=$(echo "$GAME_RESPONSE" | jq -r '.questions[0].qid // empty')
    QID2=$(echo "$GAME_RESPONSE" | jq -r '.questions[1].qid // empty')
    QID3=$(echo "$GAME_RESPONSE" | jq -r '.questions[2].qid // empty')
    QID4=$(echo "$GAME_RESPONSE" | jq -r '.questions[3].qid // empty')
    QID5=$(echo "$GAME_RESPONSE" | jq -r '.questions[4].qid // empty')
else
    # Fallback parsing without jq (simplified)
    QID1=$(echo "$GAME_RESPONSE" | grep -o '"qid":"[^"]*"' | head -n1 | cut -d'"' -f4)
    QID2=$(echo "$GAME_RESPONSE" | grep -o '"qid":"[^"]*"' | head -n2 | tail -n1 | cut -d'"' -f4)
    QID3=$(echo "$GAME_RESPONSE" | grep -o '"qid":"[^"]*"' | head -n3 | tail -n1 | cut -d'"' -f4)
    QID4=$(echo "$GAME_RESPONSE" | grep -o '"qid":"[^"]*"' | head -n4 | tail -n1 | cut -d'"' -f4)
    QID5=$(echo "$GAME_RESPONSE" | grep -o '"qid":"[^"]*"' | head -n5 | tail -n1 | cut -d'"' -f4)
fi

if [ -z "$QID1" ] || [ -z "$QID5" ]; then
    echo "❌ Failed to get questions!"
    exit 1
fi

echo "✅ Questions received:"
echo "   Q1: $QID1"
echo "   Q2: $QID2"
echo "   Q3: $QID3"
echo "   Q4: $QID4"
echo "   Q5: $QID5"

echo ""
echo "🚀 STEP 3: Ready to submit answers!"
echo "=================================="
echo ""
echo "Copy and run this curl command to submit all answers:"
echo "----------------------------------------------------"

echo "curl -X POST \"$BASE_URL/v1/guess-who-read/$SESSION_ID/submit\" \\"
echo "  -H \"Content-Type: application/json\" \\"
echo "  -H \"X-Client-Secret: $CLIENT_SECRET\" \\"
echo "  -d '{"
echo "    \"answers\": ["
echo "      {\"qid\": \"$QID1\", \"selected_index\": 0, \"answer_time_ms\": 5000},"
echo "      {\"qid\": \"$QID2\", \"selected_index\": 1, \"answer_time_ms\": 4500},"
echo "      {\"qid\": \"$QID3\", \"selected_index\": 2, \"answer_time_ms\": 6000},"
echo "      {\"qid\": \"$QID4\", \"selected_index\": 1, \"answer_time_ms\": 3500},"
echo "      {\"qid\": \"$QID5\", \"selected_index\": 3, \"answer_time_ms\": 7000}"
echo "    ]"
echo "  }'"

echo ""
echo "🤖 OR run the auto-submit command:"
echo "-----------------------------------"

# Auto-submit for convenience
echo "Submitting answers automatically in 3 seconds... (Ctrl+C to cancel)"
sleep 3

SUBMIT_RESPONSE=$(curl -s -X POST "$BASE_URL/v1/guess-who-read/$SESSION_ID/submit" \
  -H "Content-Type: application/json" \
  -H "X-Client-Secret: $CLIENT_SECRET" \
  -d "{
    \"answers\": [
      {\"qid\": \"$QID1\", \"selected_index\": 0, \"answer_time_ms\": 5000},
      {\"qid\": \"$QID2\", \"selected_index\": 1, \"answer_time_ms\": 4500},
      {\"qid\": \"$QID3\", \"selected_index\": 2, \"answer_time_ms\": 6000},
      {\"qid\": \"$QID4\", \"selected_index\": 1, \"answer_time_ms\": 3500},
      {\"qid\": \"$QID5\", \"selected_index\": 3, \"answer_time_ms\": 7000}
    ]
  }")

echo "🎉 Submit Response: $SUBMIT_RESPONSE"

if [ "$JQ_AVAILABLE" = true ]; then
    SCORE=$(echo "$SUBMIT_RESPONSE" | jq -r '.score // "Unknown"')
    CORRECT_COUNT=$(echo "$SUBMIT_RESPONSE" | jq -r '.correct_count // "Unknown"')
    echo "✅ Game completed! Score: $SCORE, Correct: $CORRECT_COUNT/5"
else
    echo "✅ Game completed! (Install jq to see parsed results)"
fi

echo ""
echo "🏆 Check leaderboard:"
echo "--------------------"
echo "curl \"$BASE_URL/v1/leaderboard?range=today&limit=5\" \\"
echo "  -H \"X-Client-Secret: $CLIENT_SECRET\""

echo ""
echo "🎯 Test complete! The session $SESSION_ID has been used."
echo "Run this script again to create a new session."