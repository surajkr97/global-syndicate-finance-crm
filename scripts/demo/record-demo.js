// Records the Global Syndicate Finance product demo against a running, seeded stack.
// env: DEMO_BASE (frontend), DEMO_API (backend), DEMO_TOKEN (IVR token), DEMO_OUT (record dir), DEMO_CHROME
const { chromium } = require(process.env.PW_MODULE || '@playwright/test');
const { Demo } = require('./demo-kit');

const BASE = process.env.DEMO_BASE || 'http://127.0.0.1:3000';
const API = process.env.DEMO_API || 'http://127.0.0.1:8000';
const TOKEN = process.env.DEMO_TOKEN;
const OUT = process.env.DEMO_OUT;
const PASSWORD = 'Demo@2026';
const ONLY = process.env.DEMO_ONLY ? process.env.DEMO_ONLY.split(',') : null;
if (!TOKEN || !OUT) throw new Error('DEMO_TOKEN and DEMO_OUT are required');

async function ivr(stage, params) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${API}/api/telephony/exotel/ivr/${TOKEN}/${stage}?${qs}`);
  if (res.status !== 200) throw new Error(`IVR ${stage} -> ${res.status}`);
}

function sid() {
  return `demo-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.DEMO_CHROME });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const d = new Demo(page, OUT);
  await d.init();
  const nav = (name) => page.locator('nav').getByRole('link', { name, exact: true });
  // Pages poll for live calls, so the network never goes idle: cap the wait instead of hitting the 20 s timeout.
  const settle = async (ms = 1200) => { await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {}); await d.pause(ms); };
  const want = (scene) => !ONLY || ONLY.includes(scene);

  async function login(email, { show = false } = {}) {
    await context.clearCookies();
    await page.goto(`${BASE}/login`);
    await page.locator('input[name="email"]').waitFor();
    if (show) {
      await d.type(page.locator('input[name="email"]'), email, 45);
      await d.type(page.locator('input[name="password"]'), PASSWORD, 60);
      await d.click(page.getByRole('button', { name: 'Sign in', exact: true }), 300);
    } else {
      await page.locator('input[name="email"]').fill(email);
      await page.locator('input[name="password"]').fill(PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    }
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    await settle(1500);
  }

  async function asUser(card, email) {
    await page.goto(`${BASE}/login`);
    await d.card({ ...card, hold: 2600 });
    await login(email);
    await d.hideCard();
  }

  async function go(target, text, sub, hold = 3500) {
    if (typeof target === 'string') {
      await d.caption(text, sub);
      await page.goto(`${BASE}${target}`);
    } else {
      await d.point(target);
      await page.mouse.down();
      await d.pause(70);
      await page.mouse.up();
      await d.caption(text, sub);
    }
    await settle(700);
    await d.pause(hold);
  }

  async function bannerFor(text) {
    const banner = page.getByText(text, { exact: false }).last();
    await banner.waitFor({ state: 'visible', timeout: 15000 });
    return banner;
  }

  // Visit every page once off camera: the first load after a fresh start is slow and would freeze the video.
  const WARM = {
    'suraj@perioxia.com': ['/admin/dashboard', '/admin/users', '/admin/teams', '/settings/telephony'],
    'priya.sharma@gsf.demo': ['/sales/dashboard', '/sales/follow-ups', '/sales/leads', '/sales/deals', '/sales/quotes', '/sales/calls'],
    'rajiv.malhotra@gsf.demo': ['/md/dashboard', '/md/calls', '/md/leads/unassigned', '/md/invoices', '/md/conversations', '/reports/forecast', '/md/monitoring'],
  };
  for (const [email, paths] of Object.entries(WARM)) {
    await login(email);
    for (const path of paths) {
      await page.goto(`${BASE}${path}`, { timeout: 180000 });
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    }
  }
  await context.clearCookies();

  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').waitFor();
  // 0. Title: fully shown before the first frame is captured
  await d.card({ title: 'Global Syndicate Finance', subtitle: 'CRM with a phone menu (IVR) and call logs', tag: 'Product walkthrough', hold: 900 });
  await d.start();
  await d.pause(3800);
  await d.hideCard();

  // 1. Admin
  if (want('admin')) {
    await d.caption('Everyone signs in with their work email', 'Admin · Suraj Gupta');
    await login('suraj@perioxia.com', { show: true });
    await d.caption('The admin sees staff, teams and today\'s missed calls');
    await d.pause(3200);
    await go(nav('User Management'), 'Admin creates users and gives each one a role', 'MD · Manager · Sales · Purchase', 3500);
    await go(nav('Team Management'), 'Sales and Customer Support teams', undefined, 3000);
    await go('/settings/telephony', 'The phone menu is set up once', 'Each step of the call flow points to these links', 4200);
    await d.clearCaption();
  }

  // 2. Sales
  if (want('sales')) {
    await asUser({ title: 'Priya Sharma', subtitle: 'Sales executive', tag: 'What a sales person sees' }, 'priya.sharma@gsf.demo');
    await d.caption('Her day at a glance: leads, deals and targets');
    await d.pause(3500);
    await go(nav('Follow-ups'), 'Follow-ups due today and overdue', 'No enquiry is forgotten', 3800);
    await go(nav('Leads'), 'Every lead with its source, status and owner', undefined, 3000);
    await go(page.getByText('Ramesh Kumar', { exact: true }).first(), 'One page per customer', 'Notes, follow-ups and every call', 3500);
    await d.scroll(500);
    await d.pause(1500);
    await d.scroll(-500);
    await go(nav('Deals'), 'The pipeline, stage by stage', 'Loan values in ₹', 3800);
    await go(nav('Quotations'), 'Quotes with GST become orders and invoices', undefined, 3500);
    await d.click(nav('Dashboard'));
    await settle();
  }

  // 3. IVR: a known customer presses 1
  if (want('ivr1')) {
    if (!want('sales')) await login('priya.sharma@gsf.demo');
    const call = sid();
    const from = '09811122233';
    await d.caption('A customer calls the company number', 'Calls are simulated for this demo. Live calls will use your Tata Tele number.');
    await d.phone({ who: 'Ramesh Kumar', num: '+91 98111 22233', status: 'Calling Global Syndicate Finance…' });
    d.mark('ring');
    await d.pause(6000);
    await ivr('start', { CallSid: call, From: from, To: '02248901234', Direction: 'incoming' });
    await d.phoneStatus('Hearing the menu…');
    await d.caption('He hears the menu', '“Press 1 for sales, press 2 for customer support”');
    d.mark('prompt');
    await d.pause(10600);
    d.mark('dtmf1');
    await d.phoneKey('1');
    await d.phoneStatus('Pressed 1 · Sales');
    await ivr('menu', { CallSid: call, From: from, To: '02248901234', digits: '"1"', dept: 'sales' });
    await d.pause(700);
    d.mark('connect_sales');
    await d.phoneStatus('Ringing the sales team…');
    const banner = await bannerFor('Incoming call');
    await d.caption('Priya sees who is calling and why, before she picks up', 'Name, lead status, source and the last note');
    await d.point(banner);
    await d.pause(4500);
    await d.click(page.getByRole('link', { name: 'Open lead' }).last());
    await settle();
    await d.phoneStatus('Talking to Priya · 00:12');
    await d.caption('She answers on her phone with his history already open');
    await d.pause(4500);
    await ivr('end', {
      CallSid: call, From: from, To: '02248901234', dept: 'sales', DialCallStatus: 'completed',
      DialWhomNumber: '09820011003', DialCallDuration: '184', CallType: 'completed',
    });
    await d.phoneStatus('Call ended · 3:04');
    await d.pause(1200);
    await d.hidePhone();
    await go(nav('Calls'), 'When the call ends it is logged', 'Who called, for Sales or Support, who answered, how long', 3500);
    const addNote = page.getByText('Add note', { exact: true }).first();
    await d.click(addNote, 500);
    await page.keyboard.type('Sent document checklist for ₹25 lakh business loan', { delay: 35 });
    await d.pause(400);
    await d.click(page.getByRole('button', { name: 'Save', exact: true }).first());
    await d.caption('After the call she notes what it was about');
    await d.pause(3000);
  }

  // 4. MD and an unknown caller pressing 2
  if (want('md')) {
    await asUser({ title: 'Rajiv Malhotra', subtitle: 'Managing Director', tag: 'The whole company' }, 'rajiv.malhotra@gsf.demo');
    await d.caption('Revenue, pipeline, teams and missed calls in one view');
    await d.pause(4000);
    await d.scroll(600);
    await d.pause(2000);
    await d.scroll(-600);
  }
  if (want('ivr2')) {
    if (!want('md')) await login('rajiv.malhotra@gsf.demo');
    const call = sid();
    const from = '09930045678';
    await d.caption('A new number calls and presses 2 for support', 'Simulated call');
    await d.phone({ who: 'New caller', num: '+91 99300 45678', status: 'Calling Global Syndicate Finance…' });
    d.mark('ring');
    await d.pause(4000);
    await ivr('start', { CallSid: call, From: from, To: '02248901234', Direction: 'incoming' });
    await d.phoneStatus('Hearing the menu…');
    d.mark('prompt');
    await d.pause(10600);
    d.mark('dtmf2');
    await d.phoneKey('2');
    await d.phoneStatus('Pressed 2 · Customer support');
    await ivr('menu', { CallSid: call, From: from, To: '02248901234', digits: '"2"', dept: 'support' });
    await d.pause(700);
    d.mark('connect_support');
    await d.phoneStatus('Ringing customer support…');
    const banner = await bannerFor('Incoming call');
    await d.point(banner);
    await d.caption('Unknown number, so it is saved as a new lead at once');
    await d.pause(4500);
    await ivr('end', { CallSid: call, From: from, To: '02248901234', dept: 'support', DialCallStatus: 'no-answer', CallType: 'incomplete' });
    await d.phoneStatus('No answer');
    await d.pause(1200);
    await d.hidePhone();
    await go('/md/calls?status=missed', 'Nobody picked up: it shows as a missed call', 'Ready for a call back', 4000);
    await go('/md/leads/unassigned', 'The caller is waiting in the Unassigned Pool', 'A manager assigns it to someone', 4000);
    await go('/md/calls?status=abandoned', 'Callers who hung up in the menu are listed too', undefined, 3500);
  }

  // 5. Money and messages
  if (want('rest')) {
    if (!want('md') && !want('ivr2')) await login('rajiv.malhotra@gsf.demo');
    await go(nav('Invoices'), 'GST invoices with payment links', undefined, 3500);
    await go(page.locator('nav').getByRole('link', { name: /^Conversations/ }), 'WhatsApp conversations in one inbox', undefined, 3800);
    await go(nav('Forecast'), 'Monthly targets and the forecast for each person', undefined, 3800);
    await go('/md/monitoring', 'Alerts that need attention, ranked by how serious they are', undefined, 4000);
    await go(nav('Dashboard'), 'The same CRM in Hindi or English', 'One click, for every user', 1200);
    await d.click(page.getByRole('button', { name: 'Switch to Hindi' }), 300);
    await settle(600);
    await d.pause(3800);
    await d.click(page.getByRole('button', { name: 'Switch to English' }), 300);
    await settle(400);
    await d.caption('Light and dark mode');
    await d.click(page.getByRole('button', { name: 'Switch to dark mode' }), 300);
    await d.pause(3200);
    await d.click(page.getByRole('button', { name: 'Switch to light mode' }), 300);
    await d.pause(900);
  }

  await d.clearCaption();
  await d.card({
    title: 'Global Syndicate Finance CRM',
    subtitle: 'Leads · Follow-ups · Quotes and GST invoices · WhatsApp · Phone menu with call logs · Hindi and English',
    tag: 'Next step: connect your Tata Tele number and go live',
    hold: 5000,
  });
  await d.stop();
  await browser.close();
}

main().catch((err) => { console.error(err); process.exit(1); });
