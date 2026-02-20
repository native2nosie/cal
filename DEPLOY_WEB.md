# Deploy Public Web + API (Netlify + Render)

## 1) Deploy API to Render
1. Push this project to GitHub.
2. In Render, create a new **Web Service** from that repo.
3. Render can use `render.yaml` automatically.
4. Wait until deploy finishes.
5. Copy your Render URL, for example:
   `https://calendar-app-api.onrender.com`

## 2) Connect Netlify to the API
1. Open `/Users/nico/Documents/New project/netlify.toml`
2. Replace:
   `https://YOUR-RENDER-API.onrender.com`
   with your real Render URL.
3. Save the file.

## 3) Deploy frontend to Netlify
Deploy these files:
- `index.html`
- `app.js`
- `sheet.js`
- `styles.css`
- `cursor-hand-open.svg`
- `cursor-hand-grab.svg`
- `netlify.toml`

Use Netlify drag/drop or connect to GitHub.

## 4) Verify
1. Open your Netlify URL.
2. Go to **List** view.
3. Confirm the red API error is gone.
4. Add/edit a row and refresh the page.
5. Confirm data persists.

## Notes
- Local run still works:
  `python3 server.py` then open `http://127.0.0.1:8000`
- On Render, DB file (`calendar.db`) is on service disk and may reset on redeploy/free sleep behavior.

