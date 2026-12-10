"""Fill a fresh, bootstrapped database with demo data for Global Syndicate Finance.

Run from backend/ after migrations, create_missing_tables.py and bootstrap_company.py:
  ./venv/bin/python scripts/seed_demo_gsf.py

Records that carry business rules (leads, deals, quotes, sales orders, invoices, notes, clients)
are created through the app's own API with a TestClient, one login per demo user, so GST totals,
workflows, scoring and timeline entries come out the way the app makes them. Calls, WhatsApp
threads, meetings, leave and the like are plain rows. Dates are relative to the moment of the run.
Refuses to run when the company already has leads.
"""
import logging
import os
import random
import sys
from datetime import date, datetime, time, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("ENVIRONMENT", "development")

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

import app.models  # noqa: E402,F401
from app.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models.core.company import Company  # noqa: E402
from app.models.core.company_settings import CompanySettings  # noqa: E402
from app.models.core.team import Team  # noqa: E402
from app.models.core.team_membership import TeamMembership  # noqa: E402
from app.models.core.user import User  # noqa: E402
from app.models.finance.invoice import Invoice  # noqa: E402
from app.models.hr.leave_request import LeaveRequest  # noqa: E402
from app.models.ops.stock_item import StockItem  # noqa: E402
from app.models.sales.account import Account  # noqa: E402
from app.models.sales.audit import AuditLog  # noqa: E402
from app.models.sales.call_log import CallLog  # noqa: E402
from app.models.sales.client import Client  # noqa: E402
from app.models.sales.deal import Deal  # noqa: E402
from app.models.sales.email_template import EmailTemplate  # noqa: E402
from app.models.sales.follow_up import FollowUp  # noqa: E402
from app.models.sales.lead import Lead  # noqa: E402
from app.models.sales.meeting import Meeting  # noqa: E402
from app.models.sales.note import Note  # noqa: E402
from app.models.sales.pipeline import PipelineStage  # noqa: E402
from app.models.sales.quote import Quote  # noqa: E402
from app.models.sales.sales_order import SalesOrder  # noqa: E402
from app.models.sales.sales_quota import SalesQuota  # noqa: E402
from app.models.sales.support_case import SupportCase  # noqa: E402
from app.models.sales.task import Task  # noqa: E402
from app.models.sales.whatsapp import WhatsAppMessage  # noqa: E402
from app.services.sales import exotel_ivr  # noqa: E402
from app.services.sales.lead_activity import refresh_next_follow_up  # noqa: E402
from app.tenancy import bind_tenant  # noqa: E402
from app.utils.security import get_password_hash  # noqa: E402

PASSWORD = "Demo@2026"
rng = random.Random(20261205)
NOW = datetime.utcnow().replace(microsecond=0)
TODAY = NOW.date()
IST = timedelta(hours=5, minutes=30)
TOKEN_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".demo_ivr_token")

USERS = {
    "md": ("Rajiv Malhotra", "rajiv.malhotra@gsf.demo", "+919820011001", "md"),
    "mgr": ("Neha Kapoor", "neha.kapoor@gsf.demo", "+919820011002", "manager"),
    "P": ("Priya Sharma", "priya.sharma@gsf.demo", "+919820011003", "sales"),
    "A": ("Arjun Mehta", "arjun.mehta@gsf.demo", "+919820011004", "sales"),
    "K": ("Karan Singh", "karan.singh@gsf.demo", "+919820011005", "sales"),
    "pur": ("Anita Desai", "anita.desai@gsf.demo", "+919820011006", "purchase"),
}
ADMIN_EMAIL = os.environ.get("DEMO_ADMIN_EMAIL", "suraj@perioxia.com")
ADMIN_PHONE = "+919820011000"


# ------------------------------------------------------------------ helpers

def ago(days=0, hours=0, minutes=0):
    return NOW - timedelta(days=days, hours=hours, minutes=minutes)


def ist_slot(days_back, hour=None, minute=None):
    """A UTC-naive moment on the IST calendar day `days_back` days ago, in business hours, never in the future."""
    day = (NOW + IST).date() - timedelta(days=days_back)
    h = hour if hour is not None else rng.randint(9, 19)
    m = minute if minute is not None else rng.randint(0, 59)
    when = datetime.combine(day, time(h, m)) - IST
    return min(when, NOW - timedelta(minutes=rng.randint(40, 120)))


def future_slot(days_ahead, hour=11, minute=0):
    day = (NOW + IST).date() + timedelta(days=days_ahead)
    return datetime.combine(day, time(hour, minute)) - IST


def fmt_inr(n):
    s = f"{int(n):d}"
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts + [tail])


class Api:
    def __init__(self):
        logging.getLogger("httpx").setLevel(logging.WARNING)
        self.http = TestClient(app, raise_server_exceptions=True)
        self.tokens = {}
        self.teams = {}

    def login(self, key, email):
        r = self.http.post("/api/auth/login", data={"username": email, "password": PASSWORD})
        if r.status_code != 200:
            raise RuntimeError(f"login {email}: {r.status_code} {r.text[:200]}")
        self.tokens[key] = r.json()["access_token"]

    def call(self, key, method, path, team="sales", expect=(200, 201, 204), **kw):
        headers = {"Authorization": f"Bearer {self.tokens[key]}"}
        if team and team in self.teams and key not in ("md", "admin", "pur"):
            headers["X-Team-Id"] = str(self.teams[team])
        r = self.http.request(method, path, headers=headers, **kw)
        if r.status_code not in expect:
            raise RuntimeError(f"{method} {path} as {key}: {r.status_code} {r.text[:300]}")
        return r.json() if r.content else None


def orm():
    db = SessionLocal()
    bind_tenant(bypass=True, db=db)
    return db


def setv(db, table, row_id, **cols):
    sets = ", ".join(f"{k} = :{k}" for k in cols)
    db.execute(text(f"UPDATE {table} SET {sets} WHERE id = :_id"), {**cols, "_id": row_id})


def backdate_audit(db, entity_type, entity_id, when):
    db.execute(
        text("UPDATE audit_logs SET timestamp = :t WHERE entity_type = :e AND entity_id = :i"),
        {"t": when, "e": entity_type, "i": str(entity_id)},
    )


# ------------------------------------------------------------------ content

SERVICES = {
    "Home Loan": "Home loan", "Business Loan": "Business loan", "Loan Against Property": "LAP",
    "Personal Loan": "Personal loan", "Mutual Fund SIP": "Mutual fund", "Term Insurance": "Insurance",
    "Wealth Management": "Wealth",
}

LOCS = ["Powai", "Thane West", "Andheri East", "Pune Hinjewadi", "Navi Mumbai Kharghar", "Bandra", "Baner, Pune", "Gurgaon Sector 56", "Whitefield, Bengaluru", "Ahmedabad Prahlad Nagar"]


