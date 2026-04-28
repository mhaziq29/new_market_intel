// Using 'import' instead of 'require' for ES Modules
import dotenv from 'dotenv';
dotenv.config();

console.log("=== API Server Checks ===");
console.log("DATABASE_URL:", process.env.DATABASE_URL);
console.log("PORT:", process.env.PORT);

// Checking API keys safely
console.log("GROQ_API_KEY:", process.env.GROQ_API_KEY ? "✅ Loaded successfully" : "❌ undefined");
console.log("ALPHA_VANTAGE_API_KEY:", process.env.ALPHA_VANTAGE_API_KEY ? "✅ Loaded successfully" : "❌ undefined");