// Recording toolkit for the product demo: sharp CDP screencast capture, a visible cursor,
// caption pills, full-screen cards, and a "caller's phone" panel for the IVR scenes.
const fs = require('fs');
const path = require('path');

const OVERLAY_SCRIPT = () => {
  if (window.__demoKit) return;
  window.__demoKit = true;
  const store = {
    get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* opaque origin: nothing to persist */ } },
    del: (k) => { try { sessionStorage.removeItem(k); } catch { /* opaque origin */ } },
  };
  window.__demoStore = store;
  const ensure = () => {
    if (!document.body || document.getElementById('demo-cursor')) return;
    const style = document.createElement('style');
    style.id = 'demo-style';
    style.textContent = `
      #demo-cursor{position:fixed;left:0;top:0;width:22px;height:22px;z-index:2147483647;pointer-events:none;
        transform:translate(-3px,-2px);transition:transform .05s linear}
      #demo-cursor svg{filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))}
      .demo-ripple{position:fixed;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;
        border:2px solid rgba(176,125,37,.9);z-index:2147483646;pointer-events:none;animation:demoRipple .55s ease-out forwards}
      @keyframes demoRipple{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
      #demo-caption{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:2147483645;pointer-events:none;
        max-width:980px;padding:14px 26px;border-radius:999px;background:rgba(23,32,66,.94);color:#fff;border:1px solid rgba(215,169,81,.35);
        font:600 23px/1.35 "Anek Latin",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;font-stretch:92%;letter-spacing:.1px;
        box-shadow:0 10px 30px rgba(0,0,0,.25);opacity:0;transition:opacity .35s ease;text-align:center}
      #demo-caption.on{opacity:1}
      #demo-caption small{display:block;font-weight:500;font-size:16px;color:#e6cf9f;margin-top:2px;font-stretch:100%}
      #demo-card{position:fixed;inset:0;z-index:2147483644;display:flex;align-items:center;justify-content:center;
        background:radial-gradient(120% 90% at 50% 0%,#222c55 0%,#172042 55%,#0d1430 100%);color:#fff;opacity:0;pointer-events:none;
        transition:opacity .6s ease;font-family:"Anek Latin",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
      #demo-card.on{opacity:1}
      body.demo-carding #demo-cursor{opacity:0}
      #demo-card .crest{display:block;height:190px;width:auto;margin:0 auto 26px}
      #demo-card h1{font-size:68px;font-weight:700;font-stretch:88%;margin:0 0 14px;letter-spacing:-.5px;text-align:center;color:#fff !important}
      #demo-card p{font-size:28px;color:#d5d9e8 !important;margin:0;text-align:center}
      #demo-card .tag{margin-top:34px;font-size:21px;color:#d7a951;text-align:center}
      #demo-phone{position:fixed;left:28px;bottom:28px;width:300px;z-index:2147483643;pointer-events:none;
        border-radius:38px;background:#0b1220;padding:14px;box-shadow:0 24px 60px rgba(0,0,0,.45);
        font-family:"Anek Latin",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;transform:translateY(130%);
        transition:transform .5s cubic-bezier(.2,.8,.2,1)}
      #demo-phone.on{transform:translateY(0)}
      #demo-phone .screen{border-radius:28px;background:linear-gradient(180deg,#222c55,#172042);color:#fff;padding:22px 18px 18px;min-height:470px}
      #demo-phone .lbl{font-size:12px;letter-spacing:1.4px;text-transform:uppercase;color:#94a3b8;text-align:center}
      #demo-phone .who{font-size:22px;font-weight:700;text-align:center;margin-top:10px}
      #demo-phone .num{font-size:15px;color:#cbd5e1;text-align:center;margin-top:4px}
      #demo-phone .status{margin:16px auto 14px;font-size:15px;color:#e6cf9f;text-align:center;min-height:42px}
      #demo-phone .pad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:0 6px}
      #demo-phone .key{height:50px;border-radius:999px;background:rgba(255,255,255,.08);display:flex;align-items:center;
        justify-content:center;font-size:22px;font-weight:600;transition:background .15s,transform .15s}
      #demo-phone .key.hit{background:#d7a951;color:#172042;transform:scale(1.08)}
      #demo-phone .end{width:56px;height:56px;border-radius:999px;background:#ef4444;margin:16px auto 0;display:flex;
        align-items:center;justify-content:center}
      #demo-phone .foot{font-size:11px;color:#64748b;text-align:center;margin-top:10px}
    `;
    document.head.appendChild(style);

    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l15 9.5-6.6 1.4L16 21l-3 1.3-3.6-8.1L4 18z" fill="#111827" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.appendChild(cursor);
    const pos = JSON.parse(store.get('demo-cursor') || '{"x":960,"y":540}');
    cursor.style.transform = `translate(${pos.x - 3}px, ${pos.y - 2}px)`;
    document.addEventListener('mousemove', (e) => {
      cursor.style.transform = `translate(${e.clientX - 3}px, ${e.clientY - 2}px)`;
      store.set('demo-cursor', JSON.stringify({ x: e.clientX, y: e.clientY }));
    }, true);
    document.addEventListener('mousedown', (e) => {
      const r = document.createElement('div');
      r.className = 'demo-ripple';
      r.style.left = e.clientX + 'px';
      r.style.top = e.clientY + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 600);
    }, true);

    const tick = document.createElement('div');
    tick.id = 'demo-tick';
    tick.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;z-index:2147483647;pointer-events:none';
    document.body.appendChild(tick);
    let odd = false;
    const beat = () => { odd = !odd; tick.style.background = odd ? 'rgba(0,0,0,0.004)' : 'rgba(0,0,0,0.008)'; requestAnimationFrame(beat); };
    requestAnimationFrame(beat);

    const cap = document.createElement('div');
    cap.id = 'demo-caption';
    document.body.appendChild(cap);
    const saved = store.get('demo-caption');
    if (saved) { cap.innerHTML = saved; cap.classList.add('on'); }
  };
  ensure();
  document.addEventListener('DOMContentLoaded', ensure);
  new MutationObserver(ensure).observe(document.documentElement, { childList: true, subtree: true });
};

