const { GoogleGenAI } = require("@google/genai");

// Hardcoded for testing script
const API_KEY = "AIzaSyCkBz0_ORK82mKOuD3sS17ry6RJt7p-qsk";

const ai = new GoogleGenAI({ apiKey: API_KEY });

async function main() {
    console.log("Testing @google/genai library...");
    try {
        // Trying 1.5 Flash first as it is generally available
        // User mentioned 2.5 but that might be a typo for 1.5 or 2.0-experimental
        // We will try 1.5-flash which is the standard fast model.
        console.log("Attempting model: gemini-2.5-flash-lite");
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-lite",
            contents: { parts: [{ text: "Say hello in 5 words" }] },
        });
        console.log("SUCCESS! Response received.");
        console.dir(response, { depth: null });

        let text = "";
        if (typeof response.text === 'function') {
            text = response.text();
        } else if (response.text) {
            text = response.text;
        } else if (response.candidates?.[0]?.content?.parts?.[0]?.text) {
            text = response.candidates[0].content.parts[0].text;
        }
        console.log("Generated Text:", text);
    } catch (error) {
        console.error("FAILED.");
        console.error(error);
    }
}

main();
