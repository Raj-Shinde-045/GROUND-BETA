const { GoogleGenAI } = require("@google/genai");
const API_KEY = "AIzaSyCkBz0_ORK82mKOuD3sS17ry6RJt7p-qsk";
const ai = new GoogleGenAI({ apiKey: API_KEY });

async function main() {
    console.log("Listing models...");
    try {
        const response = await ai.models.list();
        console.log("Models:", response);
        // response might be a paginated object or list, printing structure
        if (response) {
            console.log(JSON.stringify(response, null, 2));
        }
    } catch (error) {
        console.error("List failed:", error);
    }
}

main();