class Demo {
  constructor(page, outDir) {
    this.page = page;
    this.outDir = outDir;
    this.framesDir = path.join(outDir, 'frames');
    this.frames = [];
    this.events = [];
    this.mouse = { x: 960, y: 540 };
  }

  async init() {
    await this.page.addInitScript(OVERLAY_SCRIPT);
  }

  async start() {
    fs.rmSync(this.framesDir, { recursive: true, force: true });
    fs.mkdirSync(this.framesDir, { recursive: true });
    this.cdp = await this.page.context().newCDPSession(this.page);
    this.cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = path.join(this.framesDir, `${String(this.frames.length).padStart(6, '0')}.jpg`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      this.frames.push({ file, t: metadata.timestamp });
      this.cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
    this.t0 = Date.now() / 1000;
  }

  async stop() {
    await this.pause(800);
    await this.cdp.send('Page.stopScreencast');
    const end = Date.now() / 1000;
    fs.writeFileSync(
      path.join(this.outDir, 'timeline.json'),
      JSON.stringify({ t0: this.t0, end, frames: this.frames.map((f) => ({ file: path.basename(f.file), t: f.t })), events: this.events }, null, 1),
    );
  }

  mark(name, extra = {}) {
    this.events.push({ name, t: Date.now() / 1000, ...extra });
  }

  pause(ms) {
    return this.page.waitForTimeout(ms);
  }

  async caption(text, sub) {
    const html = sub ? `${text}<small>${sub}</small>` : text;
    await this.page.evaluate((h) => {
      window.__demoStore?.set('demo-caption', h);
      const el = document.getElementById('demo-caption');
      if (!el) return;
      el.classList.remove('on');
      setTimeout(() => { el.innerHTML = h; el.classList.add('on'); }, 180);
    }, html);
    await this.pause(450);
  }

  async clearCaption() {
    await this.page.evaluate(() => {
      window.__demoStore?.del('demo-caption');
      document.getElementById('demo-caption')?.classList.remove('on');
    });
    await this.pause(300);
  }

  async card({ title, subtitle, tag, hold = 3200 }) {
    await this.page.evaluate(({ title, subtitle, tag }) => {
      let el = document.getElementById('demo-card');
      if (!el) { el = document.createElement('div'); el.id = 'demo-card'; document.body.appendChild(el); }
      el.innerHTML = `<div><img class="crest" src="/images/brand/gsf-crest-on-dark.webp" alt=""><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}${tag ? `<div class="tag">${tag}</div>` : ''}</div>`;
      document.body.classList.add('demo-carding');
      requestAnimationFrame(() => el.classList.add('on'));
    }, { title, subtitle, tag });
    await this.pause(hold);
  }

  async hideCard() {
    await this.page.evaluate(() => { document.getElementById('demo-card')?.classList.remove('on'); document.body.classList.remove('demo-carding'); });
    await this.pause(700);
  }

  async moveTo(x, y, steps = 22) {
    await this.page.mouse.move(x, y, { steps });
    this.mouse = { x, y };
  }

  async point(locator) {
    const el = locator.first();
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    if (!box) throw new Error('No box for locator');
    const x = box.x + Math.min(box.width / 2, 60);
    const y = box.y + box.height / 2;
    await this.moveTo(x, y);
    await this.pause(250);
    return { x, y };
  }

  async click(locator, after = 900) {
    await this.point(locator);
    await this.page.mouse.down();
    await this.pause(70);
    await this.page.mouse.up();
    await this.pause(after);
  }

  async type(locator, text, delay = 55) {
    await this.click(locator, 200);
    await this.page.keyboard.type(text, { delay });
    await this.pause(350);
  }

  async scroll(dy, steps = 12) {
    for (let i = 0; i < steps; i += 1) {
      await this.page.mouse.wheel(0, dy / steps);
      await this.pause(28);
    }
    await this.pause(400);
  }

  async phone({ who, num, status }) {
    await this.page.evaluate(({ who, num, status }) => {
      let el = document.getElementById('demo-phone');
      if (!el) { el = document.createElement('div'); el.id = 'demo-phone'; document.body.appendChild(el); }
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']
        .map((k) => `<div class="key" data-k="${k}">${k}</div>`).join('');
      el.innerHTML = `<div class="screen"><div class="lbl">Caller's phone · simulated</div><div class="who">${who}</div>
        <div class="num">${num}</div><div class="status" id="demo-phone-status">${status}</div><div class="pad">${keys}</div>
        <div class="end"><svg width="26" height="26" viewBox="0 0 24 24" fill="#fff"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.956.956 0 010-1.36C3.34 8.78 7.46 7 12 7s8.66 1.78 11.71 4.72c.18.18.29.43.29.71 0 .28-.11.53-.29.71l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28a11.27 11.27 0 00-2.67-1.85.996.996 0 01-.56-.9v-3.1C15.15 9.25 13.6 9 12 9z"/></svg></div>
        <div class="foot">Live calls will use your Tata Tele number</div></div>`;
      requestAnimationFrame(() => el.classList.add('on'));
    }, { who, num, status });
    await this.pause(700);
  }

  async phoneStatus(status) {
    await this.page.evaluate((s) => { const el = document.getElementById('demo-phone-status'); if (el) el.innerHTML = s; }, status);
  }

  async phoneKey(k) {
    await this.page.evaluate((key) => {
      const el = document.querySelector(`#demo-phone .key[data-k="${key}"]`);
      if (!el) return;
      el.classList.add('hit');
      setTimeout(() => el.classList.remove('hit'), 650);
    }, k);
  }

  async hidePhone() {
    await this.page.evaluate(() => document.getElementById('demo-phone')?.classList.remove('on'));
    await this.pause(600);
  }
}

module.exports = { Demo };
