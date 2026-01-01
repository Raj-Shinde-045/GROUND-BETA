const axios = require('axios');

// Key from client/.env
const API_KEY = 'AIzaSyCkBz0_ORK82mKOuD3sS17ry6RJt7p-qsk';

async function listModelsRaw() {
    try {
        console.log("📡 Fetching models via raw REST API...");
        const response = await axios.get(`https://generativelanguage.googleapis.com/v1beta/models?key=${API_KEY}`);

        console.log("✅ Models found:");
        response.data.models.forEach(m => {
            console.log(`- ${m.name} (Supported: ${m.supportedGenerationMethods.join(', ')})`);
        });

    } catch (error) {
        console.error("❌ REST Request Failed");
        if (error.response) {
            console.error("Status:", error.response.status);
            console.error("Data:", JSON.stringify(error.response.data, null, 2));
        } else {
            console.error("Error:", error.message);
        }
    }
}

listModelsRaw();
