# How to Launch the Football Analysis App

You need to run two separate servers: one for the Backend (API) and one for the Frontend (UI).

## Option 1: Using Two Terminal Windows (Recommended)

**Terminal 1 (Backend)**
```powershell
cd server
node index.js
```
*You should see: "Server running on http://localhost:3000"*

**Terminal 2 (Frontend)**
```powershell
cd client
npm run dev
```
*You should see: "Local: http://localhost:5173"*

---

## Option 2: Running One by One (For Testing)

If you only have one terminal, you can start the backend in the background (advanced) or just open a second terminal tab/window in VS Code (Terminal -> New Terminal).

## Accessing the App

Once both are running, open your browser to:
**http://localhost:5173**
