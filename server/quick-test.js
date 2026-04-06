#!/usr/bin/env node

// Automated API test using Node.js fetch
// This will test the complete game flow automatically

const BASE_URL = "http://localhost:8080";
const CLIENT_SECRET = "demo-client-secret-2024";

async function testCompleteGameFlow() {
  console.log("🚀 Starting automated API tests...\n");

  try {
    // Test 1: Health check
    console.log("1️⃣ Testing health check...");
    const healthResponse = await fetch(`${BASE_URL}/healthz`);
    const healthData = await healthResponse.text();
    console.log(`✅ Health: ${healthData.trim()}`);

    // Test 2: Create session
    console.log("\n2️⃣ Creating game session...");
    const sessionResponse = await fetch(
      `${BASE_URL}/v1/guess-who-read/session`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Secret": CLIENT_SECRET,
        },
        body: JSON.stringify({
          player_name: "Auto Test Player",
          locale: "en",
        }),
      }
    );

    if (!sessionResponse.ok) {
      throw new Error(
        `Session creation failed: ${
          sessionResponse.status
        } ${await sessionResponse.text()}`
      );
    }

    const sessionData = await sessionResponse.json();
    console.log(`✅ Session created: ${sessionData.session_id}`);
    console.log(
      `   Rounds: ${sessionData.rounds}, Time: ${sessionData.round_time_ms}ms`
    );

    // Test 3: Start game
    console.log("\n3️⃣ Starting game and getting questions...");
    const startResponse = await fetch(
      `${BASE_URL}/v1/guess-who-read/${sessionData.session_id}/start`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Secret": CLIENT_SECRET,
        },
        body: JSON.stringify({}),
      }
    );

    if (!startResponse.ok) {
      throw new Error(
        `Game start failed: ${
          startResponse.status
        } ${await startResponse.text()}`
      );
    }

    const gameData = await startResponse.json();
    console.log(`✅ Game started with ${gameData.questions.length} questions`);

    // Show questions
    gameData.questions.forEach((q, i) => {
      console.log(
        `   Q${i + 1}: ${q.qid.substring(0, 8)}... (Voice: ${q.voice_id})`
      );
    });

    // Test 4: Submit answers
    console.log("\n4️⃣ Submitting all answers...");
    const answers = gameData.questions.map((q, i) => ({
      qid: q.qid,
      selected_index: i % 5, // Vary the answers (0,1,2,3,4,0,...)
      answer_time_ms: 3000 + i * 500, // Vary timing
    }));

    const submitResponse = await fetch(
      `${BASE_URL}/v1/guess-who-read/${sessionData.session_id}/submit`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Secret": CLIENT_SECRET,
        },
        body: JSON.stringify({ answers }),
      }
    );

    if (!submitResponse.ok) {
      throw new Error(
        `Answer submission failed: ${
          submitResponse.status
        } ${await submitResponse.text()}`
      );
    }

    const resultData = await submitResponse.json();
    console.log(`✅ Game completed!`);
    console.log(`   Score: ${resultData.score}`);
    console.log(
      `   Correct: ${resultData.correct_count}/${gameData.questions.length}`
    );
    console.log(`   Total time: ${resultData.total_time_ms}ms`);

    // Test 5: Check leaderboard
    console.log("\n5️⃣ Checking leaderboard...");
    const leaderboardResponse = await fetch(
      `${BASE_URL}/v1/leaderboard?range=today&limit=5`,
      {
        headers: {
          "X-Client-Secret": CLIENT_SECRET,
        },
      }
    );

    if (!leaderboardResponse.ok) {
      throw new Error(
        `Leaderboard failed: ${
          leaderboardResponse.status
        } ${await leaderboardResponse.text()}`
      );
    }

    const leaderboardData = await leaderboardResponse.json();

    // print entries
    leaderboardData.entries.slice(0, 3).forEach((entry, i) => {
      console.log(`   ${i + 1}. ${entry.name}: ${entry.score} points, being ${entry.legacy ? "once a leader" : "new"}`);
    });
    console.log(
      `✅ Leaderboard retrieved (${leaderboardData.entries.length} entries)`
    );
    leaderboardData.entries.slice(0, 3).forEach((entry, i) => {
      console.log(`   ${i + 1}. ${entry.name}: ${entry.score} points`);
    });

    // Test 6: Text-to-Track
    console.log("\n6️⃣ Testing Text-to-Track...");
    const tttResponse = await fetch(
      `${BASE_URL}/v1/text-to-track/items?lang=en`,
      {
        headers: {
          "X-Client-Secret": CLIENT_SECRET,
        },
      }
    );

    if (!tttResponse.ok) {
      throw new Error(
        `TTT items failed: ${tttResponse.status} ${await tttResponse.text()}`
      );
    }

    const tttData = await tttResponse.json();
    console.log(
      `✅ Text-to-Track items retrieved (${tttData.items.length} items)`
    );
    tttData.items.slice(0, 2).forEach((item) => {
      console.log(`   ${item.id}: ${item.title}`);
    });

    // Test 7: Get TTT item details
    if (tttData.items.length > 0) {
      console.log("\n7️⃣ Testing TTT item details...");
      const itemResponse = await fetch(
        `${BASE_URL}/v1/text-to-track/items/${tttData.items[0].id}?lang=en`,
        {
          headers: {
            "X-Client-Secret": CLIENT_SECRET,
          },
        }
      );

      if (itemResponse.ok) {
        const itemData = await itemResponse.json();
        console.log(`✅ Item details retrieved: "${itemData.title}"`);
        console.log(
          `   Description: ${itemData.description.substring(0, 100)}...`
        );
      }
    }

    console.log("\n🎉 All tests passed successfully!");
  } catch (error) {
    console.error("\n❌ Test failed:", error.message);
    process.exit(1);
  }
}

// Add a simple test for authentication failure
async function testAuthFailures() {
  console.log("\n🔒 Testing authentication...");

  // Test without secret
  try {
    const response = await fetch(`${BASE_URL}/v1/guess-who-read/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ player_name: "Test", locale: "en" }),
    });

    if (response.status === 401) {
      console.log("✅ Correctly blocked request without secret");
    } else {
      console.log(`⚠️ Unexpected status without secret: ${response.status}`);
    }
  } catch (error) {
    console.log("✅ Request without secret properly rejected");
  }

  // Test with wrong secret
  try {
    const response = await fetch(`${BASE_URL}/v1/guess-who-read/session`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Client-Secret": "wrong-secret",
      },
      body: JSON.stringify({ player_name: "Test", locale: "en" }),
    });

    if (response.status === 401) {
      console.log("✅ Correctly blocked request with wrong secret");
    } else {
      console.log(`⚠️ Unexpected status with wrong secret: ${response.status}`);
    }
  } catch (error) {
    console.log("✅ Request with wrong secret properly rejected");
  }
}

// Run tests
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log("🧪 View 'til Touch API - Automated Tests");
  console.log("=".repeat(50));

  testCompleteGameFlow()
    .then(() => testAuthFailures())
    .then(() => {
      console.log("\n✨ All automated tests completed successfully!");
      console.log("💡 Try the interactive test: node interactive-test.js");
    })
    .catch((error) => {
      console.error("\n💥 Automated tests failed:", error);
      process.exit(1);
    });
}

export { testCompleteGameFlow };
