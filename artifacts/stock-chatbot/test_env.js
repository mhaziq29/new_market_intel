import dotenv from 'dotenv';
dotenv.config();

console.log("=== Chatbot Server Checks ===");
console.log("PORT:", process.env.PORT ? process.env.PORT : "❌ undefined");
console.log("BASE_PATH:", process.env.BASE_PATH ? process.env.BASE_PATH : "❌ undefined");