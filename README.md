# Remote Browser POC

A proof-of-concept for streaming a headless Chrome instance to a browser-based viewer with real-time interaction.

## Goal

Test whether we can stream a headless Chrome session in real-time and interact with it smoothly enough for frontend interview monitoring.

## Architecture

- **Backend**: Node.js server that controls headless Chrome via CDP (Chrome DevTools Protocol) and streams frames via WebSocket
- **Frontend**: Canvas-based viewer that renders frames and captures user input

## Setup

### Prerequisites

- Node.js (v16+)
- A local web app running on port 5173 (e.g., Vite React app)

### Installation

1. Install backend dependencies:
```bash
cd backend
npm install
```

2. No frontend dependencies needed (vanilla JS)

## Running the POC

### Step 1: Start your test application

Run any frontend app on port 5173:
```bash
# Example: Create a Vite React app
npm create vite@latest test-app -- --template react
cd test-app
npm install
npm run dev
```

The app should be accessible at `http://localhost:5173`

### Step 2: Start the backend service

```bash
cd backend
node server.js
```

You should see:
```
WebSocket server listening on ws://localhost:8080
Launching headless Chrome...
Opening http://localhost:5173...
Starting screencast...
Browser ready and streaming
```

### Step 3: Open the viewer

Open `frontend/index.html` in your browser. You can either:

- Double-click the file to open it
- Use a simple HTTP server:
  ```bash
  cd frontend
  python3 -m http.server 3000
  # Then open http://localhost:3000
  ```

### Step 4: Interact and test

- Click on the canvas to activate it
- Mouse movements, clicks, and scrolling should work
- Type on the canvas to send keyboard input
- Click outside to release keyboard focus

## What to Test

Evaluate these aspects:

1. **Frame Rate**: How smooth does the stream look?
2. **Click Latency**: How quickly do clicks register?
3. **Typing Responsiveness**: Is there noticeable delay when typing?
4. **Scrolling**: Does scrolling feel natural?
5. **Overall UX**: Would this be acceptable for a 45-60 minute interview?

## Key Files

- `backend/server.js`: WebSocket server + CDP integration
- `frontend/index.html`: Viewer UI
- `frontend/viewer.js`: Canvas rendering + input capture

## Configuration

To change the target URL, edit `backend/server.js`:
```javascript
const TARGET_URL = 'http://localhost:5173'; // Change this
```

To adjust viewport size, modify in `backend/server.js`:
```javascript
await page.setViewport({
  width: 1280,
  height: 720,
  deviceScaleFactor: 1
});
```

## Troubleshooting

**"Viewer shows Connecting... forever"**
- Make sure the backend is running
- Check browser console for WebSocket errors
- Ensure no firewall is blocking port 8080

**"Backend crashes on startup"**
- Ensure your target app is running on port 5173
- Check that Chromium installed correctly (`node_modules/puppeteer/.local-chromium/`)

**"Clicks don't work"**
- Click on the canvas to activate keyboard/mouse focus
- Check browser console and backend logs for errors

**"Performance is poor"**
- Adjust screencast quality in `server.js` (lower quality = better performance)
- Reduce viewport size
- Check network latency if running over network

## Next Steps (After POC)

If the POC proves viable:

1. **Add DevTools interception**: Capture CDP messages for Console/Network tabs
2. **Session management**: Support multiple concurrent sessions
3. **Authentication**: Add auth layer for security
4. **Integration**: Merge into main Aptora codebase
5. **Scaling**: Test with multiple simultaneous interviews
6. **Recording**: Capture sessions for later review

## Success Criteria

- Frames render smoothly (acceptable latency)
- Interactions feel natural enough for development work
- No major blockers for extending to production
