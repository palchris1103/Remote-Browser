const WS_URL = 'ws://localhost:8080';

const canvas = document.getElementById('viewport');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const focusIndicator = document.getElementById('focusIndicator');

let ws;
let isConnected = false;
let hasKeyboardFocus = false;
let frameImage = new Image(); // Reuse single image object

// Performance tracking
let frameCount = 0;
let lastFpsUpdate = Date.now();
let fpsHistory = [];
let totalBytesReceived = 0;
let lastBandwidthUpdate = Date.now();

// Display FPS tracking (actual rendering)
let displayFrameCount = 0;
let lastDisplayFpsUpdate = Date.now();

// WebSocket connection
function connect() {
  updateStatus('connecting');

  ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    console.log('Connected to remote browser');
    isConnected = true;
    updateStatus('connected');
  };

  ws.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data);

      if (message.type === 'frame') {
        renderFrame(message.data);
      }
    } catch (err) {
      console.error('Error handling message:', err);
    }
  };

  ws.onerror = (error) => {
    console.error('WebSocket error:', error);
  };

  ws.onclose = () => {
    console.log('Disconnected from remote browser');
    isConnected = false;
    updateStatus('disconnected');

    // Attempt to reconnect after 2 seconds
    setTimeout(connect, 2000);
  };
}

function updateStatus(status) {
  statusEl.className = `status ${status}`;
  statusEl.textContent = status === 'connected' ? 'Connected' :
                         status === 'connecting' ? 'Connecting...' :
                         'Disconnected';
}

function renderFrame(base64Data) {
  // Track performance metrics
  frameCount++;
  totalBytesReceived += base64Data.length;

  // Update FPS counter every second
  const now = Date.now();
  if (now - lastFpsUpdate >= 1000) {
    const fps = frameCount;
    fpsHistory.push(fps);
    if (fpsHistory.length > 10) fpsHistory.shift(); // Keep last 10 seconds
    const avgFps = (fpsHistory.reduce((a, b) => a + b, 0) / fpsHistory.length).toFixed(1);

    document.getElementById('fpsCounter').textContent = `Received: ${fps} FPS (avg: ${avgFps})`;
    document.getElementById('frameCount').textContent = `Total frames: ${Math.floor(Date.now() / 1000 - performance.timing.navigationStart / 1000) * avgFps}`;

    frameCount = 0;
    lastFpsUpdate = now;
  }

  // Update bandwidth every second
  if (now - lastBandwidthUpdate >= 1000) {
    const seconds = (now - lastBandwidthUpdate) / 1000;
    const bytesPerSecond = totalBytesReceived / seconds;
    const kbPerSecond = (bytesPerSecond / 1024).toFixed(1);

    document.getElementById('bandwidth').textContent = `Bandwidth: ${kbPerSecond} KB/s`;

    totalBytesReceived = 0;
    lastBandwidthUpdate = now;
  }

  // Reuse the same image object to prevent memory leaks
  frameImage.onload = () => {
    // Request animation frame for smooth rendering
    requestAnimationFrame(() => {
      ctx.drawImage(frameImage, 0, 0, canvas.width, canvas.height);

      // Track actual display FPS
      displayFrameCount++;
      const now = Date.now();
      if (now - lastDisplayFpsUpdate >= 1000) {
        // This is the TRUE FPS - how many frames we actually drew
        console.log(`[Display] True FPS: ${displayFrameCount}`);
        displayFrameCount = 0;
        lastDisplayFpsUpdate = now;
      }
    });

    // Clear the onload handler after drawing
    frameImage.onload = null;
  };
  frameImage.src = `data:image/jpeg;base64,${base64Data}`;
}

function sendEvent(event) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(event));
  } else {
    console.warn('[Viewer] Cannot send event - WebSocket not connected');
  }
}

// Visual feedback for clicks
function showClickFeedback(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();

  const ripple = document.createElement('div');
  ripple.style.position = 'fixed'; // Use fixed instead of absolute to avoid scroll issues
  ripple.style.left = `${clientX}px`;
  ripple.style.top = `${clientY}px`;
  ripple.style.width = '20px';
  ripple.style.height = '20px';
  ripple.style.marginLeft = '-10px';
  ripple.style.marginTop = '-10px';
  ripple.style.borderRadius = '50%';
  ripple.style.border = '2px solid rgba(59, 130, 246, 0.8)';
  ripple.style.pointerEvents = 'none';
  ripple.style.animation = 'ripple 0.6s ease-out';
  ripple.style.zIndex = '9999';

  document.body.appendChild(ripple);
  setTimeout(() => ripple.remove(), 600);
}

