console.log("Starting debug test...");
try {
    console.log("Loading express...");
    require("express");
    console.log("Loading yahoo-finance2...");
    require("yahoo-finance2");
    console.log("Loading dotenv...");
    require("dotenv").config();
    console.log("Success! All basic modules loaded.");
} catch (e) {
    console.error("Error during load:", e);
}
