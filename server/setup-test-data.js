#!/usr/bin/env node

// Setup test data for manual testing
// This script adds some sample voices and TTT items to the database

import { initDatabase, getDatabase } from "./src/db.js";
import { config } from "./src/config.js";
import fs from "fs";
import path from "path";

// Mock file creation functions
function createMockAudioFile(voiceNumber, sampleAudioPath) {
  // Simply copy the existing sample.mp3 file - much simpler and guaranteed to work!
  try {
    return fs.readFileSync(sampleAudioPath);
  } catch (error) {
    console.warn(`⚠️  Could not read sample audio file: ${sampleAudioPath}`);
    console.warn("   Creating minimal MP3 placeholder instead...");

    // Fallback: create a minimal valid MP3 with basic header
    const mp3Header = Buffer.from([
      0xff,
      0xfb,
      0x90,
      0x00, // MP3 sync + header for 44.1kHz, stereo
      ...new Array(1000).fill(0x00), // Silence data (~25ms)
    ]);
    return mp3Header;
  }
}

function createMockImageFile(itemNumber) {
  // Create a minimal valid JPEG file that can be opened by image viewers
  // This creates a small solid color image (64x64 pixels)

  const colors = [
    [255, 100, 100], // Red
    [100, 255, 100], // Green
    [100, 100, 255], // Blue
    [255, 255, 100], // Yellow
    [255, 100, 255], // Magenta
    [100, 255, 255], // Cyan
    [200, 200, 200], // Light gray
    [150, 100, 200], // Purple
    [255, 150, 100], // Orange
    [100, 200, 150], // Mint green
  ];

  const color = colors[(itemNumber - 1) % colors.length];

  // JPEG file structure
  const jpegHeader = Buffer.from([
    // SOI (Start of Image)
    0xff,
    0xd8,

    // APP0 segment (JFIF)
    0xff,
    0xe0,
    0x00,
    0x10,
    0x4a,
    0x46,
    0x49,
    0x46,
    0x00, // "JFIF\0"
    0x01,
    0x01, // Version 1.1
    0x00, // Units: no units
    0x00,
    0x01,
    0x00,
    0x01, // X and Y density = 1
    0x00,
    0x00, // No thumbnail

    // Comment segment with our metadata
    0xff,
    0xfe,
    0x00,
    0x20, // COM segment, 32 bytes
    ...Buffer.from(`TTT Item ${itemNumber} - View til Touch`, "ascii"),
    0x00,

    // DQT (Define Quantization Table)
    0xff,
    0xdb,
    0x00,
    0x43,
    0x00,
    // Standard quantization table (simplified)
    16,
    11,
    10,
    16,
    24,
    40,
    51,
    61,
    12,
    12,
    14,
    19,
    26,
    58,
    60,
    55,
    14,
    13,
    16,
    24,
    40,
    57,
    69,
    56,
    14,
    17,
    22,
    29,
    51,
    87,
    80,
    62,
    18,
    22,
    37,
    56,
    68,
    109,
    103,
    77,
    24,
    35,
    55,
    64,
    81,
    104,
    113,
    92,
    49,
    64,
    78,
    87,
    103,
    121,
    120,
    101,
    72,
    92,
    95,
    98,
    112,
    100,
    103,
    99,
  ]);

  const frameHeader = Buffer.from([
    // SOF0 (Start of Frame, Baseline DCT)
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08, // 8-bit precision
    0x00,
    0x40, // Height: 64 pixels
    0x00,
    0x40, // Width: 64 pixels
    0x03, // 3 components (RGB)
    0x01,
    0x11,
    0x00, // Y component
    0x02,
    0x11,
    0x01, // Cb component
    0x03,
    0x11,
    0x01, // Cr component

    // DHT (Define Huffman Table) - minimal
    0xff,
    0xc4,
    0x00,
    0x1f,
    0x00,
    0x00,
    0x01,
    0x05,
    0x01,
    0x01,
    0x01,
    0x01,
    0x01,
    0x01,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x01,
    0x02,
    0x03,
    0x04,
    0x05,
    0x06,
    0x07,
    0x08,
    0x09,
    0x0a,
    0x0b,

    // SOS (Start of Scan)
    0xff,
    0xda,
    0x00,
    0x0c,
    0x03, // 3 components
    0x01,
    0x00,
    0x02,
    0x11,
    0x03,
    0x11,
    0x00,
    0x3f,
    0x00,
  ]);

  // Minimal scan data (creates a solid color)
  // This is highly simplified but creates a valid JPEG structure
  const scanData = Buffer.from([
    0xff,
    0x00, // Stuffed byte
    ...new Array(32).fill(0xaa), // Pattern data
    0xff,
    0xd9, // EOI (End of Image)
  ]);

  return Buffer.concat([jpegHeader, frameHeader, scanData]);
}