def notes_for(service, status, name):
    """A few finance-flavoured notes, as many as the lead's stage justifies, oldest first."""
    amt = rng.choice([25, 32, 40, 45, 55, 64, 75, 85, 92])
    cibil = rng.choice([682, 712, 724, 741, 756, 768, 779, 791, 804])
    roi = rng.choice(["8.50", "8.65", "8.75", "9.10", "9.25"])
    ten = rng.choice([15, 20, 25])
    inc = rng.choice([85, 110, 140, 165, 210])
    emi = int(amt * 100000 * (0.0085 / 12 * (1 + 0.0085 / 12) ** (ten * 12)) / ((1 + 0.0085 / 12) ** (ten * 12) - 1))
    loc = rng.choice(LOCS)
    bl_t = rng.choice([18, 24, 36, 48])
    turnover = rng.choice([2.4, 3.8, 5.2, 7.5, 9.6])
    sip = rng.choice([10, 15, 25, 40])
    cover = rng.choice([1, 1.5, 2])
    ladder = {
        "Home Loan": [
            f"Enquired about a home loan of Rs {amt} lakh for a flat in {loc}. Salaried, take-home about Rs {inc}k a month.",
            f"CIBIL score {cibil}. Existing EMI obligations are low. Eligible at {roi}% p.a. for {ten} years, EMI around Rs {fmt_inr(emi)}.",
            "KYC done. Documents pending: last 6 months bank statement, Form 16 and the allotment letter.",
            "Shared sanction comparison across 3 lenders. Customer prefers the lower processing fee option. Login fee to be collected.",
            f"File logged with the bank. Valuation done, sanction expected this week. Loan Rs {amt} lakh at {roi}%.",
        ],
        "Business Loan": [
            f"Needs a business loan of Rs {amt // 2 + 5} lakh for working capital. Annual turnover about Rs {turnover} crore, GST returns filed regularly.",
            f"CIBIL score {cibil}. Current account vintage over 4 years. Asked for {bl_t}-month tenure, indicative ROI {roi}%.",
            "KYC done. Pending: 12 months bank statement, ITR for last 2 years and GST certificate.",
            "Credit appraisal in progress. Lender asked for a stock statement and an additional guarantor.",
            "Sanction letter received. Customer reviewing the repayment schedule before signing.",
        ],
        "Loan Against Property": [
            f"Wants a loan against a commercial property in {loc}, market value around Rs {amt * 2} lakh. Needs funds for expansion.",
            f"CIBIL score {cibil}. Property is self-owned with clear title. Possible LTV 60%, ROI {roi}%.",
            "Documents pending: title deed copy, property tax receipts and last 3 years ITR. Valuation visit not yet scheduled.",
            "Valuation done, legal opinion clean. Quoted processing fee and prepayment terms. Awaiting customer decision.",
            "Sanction approved. Disbursement planned after mortgage registration.",
        ],
        "Personal Loan": [
            f"Looking for a personal loan of Rs {amt // 5 + 2} lakh for a family function. Salaried, take-home about Rs {inc // 2}k.",
            f"CIBIL score {cibil}. Offer at {roi}% for 4 years, EMI roughly Rs {fmt_inr((amt // 5 + 2) * 2400)}.",
            "Salary slips and bank statement received. Waiting for address proof.",
            "Pre-approved offer shared on WhatsApp. Customer wants a lower EMI by stretching tenure.",
            "Disbursed to salary account. Customer happy with the quick turnaround.",
        ],
        "Mutual Fund SIP": [
            f"Interested in starting a monthly SIP of Rs {sip},000. Long-term goal is child education in 12 years.",
            "Risk profile completed: moderately aggressive. Suggested a mix of large-cap index and flexi-cap funds.",
            "KYC done through CKYC. Bank mandate form pending.",
            "Sent the fund factsheets and the annual advisory fee note. Customer comparing with a direct plan.",
            f"SIP of Rs {sip},000 registered. First instalment goes out next month.",
        ],
        "Term Insurance": [
            f"Enquired about term insurance with Rs {cover} crore cover. Age 34, non-smoker, one dependent.",
            "Compared quotes from 4 insurers. Premium around Rs 1,050 a month for cover till age 65.",
            "Medicals scheduled. Income proof and nominee details still pending.",
            "Customer wants to add critical illness rider. Revised quote shared.",
            "Policy issued. Premium paid annually, reminder set for renewal.",
        ],
        "Wealth Management": [
            f"Has Rs {amt // 4 + 3} crore of investable surplus across FDs and equities. Wants a single advisor for portfolio planning.",
            "Discussed asset allocation and tax-efficient debt options. Customer is open to a portfolio review meeting.",
            "KYC and risk profiling done. Awaiting latest portfolio statements from the current broker.",
            "Shared retainer proposal and sample quarterly review report. Decision expected after family meeting.",
            "Retainer agreed. Onboarding documents signed and portfolio transfer started.",
        ],
    }[service]
    count = {"New": 1, "Active": 1, "Contacted": 2, "Qualified": 3, "Proposal": 4, "Converted": 5, "Lost": 2}[status]
    out = ladder[:count]
    if status == "Lost":
        out[-1] = rng.choice([
            "Customer went with a bank offering a lower ROI. Closing the lead, revisit after 6 months.",
            "Not eligible: CIBIL score below 650 and income proof not available. Advised to rebuild credit first.",
            "Stopped responding after three follow-up attempts. Marked lost.",
        ])
    return out


LEADS = [
    # name, company, source, service, status, owner, extra tags, age_days
    ("Ramesh Kumar", None, "Website", "Business Loan", "Contacted", "P", [], 3),
    ("Vikram Choudhary", None, "Referral", "Home Loan", "Qualified", "P", ["High value"], 21),
    ("Anjali Nair", None, "Facebook", "Home Loan", "Proposal", "A", [], 27),
    ("Imran Qureshi", "Qureshi Hardware", "Walk-in", "Loan Against Property", "Proposal", "P", ["Self-employed"], 33),
    ("Deepa Krishnan", None, "Website", "Mutual Fund SIP", "Contacted", "A", [], 12),
    ("Siddharth Rao", None, "Google Ads", "Personal Loan", "New", "P", [], 1),
    ("Meera Pillai", None, "Referral", "Term Insurance", "Qualified", "A", [], 16),
    ("Amit Trivedi", "Trivedi Packaging", "Google Ads", "Business Loan", "Contacted", "P", ["Self-employed"], 9),
    ("Rashmi Joshi", None, "Phone call", "Home Loan", "New", "A", [], 2),
    ("Karthik Subramanian", None, "Website", "Wealth Management", "Qualified", "P", ["NRI", "High value"], 19),
    ("Neelam Saxena", None, "Facebook", "Personal Loan", "Contacted", "A", [], 7),
    ("Rajesh Pandey", None, "Referral", "Home Loan", "Contacted", "P", [], 11),
    ("Swati Banerjee", None, "Website", "Mutual Fund SIP", "New", "A", [], 4),
    ("Manoj Tiwari", "Tiwari Auto Spares", "Walk-in", "Business Loan", "Proposal", "P", ["Self-employed"], 38),
    ("Fatima Khan", None, "Google Ads", "Home Loan", "Qualified", "A", [], 14),
    ("Yash Oberoi", None, "Facebook", "Personal Loan", "Contacted", "P", [], 6),
    ("Lakshmi Venkatesh", None, "Referral", "Wealth Management", "Proposal", "A", ["High value", "NRI"], 29),
    ("Dinesh Chauhan", "Chauhan Transport", "Phone call", "Loan Against Property", "Qualified", "P", ["Self-employed"], 18),
    ("Shweta Kulkarni", None, "Website", "Home Loan", "New", "A", [], 0),
    ("Naveen Gowda", "Gowda Agro Traders", "Google Ads", "Business Loan", "Contacted", "A", [], 10),
    ("Tanvi Shah", None, "Referral", "Term Insurance", "Contacted", "P", [], 8),
    ("Abhishek Jain", "Jain Electricals", "Walk-in", "Business Loan", "Qualified", "A", ["Self-employed"], 20),
    ("Ritu Malhotra", None, "Facebook", "Mutual Fund SIP", "Proposal", "P", [], 25),
    ("Sandeep Patil", None, "Phone call", "Personal Loan", "Contacted", "A", [], 5),
    ("Pallavi Menon", None, "Website", "Home Loan", "Active", "P", [], 6),
    ("Gaurav Bhatia", "Bhatia Textiles", "Google Ads", "Loan Against Property", "New", "A", [], 1),
    ("Harish Nambiar", None, "Facebook", "Personal Loan", "Lost", "P", [], 44),
    ("Sneha Kapoor", None, "Google Ads", "Home Loan", "Lost", "A", [], 40),
    ("Vivek Anand", "Anand Cycle Works", "Walk-in", "Business Loan", "Lost", "P", [], 47),
    ("Zoya Ansari", None, "Referral", "Mutual Fund SIP", "Lost", "A", [], 36),
]

# converted clients: contact, business, service, owner, converted_days_ago, state code
CLIENTS = [
    ("Mahesh Agarwal", "Shree Ganesh Traders", "Business Loan", "P", 4, "27", "Grain and commodity trading"),
    ("Kavita Mehta", "Mehta Logistics Pvt Ltd", "Business Loan", "A", 9, "27", "Logistics"),
    ("Suresh Iyer", "Iyer & Sons Textiles", "Wealth Management", "P", 52, "29", "Textiles"),
    ("Dr. Anil Kulkarni", "Kulkarni Diagnostics LLP", "Loan Against Property", "P", 6, "27", "Healthcare"),
    ("Farhan Sheikh", "Sheikh Exports", "Business Loan", "A", 38, "24", "Export trading"),
    ("Pooja Bansal", "Bansal Jewellers", "Mutual Fund SIP", "A", 66, "07", "Jewellery retail"),
    ("Rohit Deshmukh", "Deshmukh Constructions Pvt Ltd", "Loan Against Property", "P", 33, "27", "Construction"),
    ("Nandini Reddy", "Reddy Pharma Distributors", "Business Loan", "A", 21, "36", "Pharma distribution"),
    ("Gurpreet Kaur", "Kaur Cold Storage", "Term Insurance", "P", 15, "24", "Cold storage"),
    ("Harpreet Bedi", "Bedi Auto Components Pvt Ltd", "Business Loan", "A", 27, "07", "Auto components"),
]

EMPLOYERS = ["Tata Consultancy Services", "Infosys", "HDFC Bank", "Wipro", "Larsen & Toubro", "Reliance Retail", "Accenture",
             "Mahindra & Mahindra", "Self-employed professional", "Kotak Mahindra Bank", "Cipla", "Government of Maharashtra"]

