const puppeteer = require('puppeteer');
const WebSocket = require('ws');
const http = require('http');

const WS_PORT = process.env.PORT || 8080;
const TARGET_URL = 'http://localhost:5173'; // Vite default port

let browser;
let page;
let client;
let lastFrame = null; // Store the last frame to send to new viewers
let lastFrameTime = 0; // For frame rate throttling
const MIN_FRAME_INTERVAL = 16; // ~60 FPS max (16ms between frames) - let CDP do the throttling

// WebSocket server
const server = http.createServer();
const wss = new WebSocket.Server({ server });

async function startBrowser() {
  console.log('Launching headless Chrome...');

  browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage'
    ]
  });

  page = await browser.newPage();

  // Set viewport size (adjust as needed)
  await page.setViewport({
    width: 1280,
    height: 720,
    deviceScaleFactor: 1
  });

  // Intercept and block external navigation (keep browser on localhost)
  await page.setRequestInterception(true);

  page.on('request', (request) => {
    const url = request.url();

    // Allow localhost requests and same-origin resources
    if (url.startsWith('http://localhost') ||
        url.startsWith('http://127.0.0.1') ||
        url.startsWith(TARGET_URL)) {
      request.continue();
    }
    // Block external navigations but allow resources
    else if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      console.log(`[Navigation] Blocked external navigation to: ${url}`);
      console.log('[Navigation] Staying on localhost');
      request.abort();
    }
    // Allow external resources (CSS, JS, images, etc.)
    else {
      request.continue();
    }
  });

  // Listen for navigation events to detect page changes
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      console.log(`[Navigation] Page navigated to: ${frame.url()}`);
    }
  });

  // Listen for console messages from the page
  page.on('console', msg => {
    console.log(`[Page Console] ${msg.type()}: ${msg.text()}`);
  });

  // Listen for page errors
  page.on('pageerror', error => {
    console.log(`[Page Error] ${error.message}`);
  });

  console.log(`Opening ${TARGET_URL}...`);
  await page.goto(TARGET_URL, { waitUntil: 'networkidle2' });

  // Get CDP session
  client = await page.target().createCDPSession();

  console.log('Starting screencast...');
  await client.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 60,
    maxWidth: 1280,
    maxHeight: 720,
    everyNthFrame: 1
  });

  // Force Chrome to render more frequently by triggering page activity
  await page.evaluate(() => {
    // Request animation frames to keep Chrome "active"
    setInterval(() => {
      requestAnimationFrame(() => {});
    }, 16); // ~60 FPS
  });

  // Handle screencast frames
  client.on('Page.screencastFrame', async ({ sessionId, data }) => {
    // Acknowledge frame immediately
    await client.send('Page.screencastFrameAck', { sessionId });

    // Throttle frame rate to prevent overwhelming the viewer
    const now = Date.now();
    if (now - lastFrameTime < MIN_FRAME_INTERVAL) {
      // Skip this frame if we're sending too fast
      return;
    }
    lastFrameTime = now;

    // Store last frame for new viewers (only if we have viewers)
    if (wss.clients.size > 0) {
      lastFrame = data;

      // Broadcast frame to all connected viewers
      // Only stringify once, not per client
      const message = JSON.stringify({
        type: 'frame',
        data: data
      });

      wss.clients.forEach(ws => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(message);
        }
      });
    }
  });

  console.log('Browser ready and streaming');
  console.log('Current URL:', page.url());
}

