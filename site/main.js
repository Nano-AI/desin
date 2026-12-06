// desin's front page works without this file: the picture and the buttons are links, the loops have the browser's
// own controls. With it, the picture becomes the app, the loops play while in view, and the download button names a file.

// 1. The picture of the editor is a link to the app. Pressed, it stays on the page and the app loads in a frame over
// it; a press with a modifier key still opens a tab, as a link does.
const stage = document.querySelector('.stage'), start = stage.querySelector('a');
start.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (stage.classList.contains('live')) return; // pressed twice
  stage.classList.add('live');
  start.querySelector('.chip span').textContent = 'Starting';
  const frame = document.createElement('iframe');
  frame.title = 'desin, the app';
  frame.allow = 'autoplay; fullscreen';
  // the frame is shown, and the picture taken away, when it has loaded; or after 8 seconds whatever it then holds, so
  // the label never stays on "Starting"
  const show = () => { if (!start.isConnected) return; frame.classList.add('on'); start.remove(); frame.focus(); };
  frame.addEventListener('load', show);
  setTimeout(show, 8000);
  frame.src = start.href;
  stage.append(frame);
});

// 2. The six loops are decoration that plays while it is in view. Someone who asked for less motion, or whose browser
// cannot tell what is in view, keeps the posters and the controls the page came with.
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const seen = new IntersectionObserver((entries) => {
    for (const { target: video, isIntersecting } of entries) {
      if (!isIntersecting) video.pause();
      // a browser that will not start a video by itself (a phone saving power) gets its play button back
      else video.play().catch((err) => { if (err.name === 'NotAllowedError') { video.controls = true; video.removeAttribute('aria-hidden'); } });
    }
  }, { threshold: 0.25 });
  for (const video of document.querySelectorAll('.sheet video')) {
    video.controls = false;
    video.setAttribute('aria-hidden', 'true');
    seen.observe(video);
  }
}

// 3. The two samples have sound: starting one pauses the other.
const samples = document.querySelectorAll('.pair video');
for (const video of samples) video.addEventListener('play', () => { for (const other of samples) if (other !== video) other.pause(); });

// 4. Downloads. The files of a release, in the order they are listed: how a name ends, what it is for.
const KINDS = [['.dmg', 'macOS'], ['-setup.exe', 'Windows'], ['.msi', 'Windows, MSI'], ['.appimage', 'Linux, AppImage'], ['.deb', 'Linux, deb'], ['.rpm', 'Linux, rpm']];
// An address from the API as a link's href: only an https address on github.com, as the URL parser reads it; else ''.
function checked(url) {
  try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === 'github.com' ? u.href : ''; } catch { return ''; }
}
// A release's assets as rows { label, name, url, size }, in KINDS' order. Files of no listed kind (signatures,
// archives) are left out, and so is a file whose address is not a checked one.
function downloads(assets) {
  return KINDS.flatMap(([end, label]) => assets.filter((a) => String(a.name).toLowerCase().endsWith(end))
    .map((a) => ({ label, name: String(a.name), url: checked(a.browser_download_url), size: a.size })).filter((r) => r.url));
}
// 'macOS', 'Windows' or 'Linux'; '' for a phone, a tablet (an iPad says it is a Mac, with touch) or anything else
function system(ua = navigator.userAgent, touch = navigator.maxTouchPoints) {
  if (/Android|iPhone|iPad/.test(ua) || (/Mac/.test(ua) && touch > 1)) return '';
  return /Mac/.test(ua) ? 'macOS' : /Win/.test(ua) ? 'Windows' : /Linux|X11/.test(ua) ? 'Linux' : '';
}
function showDownloads(rows) {
  if (!rows.length) return;
  const mine = system(), first = rows.find((r) => mine && r.label.startsWith(mine)); // the first of a system's rows is its main file
  if (first) {
    const get = document.getElementById('get');
    get.href = first.url;
    get.querySelector('span').textContent = `Download for ${mine}`;
  }
  const list = document.getElementById('files');
  for (const r of rows) {
    const li = document.createElement('li'), label = document.createElement('span'), a = document.createElement('a'), size = document.createElement('small');
    label.textContent = r.label;
    a.href = r.url; a.textContent = r.name;
    li.append(label, a);
    if (Number.isFinite(r.size)) { size.textContent = `${(r.size / 1048576).toFixed(1)} MB`; li.append(size); }
    list.append(li);
  }
  list.hidden = false;
}
// Before the first release GitHub answers 404; that, a failed request, an answer of another shape or a release with
// no file that passes all leave the button as the link to the releases page that it is in the HTML.
fetch('https://api.github.com/repos/Nano-AI/desin/releases/latest')
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
  .then((release) => showDownloads(downloads(release.assets)))
  .catch(() => {});