POOL = [
    ("Aditya Rathore", None, "Website", "Home Loan", 1),
    ("Prerna Sinha", None, "Facebook", "Personal Loan", 0),
    ("Mohan Lal Gupta", "Gupta Kirana Stores", "Walk-in", "Business Loan", 2),
    ("Jyoti Sharma", None, "Google Ads", "Mutual Fund SIP", 1),
    ("Kiran Joshi", None, "Referral", "Term Insurance", 3),
]

POOL_NOTE = {
    "Home Loan": "Web enquiry for a home loan. Callback requested after 6 pm.",
    "Personal Loan": "Asked for personal loan EMI calculator link via the contact form.",
    "Business Loan": "Walked in asking about a Rs 10 lakh working capital loan. Needs a callback with the document list.",
    "Mutual Fund SIP": "Ad enquiry about starting a SIP. Wants to know the minimum amount.",
    "Term Insurance": "Referred by an existing client. Wants a term plan comparison.",
}

PRODUCTS = [
    ("Home Loan Processing Fee", "GSF-HL-PF", "service", None, 25000, "Per file"),
    ("Business Loan Advisory", "GSF-BL-ADV", "service", None, 40000, "Per file"),
    ("Loan Against Property Processing", "GSF-LAP-PF", "service", None, 35000, "Per file"),
    ("Personal Loan Processing Fee", "GSF-PL-PF", "service", None, 2500, "Per file"),
    ("Mutual Fund Advisory (Annual)", "GSF-MF-ADV", "subscription", "yearly", 18000, "Per year"),
    ("Term Insurance Advisory", "GSF-TI-ADV", "service", None, 7500, "Per policy"),
    ("Wealth Management Retainer", "GSF-WM-RET", "subscription", "yearly", 75000, "Per year"),
]

STOCK = [
    ("Loan Document Kit", "GSF-DOC-KIT", "Stationery", "kit", 140, 40, 180),
    ("Cheque Book Stationery", "GSF-CHQ-STN", "Stationery", "pack", 22, 25, 95),
    ("Franking Stamp Paper (Rs 100)", "GSF-STAMP-100", "Legal", "sheet", 60, 30, 100),
    ("Branded Welcome Folder", "GSF-FOLDER", "Marketing", "piece", 210, 50, 45),
]


def gstin(state, rnd):
    letters = "ABCDEFGHJKLMNPRSTUVWXY"
    pan = "".join(rnd.choice(letters) for _ in range(5)) + f"{rnd.randint(1000, 9999)}" + rnd.choice(letters)
    return f"{state}{pan}1Z{rnd.choice('123456789ABCDEFGH')}"


def make_phones(n, exclude):
    out = []
    while len(out) < n:
        p = f"{rng.choice([98, 97, 99, 96, 90, 91, 88, 70, 82])}{rng.randint(10000000, 99999999)}"
        if p in exclude or p.startswith("981112223") or p.startswith("98200110") or p in out:
            continue
        out.append(p)
    return out


# ------------------------------------------------------------------ main

