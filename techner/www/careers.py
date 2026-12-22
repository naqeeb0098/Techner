"""/careers: one page with every kind of job opening, each a card linking to its own openings page."""

from urllib.parse import quote

import frappe
from frappe import _
from frappe.utils import get_datetime, getdate, pretty_date, today

from techner.techner.custom.opening_url import DETAIL_PAGES

no_cache = 1
LATEST = 3  # openings listed on each card

# list page, title field and filters of each kind of opening
CATEGORIES = [
	{
		"doctype": "Job Opening",
		"title": _("Telecom & Engineering Jobs"),
		"description": _("Telecom, RAN and engineering roles across our projects."),
		"list_route": "/jobs",
		"title_field": "job_title",
		"filters": {"status": "Open", "publish": 1},
		"icon": "hr",
		"color": "blue",
	},
	{
		"doctype": "Application Opening",
		"title": _("Seafarer Openings"),
		"description": _("Deck and engine ranks on LNG, LPG and other vessels."),
		"list_route": "/application-form-list",
		"title_field": "application_opening",
		"filters": {"status": "Open", "published": 1},
		"icon": "branch",
		"color": "cyan",
	},
	{
		"doctype": "General Application Opening",
		"title": _("General Openings"),
		"description": _("Office, marketing, finance and other roles."),
		"list_route": "/general-openings",
		"title_field": "application_opening",
		"filters": {"status": "Open", "published": 1},
		"icon": "users",
		"color": "purple",
	},
	{
		"doctype": "Utility Applicant Opening",
		"title": _("Utility Openings"),
		"description": _("Roles in our utilities business."),
		"list_route": "/utility-openings",
		"title_field": "application_opening",
		"filters": {"status": "Open", "published": 1},
		"icon": "tool",
		"color": "orange",
	},
	{
		"doctype": "Medical Billing Opening",
		"title": _("Medical Billing Openings"),
		"description": _("Medical billing, coding and RCM roles."),
		"list_route": "/medical-billing-openings",
		"title_field": "opening_title",
		"filters": {"status": "Open", "published": 1},
		"skip_past_closing_date": True,
		"icon": "healthcare",
		"color": "green",
	},
]


def get_context(context):
	context.no_cache = 1
	context.title = _("Careers")
	context.categories = [get_category(c) for c in CATEGORIES]
	context.total_openings = sum(c.count for c in context.categories)
	# every open job, for the search box
	context.all_jobs = [job for c in context.categories for job in c.openings]
	return context


def get_category(category):
	fields = ["name", "route", "posted_on", "location", f"{category['title_field']} as title"]
	if category.get("skip_past_closing_date"):
		fields.append("closing_date")
	rows = frappe.get_all(
		category["doctype"],
		filters=category["filters"],
		fields=fields,
		order_by="posted_on desc, creation desc",
		ignore_permissions=True,
	)
	if category.get("skip_past_closing_date"):
		rows = [r for r in rows if not r.closing_date or getdate(r.closing_date) >= getdate(today())]

	openings = [
		frappe._dict(
			title=r.title or r.name,
			url=detail_url(category["doctype"], r.route),
			location=r.location or "",
			posted=pretty_date(get_datetime(r.posted_on)) if r.posted_on else "",
			category=category["title"],
			color=category["color"],
		)
		for r in rows
	]
	return frappe._dict(category, count=len(rows), openings=openings, latest=openings[:LATEST])


def detail_url(doctype, route):
	route = (route or "").strip().strip("/")
	if not route:
		return None
	page = DETAIL_PAGES.get(doctype)
	return f"/{page}?route={quote(route, safe='')}" if page else "/" + quote(route, safe="/")