// Handle WebSocket connections
wss.on('connection', (ws) => {
  console.log('Viewer connected');

  // Send the last frame immediately to new viewers (if available)
  if (lastFrame) {
    const message = JSON.stringify({
      type: 'frame',
      data: lastFrame
    });
    ws.send(message);
    console.log('Sent last frame to new viewer');
  }

  ws.on('message', async (message) => {
    try {
      const event = JSON.parse(message);

      if (!client) {
        console.error('CDP client not ready');
        return;
      }

      // Handle mouse events
      if (event.type === 'mouseMove') {
        // Don't log every mouse move (too noisy)
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: event.x,
          y: event.y
        });
      } else if (event.type === 'mouseDown') {
        console.log(`[Input] Mouse down at (${Math.round(event.x)}, ${Math.round(event.y)}), button: ${event.button}`);
        await client.send('Input.dispatchMouseEvent', {
          type: 'mousePressed',
          x: event.x,
          y: event.y,
          button: event.button || 'left',
          clickCount: 1
        });
      } else if (event.type === 'mouseUp') {
        console.log(`[Input] Mouse up at (${Math.round(event.x)}, ${Math.round(event.y)}), button: ${event.button}`);
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseReleased',
          x: event.x,
          y: event.y,
          button: event.button || 'left',
          clickCount: 1
        });
      } else if (event.type === 'wheel') {
        console.log(`[Input] Wheel scroll: deltaY=${Math.round(event.deltaY)}`);
        await client.send('Input.dispatchMouseEvent', {
          type: 'mouseWheel',
          x: event.x,
          y: event.y,
          deltaX: event.deltaX || 0,
          deltaY: event.deltaY || 0
        });
      }
      // Handle keyboard events
      else if (event.type === 'keyDown') {
        console.log(`[Input] Key down: ${event.key} (${event.code}) meta: ${event.metaKey} ctrl: ${event.ctrlKey}`);

        // Build the key event payload
        const keyEvent = {
          type: 'keyDown',
          key: event.key
        };

        // Add code if available
        if (event.code) {
          keyEvent.code = event.code;
        }

        // Add modifiers
        const modifiers = [];
        if (event.ctrlKey) modifiers.push(2); // Ctrl = 2
        if (event.shiftKey) modifiers.push(8); // Shift = 8
        if (event.altKey) modifiers.push(1); // Alt = 1
        if (event.metaKey) modifiers.push(4); // Meta/Cmd = 4

        if (modifiers.length > 0) {
          // Sum the modifier values for CDP
          keyEvent.modifiers = modifiers.reduce((a, b) => a + b, 0);
        }

        // Add text for printable characters
        // Don't add text for special keys or when modifiers are pressed
        if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
          keyEvent.text = event.key;
        }

        // For special keys, we might need windowsVirtualKeyCode
        if (event.keyCode) {
          keyEvent.windowsVirtualKeyCode = event.keyCode;
        }

        await client.send('Input.dispatchKeyEvent', keyEvent);
      } else if (event.type === 'keyUp') {
        console.log(`[Input] Key up: ${event.key} (${event.code}) meta: ${event.metaKey} ctrl: ${event.ctrlKey}`);

        const keyEvent = {
          type: 'keyUp',
          key: event.key
        };

        if (event.code) {
          keyEvent.code = event.code;
        }

        // Add modifiers for keyUp too
        const modifiers = [];
        if (event.ctrlKey) modifiers.push(2);
        if (event.shiftKey) modifiers.push(8);
        if (event.altKey) modifiers.push(1);
        if (event.metaKey) modifiers.push(4);

        if (modifiers.length > 0) {
          keyEvent.modifiers = modifiers.reduce((a, b) => a + b, 0);
        }

        if (event.keyCode) {
          keyEvent.windowsVirtualKeyCode = event.keyCode;
        }

        await client.send('Input.dispatchKeyEvent', keyEvent);
      }
    } catch (err) {
      console.error('Error handling input event:', err);
    }
  });

  ws.on('close', () => {
    console.log('Viewer disconnected');
  });
});

// Start everything
server.listen(WS_PORT, async () => {
  console.log(`WebSocket server listening on ws://localhost:${WS_PORT}`);
  await startBrowser();
});

// Cleanup on exit
process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  if (browser) {
    await browser.close();
  }
  process.exit(0);
});
