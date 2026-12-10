/* ============================================================
   render.js  -  project.json -> PNG kareleri (Playwright)
   Kullanim: node src/render.js <project.json> <frames_dir>
   Deterministik: her kare window.renderFrame(t) ile.
   ============================================================ */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

(async () => {
  const projectPath = process.argv[2];
  const framesDir = process.argv[3];
  if (!projectPath || !framesDir) {
    console.error("Kullanim: node src/render.js <project.json> <frames_dir>");
    process.exit(1);
  }
  const project = JSON.parse(fs.readFileSync(projectPath, "utf8"));
  fs.mkdirSync(framesDir, { recursive: true });

  const fps = project.fps || 30;
  const duration = project.duration;
  let total = Math.ceil(duration * fps);
  if (process.env.FRAME_LIMIT) total = Math.min(total, parseInt(process.env.FRAME_LIMIT, 10));
  const W = project.width, H = project.height;

  const stageUrl = "file://" + path.resolve(__dirname, "stage.html");

  const browser = await chromium.launch({
    headless: true,
    args: [
      "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
      "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb",
      "--hide-scrollbars", "--disable-gpu-vsync"
    ],
  });
  const page = await browser.newPage({
    viewport: { width: W, height: H },
    deviceScaleFactor: 1,
  });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push("PAGEERR " + e.message));
  page.on("console", (m) => { if (m.type() === "error") pageErrors.push("CONSOLE " + m.text()); });

  // inject project data BEFORE scripts run
  await page.addInitScript((data) => { window.VIDEO = data; }, project);

  await page.goto(stageUrl, { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction("window.__READY__ === true", { timeout: 120000 });

  if (pageErrors.length) { console.error("Sayfa hatalari:", pageErrors.slice(0, 10).join("\n")); }

  const t0 = Date.now();
  const stage = page.locator("#stage");
  for (let f = 0; f < total; f++) {
    const t = f / fps;
    await page.evaluate((tt) => window.renderFrame(tt), t);
    const file = path.join(framesDir, "frame_" + String(f).padStart(5, "0") + ".png");
    await stage.screenshot({ path: file, animations: "disabled" });
    if (f % 30 === 0 || f === total - 1) {
      const pct = (((f + 1) / total) * 100).toFixed(0);
      const el = ((Date.now() - t0) / 1000).toFixed(0);
      process.stdout.write(`\r  render ${pct}%  (${f + 1}/${total} kare, ${el}s)   `);
    }
  }
  process.stdout.write("\n");
  await browser.close();
  console.log(`  ${total} kare yazildi -> ${framesDir}`);
})().catch((e) => { console.error(e); process.exit(1); });
