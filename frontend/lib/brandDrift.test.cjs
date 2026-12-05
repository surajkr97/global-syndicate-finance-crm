const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const brand = require("./brand.cjs");

const frontendRoot = path.join(__dirname, "..");
const repoRoot = path.join(frontendRoot, "..");

function read(relFromFrontend) {
  return fs.readFileSync(path.join(frontendRoot, relFromFrontend), "utf8");
}

test("brand source names the client", () => {
  assert.equal(brand.name, "Global Syndicate Finance");
  assert.equal(brand.productName, "Global Syndicate Finance CRM");
  assert.equal(brand.monogram, "G");
});

test("no Perioxia text in brand-bearing files", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.name, "gsf-crm-frontend");

  const files = [
    "app/login/page.jsx",
    "app/forgot-password/page.jsx",
    "app/layout.js",
    "app/icon.svg",
    "components/AuthShell.jsx",
    "components/Sidebar.jsx",
    "components/BrandMark.jsx",
    "app/privacy/page.jsx",
  ];
  for (const rel of files) {
    assert.equal(/perioxia/i.test(read(rel)), false, `Perioxia still in ${rel}`);
  }
  for (const rel of ["backend/app/main.py", "backend/app/config.py", "backend/app/utils/totp.py"]) {
    const src = fs.readFileSync(path.join(repoRoot, rel), "utf8");
    assert.equal(/perioxia/i.test(src), false, `Perioxia still in ${rel}`);
  }
});

test("auth pages, layout and sidebar read the configured brand", () => {
  for (const rel of [
    "app/login/page.jsx",
    "app/forgot-password/page.jsx",
    "components/AuthShell.jsx",
    "components/Sidebar.jsx",
    "app/layout.js",
  ]) {
    const src = read(rel);
    assert.match(src, /lib\/brand\.cjs/, `${rel} must import the brand source`);
    assert.match(src, /brand\.(name|productName)/, `${rel} must render the brand name`);
  }
  assert.equal(read("components/Sidebar.jsx").includes("CRM Inc"), false);
});

test("backend API title comes from APP_NAME", () => {
  const apiMain = fs.readFileSync(path.join(repoRoot, "backend", "app", "main.py"), "utf8");
  assert.match(apiMain, /title=f"\{settings\.APP_NAME\} API"/);
  const config = fs.readFileSync(path.join(repoRoot, "backend", "app", "config.py"), "utf8");
  assert.match(config, /APP_NAME: str = "Global Syndicate Finance CRM"/);
});
