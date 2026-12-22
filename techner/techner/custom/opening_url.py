"""Full website URL of a job opening (base URL + its page), shown next to Route on the opening forms."""

from urllib.parse import quote

import frappe

# public detail page of each opening, opened with ?route=<route>; Job Opening is its own web page
DETAIL_PAGES = {
	"Application Opening": "application-form-details",
	"General Application Opening": "general-opening-details",
	"Utility Applicant Opening": "utility-opening-details",
	"Medical Billing Opening": "medical-billing-opening-details",
}


def get_opening_url(doc) -> str | None:
	route = (doc.get("route") or "").strip().strip("/")
	if not route:
		return None
	page = DETAIL_PAGES.get(doc.doctype)
	path = f"{page}?route={quote(route, safe='')}" if page else quote(route, safe="/")
	# the address the site is opened with (or host_name in site config), so it is right on any server
	return frappe.utils.get_url(path)
