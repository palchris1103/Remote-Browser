# Troubleshooting Guide

## Understanding the Architecture

### How It Works

```
Your clicks on canvas → WebSocket → Backend → CDP → Headless Chrome → Interacts with localhost:5173
                                                            ↓
Frame stream ← WebSocket ← Backend ← CDP screencast ← Headless Chrome
```

**Key Point**: You are NOT interacting with `localhost:5173` in your browser. You're interacting with a HEADLESS Chrome instance that has `localhost:5173` open. The canvas shows you what headless Chrome sees.

### What You Should See

1. **Backend Terminal**:
   ```
   WebSocket server listening on ws://localhost:8080
   Launching headless Chrome...
   Opening http://localhost:5173...
   Starting screencast...
   Browser ready and streaming
   Current URL: http://localhost:5173/
   Viewer connected
   [Input] Mouse down at (640, 360), button: left
   [Input] Mouse up at (640, 360), button: left
   ```

2. **Viewer Browser Console** (F12 → Console):
   ```
   Connected to remote browser
   [Viewer] Sending mouseDown at (640, 360), button: left
   [Viewer] Sending mouseUp at (640, 360), button: left
   ```

3. **Visual Feedback**:
   - Blue ripple animation when you click
   - "Keyboard Active" indicator when canvas is focused
   - "Connected" green status

## Common Issues

### Issue: "Clicks don't do anything"

**Check**:
1. Is the canvas showing the Vite app? (You should see the Vite + React page in the canvas)
2. Open browser console (F12) - do you see `[Viewer] Sending mouseDown...` when clicking?
3. Check backend terminal - do you see `[Input] Mouse down...` messages?

**If you see logs but nothing happens**:
- Coordinates might be off - check the logged coordinates match where you're clicking
- Try clicking on obvious interactive elements (the React/Vite logos)

### Issue: "Freeze when clicking links"

This is the issue you encountered. When you click "Learn more" links:

**What's happening**:
- Headless Chrome navigates to `https://react.dev` or `https://vite.dev`
- External site loads slowly or has different behavior in headless mode
- Screencast might pause during navigation

**Solution 1 - Wait it out**:
The backend now logs navigation events. Watch for:
```
[Navigation] Page navigated to: https://react.dev/
```

The page should eventually load. External sites are slower than localhost.

**Solution 2 - Navigate back**:
We can add a "back" button or keyboard shortcut. For now, restart the backend:
```bash
Ctrl+C (in backend terminal)
node server.js
```

**Solution 3 - Block external navigation** (if you want):
We could modify the backend to prevent external navigation and keep it on localhost:5173.

### Issue: "localhost:5173 doesn't respond to my clicks"

**This is expected!** You should NOT have `localhost:5173` open in another tab and expect it to respond.

**The flow is**:
- Headless Chrome (invisible) has localhost:5173 open
- You interact with the CANVAS (viewer)
- Canvas sends events to headless Chrome
- Headless Chrome interacts with its copy of localhost:5173
- You see the result in the canvas

### Issue: "Canvas shows old/frozen image"

**Possible causes**:
1. Backend crashed - check terminal for errors
2. WebSocket disconnected - check viewer shows "Connected" (green)
3. Page navigation is slow - check backend logs for `[Navigation]` messages

**Fix**:
- Refresh the viewer page
- Restart the backend
- Check that your Vite app on 5173 is still running

### Issue: "Typing doesn't work"

**Check**:
1. Did you click on the canvas first? (You should see "Keyboard Active" indicator)
2. Click on an input field in the canvas (if the Vite app has one)
3. Check browser console - do you see `[Viewer] Sending keyDown...` when typing?

## Debugging Tips

### Check if events are being sent:

**In viewer browser console**:
```javascript
// Should see these when interacting
[Viewer] Sending mouseDown at (x, y), button: left
[Viewer] Sending keyDown: a (KeyA)
```

### Check if backend is receiving events:

**In backend terminal**:
```javascript
[Input] Mouse down at (x, y), button: left
[Input] Key down: a (KeyA)
```

### Check page state:

**In backend terminal**, look for:
```
[Page Console] log: <any console.logs from the Vite app>
[Page Error] <any errors from the Vite app>
[Navigation] Page navigated to: <URL>
```

## Testing the POC

### Good first tests:

1. **Hover over React logo** - should see it spin faster
2. **Click the counter button** - should increment
3. **Type in any input fields** - should see text appear
4. **Scroll the page** - canvas should show scrolling

### What to avoid initially:

1. **Don't click external links** (React, Vite "Learn more") - causes navigation
2. **Don't refresh the viewer while testing** - loses WebSocket connection briefly
3. **Don't interact with localhost:5173 in another tab** - that's a different instance

## Performance Testing

### Check latency:

1. Click counter button repeatedly - how long until number updates?
2. Type quickly - does text lag behind?
3. Scroll - does it feel smooth?

### If performance is bad:

**Reduce quality in `backend/server.js`**:
```javascript
await client.send('Page.startScreencast', {
  format: 'jpeg',
  quality: 60,  // Lower = faster, uglier
  maxWidth: 1280,
  maxHeight: 720,
  everyNthFrame: 2  // Skip every other frame
});
```

## Next Steps After Testing

If the POC works well:
1. Add "back" and "reload" buttons to viewer
2. Add URL bar to navigate to different local apps
3. Intercept DevTools Protocol messages (the real goal!)
4. Handle multiple sessions
5. Add session recording
