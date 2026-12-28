# All in One PDF
<p align="center">
  <a href="https://all-pdf-villan7667.netlify.app/">
    <img src="https://img.shields.io/badge/Live%20Demo-🌐%20Visit-green?style=for-the-badge" alt="Live Demo"/>
  </a>
  &nbsp;
  <a href="https://drive.google.com/file/d/1zPUgca7HHYfAl9ZoY5SmwYUEpYl6CEDN/view?usp=sharing">
    <img src="https://img.shields.io/badge/Download%20APK-📱%20Android-blue?style=for-the-badge" alt="APK Download"/>
  </a>
</p>


<img width="1893" height="822" alt="image" src="https://github.com/user-attachments/assets/c67c3467-66ca-4e36-8b41-26e8df765fe8" />

<img width="1647" height="802" alt="image" src="https://github.com/user-attachments/assets/e5da8d6e-8adf-421e-94bb-8b08cd133fc0" />


A modern, privacy-first, client-side PDF toolkit inspired by iLovePDF. Every operation runs directly inside your browser—files never leave your device and no backend server is required.

Now **PWA & Android APK ready** (`manifest.json`, `sw.js`, PNG icons, `netlify.toml`, and mobile **Share / Save** via Web Share API).

## Included Tools (24 Working Tools)

- **Organize**: Merge PDF, Split PDF, Remove Pages, Extract Pages, Reorder / Organize PDF, Rotate PDF, Crop PDF
- **Optimize**: Compress PDF, Repair & Flatten PDF
- **Convert to PDF**: JPG / PNG to PDF, Text / Notes to PDF, Markdown to PDF, Word (DOCX) to PDF, Excel / CSV to PDF, HTML to PDF
- **Convert from PDF**: PDF to JPG, PDF to PNG, PDF to Text, PDF to Markdown
- **Edit & Security**: Add Watermark, Add Page Numbers, Sign PDF, Edit PDF Metadata, Compare PDF Info

## Run Locally

### Option 1: Direct Open
Double-click `index.html` to open it in Brave, Chrome, Edge, or Firefox.

### Option 2: Local Server (Recommended for Service Worker / PWA)
Using VS Code Live Server, right-click `index.html` -> **Open with Live Server**, or run:

```bash
python -m http.server 8000
```

Visit `http://localhost:8000`.

## Deploy Live (GitHub -> Netlify, Render, or GitHub Pages)

1. Push this folder to a new GitHub repository (`all-in-one-pdf`):

```bash
git init
git add .
git commit -m "All in One PDF PWA-ready"
git branch -M main
git remote add origin https://github.com/<your-username>/all-in-one-pdf.git
git push -u origin main
```

2. Pick any free host:
   - **Netlify**: Click **Add new site -> Import from Git -> GitHub**, select `all-in-one-pdf`, leave Build command empty, Publish directory `.` (`netlify.toml` is already included).
   - **Render**: Click **New -> Static Site**, connect the GitHub repo, leave Build command empty, set Publish directory to `.`.
   - **GitHub Pages**: **Settings -> Pages -> Deploy from a branch** (`main` / `/root`).

## Convert Your Live Link into an Android APK

1. Open [PWABuilder](https://www.pwabuilder.com/) and paste your live HTTPS URL (from Netlify, Render, or GitHub Pages).
2. PWABuilder will validate `manifest.json`, `sw.js`, and your PNG icons automatically.
3. Click **Package For Stores -> Android -> Generate Package**.
4. Choose **Signed APK** (or **Test APK**) and download the `.apk` file.
5. Copy the `.apk` to your Android phone and install it (enable *Install unknown apps* if prompted).

Why PWABuilder (TWA)? Unlike basic WebView APK converters, Trusted Web Activity uses Chrome under the hood, so file pickers, `blob:` PDF downloads, canvas previews, and mobile sharing all work reliably.

## License

MIT License