async function setupTestData() {
  console.log("🚀 Setting up test data for View 'til Touch API...");

  try {
    // Initialize database
    initDatabase(config.databasePath);
    const db = getDatabase();

    console.log("📊 Database initialized");

    // Extended voice data - 8 diverse voices for frontend testing
    const sampleVoices = [
      {
        name_en: "Alice Johnson",
        name_th: "อลิซ จอห์นสัน",
        decoy_en_1: "Sarah Wilson",
        decoy_en_2: "Emma Brown",
        decoy_en_3: "Lisa Davis",
        decoy_en_4: "Maria Garcia",
        decoy_th_1: "ซาร่า วิลสัน",
        decoy_th_2: "เอ็มมา บราวน์",
        decoy_th_3: "ลิซ่า เดวิส",
        decoy_th_4: "มาเรีย การ์เซีย",
        audio_relpath: "audio/voice_1_v1.mp3",
      },
      {
        name_en: "David Chen",
        name_th: "เดวิด เฉิน",
        decoy_en_1: "Michael Lee",
        decoy_en_2: "Robert Kim",
        decoy_en_3: "James Park",
        decoy_en_4: "Steven Wong",
        decoy_th_1: "ไมเคิล ลี",
        decoy_th_2: "โรเบิร์ต คิม",
        decoy_th_3: "เจมส์ ปาร์ค",
        decoy_th_4: "สตีเวน วอง",
        audio_relpath: "audio/voice_2_v1.mp3",
      },
      {
        name_en: "Sophie Martin",
        name_th: "โซฟี มาร์ติน",
        decoy_en_1: "Charlotte Taylor",
        decoy_en_2: "Grace Miller",
        decoy_en_3: "Hannah White",
        decoy_en_4: "Chloe Anderson",
        decoy_th_1: "ชาร์ลอต เทย์เลอร์",
        decoy_th_2: "เกรซ มิลเลอร์",
        decoy_th_3: "แฮนนาห์ ไวท์",
        decoy_th_4: "โคลอี แอนเดอร์สัน",
        audio_relpath: "audio/voice_3_v1.mp3",
      },
      {
        name_en: "Marcus Williams",
        name_th: "มาร์คัส วิลเลียมส์",
        decoy_en_1: "Daniel Jackson",
        decoy_en_2: "Christopher Moore",
        decoy_en_3: "Anthony Taylor",
        decoy_en_4: "Matthew Thomas",
        decoy_th_1: "แดเนียล แจ็คสัน",
        decoy_th_2: "คริสโตเฟอร์ มัวร์",
        decoy_th_3: "แอนโทนี เทย์เลอร์",
        decoy_th_4: "แมทธิว โธมัส",
        audio_relpath: "audio/voice_4_v1.mp3",
      },
      {
        name_en: "Priya Patel",
        name_th: "ปรียา ปาเทล",
        decoy_en_1: "Aisha Singh",
        decoy_en_2: "Ravi Sharma",
        decoy_en_3: "Neha Gupta",
        decoy_en_4: "Arjun Kumar",
        decoy_th_1: "ไอชา ซิงห์",
        decoy_th_2: "รวี ชาร์มา",
        decoy_th_3: "เนหา กุปตา",
        decoy_th_4: "อาร์จุน กุมาร์",
        audio_relpath: "audio/voice_5_v1.mp3",
      },
      {
        name_en: "Elena Rodriguez",
        name_th: "เอเลนา โรดริเกซ",
        decoy_en_1: "Isabella Martinez",
        decoy_en_2: "Sophia Gonzalez",
        decoy_en_3: "Valentina Lopez",
        decoy_en_4: "Camila Hernandez",
        decoy_th_1: "อิซาเบลล่า มาร์ติเนซ",
        decoy_th_2: "โซเฟีย กอนซาเลซ",
        decoy_th_3: "วาเลนตินา โลเปซ",
        decoy_th_4: "คามิลา เฮอร์นานเดซ",
        audio_relpath: "audio/voice_6_v1.mp3",
      },
      {
        name_en: "Kenji Tanaka",
        name_th: "เคนจิ ทานากะ",
        decoy_en_1: "Hiroshi Sato",
        decoy_en_2: "Yuki Yamamoto",
        decoy_en_3: "Akira Nakamura",
        decoy_en_4: "Ryo Watanabe",
        decoy_th_1: "ฮิโรชิ ซาโต้",
        decoy_th_2: "ยูกิ ยามาโมโต้",
        decoy_th_3: "อาคิระ นากามูระ",
        decoy_th_4: "ริว วาตานาเบะ",
        audio_relpath: "audio/voice_7_v1.mp3",
      },
      {
        name_en: "Oluwaseun Adebayo",
        name_th: "โอลูวาเซอุน อาเดบายอ",
        decoy_en_1: "Kemi Okafor",
        decoy_en_2: "Chidi Okwu",
        decoy_en_3: "Amara Nwosu",
        decoy_en_4: "Emeka Okonkwo",
        decoy_th_1: "เคมี โอคาฟอร์",
        decoy_th_2: "ชิดิ โอควู",
        decoy_th_3: "อามารา นโวซู",
        decoy_th_4: "เอเมก้า โอคอนกโว",
        audio_relpath: "audio/voice_8_v1.mp3",
      },
    ];

    // Comprehensive TTT items - diverse, engaging content for frontend testing
    const sampleTttItems = [
      {
        title_en: "Revolutionary AI Discovery",
        title_th: "การค้นพบ AI ที่ปฏิวัติวงการ",
        description_en:
          "Scientists have made a groundbreaking discovery in artificial intelligence that could change how we interact with technology forever. This new approach to machine learning promises to make AI more intuitive and human-like.",
        description_th:
          "นักวิทยาศาสตร์ได้ค้นพบนวัตกรรมปฏิวัติในด้านปัญญาประดิษฐ์ที่อาจเปลี่ยนวิธีการที่เราใช้เทคโนโลยีไปตลอดกาล การเรียนรู้ของเครื่องแบบใหม่นี้สัญญาว่าจะทำให้ AI มีความเป็นมนุษย์มากขึ้น",
        image_relpath: "images/ttt_1_v1.jpg",
        source_url: "https://example.com/ai-discovery",
      },
      {
        title_en: "Climate Change Breakthrough",
        title_th: "ความก้าวหน้าในการแก้ไขสภาพภูมิอากาศ",
        description_en:
          "A new technology has been developed that can capture carbon dioxide from the atmosphere at unprecedented efficiency. This breakthrough could be a game-changer in the fight against climate change.",
        description_th:
          "เทคโนโลยีใหม่ที่สามารถดักจับคาร์บอนไดออกไซด์จากบรรยากาศได้อย่างมีประสิทธิภาพที่ไม่เคยมีมาก่อน ความก้าวหน้านี้อาจเป็นจุดเปลี่ยนในการต่อสู้กับการเปลี่ยนแปลงสภาพภูมิอากาศ",
        image_relpath: "images/ttt_2_v1.jpg",
        source_url: "https://example.com/climate-breakthrough",
      },
      {
        title_en: "Space Exploration Milestone",
        title_th: "ก้าวสำคัญในการสำรวจอวกาศ",
        description_en:
          "The latest space mission has achieved a major milestone by successfully landing on an asteroid and collecting samples. This achievement opens new possibilities for understanding our solar system.",
        description_th:
          "ภารกิจอวกาศล่าสุดได้บรรลุเป้าหมายสำคัญด้วยการลงจอดบนดาวเคราะห์น้อยและเก็บตัวอย่างได้สำเร็จ ความสำเร็จนี้เปิดโอกาสใหม่ในการเข้าใจระบบสุริยะของเรา",
        image_relpath: "images/ttt_3_v1.jpg",
        source_url: "https://example.com/space-milestone",
      },
      {
        title_en: "Quantum Computing Revolution",
        title_th: "ปฏิวัติการคอมพิวเตอร์ควอนตัม",
        description_en:
          "Researchers have achieved quantum supremacy with a new 1000-qubit processor that can solve complex problems exponentially faster than traditional computers. This breakthrough promises to revolutionize cryptography, drug discovery, and financial modeling.",
        description_th:
          "นักวิจัยได้บรรลุความเหนือกว่าทางควอนตัมด้วยโปรเซสเซอร์ 1000 คิวบิตที่สามารถแก้ปัญหาซับซ้อนได้เร็วกว่าคอมพิวเตอร์แบบเดิมแบบเลขชี้กำลัง ความก้าวหน้านี้สัญญาว่าจะปฏิวัติการเข้ารหัส การค้นพบยา และการสร้างแบบจำลองทางการเงิน",
        image_relpath: "images/ttt_4_v1.jpg",
        source_url: "https://example.com/quantum-computing",
      },
      {
        title_en: "Medical Breakthrough: Gene Therapy Success",
        title_th: "ความก้าวหน้าทางการแพทย์: ความสำเร็จของการรักษาด้วยยีน",
        description_en:
          "A new gene therapy treatment has shown remarkable success in curing rare genetic diseases. The treatment has achieved 95% success rate in clinical trials, offering hope to millions of patients worldwide.",
        description_th:
          "การรักษาด้วยยีนแบบใหม่แสดงความสำเร็จที่น่าทึ่งในการรักษาโรคทางพันธุกรรมที่หายาก การรักษานี้มีอัตราความสำเร็จ 95% ในการทดลองทางคลินิก ให้ความหวังแก่ผู้ป่วยหลายล้านคนทั่วโลก",
        image_relpath: "images/ttt_5_v1.jpg",
        source_url: "https://example.com/gene-therapy",
      },
      {
        title_en: "Ocean Cleanup Technology Deployed",
        title_th: "เทคโนโลยีทำความสะอาดมหาสมุทรเริ่มใช้งาน",
        description_en:
          "A revolutionary ocean cleanup system has been successfully deployed in the Pacific Ocean. The system uses advanced materials and AI-powered navigation to remove plastic waste efficiently while protecting marine life.",
        description_th:
          "ระบบทำความสะอาดมหาสมุทรที่ปฏิวัติได้รับการปรับใช้สำเร็จในมหาสมุทรแปซิฟิก ระบบนี้ใช้วัสดุขั้นสูงและการนำทางขับเคลื่อนด้วย AI เพื่อกำจัดขยะพลาสติกอย่างมีประสิทธิภาพในขณะที่ปกป้องสิ่งมีชีวิตในทะเล",
        image_relpath: "images/ttt_6_v1.jpg",
        source_url: "https://example.com/ocean-cleanup",
      },
      {
        title_en: "Fusion Energy Milestone Achieved",
        title_th: "บรรลุเป้าหมายพลังงานฟิวชัน",
        description_en:
          "Scientists have achieved net energy gain from nuclear fusion for the first time in history. This milestone brings us closer to unlimited clean energy and could transform how we power our civilization.",
        description_th:
          "นักวิทยาศาสตร์ได้บรรลุการได้รับพลังงานสุทธิจากนิวเคลียร์ฟิวชันเป็นครั้งแรกในประวัติศาสตร์ เป้าหมายนี้ทำให้เราใกล้เข้าสู่พลังงานสะอาดไร้ขีดจำกัด และอาจเปลี่ยนแปลงวิธีที่เราใช้พลังงานในอารยธรรมของเรา",
        image_relpath: "images/ttt_7_v1.jpg",
        source_url: "https://example.com/fusion-energy",
      },
      {
        title_en: "Autonomous Vehicle Fleet Goes Live",
        title_th: "กองยานพาหนะอัตโนมัติเริ่มให้บริการ",
        description_en:
          "The world's first fully autonomous vehicle fleet has launched in three major cities. These AI-powered vehicles have completed over 1 million safe trips, marking a new era in transportation technology.",
        description_th:
          "กองยานพาหนะอัตโนมัติเต็มรูปแบบแรกของโลกได้เปิดตัวในสามเมืองใหญ่ ยานพาหนะที่ขับเคลื่อนด้วย AI เหล่านี้ได้ทำการเดินทางอย่างปลอดภัยกว่า 1 ล้านครั้ง ถือเป็นยุคใหม่ของเทคโนโลยีการขนส่ง",
        image_relpath: "images/ttt_8_v1.jpg",
        source_url: "https://example.com/autonomous-vehicles",
      },
      {
        title_en: "Brain-Computer Interface Breakthrough",
        title_th: "ความก้าวหน้าของอินเทอร์เฟซสมอง-คอมพิวเตอร์",
        description_en:
          "A new brain-computer interface allows paralyzed patients to control robotic limbs with their thoughts. The technology has restored mobility to dozens of patients and opens new possibilities for treating neurological conditions.",
        description_th:
          "อินเทอร์เฟซสมอง-คอมพิวเตอร์แบบใหม่ช่วยให้ผู้ป่วยอัมพาตสามารถควบคุมแขนขาหุ่นยนต์ด้วยความคิดได้ เทคโนโลยีนี้ได้คืนความสามารถในการเคลื่อนไหวให้กับผู้ป่วยหลายสิบคน และเปิดโอกาสใหม่ในการรักษาภาวะทางระบบประสาท",
        image_relpath: "images/ttt_9_v1.jpg",
        source_url: "https://example.com/brain-interface",
      },
      {
        title_en: "Mars Colony Construction Begins",
        title_th: "เริ่มก่อสร้างอาณานิคมดาวอังคาร",
        description_en:
          "The first permanent human settlement on Mars has begun construction using autonomous robots and 3D printing technology. The colony will house 100 researchers and marks humanity's first step toward becoming a multi-planetary species.",
        description_th:
          "การตั้งถิ่นฐานถาวรของมนุษย์แรกบนดาวอังคารได้เริ่มก่อสร้างโดยใช้หุ่นยนต์อัตโนมัติและเทคโนโลยีการพิมพ์ 3 มิติ อาณานิคมนี้จะเป็นที่อยู่ของนักวิจัย 100 คน และเป็นก้าวแรกของมนุษยชาติสู่การเป็นสปีชีส์ข้ามดาวเคราะห์",
        image_relpath: "images/ttt_10_v1.jpg",
        source_url: "https://example.com/mars-colony",
      },
    ];

    // Insert voices
    console.log("🎤 Inserting sample voices...");
    const insertVoice = db.prepare(`
      INSERT INTO voices (
        name_en, name_th,
        decoy_en_1, decoy_en_2, decoy_en_3, decoy_en_4,
        decoy_th_1, decoy_th_2, decoy_th_3, decoy_th_4,
        audio_relpath, audio_version, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
    `);

    for (const voice of sampleVoices) {
      insertVoice.run(
        voice.name_en,
        voice.name_th,
        voice.decoy_en_1,
        voice.decoy_en_2,
        voice.decoy_en_3,
        voice.decoy_en_4,
        voice.decoy_th_1,
        voice.decoy_th_2,
        voice.decoy_th_3,
        voice.decoy_th_4,
        voice.audio_relpath
      );
    }

    // Insert TTT items
    console.log("📚 Inserting sample TTT items...");
    const insertTttItem = db.prepare(`
      INSERT INTO ttt_items (
        title_en, title_th, description_en, description_th,
        image_relpath, image_version, source_url
      ) VALUES (?, ?, ?, ?, ?, 1, ?)
    `);

    for (const item of sampleTttItems) {
      insertTttItem.run(
        item.title_en,
        item.title_th,
        item.description_en,
        item.description_th,
        item.image_relpath,
        item.source_url
      );
    }

    // Comprehensive leaderboard data - varied scores and times for realistic testing
    console.log("🎮 Creating comprehensive game sessions for leaderboard...");
    const sampleSessions = [
      // Today's high scores
      {
        player_name: "GameMaster Pro",
        score: 850,
        correct_count: 5,
        total_time_ms: 32000,
        days_ago: 0,
      },
      {
        player_name: "QuizWhiz",
        score: 800,
        correct_count: 5,
        total_time_ms: 35500,
        days_ago: 0,
      },
      {
        player_name: "Alice Johnson",
        score: 750,
        correct_count: 5,
        total_time_ms: 38200,
        days_ago: 0,
      },
      {
        player_name: "SpeedRunner",
        score: 720,
        correct_count: 4,
        total_time_ms: 28000,
        days_ago: 0,
      },
      {
        player_name: "David Chen",
        score: 680,
        correct_count: 4,
        total_time_ms: 31500,
        days_ago: 0,
      },
      {
        player_name: "Sophie Martin",
        score: 650,
        correct_count: 4,
        total_time_ms: 34000,
        days_ago: 0,
      },
      {
        player_name: "BrainStorm",
        score: 600,
        correct_count: 3,
        total_time_ms: 25000,
        days_ago: 0,
      },
      {
        player_name: "Marcus Williams",
        score: 580,
        correct_count: 3,
        total_time_ms: 27500,
        days_ago: 0,
      },
      {
        player_name: "QuickThink",
        score: 520,
        correct_count: 3,
        total_time_ms: 30000,
        days_ago: 0,
      },
      {
        player_name: "Elena Rodriguez",
        score: 450,
        correct_count: 2,
        total_time_ms: 22000,
        days_ago: 0,
      },

      // Yesterday's sessions
      {
        player_name: "Yesterday Hero",
        score: 780,
        correct_count: 5,
        total_time_ms: 36000,
        days_ago: 1,
      },
      {
        player_name: "TimeMaster",
        score: 720,
        correct_count: 4,
        total_time_ms: 29500,
        days_ago: 1,
      },
      {
        player_name: "Priya Patel",
        score: 690,
        correct_count: 4,
        total_time_ms: 33000,
        days_ago: 1,
      },
      {
        player_name: "ThinkFast",
        score: 620,
        correct_count: 3,
        total_time_ms: 26500,
        days_ago: 1,
      },
      {
        player_name: "Kenji Tanaka",
        score: 540,
        correct_count: 3,
        total_time_ms: 31000,
        days_ago: 1,
      },

      // Day before yesterday
      {
        player_name: "ChampionX",
        score: 760,
        correct_count: 5,
        total_time_ms: 37500,
        days_ago: 2,
      },
      {
        player_name: "Lightning",
        score: 700,
        correct_count: 4,
        total_time_ms: 30500,
        days_ago: 2,
      },
      {
        player_name: "Genius101",
        score: 640,
        correct_count: 4,
        total_time_ms: 35000,
        days_ago: 2,
      },
      {
        player_name: "RapidFire",
        score: 580,
        correct_count: 3,
        total_time_ms: 28500,
        days_ago: 2,
      },
      {
        player_name: "Oluwaseun Adebayo",
        score: 520,
        correct_count: 3,
        total_time_ms: 32500,
        days_ago: 2,
      },

      // This week's other days
      {
        player_name: "WeeklyChamp",
        score: 790,
        correct_count: 5,
        total_time_ms: 34500,
        days_ago: 3,
      },
      {
        player_name: "MidWeekStar",
        score: 710,
        correct_count: 4,
        total_time_ms: 31500,
        days_ago: 4,
      },
      {
        player_name: "EarlyBird",
        score: 670,
        correct_count: 4,
        total_time_ms: 36500,
        days_ago: 5,
      },
      {
        player_name: "WeekStarter",
        score: 590,
        correct_count: 3,
        total_time_ms: 29000,
        days_ago: 6,
      },

      // Last week's top performers
      {
        player_name: "LastWeekKing",
        score: 820,
        correct_count: 5,
        total_time_ms: 33000,
        days_ago: 7,
      },
      {
        player_name: "PreviousQueen",
        score: 770,
        correct_count: 5,
        total_time_ms: 38500,
        days_ago: 8,
      },
      {
        player_name: "OldSchoolPro",
        score: 730,
        correct_count: 4,
        total_time_ms: 32500,
        days_ago: 9,
      },
      {
        player_name: "RetroMaster",
        score: 680,
        correct_count: 4,
        total_time_ms: 35500,
        days_ago: 10,
      },

      // Some lower scores for variety
      {
        player_name: "Beginner1",
        score: 200,
        correct_count: 1,
        total_time_ms: 45000,
        days_ago: 0,
      },
      {
        player_name: "Learning",
        score: 350,
        correct_count: 2,
        total_time_ms: 42000,
        days_ago: 0,
      },
      {
        player_name: "Improving",
        score: 480,
        correct_count: 3,
        total_time_ms: 39000,
        days_ago: 1,
      },
      {
        player_name: "GettingBetter",
        score: 420,
        correct_count: 2,
        total_time_ms: 38000,
        days_ago: 2,
      },
    ];

    const insertSession = db.prepare(`
      INSERT INTO game_sessions (
        session_id, player_name, locale, rounds, round_time_ms,
        correct_count, score, total_time_ms, status, finished_at, day_key
      ) VALUES (?, ?, 'en', 5, 10000, ?, ?, ?, 'completed', 
        datetime('now', '-' || ? || ' days'), 
        date('now', '-' || ? || ' days'))
    `);

    for (let i = 0; i < sampleSessions.length; i++) {
      const session = sampleSessions[i];
      const sessionId = `test-session-${String(i + 1).padStart(3, "0")}`;
      insertSession.run(
        sessionId,
        session.player_name,
        session.correct_count,
        session.score,
        session.total_time_ms,
        session.days_ago,
        session.days_ago
      );
    }

    // Create upload directories and mock files
    console.log("📁 Creating upload directories and mock files...");
    const uploadDir = config.uploadDir;
    const audioDir = path.join(uploadDir, "audio");
    const imagesDir = path.join(uploadDir, "images");

    fs.mkdirSync(audioDir, { recursive: true });
    fs.mkdirSync(imagesDir, { recursive: true });

    // Create mock audio files for voice recordings by copying sample.mp3
    console.log("🎤 Creating mock audio files...");
    const sampleAudioPath = path.join(audioDir, "sample.mp3");

    for (let i = 1; i <= 8; i++) {
      const audioPath = path.join(audioDir, `voice_${i}_v1.mp3`);
      const mockAudioContent = createMockAudioFile(i, sampleAudioPath);
      fs.writeFileSync(audioPath, mockAudioContent);
      console.log(`   ✓ Created ${audioPath} (copied from sample.mp3)`);
    }

    // Create mock image files for TTT items
    console.log("🖼️ Creating mock image files...");
    for (let i = 1; i <= 10; i++) {
      const imagePath = path.join(imagesDir, `ttt_${i}_v1.jpg`);
      const mockImageContent = createMockImageFile(i);
      fs.writeFileSync(imagePath, mockImageContent);
      console.log(
        `   ✓ Created ${imagePath} (${mockImageContent.length} bytes)`
      );
    }

    console.log("✅ Test data setup completed!");
    console.log("\n📊 Summary:");
    console.log(`   - ${sampleVoices.length} voices added`);
    console.log(`   - ${sampleTttItems.length} TTT items added`);
    console.log(
      `   - ${sampleSessions.length} sample game sessions added (spanning multiple days)`
    );
    console.log(`   - Upload directories created at: ${uploadDir}`);
    console.log(`   - ${8} mock audio files created (.mp3)`);
    console.log(`   - ${10} mock image files created (.jpg)`);

    console.log("\n🎯 Ready for frontend development!");
    console.log("1. Start the server: npm run dev");
    console.log("2. Test endpoints: npm run test-quick");
    console.log("3. Manual testing: npm run test-interactive");
    console.log("4. Shell testing: npm run test-shell");
    console.log("\n🔗 API Base URL: http://localhost:8080");
    console.log("📖 API Docs: See FRONTEND_API_DOCS.md");
  } catch (error) {
    console.error("❌ Error setting up test data:", error);
    process.exit(1);
  }
}

// Run if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  setupTestData();
}

export default setupTestData;