// Add animation styles
const style = document.createElement('style');
style.textContent = `
  @keyframes ripple {
    0% {
      transform: scale(0);
      opacity: 1;
    }
    100% {
      transform: scale(2);
      opacity: 0;
    }
  }
`;
document.head.appendChild(style);

// Coordinate scaling (canvas display size vs actual size)
function getScaledCoordinates(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY
  };
}

// Mouse event handlers
canvas.addEventListener('mousemove', (e) => {
  const { x, y } = getScaledCoordinates(e.clientX, e.clientY);
  sendEvent({ type: 'mouseMove', x, y });
});

canvas.addEventListener('mousedown', (e) => {
  e.preventDefault();
  const { x, y } = getScaledCoordinates(e.clientX, e.clientY);

  // Set keyboard focus when clicking on canvas
  if (!hasKeyboardFocus) {
    setKeyboardFocus(true);
  }

  const button = e.button === 0 ? 'left' : e.button === 2 ? 'right' : 'middle';
  console.log(`[Viewer] Sending mouseDown at (${Math.round(x)}, ${Math.round(y)}), button: ${button}`);
  sendEvent({ type: 'mouseDown', x, y, button });

  // Visual feedback
  showClickFeedback(e.clientX, e.clientY);
});

canvas.addEventListener('mouseup', (e) => {
  e.preventDefault();
  const { x, y } = getScaledCoordinates(e.clientX, e.clientY);
  const button = e.button === 0 ? 'left' : e.button === 2 ? 'right' : 'middle';
  console.log(`[Viewer] Sending mouseUp at (${Math.round(x)}, ${Math.round(y)}), button: ${button}`);
  sendEvent({ type: 'mouseUp', x, y, button });
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const { x, y } = getScaledCoordinates(e.clientX, e.clientY);
  sendEvent({
    type: 'wheel',
    x,
    y,
    deltaX: e.deltaX,
    deltaY: e.deltaY
  });
});

// Allow context menu on canvas if keyboard is active (so right-click works in remote browser)
canvas.addEventListener('contextmenu', (e) => {
  // Prevent local context menu, but the right-click event is still sent to remote browser
  e.preventDefault();
});

// Keyboard event handlers
function setKeyboardFocus(focused) {
  hasKeyboardFocus = focused;
  focusIndicator.classList.toggle('visible', focused);
}

// Global keyboard listeners (only send when canvas has focus)
document.addEventListener('keydown', (e) => {
  if (!hasKeyboardFocus) return;

  // Allow useful shortcuts (copy, paste, cut, select all, undo, redo)
  // but block dangerous ones (reload, close tab, etc.)
  if (e.metaKey || e.ctrlKey) {
    const allowedKeys = ['c', 'v', 'x', 'a', 'z', 'y', 'C', 'V', 'X', 'A', 'Z', 'Y'];
    if (!allowedKeys.includes(e.key)) {
      return; // Block other Cmd/Ctrl shortcuts
    }
    // Allow copy/paste/cut/select-all/undo/redo to pass through
  }

  e.preventDefault();
  console.log(`[Viewer] Sending keyDown: ${e.key} (${e.code}) keyCode: ${e.keyCode} meta: ${e.metaKey} ctrl: ${e.ctrlKey}`);
  sendEvent({
    type: 'keyDown',
    key: e.key,
    code: e.code,
    keyCode: e.keyCode,
    metaKey: e.metaKey,
    ctrlKey: e.ctrlKey,
    shiftKey: e.shiftKey,
    altKey: e.altKey
  });
});

document.addEventListener('keyup', (e) => {
  if (!hasKeyboardFocus) return;

  if (e.metaKey || e.ctrlKey) {
    const allowedKeys = ['c', 'v', 'x', 'a', 'z', 'y', 'C', 'V', 'X', 'A', 'Z', 'Y'];
    if (!allowedKeys.includes(e.key)) {
      return;
    }
  }

  e.preventDefault();
  console.log(`[Viewer] Sending keyUp: ${e.key} (${e.code}) keyCode: ${e.keyCode} meta: ${e.metaKey} ctrl: ${e.ctrlKey}`);
  sendEvent({
    type: 'keyUp',
    key: e.key,
    code: e.code,
    keyCode: e.keyCode,
    metaKey: e.metaKey,
    ctrlKey: e.ctrlKey,
    shiftKey: e.shiftKey,
    altKey: e.altKey
  });
});

// Click outside canvas to lose keyboard focus
document.addEventListener('click', (e) => {
  if (e.target !== canvas && hasKeyboardFocus) {
    setKeyboardFocus(false);
  }
});

// Start connection
connect();