def main():
    db = orm()
    admin = db.query(User).filter(User.email == ADMIN_EMAIL, User.company_id.isnot(None)).first()
    if admin is None:
        sys.exit(f"Admin {ADMIN_EMAIL} not found. Run bootstrap_company.py first.")
    company = db.query(Company).filter(Company.id == admin.company_id).first()
    cid = company.id
    if db.query(Lead).filter(Lead.company_id == cid).count() > 0:
        sys.exit("This company already has leads; refusing to seed demo data on top of them.")
    if db.query(User).filter(User.email.in_([u[1] for u in USERS.values()])).count() > 0:
        sys.exit("Demo users already exist; refusing to seed again.")

    # ---------------------------------------------------------- users, teams, settings
    hashed = get_password_hash(PASSWORD)
    users = {}
    for i, (key, (name, email, phone, role)) in enumerate(USERS.items(), start=2):
        u = User(email=email, full_name=name, hashed_password=hashed, role=role, company_id=cid, status="active",
                 is_active=True, employee_num=i, phone=phone, last_active_at=ago(minutes=rng.randint(2, 90)))
        db.add(u)
        users[key] = u
    admin.phone = ADMIN_PHONE
    admin.last_active_at = ago(minutes=3)
    users["admin"] = admin
    db.flush()

    sales_team = Team(company_id=cid, name="Sales")
    support_team = Team(company_id=cid, name="Customer Support")
    db.add_all([sales_team, support_team])
    db.flush()
    for key in ("mgr", "P", "A", "md", "pur", "admin"):
        db.add(TeamMembership(company_id=cid, team_id=sales_team.id, user_id=users[key].id))
        users[key].team_id = sales_team.id
    db.add(TeamMembership(company_id=cid, team_id=support_team.id, user_id=users["K"].id))
    users["K"].team_id = support_team.id
    for key in ("P", "A", "K"):
        users[key].manager_id = users["mgr"].id

    settings = db.query(CompanySettings).filter(CompanySettings.company_id == cid).first()
    token = exotel_ivr.new_token()
    settings.exotel_ivr_token = token
    settings.onboarding_dismissed = 1
    settings.address = "Unit 402, Trade Centre, Bandra Kurla Complex, Mumbai, Maharashtra 400051"
    settings.gst_number = gstin("27", random.Random(7))
    settings.pan = "AABCG5678K"
    settings.state = "Maharashtra"
    settings.state_code = "27"
    settings.contact_phone = "+91 22 6855 1000"
    settings.contact_email = "accounts@globalsyndicatefinance.example.com"
    settings.bank_account_name = "Global Syndicate Finance"
    settings.bank_name = "HDFC Bank, BKC Branch"
    settings.bank_account_number = "50200041237755"
    settings.bank_ifsc = "HDFC0000060"
    settings.invoice_prefix = "GSF"
    settings.tax_rate = 18.0
    settings.exotel_caller_id = "08068551000"
    db.commit()
    with open(TOKEN_FILE, "w") as fh:
        fh.write(token + "\n")
    team_ids = {"sales": sales_team.id, "support": support_team.id}
    user_ids = {k: u.id for k, u in users.items()}
    db.close()

    api = Api()
    api.teams = team_ids
    for key, (_, email, _, _) in USERS.items():
        api.login(key, email)
    api.login("admin", ADMIN_EMAIL)

    # ---------------------------------------------------------- products and stock
    for name, sku, kind, interval, price, unit in PRODUCTS:
        api.call("pur", "POST", "/api/products", json={
            "name": name, "sku": sku, "kind": kind, "billing_interval": interval, "unit": unit,
            "unit_price": price, "tax_rate": 18, "hsn": "997159"})
    stock_ids = {}
    for name, sku, cat, unit, qty, reorder, price in STOCK:
        row = api.call("pur", "POST", "/api/inventory", json={
            "name": name, "sku": sku, "category": cat, "unit": unit, "quantity": qty,
            "reorder_level": reorder, "unit_price": price})
        stock_ids[sku] = row["id"]
    api.call("pur", "POST", "/api/products", json={
        "name": "Loan Document Kit", "sku": "GSF-KIT", "kind": "goods", "unit": "kit", "unit_price": 450,
        "tax_rate": 18, "hsn": "4820", "stock_item_id": stock_ids["GSF-DOC-KIT"]})
    products = {p["name"]: p["id"] for p in api.call("pur", "GET", "/api/products", params={"limit": 100})["items"]}

    # ---------------------------------------------------------- leads
    phones = make_phones(len(LEADS) + len(CLIENTS) + len(POOL) + 5, exclude={"9811122233", "9811122244"})
    lead_rows = []  # dicts with id, owner, status, created

    def make_lead(owner_key, name, company_name, source, service, phone, age_days, creator=None, team="sales", assign=True):
        slug = name.lower().replace("dr. ", "").replace(" ", ".").replace("'", "")
        payload = {
            "name": name, "email": f"{slug}@example.com", "phone": phone, "company": company_name,
            "source": source, "service_type": service, "team_id": team_ids[team],
        }
        if not assign:
            payload["assigned_to_id"] = None
        elif creator and creator != owner_key:
            payload["assigned_to_id"] = user_ids[owner_key]
        creator = creator or owner_key
        row = api.call(creator, "POST", "/api/leads", json=payload)
        return row["id"]

    for i, (name, comp, source, service, status, owner, extra, age) in enumerate(LEADS):
        comp = comp or rng.choice(EMPLOYERS)
        phone = "9811122233" if name == "Ramesh Kumar" else phones[i]
        lid = make_lead(owner, name, comp, source, service, phone, age)
        tags = [SERVICES[service]] + extra
        api.call(owner, "PATCH", f"/api/leads/{lid}", json={"tags": tags})
        api.call(owner, "PATCH", f"/api/leads/{lid}/status", json={"status": status})
        if name == "Ramesh Kumar":
            notes = ["Wants ₹25 lakh business loan for a second warehouse; asked for a callback about documents"]
        else:
            notes = notes_for(service, status, name)
        lead_rows.append({"id": lid, "name": name, "owner": owner, "status": status, "age": age,
                          "service": service, "source": source, "notes": notes, "phone": phone})

    client_rows = []
    gst_rnd = random.Random(99)
    for j, (contact, biz, service, owner, conv_ago, state, industry) in enumerate(CLIENTS):
        phone = phones[len(LEADS) + j]
        lid = make_lead(owner, contact, biz, rng.choice(["Referral", "Website", "Walk-in", "Google Ads"]), service, phone,
                        conv_ago + rng.randint(12, 25))
        api.call(owner, "PATCH", f"/api/leads/{lid}", json={"tags": [SERVICES[service], "Self-employed"]})
        res = api.call(owner, "POST", f"/api/leads/{lid}/convert")
        cl_id = res["client_id"]
        client_rows.append({"lead_id": lid, "client_id": cl_id, "name": contact, "biz": biz, "owner": owner,
                            "service": service, "conv_ago": conv_ago, "state": state, "industry": industry,
                            "phone": phone, "gstin": gstin(state, gst_rnd)})
        lead_rows.append({"id": lid, "name": contact, "owner": owner, "status": "Converted", "age": conv_ago + 18,
                          "service": service, "source": "Referral", "notes": notes_for(service, "Converted", contact),
                          "phone": phone, "converted_ago": conv_ago})

    pool_rows = []
    for k, (name, comp, source, service, age) in enumerate(POOL):
        lid = make_lead("mgr", name, comp, source, service, phones[len(LEADS) + len(CLIENTS) + k], age, assign=False)
        api.call("mgr", "PATCH", f"/api/leads/{lid}/status", json={"status": "New"})
        pool_rows.append({"id": lid, "name": name, "owner": None, "status": "New", "age": age, "service": service,
                          "source": source, "notes": [POOL_NOTE[service]]})
    caller_phone = phones[-1]
    lid = make_lead("mgr", f"Caller {caller_phone}", None, "Phone call", None, caller_phone, 0, assign=False)
    api.call("mgr", "PATCH", f"/api/leads/{lid}/status", json={"status": "New"})
    pool_rows.append({"id": lid, "name": f"Caller {caller_phone}", "owner": None, "status": "New", "age": 0,
                      "service": None, "source": "Phone call", "notes": ["Unknown caller from the IVR menu. Call back and capture the requirement."],
                      "phone": caller_phone})

    # ---------------------------------------------------------- accounts and client details
    db = orm()
    for c in client_rows:
        acct = Account(company_id=cid, name=c["biz"], phone=c["phone"], gstin=c["gstin"], industry=c["industry"],
                       address=f"{rng.randint(11, 480)}, {rng.choice(['MIDC Industrial Area', 'Commercial Complex', 'Market Road', 'Trade Park'])}, {rng.choice(['Mumbai', 'Pune', 'Ahmedabad', 'Hyderabad', 'Delhi'])}")
        db.add(acct)
        db.flush()
        c["account_id"] = acct.id
        c["address"] = acct.address
    db.commit()
    db.close()
    for c in client_rows:
        api.call(c["owner"], "PUT", f"/api/clients/{c['client_id']}", json={
            "gstin": c["gstin"], "address": c["address"], "account_id": c["account_id"]})

    sunita = api.call("K", "POST", "/api/clients", team="support", json={
        "name": "Sunita Verma", "email": "sunita.verma@example.com", "phone": "9811122244",
        "address": "B-12, Shanti Nagar, Mira Road, Thane", "assigned_to_id": user_ids["K"], "team_id": team_ids["support"]})
    sunita_id = sunita["id"]

    # ---------------------------------------------------------- notes (as the owner), later backdated
    all_leads = lead_rows + pool_rows
    for L in all_leads:
        actor = L["owner"] or "mgr"
        L["note_ids"] = []
        for text_ in L["notes"]:
            res = api.call(actor, "POST", f"/api/leads/{L['id']}/notes", json={"content": text_})
            L["note_ids"].append(res["id"])
    cn = api.call("K", "POST", f"/api/clients/{sunita_id}/notes", team="support", json={
        "content": "Customer called about her personal loan statement and the foreclosure charges. Statement emailed; foreclosure quote to follow once she confirms the closure date."})
    sunita_note_id = cn["id"]
    client_notes = {}
    for c in client_rows:
        res = api.call(c["owner"], "POST", f"/api/clients/{c['client_id']}/notes", json={"content": rng.choice([
            "Loan disbursed. Customer satisfied with the process. Set a reminder for the first EMI follow-up.",
            "Onboarding call done. GST and bank details verified. Next review in 30 days.",
            "Client asked about a top-up facility after 6 EMIs. Will revisit after the first quarter.",
            "Annual advisory renewal discussed. Customer wants a revised proposal with quarterly reviews.",
        ])})
        client_notes[c["client_id"]] = res["id"]

    # ---------------------------------------------------------- deals
    db = orm()
    stages = {s.name: s.id for s in db.query(PipelineStage).filter(PipelineStage.company_id == cid).all()}
    db.close()
    by_name = {L["name"]: L for L in lead_rows}
    cl_by_biz = {c["biz"]: c for c in client_rows}
    first_of_month = datetime(TODAY.year, TODAY.month, 1)

    def this_month(k, hour=15):
        return min(first_of_month + timedelta(days=k, hours=hour), NOW - timedelta(hours=1))

    def last_month(k, hour=15):
        return first_of_month - timedelta(days=k) + timedelta(hours=hour - 24)

    deal_specs = [
        # title, amount, stage, client biz or lead name, closed_at or None, expected_close days ahead, source
        ("Working capital loan Rs 60 lakh - Shree Ganesh Traders", 6000000, "Won", "Shree Ganesh Traders", this_month(1), None),
        ("Business loan Rs 1.2 crore - Mehta Logistics", 12000000, "Won", "Mehta Logistics Pvt Ltd", this_month(3), None),
        ("LAP Rs 85 lakh - Kulkarni Diagnostics", 8500000, "Won", "Kulkarni Diagnostics LLP", this_month(4, 11), None),
        ("LAP Rs 1.5 crore - Deshmukh Constructions", 15000000, "Won", "Deshmukh Constructions Pvt Ltd", last_month(8), None),
        ("Export credit line Rs 45 lakh - Sheikh Exports", 4500000, "Won", "Sheikh Exports", last_month(15), None),
        ("PMS onboarding Rs 30 lakh - Iyer & Sons", 3000000, "Won", "Iyer & Sons Textiles", last_month(22), None),
        ("SIP and advisory Rs 12 lakh - Bansal Jewellers", 1200000, "Won", "Bansal Jewellers", last_month(48), None),
        ("LAP Rs 55 lakh - Qureshi Hardware", 5500000, "Negotiation", "Imran Qureshi", None, 9),
        ("Business loan Rs 35 lakh - Tiwari Auto Spares", 3500000, "Negotiation", "Manoj Tiwari", None, 6),
        ("Home loan Rs 78 lakh - Anjali Nair", 7800000, "Negotiation", "Anjali Nair", None, 12),
        ("Home loan Rs 92 lakh - Vikram Choudhary", 9200000, "Proposal", "Vikram Choudhary", None, 18),
        ("Wealth management Rs 1.1 crore - Lakshmi Venkatesh", 11000000, "Proposal", "Lakshmi Venkatesh", None, 25),
        ("SIP portfolio Rs 8 lakh - Ritu Malhotra", 800000, "Proposal", "Ritu Malhotra", None, 14),
        ("Home loan Rs 64 lakh - Fatima Khan", 6400000, "Qualification", "Fatima Khan", None, 30),
        ("NRI portfolio advisory Rs 75 lakh - Karthik Subramanian", 7500000, "Qualification", "Karthik Subramanian", None, 35),
        ("Business loan Rs 20 lakh - Jain Electricals", 2000000, "Qualification", "Abhishek Jain", None, 21),
        ("Business loan Rs 15 lakh - Anand Cycle Works", 1500000, "Lost", "Vivek Anand", this_month(2, 10), None),
    ]
    deal_ids = {}
    deal_closed = {}
    for title, amount, stage, ref, closed, ahead in deal_specs:
        if ref in cl_by_biz:
            c = cl_by_biz[ref]
            owner, lead_id, client_id, source = c["owner"], c["lead_id"], c["client_id"], "Referral"
        else:
            L = by_name[ref]
            owner, lead_id, client_id, source = L["owner"], L["id"], None, L["source"]
        payload = {"title": title, "amount": amount, "stage_id": stages[stage], "lead_id": lead_id,
                   "client_id": client_id, "source": source, "team_id": team_ids["sales"]}
        if ahead:
            payload["expected_close"] = (TODAY + timedelta(days=ahead)).isoformat()
        elif closed:
            payload["expected_close"] = closed.date().isoformat()
        d = api.call(owner, "POST", "/api/deals", json=payload)
        deal_ids[title] = d["id"]
        deal_closed[d["id"]] = (closed, stage, owner, ref)

    # ---------------------------------------------------------- quote -> order -> invoice chains
    def chain(client, items, state, created_days_ago, title, deal_title=None, note=None):
        owner = client["owner"]
        body = {"client_id": client["client_id"], "title": title, "notes": note,
                "items": [{"description": n, "product_id": products[n], "quantity": q} for n, q in items]}
        if deal_title:
            body["deal_id"] = deal_ids[deal_title]
        quote = api.call(owner, "POST", "/api/quotes", json=body)
        qid = quote["id"]
        info = {"quote_id": qid, "state": state, "days": created_days_ago, "owner": owner, "invoice_id": None, "so_id": None}
        if state == "rejected":
            api.call(owner, "POST", f"/api/quotes/{qid}/reject")
            return info
        if state == "draft":
            return info
        api.call(owner, "POST", f"/api/quotes/{qid}/accept")
        q = api.call(owner, "GET", f"/api/quotes/{qid}")
        info["so_id"] = q["sales_order_id"]
        if state == "order":
            return info
        api.call(owner, "POST", f"/api/sales-orders/{q['sales_order_id']}/invoice")
        q = api.call(owner, "GET", f"/api/quotes/{qid}")
        inv = q["invoice_id"]
        info["invoice_id"] = inv
        if state == "awaiting":
            return info
        api.call("pur", "POST", f"/api/purchase/sales/{inv}/approve")
        if state in ("sent", "overdue"):
            api.call(owner, "POST", f"/api/invoices/{inv}/payment-link")
            return info
        if state == "paid":
            pay_day = (NOW - timedelta(days=max(created_days_ago - rng.randint(2, 6), 0))).date().isoformat()
            api.call("pur", "POST", f"/api/purchase/invoices/{inv}/mark-paid", params={
                "payment_date": pay_day, "payment_method": rng.choice(["upi", "bank_transfer", "bank_transfer", "cheque"]),
                "reference": f"TXN{rng.randint(10**9, 10**10 - 1)}"})
            info["pay_day"] = pay_day
        return info

    C = {c["biz"]: c for c in client_rows}
    HL, BL, LAP, PL = "Home Loan Processing Fee", "Business Loan Advisory", "Loan Against Property Processing", "Personal Loan Processing Fee"
    MF, TI, WM, KIT = "Mutual Fund Advisory (Annual)", "Term Insurance Advisory", "Wealth Management Retainer", "Loan Document Kit"
    chains = [
        chain(C["Bansal Jewellers"], [(MF, 1)], "paid", 75, "Mutual fund advisory - annual", "SIP and advisory Rs 12 lakh - Bansal Jewellers"),
        chain(C["Iyer & Sons Textiles"], [(WM, 1)], "paid", 58, "Wealth management retainer FY 2026-27", "PMS onboarding Rs 30 lakh - Iyer & Sons"),
        chain(C["Deshmukh Constructions Pvt Ltd"], [(LAP, 1), (KIT, 4)], "paid", 47, "LAP processing - construction yard", "LAP Rs 1.5 crore - Deshmukh Constructions"),
        chain(C["Sheikh Exports"], [(BL, 1)], "paid", 40, "Export credit line advisory", "Export credit line Rs 45 lakh - Sheikh Exports"),
        chain(C["Reddy Pharma Distributors"], [(BL, 2)], "paid", 31, "Business loan advisory - two facilities"),
        chain(C["Bedi Auto Components Pvt Ltd"], [(BL, 1), (PL, 8)], "paid", 22, "Business loan plus staff personal loans"),
        chain(C["Kaur Cold Storage"], [(TI, 4), (MF, 1)], "paid", 16, "Key-person insurance and MF advisory"),
        chain(C["Shree Ganesh Traders"], [(BL, 1)], "paid", 7, "Working capital loan processing", "Working capital loan Rs 60 lakh - Shree Ganesh Traders"),
        chain(C["Mehta Logistics Pvt Ltd"], [(BL, 2), (KIT, 2)], "paid", 3, "Fleet financing advisory", "Business loan Rs 1.2 crore - Mehta Logistics"),
        chain(C["Kulkarni Diagnostics LLP"], [(LAP, 1)], "sent", 8, "LAP processing - Kulkarni Diagnostics", "LAP Rs 85 lakh - Kulkarni Diagnostics"),
        chain(C["Reddy Pharma Distributors"], [(MF, 1), (TI, 2)], "sent", 4, "Annual advisory bundle"),
        chain(C["Iyer & Sons Textiles"], [(HL, 1)], "overdue", 52, "Home loan processing - promoter family"),
        chain(C["Kaur Cold Storage"], [(LAP, 1)], "awaiting", 1, "LAP processing - cold storage unit"),
        chain(C["Bedi Auto Components Pvt Ltd"], [(WM, 1)], "order", 6, "Wealth management retainer"),
        chain(C["Sheikh Exports"], [(BL, 1), (TI, 3)], "draft", 0, "Working capital renewal advisory"),
        chain(C["Bansal Jewellers"], [(HL, 1)], "draft", 3, "Home loan processing - showroom owner"),
        chain(C["Mehta Logistics Pvt Ltd"], [(PL, 12)], "rejected", 20, "Employee personal loan desk"),
    ]

    # ---------------------------------------------------------- tasks, follow-ups, meetings, etc. (rows)
    db = orm()
    # workflow-made "Follow up" tasks have no due date; the dated tasks below replace them
    db.query(Task).filter(Task.company_id == cid, Task.title.like("Follow up:%")).delete(synchronize_session=False)
    db.commit()

    def lead_of(name):
        return next(L for L in lead_rows if L["name"] == name)

    def task(title, assignee, due, lead=None, client=None, deal=None, priority="Medium", status="Pending",
             by=None, desc=None, done_at=None):
        t = Task(company_id=cid, title=title, description=desc, status=status, priority=priority, due_date=due,
                 lead_id=lead["id"] if lead else None, client_id=client["client_id"] if client else None,
                 deal_id=deal, assigned_to_id=user_ids[assignee], assigned_by_id=user_ids[by or assignee],
                 is_manager_assigned=bool(by and by != assignee), completed_at=done_at,
                 created_at=(due - timedelta(days=3)) if due < NOW else ago(days=2))
        db.add(t)

    d_today = lambda h: future_slot(0, h, 0)  # noqa: E731
    task("Collect Form 16 and salary slips from Vikram Choudhary", "P", d_today(15), lead_of("Vikram Choudhary"), priority="High")
    task("Call back Ramesh Kumar about warehouse loan documents", "P", d_today(17), lead_of("Ramesh Kumar"), priority="High")
    task("Send SIP comparison sheet to Deepa Krishnan", "A", d_today(16), lead_of("Deepa Krishnan"))
    task("Review team pipeline before the weekly sales meeting", "mgr", d_today(18), priority="Medium")
    task("Verify GST returns for Tiwari Auto Spares", "P", ago(days=1, hours=-2), lead_of("Manoj Tiwari"), priority="High")
    task("Share sanction letter draft with Anjali Nair", "A", ago(days=2), lead_of("Anjali Nair"), priority="High",
         deal=deal_ids["Home loan Rs 78 lakh - Anjali Nair"])
    task("Get property valuation report for Dinesh Chauhan", "P", ago(days=3), lead_of("Dinesh Chauhan"))
    task("Follow up on pending KYC for Fatima Khan", "A", ago(days=1), lead_of("Fatima Khan"))
    task("Prepare renewal proposal for Shree Ganesh Traders", "P", future_slot(2, 12), client=C["Shree Ganesh Traders"])
    task("Schedule portfolio review with Lakshmi Venkatesh", "A", future_slot(3, 11), lead_of("Lakshmi Venkatesh"),
         priority="High", deal=deal_ids["Wealth management Rs 1.1 crore - Lakshmi Venkatesh"])
    task("Negotiate processing fee with Imran Qureshi", "P", future_slot(1, 14), lead_of("Imran Qureshi"), priority="High",
         deal=deal_ids["LAP Rs 55 lakh - Qureshi Hardware"])
    task("Send term insurance quotes to Meera Pillai", "A", future_slot(4, 10), lead_of("Meera Pillai"))
    task("Collect bank statements for Abhishek Jain", "A", future_slot(5, 15), lead_of("Abhishek Jain"),
         deal=deal_ids["Business loan Rs 20 lakh - Jain Electricals"])
    task("NRI documentation checklist for Karthik Subramanian", "P", future_slot(6, 11), lead_of("Karthik Subramanian"),
         deal=deal_ids["NRI portfolio advisory Rs 75 lakh - Karthik Subramanian"])
    task("Send home loan offer comparison to Fatima Khan", "A", future_slot(2, 16), lead_of("Fatima Khan"),
         deal=deal_ids["Home loan Rs 64 lakh - Fatima Khan"])
    task("Finalise Rs 92 lakh home loan proposal for Vikram Choudhary", "P", future_slot(1, 12), lead_of("Vikram Choudhary"),
         priority="High", deal=deal_ids["Home loan Rs 92 lakh - Vikram Choudhary"])
    task("Send fund factsheets and fee note to Ritu Malhotra", "P", future_slot(3, 14), lead_of("Ritu Malhotra"),
         deal=deal_ids["SIP portfolio Rs 8 lakh - Ritu Malhotra"])
    task("Get CA-certified financials from Tiwari Auto Spares", "P", future_slot(4, 12), lead_of("Manoj Tiwari"),
         deal=deal_ids["Business loan Rs 35 lakh - Tiwari Auto Spares"])
    task("Mehta Logistics: confirm vehicle invoices for the fleet loan", "A", future_slot(8, 12), client=C["Mehta Logistics Pvt Ltd"], priority="Low")
    task("Call all leads untouched for 7 days", "A", ago(days=2), by="mgr", priority="High",
         desc="Neha: please clear the backlog of New leads before Friday's review.")
    task("Update CIBIL notes on all Qualified leads", "P", future_slot(2, 17), by="mgr", desc="Add CIBIL score and EMI obligations to each Qualified lead.")
    task("Quarterly target review with the team", "mgr", future_slot(5, 16), priority="Medium")
    task("Upload KYC for Pooja Bansal's SIP mandate", "A", ago(days=6), client=C["Bansal Jewellers"], status="Completed", done_at=ago(days=6, hours=-1))
    task("Send disbursement confirmation to Mahesh Agarwal", "P", ago(days=3), client=C["Shree Ganesh Traders"], status="Completed", done_at=ago(days=3, hours=1))
    task("Collect signed LAP agreement from Dr. Kulkarni", "P", ago(days=5), client=C["Kulkarni Diagnostics LLP"], status="Completed", done_at=ago(days=5))
    db.commit()

    # follow-ups (as rows, so past dates are possible); refresh each lead's next follow-up
    def fu(name, days, hour, notes, status="Pending", channel="call", outcome=None):
        L = lead_of(name)
        day = (NOW + IST + timedelta(days=days)).date()
        f = FollowUp(company_id=cid, lead_id=L["id"], scheduled_date=day, scheduled_time=time(hour, 0), status=status,
                     channel=channel, notes=notes, outcome=outcome, created_by_id=user_ids[L["owner"]],
                     created_at=NOW + timedelta(days=days - 4),
                     completed_at=(NOW + timedelta(days=days, hours=1)) if status == "Completed" else None)
        db.add(f)

    followups = [
        ("Vikram Choudhary", 0, 11, "Collect Form 16 and confirm login fee payment"),
        ("Ramesh Kumar", 0, 15, "Callback about documents for the warehouse loan"),
        ("Fatima Khan", 0, 12, "Check KYC upload status"),
        ("Amit Trivedi", 0, 17, "Discuss working capital limit"),
        ("Neelam Saxena", 0, 10, "Share personal loan offer letter"),
        ("Dinesh Chauhan", 0, 16, "Valuation visit confirmation"),
        ("Manoj Tiwari", -1, 11, "Chase GST returns"),
        ("Rajesh Pandey", -2, 14, "Reconfirm salary slips and property details"),
        ("Yash Oberoi", -3, 12, "Discuss EMI options"),
        ("Tanvi Shah", -1, 16, "Send updated premium quote"),
        ("Naveen Gowda", -4, 10, "Explain collateral requirement"),
        ("Anjali Nair", 1, 11, "Walk through the sanction letter"),
        ("Imran Qureshi", 1, 14, "Negotiation call on processing fee"),
        ("Meera Pillai", 2, 15, "Medical test slot confirmation"),
        ("Lakshmi Venkatesh", 3, 11, "Portfolio review meeting prep"),
        ("Deepa Krishnan", 2, 12, "SIP comparison discussion"),
        ("Ritu Malhotra", 4, 17, "Share fund factsheets"),
        ("Sandeep Patil", 5, 13, "Personal loan document list"),
        ("Karthik Subramanian", 6, 10, "NRI KYC checklist"),
        ("Abhishek Jain", 7, 15, "Bank statement collection"),
        ("Pallavi Menon", 3, 16, "Initial qualification call"),
        ("Siddharth Rao", 1, 18, "First call after the web enquiry"),
    ]
    for name, days, hour, notes in followups:
        fu(name, days, hour, notes)
    for name, days, hour, notes, channel, outcome in [
        ("Vikram Choudhary", -6, 11, "Intro call", "call", "Spoke to customer; wants a Rs 92 lakh home loan. Sent document checklist."),
        ("Anjali Nair", -5, 15, "Salary slip check", "call", "Documents received on WhatsApp. Moving to login."),
        ("Manoj Tiwari", -8, 12, "Quote review", "email", "Shared the quote. Customer will revert after speaking to his CA."),
        ("Meera Pillai", -4, 11, "Premium discussion", "call", "Prefers 1.5 crore cover. Revised quote requested."),
    ]:
        fu(name, days, hour, notes, "Completed", channel, outcome)
    db.flush()
    for L in lead_rows:
        refresh_next_follow_up(db, L["id"])

    # meetings this week
    def meeting(subject, owner, start, minutes, location, lead=None, client=None, status="scheduled", notes=None):
        db.add(Meeting(company_id=cid, subject=subject, starts_at=start, ends_at=start + timedelta(minutes=minutes),
                       location=location, notes=notes, status=status, created_by_id=user_ids[owner],
                       lead_id=lead["id"] if lead else None, client_id=client["client_id"] if client else None))

    meeting("Document collection - Vikram Choudhary (home loan)", "P", future_slot(0, 16, 30), 45, "Bandra office", lead_of("Vikram Choudhary"))
    meeting("Portfolio review - Lakshmi Venkatesh", "A", future_slot(1, 11, 0), 60, "Google Meet", lead_of("Lakshmi Venkatesh"),
            notes="Walk through retainer proposal and sample quarterly report.")
    meeting("Sanction discussion - Shree Ganesh Traders", "P", future_slot(2, 15, 0), 30, "Client office, Vashi", client=C["Shree Ganesh Traders"])
    meeting("Weekly sales review", "mgr", future_slot(2, 10, 30), 60, "Conference room 2")
    meeting("Property valuation visit - Chauhan Transport", "P", future_slot(3, 12, 0), 90, "Site visit, Bhiwandi", lead_of("Dinesh Chauhan"))
    meeting("KYC and mandate signing - Pooja Bansal", "A", future_slot(4, 14, 30), 30, "Bansal Jewellers showroom", client=C["Bansal Jewellers"])
    meeting("Loan sanction call - Anjali Nair", "A", ago(days=2, hours=3), 30, "Phone", lead_of("Anjali Nair"), status="completed",
            notes="Explained sanction terms; customer to sign by Friday.")
    meeting("Fleet loan review - Mehta Logistics", "A", ago(days=4, hours=2), 45, "Client office, Andheri", client=C["Mehta Logistics Pvt Ltd"], status="completed")

    # leave
    db.add(LeaveRequest(company_id=cid, user_id=user_ids["A"], from_date=future_slot(16, 9), to_date=future_slot(18, 18),
                        reason="Family wedding in Jaipur", status="Pending", created_at=ago(days=1)))
    db.add(LeaveRequest(company_id=cid, user_id=user_ids["P"], from_date=future_slot(9, 9), to_date=future_slot(10, 18),
                        reason="Personal work", status="Approved", approved_by_id=user_ids["mgr"], approved_at=ago(days=2),
                        created_at=ago(days=5)))

    # email templates
    for name, subject, body in [
        ("Welcome to Global Syndicate Finance", "Welcome to Global Syndicate Finance, {{name}}",
         "Dear {{name}},\n\nThank you for choosing Global Syndicate Finance. Your relationship manager will call you within one working day to understand your requirement.\n\nWarm regards,\nGlobal Syndicate Finance"),
        ("Loan documents checklist", "Documents needed for your loan application",
         "Dear {{name}},\n\nTo process your application quickly, please share:\n1. PAN and Aadhaar (KYC)\n2. Last 6 months bank statements\n3. Last 3 salary slips / ITR for 2 years\n4. Address proof\n5. Property papers (for home loan and LAP)\n\nReply to this email or send photos on WhatsApp.\n\nRegards,\nGlobal Syndicate Finance"),
        ("Loan sanction congratulations", "Congratulations, your loan is sanctioned",
         "Dear {{name}},\n\nWe are pleased to inform you that your loan has been sanctioned. The sanction letter is attached. Please review the rate of interest, tenure and EMI schedule before signing.\n\nCongratulations and thank you for trusting us.\n\nRegards,\nGlobal Syndicate Finance"),
    ]:
        db.add(EmailTemplate(company_id=cid, name=name, subject=subject, body=body, created_by_id=user_ids["mgr"]))

    # support cases
    for subject, body, status, who, age in [
        ("Loan statement not received", "I asked for my personal loan statement last week but have not received it by email.", "open", C["Reddy Pharma Distributors"], 1),
        ("Change of registered mobile number", "Please update my registered mobile number for loan alerts.", "open", None, 2),
        ("Prepayment charges query", "What are the foreclosure charges if I close my loan after 18 months?", "closed", C["Bedi Auto Components Pvt Ltd"], 9),
    ]:
        db.add(SupportCase(company_id=cid, client_id=who["client_id"] if who else sunita_id, subject=subject, body=body,
                           status=status, requester_name=who["name"] if who else "Sunita Verma",
                           requester_email="sunita.verma@example.com" if not who else None, source="crm", created_at=ago(days=age)))

    # quotas for the forecast
    for key, base in (("P", 18000000), ("A", 16000000)):
        for off in (-2, -1, 0, 1, 2):
            m = TODAY.month + off
            y = TODAY.year + (m - 1) // 12
            m = (m - 1) % 12 + 1
            db.add(SalesQuota(company_id=cid, user_id=user_ids[key], year=y, month=m, amount=base))
    db.commit()

    # ---------------------------------------------------------- calls
    def phone0(p):
        return "0" + p

    callers = [(L["phone"], L["id"], None) for L in lead_rows if L["status"] in ("Contacted", "Qualified", "Proposal", "Active", "New") and L["owner"] and L.get("phone") and L["name"] != "Ramesh Kumar"]
    clientp = [(c["phone"], None, c["client_id"]) for c in client_rows]
    owner_of_lead = {L["id"]: L["owner"] for L in lead_rows}
    owner_of_client = {c["client_id"]: c["owner"] for c in client_rows}
    sales_notes = [
        "Asked about prepayment charges", "Wants to restructure EMI", "Wants a callback with the document list",
        "Confirmed salary slips will be shared on WhatsApp", "Asked for revised ROI quote", "Checking eligibility for a top-up loan",
        "Requested sanction letter copy", "Discussed tenure options, prefers 20 years", "Asked when the disbursement will happen",
        "Interested in SIP, wants a call with the advisor", "Verified KYC details over call", "Asked about processing fee waiver",
    ]
    support_notes = [
        "Needs loan statement for ITR filing; emailed", "Complained about the EMI date, moved to the 5th",
        "Asked for NOC after closure; raised request", "Address change request, documents awaited",
        "Wanted interest certificate for FY; sent by email",
    ]
    call_no = [0]

    def inbound(when, dept, outcome, phone, lead_id=None, client_id=None, agent=None, note=None, duration=None):
        call_no[0] += 1
        end = None
        if outcome == "answered":
            ring = rng.randint(6, 25)
            dur = duration or rng.randint(40, 600)
            end = when + timedelta(seconds=ring + dur)
        elif outcome == "missed":
            dur = None
            end = when + timedelta(seconds=rng.randint(20, 35))
        else:
            dur = None
        db.add(CallLog(company_id=cid, direction="inbound", duration_seconds=dur, outcome=outcome, notes=note,
                       logged_at=when, lead_id=lead_id, client_id=client_id,
                       created_by_id=user_ids[agent] if (agent and outcome == "answered") else None,
                       provider="exotel", provider_call_id=f"demo-{call_no[0]:04d}", from_phone=phone0(phone),
                       to_phone="08068551000", department=dept, started_at=when, ended_at=end))

    def pick_sales_caller():
        if rng.random() < 0.6:
            ph, lid, cl = rng.choice(callers)
            return ph, lid, cl, owner_of_lead[lid]
        ph, lid, cl = rng.choice(clientp)
        return ph, lid, cl, owner_of_client[cl]

    # two missed calls earlier today
    ph, lid, cl, _ = pick_sales_caller()
    inbound(NOW - timedelta(minutes=95), "sales", "missed", ph, lid, cl)
    ph, lid, cl, _ = pick_sales_caller()
    inbound(NOW - timedelta(minutes=40), "support", "missed", ph, lid, cl)
    for n in range(4):
        ph, lid, cl, agent = pick_sales_caller()
        inbound(NOW - timedelta(hours=2 + n, minutes=rng.randint(0, 40)), "sales", "answered", ph, lid, cl, agent, rng.choice(sales_notes))
    # earlier days: 7 days of answered, missed and abandoned
    plan = []
    for day in range(1, 8):
        plan += [("sales", "answered")] * rng.randint(2, 3) + [("support", "answered")] * rng.randint(0, 1)
        if rng.random() < 0.6:
            plan.append((rng.choice(["sales", "support"]), "missed"))
        if day in (1, 3, 6):
            plan.append(("sales", "in_menu"))
    for idx, (dept, outcome) in enumerate(plan):
        day = 1 + idx * 7 // len(plan)
        when = ist_slot(day)
        if dept == "support":
            ph, lid, cl = rng.choice(clientp + [("9811122244", None, sunita_id)] * 2)
            agent = "K"
            note = rng.choice(support_notes)
        else:
            ph, lid, cl, agent = pick_sales_caller()
            note = rng.choice(sales_notes)
        inbound(when, dept, outcome, ph, lid, cl, agent if outcome == "answered" else None,
                note if (outcome == "answered" and rng.random() < 0.8) else None)
    # outbound calls
    outbound_notes = ["Discussed documents list. Customer will send by evening", "No answer, will retry tomorrow",
                      "Confirmed meeting time", "Left voicemail about the sanction update", "Shared EMI breakup, customer thinking it over",
                      "Reminded about pending signature on the loan agreement", "Asked for a better ROI, will check with the lender", "Welcome call after disbursement"]
    for n in range(8):
        agent = rng.choice(["P", "A", "P", "A", "K"])
        if rng.random() < 0.6:
            ph, lid, cl = rng.choice(callers)
        else:
            ph, lid, cl = rng.choice(clientp)
        connected = rng.random() > 0.25
        when = ist_slot(rng.randint(0, 6))
        db.add(CallLog(company_id=cid, direction="outbound", duration_seconds=rng.randint(60, 540) if connected else 0,
                       outcome="Connected" if connected else "No answer", notes=outbound_notes[n], logged_at=when,
                       lead_id=lid, client_id=cl, created_by_id=user_ids[agent], from_phone="08068551000", to_phone=phone0(ph),
                       started_at=when, ended_at=when + timedelta(seconds=90)))
    # the unknown caller from the IVR
    inbound(ist_slot(0, 10, 15), "sales", "missed", caller_phone, pool_rows[-1]["id"], None)
    db.commit()

    # ---------------------------------------------------------- WhatsApp threads
    def wa(lead=None, client=None, rows=()):
        rec_phone = lead["phone"] if lead else client["phone"]
        owner = lead["owner"] if lead else client["owner"]
        for direction, body, minutes_ago in rows:
            when = NOW - timedelta(minutes=minutes_ago)
            cust = "91" + rec_phone
            inbound_msg = direction == "in"
            db.add(WhatsAppMessage(
                company_id=cid, lead_id=lead["id"] if lead else None, client_id=client["client_id"] if client else None,
                to_phone=cust if not inbound_msg else "918068551000", from_phone=cust if inbound_msg else "918068551000",
                direction="inbound" if inbound_msg else "outbound", body=body,
                provider_message_id=f"demo-wa-{rng.randint(10**8, 10**9)}", status="received" if inbound_msg else rng.choice(["read", "delivered", "read"]),
                session_expires_at=(when + timedelta(hours=24)) if inbound_msg else None,
                sent_by_id=None if inbound_msg else user_ids[owner], created_at=when))

    wa(lead=lead_of("Vikram Choudhary"), rows=[
        ("in", "Hello, I got your number from my colleague. I want a home loan of 92 lakh for a flat in Powai.", 2880),
        ("out", "Hello Vikram ji, thank you for reaching out. Our team can help. May I know your monthly income and any existing EMIs?", 2860),
        ("in", "Take home is around 1.8 lakh. One car loan EMI of 18,000.", 2850),
        ("out", "Great. With a CIBIL score above 750 you should get around 8.65% for 20 years. EMI would be about Rs 80,500. Shall I share the document checklist?", 2840),
        ("in", "Yes please. Also what is the processing fee?", 95),
        ("in", "And can the EMI be reduced if I choose 25 years?", 92),
    ])
    wa(lead=lead_of("Anjali Nair"), rows=[
        ("out", "Hi Anjali, please share your last 3 salary slips and 6 months bank statement for the home loan login.", 4300),
        ("in", "Sending now. Salary_Slips_Oct_Nov_Dec.pdf", 4200),
        ("in", "Bank_Statement_HDFC_6M.pdf", 4198),
        ("out", "Received both, thank you. The file is logged with the bank. We will update you once the valuation is done.", 4100),
        ("in", "Thanks! Please let me know the valuation date as soon as possible.", 310),
    ])
    wa(lead=lead_of("Imran Qureshi"), rows=[
        ("in", "Sir, what will be the prepayment charges on a loan against property if I close it after 2 years?", 1500),
        ("out", "Hello Imran bhai, for floating-rate LAP there are no prepayment charges for individuals. For a business entity it is typically 2 to 3 percent. I will confirm for your lender.", 1470),
        ("in", "Okay, please confirm by tomorrow. Also send the revised quote.", 1400),
        ("out", "Will do. Sharing the revised quote on email tonight.", 1380),
    ])
    wa(lead=lead_of("Deepa Krishnan"), rows=[
        ("in", "Hi, I want to start a SIP of 15,000 a month for my daughter's education. Which funds do you suggest?", 7000),
        ("out", "Hello Deepa ji. For a 12-year goal we suggest a large-cap index fund and a flexi-cap fund in a 50:50 mix. I will send the factsheets.", 6950),
        ("out", "Factsheets attached. Let me know a good time for a quick call.", 6940),
    ])
    wa(client=C["Shree Ganesh Traders"], rows=[
        ("out", "Namaste Mahesh ji, your invoice for the working capital loan processing has been paid. Thank you. Sharing the receipt.", 5000),
        ("in", "Thank you. Can you also arrange a top-up on the same facility next quarter?", 4900),
        ("out", "Certainly. We will review the limit after 3 EMIs. I will call you next week.", 4880),
    ])
    wa(lead=lead_of("Meera Pillai"), rows=[
        ("out", "Hi Meera, the term insurance quote for 1.5 crore cover till age 65 is Rs 1,180 a month. Do you want to add a critical illness rider?", 3000),
        ("in", "Yes, what will be the extra premium? And is a medical test needed?", 140),
    ])
    db.commit()

    # ---------------------------------------------------------- backdating
    for L in all_leads:
        when = ago(days=L["age"], hours=rng.randint(0, 6), minutes=rng.randint(0, 59))
        if L["age"] == 0:
            when = ago(minutes=rng.randint(25, 200))
        L["created"] = when
        extra = {}
        if L["status"] in ("Contacted", "Qualified", "Proposal", "Active", "Lost", "Converted"):
            extra["last_contacted_at"] = min(NOW, when + timedelta(hours=rng.randint(4, 72)))
        if L["status"] in ("Qualified", "Proposal", "Converted") and L.get("owner"):
            extra["last_response_at"] = min(NOW, when + timedelta(days=rng.randint(1, 5)))
        if L["status"] == "Converted":
            conv = ago(days=L["converted_ago"], hours=rng.randint(0, 5))
            extra["converted_at"] = conv
        setv(db, "leads", L["id"], created_at=when, updated_at=min(NOW, when + timedelta(days=min(L["age"], 3))), **extra)
        backdate_audit(db, "lead", L["id"], when)
        span = max((NOW - when).total_seconds(), 7200)
        for k, nid in enumerate(L["note_ids"]):
            t = when + timedelta(seconds=span * (k + 1) / (len(L["note_ids"]) + 1) * rng.uniform(0.6, 1.0) * 0.9)
            setv(db, "notes", nid, created_at=min(t, NOW - timedelta(minutes=5)), updated_at=min(t, NOW - timedelta(minutes=5)))
    for c in client_rows:
        conv = ago(days=c["conv_ago"], hours=rng.randint(0, 5))
        setv(db, "clients", c["client_id"], created_at=conv, updated_at=conv)
        setv(db, "accounts", c["account_id"], created_at=conv, updated_at=conv)
        backdate_audit(db, "client", c["client_id"], conv)
        setv(db, "notes", client_notes[c["client_id"]], created_at=min(NOW - timedelta(hours=3), conv + timedelta(days=1)))
    setv(db, "clients", sunita_id, created_at=ago(days=40), updated_at=ago(days=1))
    setv(db, "notes", sunita_note_id, created_at=ago(hours=26))

    for title, did in deal_ids.items():
        closed, stage, owner, ref = deal_closed[did]
        if closed:
            created = closed - timedelta(days=rng.randint(14, 35))
            setv(db, "deals", did, created_at=created, updated_at=closed, closed_at=closed)
            backdate_audit(db, "deal", did, created)
        else:
            created = ago(days=rng.randint(5, 30))
            setv(db, "deals", did, created_at=created, updated_at=ago(days=rng.randint(0, 4)))
            backdate_audit(db, "deal", did, created)

    for ch in chains:
        qd = ch["days"]
        created = ago(days=qd, hours=rng.randint(0, 6))
        if qd == 0:
            created = ago(hours=2)
        setv(db, "quotes", ch["quote_id"], created_at=created, updated_at=created)
        if ch["so_id"]:
            setv(db, "sales_orders", ch["so_id"], created_at=created + timedelta(hours=3))
        inv = ch["invoice_id"]
        if inv:
            inv_created = created + timedelta(hours=6)
            issued = inv_created.date()
            if ch["state"] == "paid":
                paid = date.fromisoformat(ch["pay_day"])
                paid_at = datetime.combine(paid, time(12, 0))
                setv(db, "invoices", inv, created_at=paid_at, issued_date=issued, due_date=issued + timedelta(days=30),
                     paid_date=paid, updated_at=paid_at)
            elif ch["state"] == "overdue":
                setv(db, "invoices", inv, created_at=inv_created, issued_date=issued, due_date=issued + timedelta(days=30),
                     status="Overdue", updated_at=NOW)
            elif ch["state"] == "sent":
                setv(db, "invoices", inv, created_at=inv_created, issued_date=issued, due_date=issued + timedelta(days=30))
            else:
                setv(db, "invoices", inv, created_at=inv_created)
    db.commit()

    # lead-created audit rows for pool and workflow notifications keep their real times; fine.
    summary = {
        "users": db.query(User).filter(User.company_id == cid).count(),
        "leads": db.query(Lead).filter(Lead.company_id == cid).count(),
        "unassigned leads": db.query(Lead).filter(Lead.company_id == cid, Lead.assigned_to_id.is_(None)).count(),
        "clients": db.query(Client).filter(Client.company_id == cid).count(),
        "deals": db.query(Deal).filter(Deal.company_id == cid).count(),
        "quotes": db.query(Quote).filter(Quote.company_id == cid).count(),
        "sales orders": db.query(SalesOrder).filter(SalesOrder.company_id == cid).count(),
        "invoices": db.query(Invoice).filter(Invoice.company_id == cid).count(),
        "tasks": db.query(Task).filter(Task.company_id == cid).count(),
        "follow-ups": db.query(FollowUp).filter(FollowUp.company_id == cid).count(),
        "meetings": db.query(Meeting).filter(Meeting.company_id == cid).count(),
        "calls": db.query(CallLog).filter(CallLog.company_id == cid).count(),
        "whatsapp messages": db.query(WhatsAppMessage).filter(WhatsAppMessage.company_id == cid).count(),
        "stock items": db.query(StockItem).filter(StockItem.company_id == cid).count(),
        "audit entries": db.query(AuditLog).filter(AuditLog.company_id == cid).count(),
        "notes": db.query(Note).filter(Note.company_id == cid).count(),
        "deals (won)": db.query(Deal).filter(Deal.company_id == cid, Deal.closed_at.isnot(None)).count(),
    }
    db.close()

    print("\nGlobal Syndicate Finance demo data created.\n")
    for k, v in summary.items():
        print(f"  {k:20s} {v}")
    print(f"\nPassword for every login: {PASSWORD}")
    print(f"  {ADMIN_EMAIL:32s} admin  ({ADMIN_PHONE})")
    for key, (name, email, phone, role) in USERS.items():
        print(f"  {email:32s} {role:9s} {name} ({phone})")
    print("\nReserved for the video: lead Ramesh Kumar 9811122233 (Priya), client Sunita Verma 9811122244 (Karan).")
    print(f"\nExotel IVR token: {token}")
    print(f"Written to {TOKEN_FILE}")


if __name__ == "__main__":
    main()
